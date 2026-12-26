#ifndef PIN_STATE_MANAGER_H
#define PIN_STATE_MANAGER_H

#include "../PinRegistry.h"
#include <ProjectConfig.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/StaticFunction.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <Optimization/XtensaRuleAsm.h>
#include <Timer/Optimization/TimerAsm.h>
#include <Core/Async/Executor.h>

#ifdef ESP32
#include <soc/gpio_struct.h>
#endif

class HwModuleManager;

/**
 * @brief Compact precompiled analog range bounds cache per active ADC1 slot.
 * Packs all 6 range bounds + precomputed hysteresis exit bounds into 48 contiguous bytes
 * (2 L1 cache lines instead of 52 cache lines of raw AnalogRangeRule) for zero-overhead
 * Xtensa `loopnez` batch evaluation inside processAnalogInputs().
 */
struct AnalogSlotRangeCache {
  uniuno::xtensa_asm::RangeBoundsHot bounds[MAX_ANALOG_RANGE_RULES];
  uint16_t ruleVersion;
  uint16_t maxScale;
  uint8_t count;
  uint8_t enabledMask;

  void reset() {
    ruleVersion = 0U;
    maxScale = 0U;
    count = 0U;
    enabledMask = 0U;
  }
};

/**
 * @brief Manages GPIO digital/analog input and output states with single-cache-line
 * hot loop state, bank-gated APB GPIO polling, CCOUNT cycle gating, and non-blocking
 * SAR1 ADC1 pipelining.
 */
class PinStateManager {
public:
  // Wi-Fi-safe ADC1 channels (ESP32-S3: 10 channels GPIO 1..10; ESP32 Classic: 6..8); configured via ProjectConfig.h.
  static constexpr uint8_t MAX_ANALOG_SLOTS = ACHAEMENID_MAX_ANALOG_SLOTS;
  using InputCb = uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>;
  using AnalogCb = uniuno::StaticFunction<void, const AnalogInputChange&, const RuleConfig&>;

  explicit PinStateManager(PinRegistry& registry)
      : _inputMask0_31(0), _inputMask32_39(0), _lastInputs0_31(0), _lastInputs32_39(0), _lastAnalogGateCycle(0),
        _activeAdcStartCycle(0), _nextAnalogSampleTime(0), _inputBankFlags(0), _numAnalogInputs(0), _activeAdcSlot(-1),
        _hasAnalogSchedule(0), _registry(registry), _hwModuleManager(nullptr), _numInputs(0), _analogRoundRobin(0),
        _isrAttachedMask0_31(0), _isrAttachedMask32_39(0) {
    for (int i = 0; i < MAX_PINS; ++i) {
      _inputIndices[i] = 0;
    }
    for (uint8_t i = 0; i < MAX_ANALOG_SLOTS; ++i) {
      _analogEntries[i] = nullptr;
      _analogRangeCache[i].reset();
      for (uint8_t j = 0; j < MAX_ANALOG_SLOTS; ++j) {
        _analogSlotOrder[i][j] = 0;
      }
    }
  }

  ~PinStateManager();

  /**
   * @brief Binds digital inputs (hardware GPIO edge ISR + exact debounce wakeup) and
   * analog SAR1 ADC1 sampling (exact earliest-deadline wakeup) directly to the Executor.
   * Eliminates 100% of steady-state APB GPIO polling and idle CPU overhead from loop().
   */
  void attachExecutor(uniuno::Executor* executor, const InputCb& inputCb, const AnalogCb& analogCb);

  void setHwModuleManager(HwModuleManager* mgr) { _hwModuleManager = mgr; }
  HwModuleManager* getHwModuleManager() const { return _hwModuleManager; }

  bool setPinState(int pin, bool state);
  bool setStateById(const char* id, bool state);
  bool setPinAnalogValue(int pin, uint16_t value);
  bool setAnalogValueById(const char* id, uint16_t value);
  bool startPinAnalogFade(int pin, uint16_t targetValue, uint32_t durationMs);
  bool readAnalogInputNow(int pin, AdcSampleResult& outResult);
  bool injectVirtualInputState(int pin, bool state, unsigned long& outDurationSec, RuleConfig& outRule);
  bool injectVirtualAnalogInput(int pin, uint16_t rawValue, AnalogInputChange& outChange, RuleConfig& outRule);

