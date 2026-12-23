#ifndef PIN_ENTRY_H
#define PIN_ENTRY_H

#include <Arduino.h>
#include <GpioSwitch.h>
#include <GpioPwm.h>
#include <GpioAdc.h>
#include <AchaemenidConfigProtocol.h>
#include <Optimization/PsramAlloc.h>
#include <Optimization/XtensaPinAsm.h>
#include <Timer/TimerHandle.h>
#include <cstring>
#include <new>

enum class SegmentType : uint8_t { Output = 0, Input = 1, AnalogOutput = 2, AnalogInput = 3 };

inline SegmentType parseSegmentType(const char* typeStr) {
  if (typeStr == nullptr) return SegmentType::Output;
  if (strcmp(typeStr, "input") == 0) return SegmentType::Input;
  if (strcmp(typeStr, "analog_output") == 0 || strcmp(typeStr, "pwm_output") == 0) {
    return SegmentType::AnalogOutput;
  }
  if (strcmp(typeStr, "analog_input") == 0 || strcmp(typeStr, "adc_input") == 0) {
    return SegmentType::AnalogInput;
  }
  return SegmentType::Output;
}

inline const char* segmentTypeToString(SegmentType type) {
  switch (type) {
  case SegmentType::Input:
    return "input";
  case SegmentType::AnalogOutput:
    return "analog_output";
  case SegmentType::AnalogInput:
    return "analog_input";
  case SegmentType::Output:
  default:
    return "gpio_toggle";
  }
}

/**
 * @brief Lightweight change payload emitted by PinManager::processAnalogInputs().
 */
struct AnalogInputChange {
  int pin;
  unsigned long durationSec;
  uint16_t value;
  uint8_t resolution;
  bool valueChanged : 1;
  bool thresholdChanged : 1;
  bool thresholdState : 1;
  bool rangeMaskChanged : 1;
};

struct VirtualPinState {
  uint16_t analogValue;
  uint16_t lastNonZeroValue;
  uint16_t pwmFrequency;
  uint16_t adcSampleIntervalMs;
  uint16_t adcDeltaThreshold;
  uint16_t adcHighThreshold;
  uint16_t adcLowThreshold;
  uint8_t pwmResolution;
  uint8_t adcResolution;
};

/**
 * @brief Lazily allocated per-input-pin state (timestamps for temporal guard
 *        conditions + deferred hold action), keeping unused/output slots small.
 */
struct PinInputState {
  static constexpr uint8_t INPUT_EVENT_SLOT_COUNT = 5;
  uint32_t lastInputEventMs[2][INPUT_EVENT_SLOT_COUNT];
  uint32_t passiveLastQuickPressMs[2];
  uint16_t inputEventValidMask;
  uint8_t passiveQuickValidMask;
  RuleAction pendingHoldAction;
  uniuno::TimerHandle holdRepeatTimer;
  uint32_t holdRepeatNextDueMs[MAX_RULE_ACTIONS_PER_SIDE];
  uint16_t holdRepeatActiveMask;
  bool holdRepeatActive : 1;
  bool holdRepeatPolarity : 1;

  void cancelHoldRepeat() {
    if (holdRepeatTimer.isActive()) {
      holdRepeatTimer.cancel();
    }
    holdRepeatTimer = uniuno::TimerHandle();
    holdRepeatActiveMask = 0;
    holdRepeatActive = false;
    holdRepeatPolarity = false;
    for (uint8_t i = 0; i < MAX_RULE_ACTIONS_PER_SIDE; ++i) {
      holdRepeatNextDueMs[i] = 0;
    }
  }

  void reset() {
    inputEventValidMask = 0;
    passiveQuickValidMask = 0;
    passiveLastQuickPressMs[0] = 0;
    passiveLastQuickPressMs[1] = 0;
    for (uint8_t p = 0; p < 2; ++p) {
      for (uint8_t s = 0; s < INPUT_EVENT_SLOT_COUNT; ++s) {
        lastInputEventMs[p][s] = 0;
      }
    }
    pendingHoldAction.reset();
    cancelHoldRepeat();
  }

  PinInputState() : holdRepeatActiveMask(0), holdRepeatActive(false), holdRepeatPolarity(false) { reset(); }
  ~PinInputState() { cancelHoldRepeat(); }
};

/**
 * @brief Memory-optimized representation of a single managed hardware pin/segment.
 * Hot fields placed in the primary cache line to eliminate L1 cache misses in loop().
 */
struct PinEntry {
  // --- HOT FIELDS: First cache line for high-frequency loop scanning ---
  int8_t pinNumber;
  SegmentType type;
  uint8_t analogRangeActiveMask; // Bit i = 1 iff analogRanges[i] is currently active
  uint8_t clickCount;            // Pending click count for digital double-click detection (0..2)
  uint8_t nodeId;                // 0 = local ESP32 GPIO, 1..16 = aux ESP node ID, OR 1..8 = HW module ID
  uint8_t remotePin;             // Aux remote GPIO (0..39), HW module channel (0..31), or REMOTE_PIN_UNSET

  // Bitfield flags
  bool hasGpio : 1;
  bool hasPwm : 1;
  bool hasAdc : 1;
  bool lastInputState : 1;
  bool pendingRuleActionState : 1;
  bool isHandled : 1;
  bool clickPolarity : 1;
  bool active : 1;
  bool isVirtual : 1;
  bool virtualState : 1;
  bool isModuleChannel : 1;

  // Timestamps for duration tracking, debounce, and double-click detection
  unsigned long stateStartTime;
  unsigned long lastDebounceTime;
  unsigned long lastClickTimeMs;

  // Lazily allocated digital input history & hold action (saves ~4.3KB .dram0.bss across MAX_PINS)
  PinInputState* inputState;

