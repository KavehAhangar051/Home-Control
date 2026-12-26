#ifndef PIN_MANAGER_H
#define PIN_MANAGER_H

#include <Arduino.h>
#include <AchaemenidConfigProtocol.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/StaticFunction.h>

#include "PinRegistry.h"
#include "timers/PinTimerManager.h"
#include "state/PinStateManager.h"

class AuxNodeManager;
class HwModuleManager;

class PinManager {
public:
  PinManager();
  ~PinManager();

  void setHwModuleManager(HwModuleManager* mgr) { _stateManager.setHwModuleManager(mgr); }
  void attachExecutor(uniuno::Executor* executor, const PinStateManager::InputCb& inputCb,
                      const PinStateManager::AnalogCb& analogCb) {
    _stateManager.attachExecutor(executor, inputCb, analogCb);
  }

  bool addSegment(const char* id, SegmentType type, int pin, int autoOffDelay = 0,
                  const RuleConfig& rule = PinEntry::emptyRule(), uint8_t pwmResolution = DEFAULT_PWM_RESOLUTION,
                  uint16_t pwmFrequency = DEFAULT_PWM_FREQUENCY, uint8_t adcResolution = DEFAULT_ADC_RESOLUTION,
                  uint16_t adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS,
                  uint16_t adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD, uint16_t adcHighThreshold = 0,
                  uint16_t adcLowThreshold = 0);
  bool upsertSegment(const char* id, SegmentType type, int pin, int autoOffDelay = 0,
                     const RuleConfig& rule = PinEntry::emptyRule(), uint8_t pwmResolution = DEFAULT_PWM_RESOLUTION,
                     uint16_t pwmFrequency = DEFAULT_PWM_FREQUENCY, uint8_t adcResolution = DEFAULT_ADC_RESOLUTION,
                     uint16_t adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS,
                     uint16_t adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD, uint16_t adcHighThreshold = 0,
                     uint16_t adcLowThreshold = 0);
  bool addVirtualSegment(const char* id, SegmentType type, int virtualPin, uint8_t nodeId, uint8_t remotePin,
                         int autoOffDelay = 0, const RuleConfig& rule = PinEntry::emptyRule(),
                         uint8_t pwmResolution = DEFAULT_PWM_RESOLUTION, uint16_t pwmFrequency = DEFAULT_PWM_FREQUENCY,
                         uint8_t adcResolution = DEFAULT_ADC_RESOLUTION,
                         uint16_t adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS,
                         uint16_t adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD, uint16_t adcHighThreshold = 0,
                         uint16_t adcLowThreshold = 0);
  bool upsertVirtualSegment(const char* id, SegmentType type, int virtualPin, uint8_t nodeId, uint8_t remotePin,
                            int autoOffDelay = 0, const RuleConfig& rule = PinEntry::emptyRule(),
                            uint8_t pwmResolution = DEFAULT_PWM_RESOLUTION,
                            uint16_t pwmFrequency = DEFAULT_PWM_FREQUENCY,
                            uint8_t adcResolution = DEFAULT_ADC_RESOLUTION,
                            uint16_t adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS,
                            uint16_t adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD, uint16_t adcHighThreshold = 0,
                            uint16_t adcLowThreshold = 0);
  bool addModuleChannelSegment(const char* id, SegmentType type, int virtualPin, uint8_t moduleId, uint8_t channel,
                               int autoOffDelay = 0, const RuleConfig& rule = PinEntry::emptyRule());
  bool removeSegment(const char* id);
  bool removeSegmentByPin(int pin);
  bool removeSegmentByIdOrPin(const char* id, int fallbackPin = -1);
  int removeSegmentsByNodeId(uint8_t nodeId);
  int removeSegmentsByModuleId(uint8_t moduleId);
  void clearAllSegments();