  /**
   * @brief Entry-direct state reader avoiding redundant pin LUT lookups when caller already holds PinEntry*.
   */
  HOT_PATH FORCE_INLINE static bool getEntryState(const PinEntry* entry) {
    if (UNLIKELY(!entry || !entry->active)) return false;
    if (UNLIKELY(entry->isVirtual)) {
      if (entry->type == SegmentType::Input || entry->type == SegmentType::AnalogInput) {
        return entry->lastInputState;
      }
      if (entry->type == SegmentType::AnalogOutput) {
        return entry->virt.analogValue > 0;
      }
      return entry->virtualState;
    }
    if (UNLIKELY(entry->isModuleChannel)) {
      return entry->virtualState;
    }
    switch (entry->type) {
    case SegmentType::Output:
      return LIKELY(entry->hasGpio) ? entry->gpio.getState() : false;
    case SegmentType::Input:
      return entry->lastInputState;
    case SegmentType::AnalogOutput:
      return LIKELY(entry->hasPwm) ? entry->pwm.getState() : false;
    case SegmentType::AnalogInput:
      return LIKELY(entry->hasAdc) ? entry->adc.getThresholdState() : entry->lastInputState;
    default:
      return false;
    }
  }

  HOT_PATH FORCE_INLINE static int16_t getEntryAnalogValue(const PinEntry* entry) {
    if (UNLIKELY(!entry || !entry->active)) return RULE_ANALOG_VALUE_UNSET;
    if (UNLIKELY(entry->isVirtual)) {
      if (entry->type == SegmentType::AnalogOutput || entry->type == SegmentType::AnalogInput) {
        return static_cast<int16_t>(entry->virt.analogValue);
      }
      return RULE_ANALOG_VALUE_UNSET;
    }
    if (entry->hasPwm) {
      return static_cast<int16_t>(entry->pwm.getValue());
    }
    if (entry->hasAdc) {
      return static_cast<int16_t>(entry->adc.getValue());
    }
    return RULE_ANALOG_VALUE_UNSET;
  }