  HOT_PATH FORCE_INLINE static int8_t inputEventHoldToSlot(int8_t holdTime) {
    return uniuno::xtensa_asm::asm_hold_to_slot(holdTime);
  }

  PinInputState* ensureInputState() {
    if (UNLIKELY(inputState == nullptr)) {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
      inputState = uniuno::psramNew<PinInputState>();
#else
      inputState = new (std::nothrow) PinInputState();
#endif
    }
    return inputState;
  }

  void resetInputEvents() {
    if (inputState != nullptr) {
      inputState->reset();
    }
  }

  void clearInputState() {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    uniuno::psramDelete(inputState);
#else
    delete inputState;
#endif
    inputState = nullptr;
  }

  HOT_PATH void recordInputEvent(bool polarity, int8_t holdTime, uint32_t nowMs) {
    const int8_t slot = inputEventHoldToSlot(holdTime);
    if (UNLIKELY(slot < 0)) return;
    PinInputState* state = ensureInputState();
    if (UNLIKELY(state == nullptr)) return;
    const uint8_t polIdx = polarity ? 1U : 0U;
    state->lastInputEventMs[polIdx][slot] = nowMs;
    state->inputEventValidMask |=
        static_cast<uint16_t>(1U << (polIdx * PinInputState::INPUT_EVENT_SLOT_COUNT + static_cast<uint8_t>(slot)));
  }

  HOT_PATH bool hasInputEventWithin(bool polarity, int8_t holdTime, uint32_t windowSec, uint32_t nowMs) const {
    if (UNLIKELY(inputState == nullptr || windowSec == 0U || windowSec > MAX_RULE_EVENT_WINDOW_SEC)) return false;
    const int8_t slot = inputEventHoldToSlot(holdTime);
    if (UNLIKELY(slot < 0)) return false;
    const uint8_t polIdx = polarity ? 1U : 0U;
    const uint16_t bit =
        static_cast<uint16_t>(1U << (polIdx * PinInputState::INPUT_EVENT_SLOT_COUNT + static_cast<uint8_t>(slot)));
    if ((inputState->inputEventValidMask & bit) == 0U) return false;
    const uint32_t elapsedMs = static_cast<uint32_t>(nowMs - inputState->lastInputEventMs[polIdx][slot]);
    return elapsedMs <= (windowSec * 1000UL);
  }

  static const RuleAction& emptyHoldAction() {
    static const RuleAction kEmptyAction{};
    return kEmptyAction;
  }

  HOT_PATH FORCE_INLINE const RuleAction& getPendingHoldAction() const {
    return (inputState != nullptr) ? inputState->pendingHoldAction : emptyHoldAction();
  }

  FORCE_INLINE void setPendingHoldAction(const RuleAction& action) {
    PinInputState* state = ensureInputState();
    if (state != nullptr) {
      state->pendingHoldAction = action;
    }
  }

  uint16_t autoOffDelay;
  int16_t pendingRuleActionAnalogValue;
  uint16_t ruleVersion; // Monotonic non-zero version bumped on setRule()/clearRule() for O(1) RuleEngine cache sync

  // Heap-allocated RuleConfig (nullptr when segment has no active rules — saves ~32KB .dram0.bss)
  RuleConfig* rule;

  static const RuleConfig& emptyRule() {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    // Keep the 2,896-byte empty sentinel out of internal SRAM .bss (allocated once in PSRAM).
    static const RuleConfig* kEmpty = uniuno::psramNew<RuleConfig>();
    return *kEmpty;
#else
    static const RuleConfig kEmpty{};
    return kEmpty;
#endif
  }

  HOT_PATH FORCE_INLINE const RuleConfig& getRuleRef() const { return (rule != nullptr) ? *rule : emptyRule(); }

  void bumpRuleVersion() {
    ++ruleVersion;
    if (ruleVersion == 0U) {
      ruleVersion = 1U;
    }
  }

  void setRule(const RuleConfig& nextRule) {
    if (!nextRule.hasAnyRule()) {
      clearRule();
      return;
    }
    if (rule == nullptr) {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
      rule = uniuno::psramNew<RuleConfig>();
#else
      rule = new (std::nothrow) RuleConfig();
#endif
    }
    if (rule != nullptr) {
      *rule = nextRule;
    }
    bumpRuleVersion();
  }

  void clearRule() {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    uniuno::psramDelete(rule);
#else
    delete rule;
#endif
    rule = nullptr;
    bumpRuleVersion();
  }

  // --- MUTUALLY EXCLUSIVE DRIVER STORAGE ---
  // Exactly one member is active per pin based on (isVirtual / hasGpio / hasPwm / hasAdc).
  // All four types have trivial destructors, so switching active member via placement-new is zero-cost.
  union {
    GpioSwitch gpio;
    GpioPwm pwm;
    GpioAdc adc;
    VirtualPinState virt;
  };

  // Compact TimerId handles (4 B each vs 12 B TimerHandle; saves 1,920 B across MAX_SEGMENTS = 48).
  uniuno::TimerId autoOffTimerId;
  uniuno::TimerId cloudSyncTimerId;
  uniuno::TimerId ruleActionTimerId;
  uniuno::TimerId holdTimerId;
  uniuno::TimerId doubleClickTimerId;

  PinEntry()
      : inputState(nullptr), ruleVersion(1U), rule(nullptr), virt{}, autoOffTimerId(uniuno::INVALID_TIMER_ID),
        cloudSyncTimerId(uniuno::INVALID_TIMER_ID), ruleActionTimerId(uniuno::INVALID_TIMER_ID),
        holdTimerId(uniuno::INVALID_TIMER_ID), doubleClickTimerId(uniuno::INVALID_TIMER_ID) {}
  ~PinEntry() {}
};

#endif // PIN_ENTRY_H