  // --- Hot O(1) Inline Metadata Queries (eliminates Flash call8 + SPI cache misses) ---
  HOT_PATH FORCE_INLINE bool hasPin(int pin) const { return _registry.hasPin(pin); }

  HOT_PATH FORCE_INLINE bool hasId(const char* id) const { return _registry.findById(id) >= 0; }

  HOT_PATH FORCE_INLINE bool isVirtualPinRegistered(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return entry != nullptr && entry->active && entry->isVirtual;
  }

  HOT_PATH FORCE_INLINE bool getVirtualBinding(int pin, uint8_t& outNodeId, uint8_t& outRemotePin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active || !entry->isVirtual)) {
      outNodeId = AUX_NODE_ID_LOCAL;
      outRemotePin = REMOTE_PIN_UNSET;
      return false;
    }
    outNodeId = entry->nodeId;
    outRemotePin = entry->remotePin;
    return true;
  }

  HOT_PATH FORCE_INLINE bool isModulePinRegistered(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return entry != nullptr && entry->active && entry->isModuleChannel;
  }

  HOT_PATH FORCE_INLINE bool getModuleBinding(int pin, uint8_t& outModuleId, uint8_t& outChannel) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    if (UNLIKELY(!entry || !entry->active || !entry->isModuleChannel)) {
      outModuleId = HW_MODULE_ID_NONE;
      outChannel = REMOTE_PIN_UNSET;
      return false;
    }
    outModuleId = entry->nodeId;
    outChannel = entry->remotePin;
    return true;
  }

  HOT_PATH FORCE_INLINE SegmentType getSegmentTypeByPin(int pin) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    return LIKELY(entry != nullptr && entry->active) ? entry->type : SegmentType::Output;
  }

  HOT_PATH FORCE_INLINE const char* getSegmentIdByPin(int pin) const {
    const int idx = _registry.findIndexByPin(pin);
    if (UNLIKELY(idx < 0)) return nullptr;
    const PinEntry* entry = _registry.getEntryByIndexConstUnchecked(static_cast<uint8_t>(idx));
    return LIKELY(entry->active) ? _registry.getSegmentId(idx) : nullptr;
  }

  HOT_PATH FORCE_INLINE int getActiveCount() const { return _registry.getActiveCount(); }

  HOT_PATH FORCE_INLINE uint64_t getActiveSlotMask() const { return _registry.getActiveMask(); }

  static int extractPinFromCanonicalId(const char* id);
  bool updateSegmentRule(const char* id, const RuleConfig& rule);
  bool updateSegmentRuleByPin(int pin, const RuleConfig& rule);
  bool updateAnalogInputConfigByPin(int pin, uint16_t sampleIntervalMs, uint16_t deltaThreshold, uint16_t highThreshold,
                                    uint16_t lowThreshold, uint8_t resolution = 0);

  void printStatus() const;
  void exportConfig(ParseResult& out) const;
  bool exportConfigSegmentAt(int registryIndex, SegmentConfig& out) const;
  size_t exportStateJson(char* outBuf, size_t outBufSize, const AuxNodeManager* auxNodes = nullptr) const;
  size_t exportStateBinary(uint8_t* outBuf, size_t outBufSize, const AuxNodeManager* auxNodes = nullptr) const;
  String exportStateJson(const AuxNodeManager* auxNodes = nullptr) const;

  // --- State Delegation ---
  HOT_PATH FORCE_INLINE bool setPinState(int pin, bool state) { return _stateManager.setPinState(pin, state); }

  HOT_PATH FORCE_INLINE bool setStateById(const char* id, bool state) { return _stateManager.setStateById(id, state); }

  HOT_PATH FORCE_INLINE bool setPinAnalogValue(int pin, uint16_t value) {
    return _stateManager.setPinAnalogValue(pin, value);
  }

  HOT_PATH FORCE_INLINE bool startPinAnalogFade(int pin, uint16_t targetValue, uint32_t durationMs) {
    return _stateManager.startPinAnalogFade(pin, targetValue, durationMs);
  }

  HOT_PATH FORCE_INLINE bool setAnalogValueById(const char* id, uint16_t value) {
    return _stateManager.setAnalogValueById(id, value);
  }

  HOT_PATH FORCE_INLINE bool readAnalogInputNow(int pin, AdcSampleResult& outResult) {
    return _stateManager.readAnalogInputNow(pin, outResult);
  }

  /**
   * @brief Phase 2 wireless RX hook: inject remote digital input state transition.
   */
  bool injectVirtualInputState(int pin, bool state, unsigned long& outDurationSec, RuleConfig& outRule) {
    return _stateManager.injectVirtualInputState(pin, state, outDurationSec, outRule);
  }

  /**
   * @brief Phase 2 wireless RX hook: inject remote analog input sample.
   */
  bool injectVirtualAnalogInput(int pin, uint16_t rawValue, AnalogInputChange& outChange, RuleConfig& outRule) {
    return _stateManager.injectVirtualAnalogInput(pin, rawValue, outChange, outRule);
  }

  HOT_PATH FORCE_INLINE bool getPinState(int pin) const { return _stateManager.getPinState(pin); }

  /**
   * @brief Single-LUT snapshot of state, analog value, and resolution (cuts 3 lookups -> 1 on hot ACK path).
   */
  HOT_PATH FORCE_INLINE void getPinSnapshot(int pin, bool& outState, int16_t& outAnalog, uint8_t& outRes) const {
    const PinEntry* entry = _registry.getEntryByPinConst(pin);
    outState = PinStateManager::getEntryState(entry);
    outAnalog = PinStateManager::getEntryAnalogValue(entry);
    outRes = PinStateManager::getEntryAnalogResolution(entry);
  }

  HOT_PATH FORCE_INLINE int16_t getPinAnalogValue(int pin) const { return _stateManager.getPinAnalogValue(pin); }

  HOT_PATH FORCE_INLINE uint16_t getPinLastNonZeroValue(int pin) const {
    return _stateManager.getPinLastNonZeroValue(pin);
  }

  HOT_PATH FORCE_INLINE uint8_t getPinAnalogResolution(int pin) const {
    return _stateManager.getPinAnalogResolution(pin);
  }

  HOT_PATH FORCE_INLINE uint8_t getPinPwmResolution(int pin) const { return _stateManager.getPinPwmResolution(pin); }

  HOT_PATH FORCE_INLINE uint16_t getPinPwmFrequency(int pin) const { return _stateManager.getPinPwmFrequency(pin); }

  HOT_PATH FORCE_INLINE uint8_t getPinAdcResolution(int pin) const { return _stateManager.getPinAdcResolution(pin); }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcSampleInterval(int pin) const {
    return _stateManager.getPinAdcSampleInterval(pin);
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcDeltaThreshold(int pin) const {
    return _stateManager.getPinAdcDeltaThreshold(pin);
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcHighThreshold(int pin) const {
    return _stateManager.getPinAdcHighThreshold(pin);
  }

  HOT_PATH FORCE_INLINE uint16_t getPinAdcLowThreshold(int pin) const {
    return _stateManager.getPinAdcLowThreshold(pin);
  }

  HOT_PATH FORCE_INLINE bool isAnalogOutputPin(int pin) const { return _stateManager.isAnalogOutputPin(pin); }

  HOT_PATH FORCE_INLINE bool isAnalogInputPin(int pin) const { return _stateManager.isAnalogInputPin(pin); }

  HOT_PATH FORCE_INLINE void
  processInputs(const uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>& onInputChanged) {
    uint32_t cur0, cur1, diff0, diff1;
    if (UNLIKELY(_stateManager.pollInputsChanged(cur0, cur1, diff0, diff1))) {
      _stateManager.processInputsChanged(cur0, cur1, diff0, diff1, onInputChanged);
    }
  }

  template <typename Callback> HOT_PATH FORCE_INLINE void processInputs(Callback&& onInputChanged) {
    uint32_t cur0, cur1, diff0, diff1;
    if (UNLIKELY(_stateManager.pollInputsChanged(cur0, cur1, diff0, diff1))) {
      auto cb = uniuno::StaticFunction<void, int, bool, unsigned long, const RuleConfig&>::bind(&onInputChanged);
      _stateManager.processInputsChanged(cur0, cur1, diff0, diff1, cb);
    }
  }

  HOT_PATH FORCE_INLINE void processAnalogInputs(
      const uniuno::StaticFunction<void, const AnalogInputChange&, const RuleConfig&>& onAnalogChanged) {
    if (UNLIKELY(_stateManager.hasAnalogInputsDue())) {
      _stateManager.processAnalogInputs(onAnalogChanged);
    }
  }

  template <typename Callback> HOT_PATH FORCE_INLINE void processAnalogInputs(Callback&& onAnalogChanged) {
    if (UNLIKELY(_stateManager.hasAnalogInputsDue())) {
      auto cb = uniuno::StaticFunction<void, const AnalogInputChange&, const RuleConfig&>::bind(&onAnalogChanged);
      _stateManager.processAnalogInputs(cb);
    }
  }

  HOT_PATH FORCE_INLINE const RuleConfig& getRuleByPin(int pin) const { return _stateManager.getRuleByPin(pin); }

  HOT_PATH FORCE_INLINE const RuleConfig* getRuleByPinPtr(int pin) const { return _stateManager.getRuleByPinPtr(pin); }

  HOT_PATH FORCE_INLINE uint16_t getRuleVersionByPin(int pin) const { return _stateManager.getRuleVersionByPin(pin); }

  HOT_PATH FORCE_INLINE bool getIsHandledByPin(int pin) const { return _stateManager.getIsHandledByPin(pin); }

  HOT_PATH FORCE_INLINE void setIsHandledByPin(int pin, bool handled) { _stateManager.setIsHandledByPin(pin, handled); }

  HOT_PATH FORCE_INLINE bool getPendingRuleActionState(int pin) const {
    return _stateManager.getPendingRuleActionState(pin);
  }

  HOT_PATH FORCE_INLINE void setPendingRuleActionState(int pin, bool state) {
    _stateManager.setPendingRuleActionState(pin, state);
  }

  HOT_PATH FORCE_INLINE int16_t getPendingRuleActionAnalogValue(int pin) const {
    return _stateManager.getPendingRuleActionAnalogValue(pin);
  }

  HOT_PATH FORCE_INLINE void setPendingRuleActionAnalogValue(int pin, int16_t value) {
    _stateManager.setPendingRuleActionAnalogValue(pin, value);
  }

  HOT_PATH FORCE_INLINE const RuleAction& getPendingHoldAction(int pin) const {
    return _stateManager.getPendingHoldAction(pin);
  }

  HOT_PATH FORCE_INLINE void setPendingHoldAction(int pin, const RuleAction& action) {
    _stateManager.setPendingHoldAction(pin, action);
  }

  HOT_PATH FORCE_INLINE uint8_t getClickCountByPin(int pin) const { return _stateManager.getClickCountByPin(pin); }

  HOT_PATH FORCE_INLINE void setClickCountByPin(int pin, uint8_t count) {
    _stateManager.setClickCountByPin(pin, count);
  }

  HOT_PATH FORCE_INLINE bool getClickPolarityByPin(int pin) const { return _stateManager.getClickPolarityByPin(pin); }

  HOT_PATH FORCE_INLINE void setClickPolarityByPin(int pin, bool polarity) {
    _stateManager.setClickPolarityByPin(pin, polarity);
  }

  HOT_PATH FORCE_INLINE unsigned long getLastClickTimeByPin(int pin) const {
    return _stateManager.getLastClickTimeByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setLastClickTimeByPin(int pin, unsigned long ts) {
    _stateManager.setLastClickTimeByPin(pin, ts);
  }

  HOT_PATH FORCE_INLINE uint8_t getAnalogRangeMaskByPin(int pin) const {
    return _stateManager.getAnalogRangeMaskByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setAnalogRangeMaskByPin(int pin, uint8_t mask) {
    _stateManager.setAnalogRangeMaskByPin(pin, mask);
  }

  HOT_PATH FORCE_INLINE void recordInputEvent(int pin, bool polarity, int8_t holdTime, uint32_t nowMs) {
    _stateManager.recordInputEvent(pin, polarity, holdTime, nowMs);
  }

  HOT_PATH FORCE_INLINE bool hasInputEventWithin(int pin, bool polarity, int8_t holdTime, uint32_t windowSec,
                                                 uint32_t nowMs) const {
    return _stateManager.hasInputEventWithin(pin, polarity, holdTime, windowSec, nowMs);
  }

  HOT_PATH FORCE_INLINE PinInputState* ensureInputStateByPin(int pin) {
    return _stateManager.ensureInputStateByPin(pin);
  }

  HOT_PATH FORCE_INLINE PinInputState* getInputStateByPin(int pin) { return _stateManager.getInputStateByPin(pin); }

  HOT_PATH FORCE_INLINE void cancelHoldRepeatByPin(int pin) { _stateManager.cancelHoldRepeatByPin(pin); }

  HOT_PATH FORCE_INLINE void recordPassiveQuickInput(int pin, bool newState, unsigned long releaseDurationSec,
                                                     uint32_t nowMs) {
    _stateManager.recordPassiveQuickInput(pin, newState, releaseDurationSec, nowMs);
  }

  // --- Timer Delegation ---
  HOT_PATH FORCE_INLINE int getAutoOffDelayByPin(int pin) const { return _timerManager.getAutoOffDelayByPin(pin); }

  HOT_PATH FORCE_INLINE void setAutoOffDelayByPin(int pin, int delay) {
    _timerManager.setAutoOffDelayByPin(pin, delay);
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getTimerIdByPin(int pin) const {
    return _timerManager.getTimerIdByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    _timerManager.setTimerIdByPin(pin, timer);
  }

  unsigned long getAutoOffRemainingMsByPin(int pin) const;

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getCloudSyncTimerIdByPin(int pin) const {
    return _timerManager.getCloudSyncTimerIdByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setCloudSyncTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    _timerManager.setCloudSyncTimerIdByPin(pin, timer);
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getRuleActionTimerIdByPin(int pin) const {
    return _timerManager.getRuleActionTimerIdByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setRuleActionTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    _timerManager.setRuleActionTimerIdByPin(pin, timer);
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getHoldTimerIdByPin(int pin) const {
    return _timerManager.getHoldTimerIdByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setHoldTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    _timerManager.setHoldTimerIdByPin(pin, timer);
  }

  HOT_PATH FORCE_INLINE uniuno::TimerHandle getDoubleClickTimerIdByPin(int pin) const {
    return _timerManager.getDoubleClickTimerIdByPin(pin);
  }

  HOT_PATH FORCE_INLINE void setDoubleClickTimerIdByPin(int pin, uniuno::TimerHandle timer) {
    _timerManager.setDoubleClickTimerIdByPin(pin, timer);
  }

  HOT_PATH FORCE_INLINE int findPinByRuleActionTimerId(uniuno::TimerId timerId) const {
    return _timerManager.findPinByRuleActionTimerId(timerId);
  }

  HOT_PATH FORCE_INLINE int findPinByHoldTimerId(uniuno::TimerId timerId) const {
    return _timerManager.findPinByHoldTimerId(timerId);
  }

private:
  bool removeSegmentByIndex(int idx);

  PinRegistry _registry;
  PinTimerManager _timerManager;
  PinStateManager _stateManager;
};

#endif