  HOT_PATH FORCE_INLINE static uint8_t getEntryAnalogResolution(const PinEntry* entry) {
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      if (entry->type == SegmentType::AnalogOutput) return entry->virt.pwmResolution;
      if (entry->type == SegmentType::AnalogInput) return entry->virt.adcResolution;
      return 0;
    }
    if (entry->hasPwm) return entry->pwm.getResolution();
    if (entry->hasAdc) return entry->adc.getResolution();
    return 0;
  }

  HOT_PATH FORCE_INLINE bool getPinState(int pin) const { return getEntryState(_registry.getEntryByPinConst(pin)); }

  HOT_PATH FORCE_INLINE int16_t getPinAnalogValue(int pin) const {
    return getEntryAnalogValue(_registry.getEntryByPinConst(pin));
  }

  HOT_PATH FORCE_INLINE uint16_t getPinLastNonZeroValue(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogOutput) ? entry->virt.lastNonZeroValue : 0;
    }
    if (UNLIKELY(!entry->hasPwm)) return 0;
    return entry->pwm.getLastNonZeroValue();
  }

  HOT_PATH FORCE_INLINE uint8_t getPinAnalogResolution(int pin) const {
    return getEntryAnalogResolution(_registry.getEntryByPinConst(pin));
  }

  HOT_PATH FORCE_INLINE uint8_t getPinPwmResolution(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogOutput) ? entry->virt.pwmResolution : 0;
    }
    if (UNLIKELY(!entry->hasPwm)) return 0;
    return entry->pwm.getResolution();
  }

  HOT_PATH FORCE_INLINE uint16_t getPinPwmFrequency(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogOutput) ? entry->virt.pwmFrequency : 0;
    }
    if (UNLIKELY(!entry->hasPwm)) return 0;
    return entry->pwm.getFrequency();
  }

  HOT_PATH FORCE_INLINE uint8_t getPinAdcResolution(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogInput) ? entry->virt.adcResolution : 0;
    }
    if (UNLIKELY(!entry->hasAdc)) return 0;
    return entry->adc.getResolution();
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcSampleInterval(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogInput) ? entry->virt.adcSampleIntervalMs : 0;
    }
    if (UNLIKELY(!entry->hasAdc)) return 0;
    return entry->adc.getSampleIntervalMs();
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcDeltaThreshold(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogInput) ? entry->virt.adcDeltaThreshold : 0;
    }
    if (UNLIKELY(!entry->hasAdc)) return 0;
    return entry->adc.getDeltaThreshold();
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcHighThreshold(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogInput) ? entry->virt.adcHighThreshold : 0;
    }
    if (UNLIKELY(!entry->hasAdc)) return 0;
    return entry->adc.getHighThreshold();
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcLowThreshold(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active)) return 0;
    if (UNLIKELY(entry->isVirtual)) {
      return (entry->type == SegmentType::AnalogInput) ? entry->virt.adcLowThreshold : 0;
    }
    if (UNLIKELY(!entry->hasAdc)) return 0;
    return entry->adc.getLowThreshold();
  }

  HOT_PATH FORCE_INLINE bool isAnalogOutputPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(entry == nullptr || !entry->active || entry->type != SegmentType::AnalogOutput)) return false;
    return entry->hasPwm || entry->isVirtual;
  }

  HOT_PATH FORCE_INLINE bool isAnalogInputPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(entry == nullptr || !entry->active || entry->type != SegmentType::AnalogInput)) return false;
    return entry->hasAdc || entry->isVirtual;
  }

  /**
   * @brief Bank-gated single-pass Xtensa assembly GPIO edge check.
   * - 0 inputs registered -> 0 APB reads (~2 CPU cycles)
   * - Only GPIO 0..31 active -> 1 APB read (skips ~20-cycle GPIO.in1.val stall every loop() tick!)
   * - Only GPIO 32..48 active -> 1 APB read (skips ~20-cycle GPIO.in stall!)
   * - Both banks active -> interleaved dual-bank 5-cycle Xtensa asm check.
   */
  HOT_PATH FORCE_INLINE bool pollInputsChanged(uint32_t& outCur0, uint32_t& outCur1, uint32_t& outDiff0,
                                               uint32_t& outDiff1) const {
#if defined(__XTENSA__) || defined(ESP32)
    const uint8_t banks = _inputBankFlags;
    if (UNLIKELY(banks == 0U)) {
      outCur0 = 0U;
      outCur1 = 0U;
      outDiff0 = 0U;
      outDiff1 = 0U;
      return false;
    }
    if (LIKELY(banks == 1U)) {
      const uint32_t in0 = GPIO.in;
      outCur0 = in0;
      outCur1 = 0U;
      outDiff1 = 0U;
      return uniuno::xtensa_asm::asm_poll_gpio_bank1(in0, _lastInputs0_31, _inputMask0_31, outDiff0);
    }
    if (banks == 2U) {
      const uint32_t in1 = GPIO.in1.val;
      outCur0 = 0U;
      outCur1 = in1;
      outDiff0 = 0U;
      return uniuno::xtensa_asm::asm_poll_gpio_bank1(in1, _lastInputs32_39, _inputMask32_39, outDiff1);
    }
    const uint32_t in0 = GPIO.in;
    const uint32_t in1 = GPIO.in1.val;
    outCur0 = in0;
    outCur1 = in1;
    return uniuno::xtensa_asm::asm_poll_gpio_banks2(in0, _lastInputs0_31, _inputMask0_31, in1, _lastInputs32_39,
                                                     _inputMask32_39, outDiff0, outDiff1);
#else
    outCur0 = 0U;
    outCur1 = 0U;
    outDiff0 = 0U;
    outDiff1 = 0U;
    return _numInputs > 0U;
#endif
  }

  HOT_PATH FORCE_INLINE bool hasInputsChanged() const {
    uint32_t cur0, cur1, diff0, diff1;
    return pollInputsChanged(cur0, cur1, diff0, diff1);
  }

  /**
   * @brief Zero-millis() ultra-fast hardware gate for analog input polling (100% resident in Cache Line 0):
   * - No analog inputs -> 1 cycle
   * - SAR1 conversion in flight -> 3-cycle direct hardware ready bit check (zero millis!)
   * - Idle between sample deadlines -> 3-cycle Xtensa CCOUNT 1ms gate (zero millis() on 99.9%+ ticks!)
   */
  HOT_PATH FORCE_INLINE bool hasAnalogInputsDue() const {
    if (LIKELY(_numAnalogInputs == 0U)) return false;

    if (_activeAdcSlot >= 0) {
#ifdef ESP32
      if (LIKELY(GpioAdc::isSar1HardwareReady())) return true;
      // Safety fallback: wake up if a hardware conversion somehow exceeds 2ms
      const uint32_t elapsed = uniuno::asm_opt::get_cpu_cycle_count() - _activeAdcStartCycle;
      return UNLIKELY(elapsed >= uniuno::asm_opt::ms_to_cycles(2));
#else
      return true;
#endif
    }

    if (UNLIKELY(_hasAnalogSchedule == 0U)) return true;

#ifdef ESP32
    // 3-cycle CCOUNT hardware throttle: check millis() deadline at most once per 1ms
    // (50x finer than the 50ms minimum sample interval, eliminates ~100-cycle millis() per loop!)
    const uint32_t nowCycles = uniuno::asm_opt::get_cpu_cycle_count();
    if (LIKELY(static_cast<uint32_t>(nowCycles - _lastAnalogGateCycle) < uniuno::asm_opt::ms_to_cycles(1))) {
      return false;
    }
    _lastAnalogGateCycle = nowCycles;
#endif
    return uniuno::asm_opt::is_timer_expired(millis(), _nextAnalogSampleTime);
  }

  HOT_PATH void
  processInputs(const uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>& onInputChanged);
  HOT_PATH void
  processInputsChanged(uint32_t current0_31, uint32_t current32_39, uint32_t changed0_31, uint32_t changed32_39,
                       const uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>& onInputChanged);
  HOT_PATH void
  processAnalogInputs(const uniuno::StaticFunction<void, const AnalogInputChange&, const RuleConfig&>& onAnalogChanged);
  void rebuildInputCache();

  HOT_PATH FORCE_INLINE const RuleConfig& getRuleByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->getRuleRef() : PinEntry::emptyRule();
  }

  HOT_PATH FORCE_INLINE const RuleConfig* getRuleByPinPtr(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->rule : nullptr;
  }

  HOT_PATH FORCE_INLINE uint16_t getRuleVersionByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->ruleVersion : 0U;
  }

  HOT_PATH FORCE_INLINE bool getIsHandledByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->isHandled : false;
  }

  HOT_PATH FORCE_INLINE void setIsHandledByPin(int pin, bool handled) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->isHandled = handled;
  }

  HOT_PATH FORCE_INLINE bool getPendingRuleActionState(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->pendingRuleActionState : false;
  }

  HOT_PATH FORCE_INLINE void setPendingRuleActionState(int pin, bool state) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->pendingRuleActionState = state;
  }

  HOT_PATH FORCE_INLINE int16_t getPendingRuleActionAnalogValue(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->pendingRuleActionAnalogValue : RULE_ANALOG_VALUE_UNSET;
  }

  HOT_PATH FORCE_INLINE void setPendingRuleActionAnalogValue(int pin, int16_t value) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->pendingRuleActionAnalogValue = value;
  }

  HOT_PATH FORCE_INLINE const RuleAction& getPendingHoldAction(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->getPendingHoldAction() : PinEntry::emptyHoldAction();
  }

  HOT_PATH FORCE_INLINE void setPendingHoldAction(int pin, const RuleAction& action) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->setPendingHoldAction(action);
  }

  HOT_PATH FORCE_INLINE uint8_t getClickCountByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->clickCount : 0;
  }

  HOT_PATH FORCE_INLINE void setClickCountByPin(int pin, uint8_t count) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->clickCount = count;
  }

  HOT_PATH FORCE_INLINE bool getClickPolarityByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->clickPolarity : false;
  }

  HOT_PATH FORCE_INLINE void setClickPolarityByPin(int pin, bool polarity) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->clickPolarity = polarity;
  }

  HOT_PATH FORCE_INLINE unsigned long getLastClickTimeByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->lastClickTimeMs : 0;
  }

  HOT_PATH FORCE_INLINE void setLastClickTimeByPin(int pin, unsigned long ts) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->lastClickTimeMs = ts;
  }

  HOT_PATH FORCE_INLINE uint8_t getAnalogRangeMaskByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr) ? entry->analogRangeActiveMask : 0;
  }

  HOT_PATH FORCE_INLINE void setAnalogRangeMaskByPin(int pin, uint8_t mask) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->analogRangeActiveMask = mask;
  }

  HOT_PATH FORCE_INLINE void recordInputEvent(int pin, bool polarity, int8_t holdTime, uint32_t nowMs) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (LIKELY(entry != nullptr)) entry->recordInputEvent(polarity, holdTime, nowMs);
  }

  HOT_PATH FORCE_INLINE bool hasInputEventWithin(int pin, bool polarity, int8_t holdTime, uint32_t windowSec,
                                                 uint32_t nowMs) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr && entry->active) ? entry->hasInputEventWithin(polarity, holdTime, windowSec, nowMs)
                                                     : false;
  }

  HOT_PATH FORCE_INLINE PinInputState* ensureInputStateByPin(int pin) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    return LIKELY(entry != nullptr && entry->active) ? entry->ensureInputState() : nullptr;
  }

  HOT_PATH FORCE_INLINE PinInputState* getInputStateByPin(int pin) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    return LIKELY(entry != nullptr && entry->active) ? entry->inputState : nullptr;
  }

  HOT_PATH FORCE_INLINE void cancelHoldRepeatByPin(int pin) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (entry != nullptr && entry->inputState != nullptr) {
      entry->inputState->cancelHoldRepeat();
    }
  }

  HOT_PATH FORCE_INLINE void recordPassiveQuickInput(int pin, bool newState, unsigned long releaseDurationSec,
                                                     uint32_t nowMs) {
    PinEntry* entry = _registry.getEntryByPin(pin);
    if (UNLIKELY(!entry)) return;
    PinInputState* state = entry->ensureInputState();
    if (UNLIKELY(!state)) return;
    const uint8_t polIdx = newState ? 1U : 0U;
    const uint8_t prevPolBit = static_cast<uint8_t>(1U << (newState ? 0U : 1U));
    const uint8_t curPolBit = static_cast<uint8_t>(1U << polIdx);
    if (releaseDurationSec >= 2UL) {
      state->passiveQuickValidMask &= static_cast<uint8_t>(~prevPolBit);
    }
    if (releaseDurationSec < 2UL && (state->passiveQuickValidMask & curPolBit) != 0U &&
        static_cast<uint32_t>(nowMs - state->passiveLastQuickPressMs[polIdx]) <= DEFAULT_DOUBLE_CLICK_WINDOW_MS) {
      entry->recordInputEvent(newState, RULE_TRIGGER_DOUBLE_CLICK, nowMs);
      state->passiveQuickValidMask &= static_cast<uint8_t>(~curPolBit);
    } else {
      state->passiveLastQuickPressMs[polIdx] = nowMs;
      state->passiveQuickValidMask |= curPolBit;
    }
  }

private:
  bool setEntryState(PinEntry* entry, bool state);
  bool setEntryAnalogValue(PinEntry* entry, uint16_t value);
  static void compileAnalogRangeCache(const RuleConfig& rule, uint16_t maxScale, uint16_t ruleVersion,
                                      AnalogSlotRangeCache& out);
#ifdef ESP32
  static void IRAM_ATTR onGpioEdgeIsr(void* arg);
#endif
  void syncGpioInterrupts();
  void detachAllGpioInterrupts();
  static uniuno::AsyncState digitalTaskThunk(void* ctx);
  static uniuno::AsyncState analogTaskThunk(void* ctx);

  // --- HOT CACHE LINE 0 (exact CPU D-Cache line: 64 B on ESP32-S3, 32 B on ESP32 Classic) ---
  // Keeps all fields touched by pollInputsChanged() and hasAnalogInputsDue() isolated from warm fields.
  alignas(ACHAEMENID_CACHE_LINE_BYTES) uint32_t _inputMask0_31;
  uint32_t _inputMask32_39;
  uint32_t _lastInputs0_31;
  uint32_t _lastInputs32_39;
  mutable uint32_t _lastAnalogGateCycle;
  uint32_t _activeAdcStartCycle;
  unsigned long _nextAnalogSampleTime;
  uint8_t _inputBankFlags; // bit0=bank 0..31 active, bit1=bank 32..48 active
  uint8_t _numAnalogInputs;
  int8_t _activeAdcSlot; // Index into _analogEntries[] owning SAR1 right now, or -1 if idle
  uint8_t _hasAnalogSchedule;

  // --- WARM FIELDS ---
  PinRegistry& _registry;
  HwModuleManager* _hwModuleManager;
  uint8_t _numInputs;
  uint8_t _analogRoundRobin;
  uint32_t _isrAttachedMask0_31;
  uint32_t _isrAttachedMask32_39;
  uniuno::TaskHandle _digitalTaskHandle;
  uniuno::TaskHandle _analogTaskHandle;
  InputCb _cachedInputCb;
  AnalogCb _cachedAnalogCb;
  // Space-for-Time direct pointer cache, round-robin LUT, and 48B precompiled range bounds per ADC1 slot
  PinEntry* _analogEntries[MAX_ANALOG_SLOTS];
  uint8_t _analogSlotOrder[MAX_ANALOG_SLOTS][MAX_ANALOG_SLOTS];
  AnalogSlotRangeCache _analogRangeCache[MAX_ANALOG_SLOTS];
  uint8_t _inputIndices[MAX_PINS];
};

#endif // PIN_STATE_MANAGER_H
