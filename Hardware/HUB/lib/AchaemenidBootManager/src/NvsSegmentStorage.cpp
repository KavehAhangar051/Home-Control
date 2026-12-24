#include "NvsSegmentStorage.h"
#include "NvsStorageHelper.h"
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaPinAsm.h>
#include <PinManager.h>
#include <Arduino.h>
#include <Utilities/modern_format.h>
#include <cstdio>
#include <cstring>
#include <memory>
#include <new>

namespace uniuno {
namespace {
constexpr uint8_t STORAGE_VERSION_V2 = 2;
constexpr uint8_t STORAGE_VERSION_V3 = 3;
constexpr uint8_t STORAGE_VERSION_V4 = 4;
constexpr uint8_t STORAGE_VERSION_V5 = 5;
constexpr uint8_t STORAGE_VERSION_V6 = 6;
constexpr uint8_t STORAGE_VERSION_V7 = 7;
constexpr uint8_t STORAGE_VERSION_V8 = 8;
constexpr uint8_t STORAGE_VERSION_V9 = 9;
constexpr uint8_t STORAGE_VERSION_V10 = 10;
constexpr uint8_t STORAGE_VERSION = 11;
constexpr char NVS_NAMESPACE[] = "AchaemenidSeg";

#pragma pack(push, 1)
struct StoredRuleActionV2 {
  int32_t requiredHoldTime;
  int8_t targetPin;
  uint8_t actionState;
  uint8_t actionType;
  int32_t delay;
};
struct StoredSegmentV2 {
  char id[32];
  char type[16];
  int16_t pin;
  uint16_t autoOffDelay;
  uint8_t highActionCount;
  uint8_t lowActionCount;
  uint8_t ruleActive;
  StoredRuleActionV2 highActions[4];
  StoredRuleActionV2 lowActions[4];
};
struct StoredRuleAction {
  int32_t requiredHoldTime;
  int8_t targetPin;
  uint8_t actionState;
  uint8_t actionType;
  int32_t delay;
  int16_t targetValue; // SET/POWER: -1 or 0..4095; STEP: signed delta
};
struct StoredSegmentV3 {
  char id[32];
  char type[16];
  int16_t pin;
  uint16_t autoOffDelay;
  uint8_t pwmResolution;
  uint16_t pwmFrequency;
  uint8_t highActionCount;
  uint8_t lowActionCount;
  uint8_t ruleActive;
  StoredRuleAction highActions[4];
  StoredRuleAction lowActions[4];
};
struct StoredSegmentV4 {
  char id[32];
  char type[16];
  int16_t pin;
  uint16_t autoOffDelay;
  uint8_t pwmResolution;
  uint16_t pwmFrequency;
  uint8_t adcResolution;
  uint16_t adcSampleIntervalMs;
  uint16_t adcDeltaThreshold;
  uint16_t adcHighThreshold;
  uint16_t adcLowThreshold;
  uint8_t highActionCount;
  uint8_t lowActionCount;
  uint8_t ruleActive;
  StoredRuleAction highActions[4];
  StoredRuleAction lowActions[4];
};
struct StoredAnalogRangeRule {
  uint16_t minValue;
  uint16_t maxValue;
  uint16_t hysteresis;
  int16_t targetValue;
  int8_t targetPin;
  uint8_t delay;
  uint8_t flags; // bit0=actionState, bits1..2=actionType, bit3=triggerMode, bit4=enabled
  uint8_t reserved;
};
struct StoredAnalogRangeHeaderV8 {
  uint16_t minValue;
  uint16_t maxValue;
  uint16_t hysteresis;
  uint8_t flags; // bit0=enabled
  uint8_t enterActionCount;
  uint8_t exitActionCount;
  uint8_t conditionMeta;
};
struct StoredAnalogRangeActionV8 {
  int8_t targetPin;
  uint8_t flags; // bit0=state, bits1..2=timing, bits3..4=analog mode, bit5=step unit, bit6=power toggle
  uint8_t delay;
  int16_t targetValue;
};
struct StoredSegmentV5 {
  char id[32];
  char type[16];
  int16_t pin;
  uint16_t autoOffDelay;
  uint8_t pwmResolution;
  uint16_t pwmFrequency;
  uint8_t adcResolution;
  uint16_t adcSampleIntervalMs;
  uint16_t adcDeltaThreshold;
  uint16_t adcHighThreshold;
  uint16_t adcLowThreshold;
  uint8_t highActionCount;
  uint8_t lowActionCount;
  uint8_t ruleActive;
  StoredRuleAction highActions[4];
  StoredRuleAction lowActions[4];
  uint8_t analogRangeCount;
  StoredAnalogRangeRule analogRanges[MAX_ANALOG_RANGE_RULES];
};
/**
 * @brief Compact variable-length V6 header (70 bytes).
 * Followed immediately by only the active rule payloads:
 *   highActionCount * StoredRuleAction (13B)
 * + lowActionCount  * StoredRuleAction (13B)
 * + analogRangeCount * StoredAnalogRangeRule (12B)
 * This shrinks no-rule segments from 244B to 70B so 48 segments x 2 banks fit comfortably in min_spiffs NVS.
 */
struct StoredSegmentHeaderV6 {
  char id[32];
  char type[16];
  int16_t pin;
  uint16_t autoOffDelay;
  uint8_t pwmResolution;
  uint16_t pwmFrequency;
  uint8_t adcResolution;
  uint16_t adcSampleIntervalMs;
  uint16_t adcDeltaThreshold;
  uint16_t adcHighThreshold;
  uint16_t adcLowThreshold;
  uint8_t flags;     // bit0=isVirtual, bit1=ruleActive, bit2=isModuleChannel
  uint8_t nodeId;    // 0=local, 1..16=aux node, or 1..8=hw module
  uint8_t remotePin; // REMOTE_PIN_UNSET for local, 0..39 for remote, 0..31 for hw module channel
  uint8_t highActionCount;
  uint8_t lowActionCount;
  uint8_t analogRangeCount;
};
#pragma pack(pop)

#pragma pack(push, 1)
struct StoredRuleCondition {
  uint16_t value;
  uint16_t maxValue;
  int8_t sourcePin;
  uint8_t op;
};
struct StoredRuleEffectV9 {
  uint16_t intervalMs;
  uint8_t repeatCount;
  uint8_t minPercent;
  uint8_t maxPercent;
  uint8_t flags;
};
struct StoredAnalogRangeProportionalV10 {
  int8_t targetPin;
  uint8_t flags; // bit0=unit (0=percent, 1=raw)
  uint16_t outMin;
  uint16_t outMax;
};
struct StoredRulePeriodicV11 {
  uint16_t intervalSec;
  uint16_t durationSec;
};
#pragma pack(pop)

constexpr size_t MAX_V6_BLOB_SIZE = sizeof(StoredSegmentHeaderV6) + (4U * sizeof(StoredRuleAction)) +
                                    (4U * sizeof(StoredRuleAction)) +
                                    (MAX_ANALOG_RANGE_RULES * sizeof(StoredAnalogRangeRule));

constexpr size_t MAX_V7_BLOB_SIZE =
    sizeof(StoredSegmentHeaderV6) +
    (2U * MAX_RULE_ACTIONS_PER_SIDE *
     (sizeof(StoredRuleAction) + 1U + (MAX_RULE_CONDITIONS_PER_ACTION * sizeof(StoredRuleCondition)))) +
    (MAX_ANALOG_RANGE_RULES *
     (sizeof(StoredAnalogRangeRule) + (MAX_RULE_CONDITIONS_PER_ACTION * sizeof(StoredRuleCondition))));

constexpr size_t MAX_V8_BLOB_SIZE =
    sizeof(StoredSegmentHeaderV6) +
    (2U * MAX_RULE_ACTIONS_PER_SIDE *
     (sizeof(StoredRuleAction) + 1U + (MAX_RULE_CONDITIONS_PER_ACTION * sizeof(StoredRuleCondition)))) +
    (MAX_ANALOG_RANGE_RULES *
     (sizeof(StoredAnalogRangeHeaderV8) + (MAX_RULE_CONDITIONS_PER_ACTION * sizeof(StoredRuleCondition)) +
      (2U * MAX_ANALOG_RANGE_ACTIONS_PER_EDGE * sizeof(StoredAnalogRangeActionV8))));

constexpr size_t MAX_V9_BLOB_SIZE =
    MAX_V8_BLOB_SIZE +
    ((2U * MAX_RULE_ACTIONS_PER_SIDE + (2U * MAX_ANALOG_RANGE_RULES * MAX_ANALOG_RANGE_ACTIONS_PER_EDGE)) *
     sizeof(StoredRuleEffectV9));

constexpr size_t MAX_V10_BLOB_SIZE =
    MAX_V9_BLOB_SIZE +
    (MAX_ANALOG_RANGE_RULES * (1U + MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS * sizeof(StoredAnalogRangeProportionalV10)));

constexpr size_t MAX_V11_BLOB_SIZE =
    MAX_V10_BLOB_SIZE +
    ((2U * MAX_RULE_ACTIONS_PER_SIDE + (2U * MAX_ANALOG_RANGE_RULES * MAX_ANALOG_RANGE_ACTIONS_PER_EDGE)) *
     sizeof(StoredRulePeriodicV11));

static_assert(sizeof(StoredRuleActionV2) == 11, "Unexpected stored RuleActionV2 layout");
static_assert(sizeof(StoredRuleAction) == 13, "Unexpected stored RuleAction layout");
static_assert(sizeof(StoredAnalogRangeRule) == 12, "Unexpected stored AnalogRangeRule layout");
static_assert(sizeof(StoredAnalogRangeHeaderV8) == 10, "Unexpected stored AnalogRangeHeaderV8 layout");
static_assert(sizeof(StoredAnalogRangeActionV8) == 5, "Unexpected stored AnalogRangeActionV8 layout");
static_assert(sizeof(StoredRuleCondition) == 6, "Unexpected stored RuleCondition layout");
static_assert(sizeof(StoredRuleEffectV9) == 6, "Unexpected stored StoredRuleEffectV9 layout");
static_assert(sizeof(StoredAnalogRangeProportionalV10) == 6,
              "Unexpected stored StoredAnalogRangeProportionalV10 layout");
static_assert(sizeof(StoredRulePeriodicV11) == 4, "Unexpected stored StoredRulePeriodicV11 layout");
static_assert(sizeof(StoredSegmentHeaderV6) == 70, "Unexpected stored StoredSegmentHeaderV6 layout");

void copyActionToStorage(const RuleAction& source, StoredRuleAction& target) {
  target.requiredHoldTime = source.requiredHoldTime;
  target.targetPin = static_cast<int8_t>(source.targetPin);
  target.actionState = source.actionState ? 1 : 0;
  target.actionType = static_cast<uint8_t>(
      (static_cast<uint8_t>(source.actionType) & 0x03U) | ((static_cast<uint8_t>(source.analogMode) & 0x03U) << 2) |
      ((static_cast<uint8_t>(source.stepUnit) & 0x01U) << 4) | (source.powerToggle ? 0x20U : 0x00U));
  target.delay = source.delay;
  target.targetValue = source.targetValue;
}

bool copyActionFromStorageV2(const StoredRuleActionV2& source, RuleAction& target) {
  if (!isValidManagedPin(source.targetPin) || source.actionState > 1 || source.actionType > ACTION_FOR_DURATION ||
      source.delay < 0 || source.delay > 60)
    return false;
  if (source.requiredHoldTime != 0 && source.requiredHoldTime != 3 && source.requiredHoldTime != 5 &&
      source.requiredHoldTime != 10)
    return false;

  target.requiredHoldTime = source.requiredHoldTime;
  target.targetPin = source.targetPin;
  target.actionState = source.actionState != 0;
  target.actionType = static_cast<RuleActionType>(source.actionType);
  target.delay = source.delay;
  target.targetValue = RULE_ANALOG_VALUE_UNSET;
  target.analogMode = RULE_ANALOG_MODE_SET;
  target.stepUnit = RULE_ANALOG_STEP_PERCENT;
  target.powerToggle = false;
  return true;
}

bool copyActionFromStorage(const StoredRuleAction& source, RuleAction& target) {
  const uint8_t packed = source.actionType;
  const uint8_t actionType = packed & 0x03U;
  const uint8_t analogMode = static_cast<uint8_t>((packed >> 2) & 0x03U);
  const uint8_t stepUnit = static_cast<uint8_t>((packed >> 4) & 0x01U);
  const bool powerToggle = (packed & 0x20U) != 0U;
  const bool powerToggleAllowed = (analogMode == RULE_ANALOG_MODE_POWER) || (actionType == ACTION_PERIODIC);
  if (!isValidManagedPin(source.targetPin) || source.actionState > 1 || (packed & 0xC0U) != 0U ||
      actionType > ACTION_PERIODIC || analogMode > RULE_ANALOG_MODE_EFFECT || (powerToggle && !powerToggleAllowed) ||
      source.delay < 0 || source.delay > 60)
    return false;
  if (!isValidDigitalHoldTime(source.requiredHoldTime)) return false;
  const bool validTargetValue =
      analogMode == RULE_ANALOG_MODE_STEP
          ? (source.targetValue != 0 && source.targetValue >= -MAX_ANALOG_OUTPUT_VALUE &&
             source.targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
             (stepUnit != RULE_ANALOG_STEP_PERCENT || (source.targetValue >= -100 && source.targetValue <= 100)))
          : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                 ? source.targetValue == RULE_ANALOG_VALUE_UNSET
                 : (source.targetValue == RULE_ANALOG_VALUE_UNSET ||
                    (source.targetValue >= 0 && source.targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
  if (!validTargetValue) return false;

  target.reset();
  target.requiredHoldTime = static_cast<int16_t>(source.requiredHoldTime);
  target.targetPin = source.targetPin;
  target.actionState = source.actionState != 0;
  target.actionType = static_cast<RuleActionType>(actionType);
  target.analogMode = static_cast<RuleAnalogMode>(analogMode);
  target.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
  target.powerToggle = powerToggle;
  target.delay = source.delay;
  target.targetValue = source.targetValue;
  if (target.analogMode == RULE_ANALOG_MODE_SET && target.targetValue >= 0) {
    target.actionState = target.targetValue > 0;
  }
  return true;
}

bool copyRangeFromStorage(const StoredAnalogRangeRule& source, uint16_t maxAdcVal, AnalogRangeRule& target) {
  const uint8_t actionType = static_cast<uint8_t>((source.flags >> 1) & 0x03U);
  const uint8_t triggerMode = static_cast<uint8_t>((source.flags >> 3) & 0x01U);
  if (!isValidManagedPin(source.targetPin) || actionType > ACTION_FOR_DURATION || source.delay > 60 ||
      source.minValue > maxAdcVal || source.maxValue > maxAdcVal || source.minValue > source.maxValue ||
      source.hysteresis > static_cast<uint16_t>(maxAdcVal / 2U)) {
    return false;
  }
  if (source.targetValue != RULE_ANALOG_VALUE_UNSET &&
      (source.targetValue < 0 || source.targetValue > MAX_ANALOG_OUTPUT_VALUE)) {
    return false;
  }

  target.reset();
  target.minValue = source.minValue;
  target.maxValue = source.maxValue;
  target.hysteresis = source.hysteresis;
  target.enabled = (source.flags & 0x10U) != 0U;
  AnalogRangeAction& action = triggerMode == RANGE_ON_EXIT ? target.onExitActions[0] : target.onEnterActions[0];
  action.targetPin = source.targetPin;
  action.targetValue = source.targetValue;
  action.delay = source.delay;
  action.actionType = static_cast<RuleActionType>(actionType);
  action.actionState = (source.flags & 0x01U) != 0U;
  if (triggerMode == RANGE_ON_EXIT) {
    target.exitActionCount = 1;
  } else {
    target.enterActionCount = 1;
  }
  return true;
}

bool copyRangeActionToStorage(const AnalogRangeAction& source, StoredAnalogRangeActionV8& target) {
  const bool validTargetValue =
      source.analogMode == RULE_ANALOG_MODE_STEP
          ? (source.targetValue != 0 && source.targetValue >= -MAX_ANALOG_OUTPUT_VALUE &&
             source.targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
             (source.stepUnit != RULE_ANALOG_STEP_PERCENT || (source.targetValue >= -100 && source.targetValue <= 100)))
          : ((source.analogMode == RULE_ANALOG_MODE_POWER || source.analogMode == RULE_ANALOG_MODE_EFFECT)
                 ? source.targetValue == RULE_ANALOG_VALUE_UNSET
                 : (source.targetValue == RULE_ANALOG_VALUE_UNSET ||
                    (source.targetValue >= 0 && source.targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
  const bool powerToggleAllowed =
      (source.analogMode == RULE_ANALOG_MODE_POWER) || (source.actionType == ACTION_PERIODIC);
  const bool validPeriodic = source.actionType != ACTION_PERIODIC ||
                             isValidRulePeriodicTiming(source.periodicIntervalSec, source.periodicDurationSec);
  if (!isValidManagedPin(source.targetPin) || source.actionType > ACTION_PERIODIC ||
      source.analogMode > RULE_ANALOG_MODE_EFFECT || source.stepUnit > RULE_ANALOG_STEP_RAW || source.delay > 60 ||
      (source.powerToggle && !powerToggleAllowed) || !validTargetValue || !validPeriodic) {
    return false;
  }
  target.targetPin = source.targetPin;
  target.flags = static_cast<uint8_t>(
      (source.actionState ? 0x01U : 0x00U) | ((static_cast<uint8_t>(source.actionType) & 0x03U) << 1) |
      ((static_cast<uint8_t>(source.analogMode) & 0x03U) << 3) |
      ((static_cast<uint8_t>(source.stepUnit) & 0x01U) << 5) | (source.powerToggle ? 0x40U : 0x00U));
  target.delay = source.delay;
  target.targetValue = source.targetValue;
  return true;
}

bool copyRangeActionFromStorage(const StoredAnalogRangeActionV8& source, AnalogRangeAction& target) {
  const uint8_t actionType = static_cast<uint8_t>((source.flags >> 1) & 0x03U);
  const uint8_t analogMode = static_cast<uint8_t>((source.flags >> 3) & 0x03U);
  const uint8_t stepUnit = static_cast<uint8_t>((source.flags >> 5) & 0x01U);
  const bool powerToggle = (source.flags & 0x40U) != 0U;
  const bool validTargetValue =
      analogMode == RULE_ANALOG_MODE_STEP
          ? (source.targetValue != 0 && source.targetValue >= -MAX_ANALOG_OUTPUT_VALUE &&
             source.targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
             (stepUnit != RULE_ANALOG_STEP_PERCENT || (source.targetValue >= -100 && source.targetValue <= 100)))
          : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                 ? source.targetValue == RULE_ANALOG_VALUE_UNSET
                 : (source.targetValue == RULE_ANALOG_VALUE_UNSET ||
                    (source.targetValue >= 0 && source.targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
  const bool powerToggleAllowed = (analogMode == RULE_ANALOG_MODE_POWER) || (actionType == ACTION_PERIODIC);
  if (!isValidManagedPin(source.targetPin) || (source.flags & 0x80U) != 0U || analogMode > RULE_ANALOG_MODE_EFFECT ||
      actionType > ACTION_PERIODIC || (powerToggle && !powerToggleAllowed) || source.delay > 60 || !validTargetValue) {
    return false;
  }
  target.reset();
  target.targetPin = source.targetPin;
  target.actionType = static_cast<RuleActionType>(actionType);
  target.analogMode = static_cast<RuleAnalogMode>(analogMode);
  target.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
  target.powerToggle = powerToggle;
  target.delay = source.delay;
  target.targetValue = source.targetValue;
  target.actionState = (analogMode == RULE_ANALOG_MODE_SET && source.targetValue >= 0) ? source.targetValue > 0
                                                                                       : (source.flags & 0x01U) != 0U;
  return true;
}

size_t writeEffectToBlob(const RuleEffectConfig& effect, uint8_t* dst, size_t offset) {
  StoredRuleEffectV9 se{};
  se.intervalMs = effect.intervalMs;
  se.repeatCount = effect.repeatCount;
  se.minPercent = effect.minPercent;
  se.maxPercent = effect.maxPercent;
  se.flags = effect.flags;
  memcpy(dst + offset, &se, sizeof(se));
  return offset + sizeof(se);
}

bool readEffectFromBlob(const uint8_t* src, size_t blobLen, size_t& offset, RuleEffectConfig& outEffect) {
  if (offset + sizeof(StoredRuleEffectV9) > blobLen) return false;
  StoredRuleEffectV9 se{};
  memcpy(&se, src + offset, sizeof(se));
  offset += sizeof(se);
  outEffect.intervalMs = se.intervalMs;
  outEffect.repeatCount = se.repeatCount;
  outEffect.minPercent = se.minPercent;
  outEffect.maxPercent = se.maxPercent;
  outEffect.flags = se.flags;
  return outEffect.isValid();
}

size_t writePeriodicToBlob(uint16_t intervalSec, uint16_t durationSec, uint8_t* dst, size_t offset) {
  StoredRulePeriodicV11 sp{};
  sp.intervalSec = intervalSec;
  sp.durationSec = durationSec;
  memcpy(dst + offset, &sp, sizeof(sp));
  return offset + sizeof(sp);
}

bool readPeriodicFromBlob(const uint8_t* src, size_t blobLen, size_t& offset, uint16_t& outIntervalSec,
                          uint16_t& outDurationSec) {
  if (offset + sizeof(StoredRulePeriodicV11) > blobLen) return false;
  StoredRulePeriodicV11 sp{};
  memcpy(&sp, src + offset, sizeof(sp));
  offset += sizeof(sp);
  outIntervalSec = sp.intervalSec;
  outDurationSec = sp.durationSec;
  return isValidRulePeriodicTiming(outIntervalSec, outDurationSec);
}

uint8_t encodeConditionMeta(uint8_t count, uint8_t logic) {
  const uint8_t safeCount = count <= MAX_RULE_CONDITIONS_PER_ACTION ? count : MAX_RULE_CONDITIONS_PER_ACTION;
  const uint8_t safeLogic = (logic == COND_LOGIC_OR) ? 1U : 0U;
  return static_cast<uint8_t>((safeCount & 0x0FU) | (safeLogic << 4));
}

size_t writeConditionsToBlob(const RuleCondition* conditions, uint8_t count, uint8_t* dst, size_t offset) {
  const uint8_t safeCount = count <= MAX_RULE_CONDITIONS_PER_ACTION ? count : MAX_RULE_CONDITIONS_PER_ACTION;
  for (uint8_t i = 0; i < safeCount; ++i) {
    StoredRuleCondition sc{};
    sc.value = conditions[i].value;
    sc.maxValue = conditions[i].maxValue;
    sc.sourcePin = conditions[i].sourcePin;
    sc.op = conditions[i].op;
    memcpy(dst + offset, &sc, sizeof(sc));
    offset += sizeof(sc);
  }
  return offset;
}

bool readConditionsFromBlob(const uint8_t* src, size_t blobLen, size_t& offset, uint8_t condMeta,
                            RuleCondition* outConds, uint8_t& outCount, uint8_t& outLogic) {
  const uint8_t count = static_cast<uint8_t>(condMeta & 0x0FU);
  const uint8_t logic = static_cast<uint8_t>((condMeta >> 4) & 0x01U);
  if (count > MAX_RULE_CONDITIONS_PER_ACTION) return false;
  if (offset + (static_cast<size_t>(count) * sizeof(StoredRuleCondition)) > blobLen) return false;
  outCount = count;
  outLogic = (logic == COND_LOGIC_OR) ? COND_LOGIC_OR : COND_LOGIC_AND;
  for (uint8_t i = 0; i < count; ++i) {
    StoredRuleCondition sc{};
    memcpy(&sc, src + offset, sizeof(sc));
    offset += sizeof(sc);
    RuleCondition cond;
    cond.value = sc.value;
    cond.maxValue = sc.maxValue;
    cond.sourcePin = sc.sourcePin;
    cond.op = sc.op;
    if (!isValidRuleCondition(cond)) return false;
    outConds[i] = cond;
  }
  return true;
}

union NvsBankRecordBuf {
  StoredSegmentV2 v2;
  StoredSegmentV3 v3;
  StoredSegmentV4 v4;
  StoredSegmentV5 v5;
  uint8_t v8Buf[MAX_V11_BLOB_SIZE];
};

struct SeenSegmentKey {
  int16_t pin;
  uint8_t nodeId;
  uint8_t remotePin;
  bool isVirtual : 1;
  bool isModuleChannel : 1;
  uint32_t idHash;
};

FORCE_INLINE uint32_t hashSegmentIdDjb2(const char* s) {
  return uniuno::xtensa_asm::asm_djb2_hash(s);
}

FORCE_INLINE bool testAndSetPinSeen(uint64_t (&seenPinMask)[2], int16_t pin) {
  const uint32_t upin = static_cast<uint32_t>(pin);
  if (UNLIKELY(upin >= 128U)) return true;
  const uint64_t bit = 1ULL << (upin & 63U);
  uint64_t& word = seenPinMask[upin >> 6];
  if ((word & bit) != 0ULL) return true;
  word |= bit;
  return false;
}

bool loadBank(Preferences& prefs, char bank, SegmentConfig& segment, NvsBankRecordBuf& recordBuf,
              ISegmentStorage::SegmentCallback onSegment, void* userData, int& outCount) {
  outCount = 0;

  const char* countKey = nvs_helper::getBankCountKey(bank);
  const char* versionKey = nvs_helper::getBankVersionKey(bank);

  const int count = prefs.getInt(countKey, -1);
  const uint8_t version = prefs.getUChar(versionKey, 0);
  if ((version != STORAGE_VERSION && version != STORAGE_VERSION_V10 && version != STORAGE_VERSION_V9 &&
       version != STORAGE_VERSION_V8 && version != STORAGE_VERSION_V7 && version != STORAGE_VERSION_V6 &&
       version != STORAGE_VERSION_V5 && version != STORAGE_VERSION_V4 && version != STORAGE_VERSION_V3 &&
       version != STORAGE_VERSION_V2) ||
      count < 0 || count > MAX_SEGMENTS) {
    return false;
  }

  SeenSegmentKey seen[MAX_SEGMENTS] = {};
  uint64_t seenPinMask[2] = {0ULL, 0ULL};

  char key[8];
  for (int i = 0; i < count; ++i) {
    nvs_helper::formatBankIndexKey(key, bank, i);

    if (version == STORAGE_VERSION_V2) {
      if (prefs.getBytesLength(key) != sizeof(StoredSegmentV2)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: invalid record size for %s\n", bank, key);
        return false;
      }

      StoredSegmentV2& record = recordBuf.v2;
      memset(&record, 0, sizeof(record));
      if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: failed reading %s\n", bank, key);
        return false;
      }

      const bool idTerminated = memchr(record.id, '\0', sizeof(record.id)) != nullptr;
      const bool typeTerminated = memchr(record.type, '\0', sizeof(record.type)) != nullptr;
      if (!idTerminated || !typeTerminated || record.id[0] == '\0' || record.type[0] == '\0' ||
          !isLocalGpioPin(record.pin) || record.highActionCount > 4 || record.lowActionCount > 4 ||
          record.ruleActive > 1) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: invalid segment record %s\n", bank, key);
        return false;
      }

      const uint32_t idHash = hashSegmentIdDjb2(record.id);
      for (int previous = 0; previous < outCount; ++previous) {
        if (seen[previous].pin == record.pin || seen[previous].idHash == idHash) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: duplicate ID or GPIO in %s\n", bank, key);
          return false;
        }
      }

      segment.reset();
      strlcpy(segment.id, record.id, sizeof(segment.id));
      strlcpy(segment.type, record.type, sizeof(segment.type));
      segment.pin = record.pin;
      segment.autoOffDelay = record.autoOffDelay;
      segment.valid = true;
      segment.rule.active = record.ruleActive != 0;

      for (int a = 0; a < record.highActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorageV2(record.highActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: invalid HIGH action in %s\n", bank, key);
          return false;
        }
        segment.rule.highActions[segment.rule.highActionCount++] = action;
      }
      for (int a = 0; a < record.lowActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorageV2(record.lowActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v2) rejected: invalid LOW action in %s\n", bank, key);
          return false;
        }
        segment.rule.lowActions[segment.rule.lowActionCount++] = action;
      }

      if (segment.rule.highActionCount == 0 && segment.rule.lowActionCount == 0) {
        segment.rule.active = false;
      }
      seen[outCount++] = {record.pin, AUX_NODE_ID_LOCAL, REMOTE_PIN_UNSET, false, false, idHash};
      if (onSegment != nullptr) {
        onSegment(segment, userData);
      }
      continue;
    }

    if (version == STORAGE_VERSION_V3) {
      if (prefs.getBytesLength(key) != sizeof(StoredSegmentV3)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: invalid record size for %s\n", bank, key);
        return false;
      }

      StoredSegmentV3& record = recordBuf.v3;
      memset(&record, 0, sizeof(record));
      if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: failed reading %s\n", bank, key);
        return false;
      }

      const bool idTerminated = memchr(record.id, '\0', sizeof(record.id)) != nullptr;
      const bool typeTerminated = memchr(record.type, '\0', sizeof(record.type)) != nullptr;
      if (!idTerminated || !typeTerminated || record.id[0] == '\0' || record.type[0] == '\0' ||
          !isLocalGpioPin(record.pin) || record.pwmResolution < MIN_PWM_RESOLUTION ||
          record.pwmResolution > MAX_PWM_RESOLUTION || record.pwmFrequency < MIN_PWM_FREQUENCY ||
          record.pwmFrequency > MAX_PWM_FREQUENCY || record.highActionCount > 4 || record.lowActionCount > 4 ||
          record.ruleActive > 1) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: invalid segment record %s\n", bank, key);
        return false;
      }

      const uint32_t idHash = hashSegmentIdDjb2(record.id);
      for (int previous = 0; previous < outCount; ++previous) {
        if (seen[previous].pin == record.pin || seen[previous].idHash == idHash) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: duplicate ID or GPIO in %s\n", bank, key);
          return false;
        }
      }

      segment.reset();
      strlcpy(segment.id, record.id, sizeof(segment.id));
      strlcpy(segment.type, record.type, sizeof(segment.type));
      segment.pin = record.pin;
      segment.autoOffDelay = record.autoOffDelay;
      segment.pwmResolution = record.pwmResolution;
      segment.pwmFrequency = record.pwmFrequency;
      segment.valid = true;
      segment.rule.active = record.ruleActive != 0;

      for (int a = 0; a < record.highActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.highActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: invalid HIGH action in %s\n", bank, key);
          return false;
        }
        segment.rule.highActions[segment.rule.highActionCount++] = action;
      }
      for (int a = 0; a < record.lowActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.lowActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v3) rejected: invalid LOW action in %s\n", bank, key);
          return false;
        }
        segment.rule.lowActions[segment.rule.lowActionCount++] = action;
      }

      if (segment.rule.highActionCount == 0 && segment.rule.lowActionCount == 0) {
        segment.rule.active = false;
      }
      seen[outCount++] = {record.pin, AUX_NODE_ID_LOCAL, REMOTE_PIN_UNSET, false, false, idHash};
      if (onSegment != nullptr) {
        onSegment(segment, userData);
      }
      continue;
    }

    if (version == STORAGE_VERSION_V4) {
      if (prefs.getBytesLength(key) != sizeof(StoredSegmentV4)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: invalid record size for %s\n", bank, key);
        return false;
      }

      StoredSegmentV4& record = recordBuf.v4;
      memset(&record, 0, sizeof(record));
      if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: failed reading %s\n", bank, key);
        return false;
      }

      const bool idTerminated = memchr(record.id, '\0', sizeof(record.id)) != nullptr;
      const bool typeTerminated = memchr(record.type, '\0', sizeof(record.type)) != nullptr;
      const uint16_t maxAdcVal =
          (record.adcResolution >= MIN_ADC_RESOLUTION && record.adcResolution <= MAX_ADC_RESOLUTION)
              ? static_cast<uint16_t>((1UL << record.adcResolution) - 1UL)
              : MAX_ANALOG_INPUT_VALUE;
      if (!idTerminated || !typeTerminated || record.id[0] == '\0' || record.type[0] == '\0' ||
          !isLocalGpioPin(record.pin) || record.pwmResolution < MIN_PWM_RESOLUTION ||
          record.pwmResolution > MAX_PWM_RESOLUTION || record.pwmFrequency < MIN_PWM_FREQUENCY ||
          record.pwmFrequency > MAX_PWM_FREQUENCY || record.adcResolution < MIN_ADC_RESOLUTION ||
          record.adcResolution > MAX_ADC_RESOLUTION || record.adcSampleIntervalMs < MIN_ADC_SAMPLE_INTERVAL_MS ||
          record.adcSampleIntervalMs > MAX_ADC_SAMPLE_INTERVAL_MS ||
          record.adcDeltaThreshold < MIN_ADC_DELTA_THRESHOLD || record.adcDeltaThreshold > maxAdcVal ||
          record.adcHighThreshold > maxAdcVal || record.adcLowThreshold > record.adcHighThreshold ||
          record.highActionCount > 4 || record.lowActionCount > 4 || record.ruleActive > 1) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: invalid segment record %s\n", bank, key);
        return false;
      }

      const uint32_t idHash = hashSegmentIdDjb2(record.id);
      for (int previous = 0; previous < outCount; ++previous) {
        if (seen[previous].pin == record.pin || seen[previous].idHash == idHash) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: duplicate ID or GPIO in %s\n", bank, key);
          return false;
        }
      }

      segment.reset();
      strlcpy(segment.id, record.id, sizeof(segment.id));
      strlcpy(segment.type, record.type, sizeof(segment.type));
      segment.pin = record.pin;
      segment.autoOffDelay = record.autoOffDelay;
      segment.pwmResolution = record.pwmResolution;
      segment.pwmFrequency = record.pwmFrequency;
      segment.adcResolution = record.adcResolution;
      segment.adcSampleIntervalMs = record.adcSampleIntervalMs;
      segment.adcDeltaThreshold = record.adcDeltaThreshold;
      segment.adcHighThreshold = record.adcHighThreshold;
      segment.adcLowThreshold = record.adcLowThreshold;
      segment.valid = true;
      segment.rule.active = record.ruleActive != 0;

      for (int a = 0; a < record.highActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.highActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: invalid HIGH action in %s\n", bank, key);
          return false;
        }
        segment.rule.highActions[segment.rule.highActionCount++] = action;
      }
      for (int a = 0; a < record.lowActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.lowActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v4) rejected: invalid LOW action in %s\n", bank, key);
          return false;
        }
        segment.rule.lowActions[segment.rule.lowActionCount++] = action;
      }

      if (segment.rule.highActionCount == 0 && segment.rule.lowActionCount == 0) {
        segment.rule.active = false;
      }
      seen[outCount++] = {record.pin, AUX_NODE_ID_LOCAL, REMOTE_PIN_UNSET, false, false, idHash};
      if (onSegment != nullptr) {
        onSegment(segment, userData);
      }
      continue;
    }

    if (version == STORAGE_VERSION_V5) {
      if (prefs.getBytesLength(key) != sizeof(StoredSegmentV5)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: invalid record size for %s\n", bank, key);
        return false;
      }

      StoredSegmentV5& record = recordBuf.v5;
      memset(&record, 0, sizeof(record));
      if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: failed reading %s\n", bank, key);
        return false;
      }

      const bool idTerminated = memchr(record.id, '\0', sizeof(record.id)) != nullptr;
      const bool typeTerminated = memchr(record.type, '\0', sizeof(record.type)) != nullptr;
      const uint16_t maxAdcVal =
          (record.adcResolution >= MIN_ADC_RESOLUTION && record.adcResolution <= MAX_ADC_RESOLUTION)
              ? static_cast<uint16_t>((1UL << record.adcResolution) - 1UL)
              : MAX_ANALOG_INPUT_VALUE;
      if (!idTerminated || !typeTerminated || record.id[0] == '\0' || record.type[0] == '\0' ||
          !isLocalGpioPin(record.pin) || record.pwmResolution < MIN_PWM_RESOLUTION ||
          record.pwmResolution > MAX_PWM_RESOLUTION || record.pwmFrequency < MIN_PWM_FREQUENCY ||
          record.pwmFrequency > MAX_PWM_FREQUENCY || record.adcResolution < MIN_ADC_RESOLUTION ||
          record.adcResolution > MAX_ADC_RESOLUTION || record.adcSampleIntervalMs < MIN_ADC_SAMPLE_INTERVAL_MS ||
          record.adcSampleIntervalMs > MAX_ADC_SAMPLE_INTERVAL_MS ||
          record.adcDeltaThreshold < MIN_ADC_DELTA_THRESHOLD || record.adcDeltaThreshold > maxAdcVal ||
          record.adcHighThreshold > maxAdcVal || record.adcLowThreshold > record.adcHighThreshold ||
          record.highActionCount > 4 || record.lowActionCount > 4 || record.analogRangeCount > MAX_ANALOG_RANGE_RULES ||
          record.ruleActive > 1) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: invalid segment record %s\n", bank, key);
        return false;
      }

      const uint32_t idHash = hashSegmentIdDjb2(record.id);
      for (int previous = 0; previous < outCount; ++previous) {
        if (seen[previous].pin == record.pin || seen[previous].idHash == idHash) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: duplicate ID or GPIO in %s\n", bank, key);
          return false;
        }
      }

      segment.reset();
      strlcpy(segment.id, record.id, sizeof(segment.id));
      strlcpy(segment.type, record.type, sizeof(segment.type));
      segment.pin = record.pin;
      segment.autoOffDelay = record.autoOffDelay;
      segment.pwmResolution = record.pwmResolution;
      segment.pwmFrequency = record.pwmFrequency;
      segment.adcResolution = record.adcResolution;
      segment.adcSampleIntervalMs = record.adcSampleIntervalMs;
      segment.adcDeltaThreshold = record.adcDeltaThreshold;
      segment.adcHighThreshold = record.adcHighThreshold;
      segment.adcLowThreshold = record.adcLowThreshold;
      segment.valid = true;
      segment.rule.active = record.ruleActive != 0;

      for (int a = 0; a < record.highActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.highActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: invalid HIGH action in %s\n", bank, key);
          return false;
        }
        segment.rule.highActions[segment.rule.highActionCount++] = action;
      }
      for (int a = 0; a < record.lowActionCount; ++a) {
        RuleAction action;
        if (!copyActionFromStorage(record.lowActions[a], action)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: invalid LOW action in %s\n", bank, key);
          return false;
        }
        segment.rule.lowActions[segment.rule.lowActionCount++] = action;
      }
      for (uint8_t r = 0; r < record.analogRangeCount; ++r) {
        AnalogRangeRule rr;
        if (!copyRangeFromStorage(record.analogRanges[r], maxAdcVal, rr)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v5) rejected: invalid analog range rule in %s\n", bank,
                                         key);
          return false;
        }
        segment.rule.analogRanges[segment.rule.analogRangeCount++] = rr;
      }

      if (segment.rule.highActionCount == 0 && segment.rule.lowActionCount == 0 && segment.rule.analogRangeCount == 0) {
        segment.rule.active = false;
      }
      seen[outCount++] = {record.pin, AUX_NODE_ID_LOCAL, REMOTE_PIN_UNSET, false, false, idHash};
      if (onSegment != nullptr) {
        onSegment(segment, userData);
      }
      continue;
    }

    // V6 / V7 / V8 / V9 / V10 / V11 compact variable-length record
    const bool isV6 = (version == STORAGE_VERSION_V6);
    const bool isV7 = (version == STORAGE_VERSION_V7);
    const bool isV8 = (version == STORAGE_VERSION_V8);
    const bool isV9 = (version == STORAGE_VERSION_V9);
    const bool isV10 = (version == STORAGE_VERSION_V10);
    const bool isV11 = (version == STORAGE_VERSION);
    const bool hasV9Effects = (isV9 || isV10 || isV11);
    const bool hasV10RangeExtras = (isV10 || isV11);
    const bool hasV11Periodic = isV11;
    const bool usesStructuredRange = (isV8 || isV9 || isV10 || isV11);
    const size_t maxBlob = isV6 ? MAX_V6_BLOB_SIZE
                                : (isV7 ? MAX_V7_BLOB_SIZE
                                        : (isV8 ? MAX_V8_BLOB_SIZE
                                                : (isV9 ? MAX_V9_BLOB_SIZE
                                                        : (isV10 ? MAX_V10_BLOB_SIZE : MAX_V11_BLOB_SIZE))));
    const size_t blobLen = prefs.getBytesLength(key);
    if (blobLen < sizeof(StoredSegmentHeaderV6) || blobLen > maxBlob) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid blob size %u for %s\n", bank,
                                     static_cast<unsigned int>(version), static_cast<unsigned int>(blobLen), key);
      return false;
    }

    if (prefs.getBytes(key, recordBuf.v8Buf, blobLen) != blobLen) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: failed reading %s\n", bank,
                                     static_cast<unsigned int>(version), key);
      return false;
    }

    StoredSegmentHeaderV6 hdr{};
    memcpy(&hdr, recordBuf.v8Buf, sizeof(hdr));

    const uint8_t maxActionsPerSide = isV6 ? 4U : MAX_RULE_ACTIONS_PER_SIDE;
    const size_t expectedV6Len = sizeof(StoredSegmentHeaderV6) +
                                 (static_cast<size_t>(hdr.highActionCount) * sizeof(StoredRuleAction)) +
                                 (static_cast<size_t>(hdr.lowActionCount) * sizeof(StoredRuleAction)) +
                                 (static_cast<size_t>(hdr.analogRangeCount) * sizeof(StoredAnalogRangeRule));

    const bool isVirtual = (hdr.flags & 0x01U) != 0U;
    const bool ruleActive = (hdr.flags & 0x02U) != 0U;
    const bool isModuleChannel = !isVirtual && ((hdr.flags & 0x04U) != 0U);
    const bool idTerminated = memchr(hdr.id, '\0', sizeof(hdr.id)) != nullptr;
    const bool typeTerminated = memchr(hdr.type, '\0', sizeof(hdr.type)) != nullptr;
    const uint16_t maxAdcVal = (hdr.adcResolution >= MIN_ADC_RESOLUTION && hdr.adcResolution <= MAX_ADC_RESOLUTION)
                                   ? static_cast<uint16_t>((1UL << hdr.adcResolution) - 1UL)
                                   : MAX_ANALOG_INPUT_VALUE;

    const bool pinValid = (isVirtual || isModuleChannel) ? isVirtualPin(hdr.pin) : isLocalGpioPin(hdr.pin);
    const bool bindingValid = isModuleChannel
                                  ? (isValidHwModuleId(hdr.nodeId) && isValidHwModuleChannel(hdr.remotePin))
                                  : (isVirtual ? (isValidAuxNodeId(hdr.nodeId) && isValidAuxRemotePin(hdr.remotePin))
                                               : (hdr.nodeId == AUX_NODE_ID_LOCAL));

    if ((isV6 && blobLen != expectedV6Len) || !idTerminated || !typeTerminated || hdr.id[0] == '\0' ||
        hdr.type[0] == '\0' || !pinValid || !bindingValid || hdr.pwmResolution < MIN_PWM_RESOLUTION ||
        hdr.pwmResolution > MAX_PWM_RESOLUTION || hdr.pwmFrequency < MIN_PWM_FREQUENCY ||
        hdr.pwmFrequency > MAX_PWM_FREQUENCY || hdr.adcResolution < MIN_ADC_RESOLUTION ||
        hdr.adcResolution > MAX_ADC_RESOLUTION || hdr.adcSampleIntervalMs < MIN_ADC_SAMPLE_INTERVAL_MS ||
        hdr.adcSampleIntervalMs > MAX_ADC_SAMPLE_INTERVAL_MS || hdr.adcDeltaThreshold < MIN_ADC_DELTA_THRESHOLD ||
        hdr.adcDeltaThreshold > maxAdcVal || hdr.adcHighThreshold > maxAdcVal ||
        hdr.adcLowThreshold > hdr.adcHighThreshold || hdr.highActionCount > maxActionsPerSide ||
        hdr.lowActionCount > maxActionsPerSide || hdr.analogRangeCount > MAX_ANALOG_RANGE_RULES) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid segment record %s\n", bank,
                                     static_cast<unsigned int>(version), key);
      return false;
    }

    if (UNLIKELY(testAndSetPinSeen(seenPinMask, hdr.pin))) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: duplicate ID or pin in %s\n", bank,
                                     static_cast<unsigned int>(version), key);
      return false;
    }

    const uint32_t idHash = hashSegmentIdDjb2(hdr.id);
    for (int previous = 0; previous < outCount; ++previous) {
      if (UNLIKELY(seen[previous].idHash == idHash)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: duplicate ID or pin in %s\n", bank,
                                       static_cast<unsigned int>(version), key);
        return false;
      }
      if (isVirtual && seen[previous].isVirtual && seen[previous].nodeId == hdr.nodeId &&
          seen[previous].remotePin == hdr.remotePin) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: duplicate remote binding in %s\n", bank,
                                       static_cast<unsigned int>(version), key);
        return false;
      }
      if (isModuleChannel && seen[previous].isModuleChannel && seen[previous].nodeId == hdr.nodeId &&
          seen[previous].remotePin == hdr.remotePin) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: duplicate module binding in %s\n", bank,
                                       static_cast<unsigned int>(version), key);
        return false;
      }
    }

    segment.reset();
    strlcpy(segment.id, hdr.id, sizeof(segment.id));
    strlcpy(segment.type, hdr.type, sizeof(segment.type));
    segment.pin = hdr.pin;
    segment.autoOffDelay = hdr.autoOffDelay;
    segment.pwmResolution = hdr.pwmResolution;
    segment.pwmFrequency = hdr.pwmFrequency;
    segment.adcResolution = hdr.adcResolution;
    segment.adcSampleIntervalMs = hdr.adcSampleIntervalMs;
    segment.adcDeltaThreshold = hdr.adcDeltaThreshold;
    segment.adcHighThreshold = hdr.adcHighThreshold;
    segment.adcLowThreshold = hdr.adcLowThreshold;
    segment.isVirtual = isVirtual;
    segment.isModuleChannel = isModuleChannel;
    segment.nodeId = (isVirtual || isModuleChannel) ? hdr.nodeId : AUX_NODE_ID_LOCAL;
    segment.remotePin = (isVirtual || isModuleChannel) ? hdr.remotePin : REMOTE_PIN_UNSET;
    segment.valid = true;
    segment.rule.active = ruleActive;

    size_t offset = sizeof(StoredSegmentHeaderV6);
    for (int a = 0; a < hdr.highActionCount; ++a) {
      if (offset + sizeof(StoredRuleAction) + (isV6 ? 0U : 1U) > blobLen) return false;
      StoredRuleAction rawAction{};
      memcpy(&rawAction, recordBuf.v8Buf + offset, sizeof(rawAction));
      offset += sizeof(rawAction);
      RuleAction action;
      if (!copyActionFromStorage(rawAction, action)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid HIGH action in %s\n", bank,
                                       static_cast<unsigned int>(version), key);
        return false;
      }
      if (!isV6) {
        const uint8_t condMeta = recordBuf.v8Buf[offset++];
        if (!readConditionsFromBlob(recordBuf.v8Buf, blobLen, offset, condMeta, action.conditions,
                                    action.conditionCount, action.conditionLogic)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid HIGH conditions in %s\n", bank,
                                         static_cast<unsigned int>(version), key);
          return false;
        }
        if (hasV9Effects && action.analogMode == RULE_ANALOG_MODE_EFFECT &&
            !readEffectFromBlob(recordBuf.v8Buf, blobLen, offset, action.effect)) {
          return false;
        }
        if (hasV11Periodic && action.actionType == ACTION_PERIODIC &&
            !readPeriodicFromBlob(recordBuf.v8Buf, blobLen, offset, action.periodicIntervalSec,
                                  action.periodicDurationSec)) {
          return false;
        }
      }
      segment.rule.highActions[segment.rule.highActionCount++] = action;
    }
    for (int a = 0; a < hdr.lowActionCount; ++a) {
      if (offset + sizeof(StoredRuleAction) + (isV6 ? 0U : 1U) > blobLen) return false;
      StoredRuleAction rawAction{};
      memcpy(&rawAction, recordBuf.v8Buf + offset, sizeof(rawAction));
      offset += sizeof(rawAction);
      RuleAction action;
      if (!copyActionFromStorage(rawAction, action)) {
        uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid LOW action in %s\n", bank,
                                       static_cast<unsigned int>(version), key);
        return false;
      }
      if (!isV6) {
        const uint8_t condMeta = recordBuf.v8Buf[offset++];
        if (!readConditionsFromBlob(recordBuf.v8Buf, blobLen, offset, condMeta, action.conditions,
                                    action.conditionCount, action.conditionLogic)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid LOW conditions in %s\n", bank,
                                         static_cast<unsigned int>(version), key);
          return false;
        }
        if (hasV9Effects && action.analogMode == RULE_ANALOG_MODE_EFFECT &&
            !readEffectFromBlob(recordBuf.v8Buf, blobLen, offset, action.effect)) {
          return false;
        }
        if (hasV11Periodic && action.actionType == ACTION_PERIODIC &&
            !readPeriodicFromBlob(recordBuf.v8Buf, blobLen, offset, action.periodicIntervalSec,
                                  action.periodicDurationSec)) {
          return false;
        }
      }
      segment.rule.lowActions[segment.rule.lowActionCount++] = action;
    }
    for (uint8_t r = 0; r < hdr.analogRangeCount; ++r) {
      AnalogRangeRule range;
      if (usesStructuredRange) {
        if (offset + sizeof(StoredAnalogRangeHeaderV8) > blobLen) {
          return false;
        }
        StoredAnalogRangeHeaderV8 rawHeader{};
        memcpy(&rawHeader, recordBuf.v8Buf + offset, sizeof(rawHeader));
        offset += sizeof(rawHeader);
        if ((rawHeader.flags & (hasV10RangeExtras ? 0xF8U : 0xFEU)) != 0U ||
            rawHeader.enterActionCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ||
            rawHeader.exitActionCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE || rawHeader.minValue > maxAdcVal ||
            rawHeader.maxValue > maxAdcVal || rawHeader.minValue > rawHeader.maxValue ||
            rawHeader.hysteresis > static_cast<uint16_t>(maxAdcVal / 2U) || (rawHeader.conditionMeta & 0xE0U) != 0U) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid range header in %s\n", bank,
                                         static_cast<unsigned int>(version), key);
          return false;
        }
        range.reset();
        range.minValue = rawHeader.minValue;
        range.maxValue = rawHeader.maxValue;
        range.hysteresis = rawHeader.hysteresis;
        range.enabled = (rawHeader.flags & 0x01U) != 0U;
        range.triggerOnBoot = hasV10RangeExtras && ((rawHeader.flags & 0x04U) != 0U);
        if (!readConditionsFromBlob(recordBuf.v8Buf, blobLen, offset, rawHeader.conditionMeta, range.conditions,
                                    range.conditionCount, range.conditionLogic)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v8) rejected: invalid range conditions in %s\n", bank,
                                         key);
          return false;
        }
        for (uint8_t a = 0; a < rawHeader.enterActionCount; ++a) {
          if (offset + sizeof(StoredAnalogRangeActionV8) > blobLen) {
            return false;
          }
          StoredAnalogRangeActionV8 rawAction{};
          memcpy(&rawAction, recordBuf.v8Buf + offset, sizeof(rawAction));
          offset += sizeof(rawAction);
          if (!copyRangeActionFromStorage(rawAction, range.onEnterActions[range.enterActionCount])) {
            uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v8) rejected: invalid range entry action in %s\n",
                                           bank, key);
            return false;
          }
          AnalogRangeAction& loaded = range.onEnterActions[range.enterActionCount];
          if (hasV9Effects && loaded.analogMode == RULE_ANALOG_MODE_EFFECT &&
              !readEffectFromBlob(recordBuf.v8Buf, blobLen, offset, loaded.effect)) {
            return false;
          }
          if (hasV11Periodic && loaded.actionType == ACTION_PERIODIC &&
              !readPeriodicFromBlob(recordBuf.v8Buf, blobLen, offset, loaded.periodicIntervalSec,
                                    loaded.periodicDurationSec)) {
            return false;
          }
          ++range.enterActionCount;
        }
        for (uint8_t a = 0; a < rawHeader.exitActionCount; ++a) {
          if (offset + sizeof(StoredAnalogRangeActionV8) > blobLen) {
            return false;
          }
          StoredAnalogRangeActionV8 rawAction{};
          memcpy(&rawAction, recordBuf.v8Buf + offset, sizeof(rawAction));
          offset += sizeof(rawAction);
          if (!copyRangeActionFromStorage(rawAction, range.onExitActions[range.exitActionCount])) {
            uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v8) rejected: invalid range exit action in %s\n",
                                           bank, key);
            return false;
          }
          AnalogRangeAction& loaded = range.onExitActions[range.exitActionCount];
          if (hasV9Effects && loaded.analogMode == RULE_ANALOG_MODE_EFFECT &&
              !readEffectFromBlob(recordBuf.v8Buf, blobLen, offset, loaded.effect)) {
            return false;
          }
          if (hasV11Periodic && loaded.actionType == ACTION_PERIODIC &&
              !readPeriodicFromBlob(recordBuf.v8Buf, blobLen, offset, loaded.periodicIntervalSec,
                                    loaded.periodicDurationSec)) {
            return false;
          }
          ++range.exitActionCount;
        }
        if (hasV10RangeExtras && (rawHeader.flags & 0x02U) != 0U) {
          if (offset >= blobLen) return false;
          const uint8_t propCount = recordBuf.v8Buf[offset++];
          if (propCount > MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS ||
              offset + (static_cast<size_t>(propCount) * sizeof(StoredAnalogRangeProportionalV10)) > blobLen) {
            return false;
          }
          for (uint8_t a = 0; a < propCount; ++a) {
            StoredAnalogRangeProportionalV10 rawProp{};
            memcpy(&rawProp, recordBuf.v8Buf + offset, sizeof(rawProp));
            offset += sizeof(rawProp);
            const uint8_t unitRaw = rawProp.flags & 0x01U;
            const uint16_t maxBound = unitRaw == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100U;
            if (!isValidManagedPin(rawProp.targetPin) || (rawProp.flags & 0xFEU) != 0U || rawProp.outMin > maxBound ||
                rawProp.outMax > maxBound) {
              return false;
            }
            AnalogRangeProportionalAction& prop = range.proportionalActions[range.proportionalActionCount++];
            prop.reset();
            prop.targetPin = rawProp.targetPin;
            prop.unit = static_cast<RuleAnalogStepUnit>(unitRaw);
            prop.outMin = rawProp.outMin;
            prop.outMax = rawProp.outMax;
          }
        }
      } else {
        if (offset + sizeof(StoredAnalogRangeRule) > blobLen) {
          return false;
        }
        StoredAnalogRangeRule rawRange{};
        memcpy(&rawRange, recordBuf.v8Buf + offset, sizeof(rawRange));
        offset += sizeof(rawRange);
        if (!copyRangeFromStorage(rawRange, maxAdcVal, range)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid analog range rule in %s\n", bank,
                                         static_cast<unsigned int>(version), key);
          return false;
        }
        if (!isV6 && !readConditionsFromBlob(recordBuf.v8Buf, blobLen, offset, rawRange.reserved, range.conditions,
                                             range.conditionCount, range.conditionLogic)) {
          uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: invalid range conditions in %s\n", bank,
                                         static_cast<unsigned int>(version), key);
          return false;
        }
      }
      segment.rule.analogRanges[segment.rule.analogRangeCount++] = range;
    }
    if (!isV6 && offset != blobLen) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Bank %c (v%u) rejected: trailing bytes in %s\n", bank,
                                     static_cast<unsigned int>(version), key);
      return false;
    }

    if (segment.rule.highActionCount == 0 && segment.rule.lowActionCount == 0 && segment.rule.analogRangeCount == 0) {
      segment.rule.active = false;
    }
    seen[outCount++] = {hdr.pin, segment.nodeId, segment.remotePin, isVirtual, isModuleChannel, idHash};
    if (onSegment != nullptr) {
      onSegment(segment, userData);
    }
  }

  return true;
}

bool loadLegacyConfig(Preferences& prefs, SegmentConfig& segment, ISegmentStorage::SegmentCallback onSegment,
                      void* userData, int& outCount) {
  outCount = 0;
  const int count = prefs.getInt("count", 0);
  if (count <= 0 || count > MAX_SEGMENTS) return false;

  SeenSegmentKey seen[MAX_SEGMENTS] = {};
  char key[16];
  for (int i = 0; i < count; ++i) {
    uniuno::fmt_util::format_bounded(key, sizeof(key), FMT_COMPILE("s{}id"), i);
    String id = prefs.getString(key, "");
    uniuno::fmt_util::format_bounded(key, sizeof(key), FMT_COMPILE("s{}tp"), i);
    String type = prefs.getString(key, "");
    uniuno::fmt_util::format_bounded(key, sizeof(key), FMT_COMPILE("s{}pn"), i);
    const int pin = prefs.getInt(key, -1);
    uniuno::fmt_util::format_bounded(key, sizeof(key), FMT_COMPILE("s{}ao"), i);
    const int autoOff = prefs.getInt(key, 0);

    if (id.length() == 0 || id.length() >= sizeof(segment.id) || type.length() == 0 ||
        type.length() >= sizeof(segment.type) || !isLocalGpioPin(pin) || outCount >= MAX_SEGMENTS) {
      uniuno::fmt_util::serialPrintf("[SegStorage] Invalid legacy segment at index %d\n", i);
      return false;
    }

    const uint32_t idHash = hashSegmentIdDjb2(id.c_str());
    for (int previous = 0; previous < outCount; ++previous) {
      if (seen[previous].pin == pin || seen[previous].idHash == idHash) return false;
    }

    segment.reset();
    strlcpy(segment.id, id.c_str(), sizeof(segment.id));
    strlcpy(segment.type, type.c_str(), sizeof(segment.type));
    segment.pin = pin;
    segment.autoOffDelay = autoOff < 0 ? 0 : autoOff;
    segment.valid = true;
    seen[outCount++] = {static_cast<int16_t>(pin), AUX_NODE_ID_LOCAL, REMOTE_PIN_UNSET, false, false, idHash};
    if (onSegment != nullptr) {
      onSegment(segment, userData);
    }
  }

  return true;
}
} // namespace

/**
 * Persist the complete segment registry using two banks. The active-bank
 * pointer changes only after all records and metadata in the inactive bank exist.
 *
 * Optimizations (zero persistent RAM):
 * - PinManager path iterates ONLY active slots via Xtensa `nsau` (`getActiveSlotMask()`),
 *   skipping up to ~100KB of empty-slot SegmentConfig resets per runtime save.
 * - ParseResult path serializes valid segments in-place without allocating/copying SegmentConfig.
 * - Zero `snprintf` key formatting, zero `String` heap allocations, branchless `asm_clamp_u16`.
 */
bool saveSegmentConfigSnapshot(const ParseResult* parsed, const PinManager* pinManager) {
  Preferences prefs;
  if (!prefs.begin(NVS_NAMESPACE, false)) {
    Serial.println("[SegStorage] Failed to open Segment Preferences for writing");
    return false;
  }

  const uint64_t activeSlotMask = (parsed == nullptr && pinManager != nullptr) ? pinManager->getActiveSlotMask() : 0ULL;
  const bool needSnapshotBuf = (parsed == nullptr && activeSlotMask != 0ULL);

  std::unique_ptr<uint8_t[]> blobPtr(new (std::nothrow) uint8_t[MAX_V11_BLOB_SIZE]);
  std::unique_ptr<SegmentConfig> segmentPtr(needSnapshotBuf ? new (std::nothrow) SegmentConfig() : nullptr);
  if (!blobPtr || (needSnapshotBuf && !segmentPtr)) {
    prefs.end();
    Serial.println("[SegStorage] Out of heap memory allocating NVS save buffers");
    return false;
  }
  uint8_t* blob = blobPtr.get();

  const char currentBank = nvs_helper::readActiveBankChar(prefs);
  const char targetBank = (currentBank == 'a') ? 'b' : 'a';
  const char* bankName = (targetBank == 'a') ? "a" : "b";
  char key[8];
  int savedCount = 0;
  bool writeOk = true;

  auto writeSingleSegment = [&](const SegmentConfig& segment, int slotIdx) -> bool {
    if (UNLIKELY(savedCount >= MAX_SEGMENTS)) {
      writeOk = false;
      return false;
    }

    const bool isVirtual = segment.isVirtual;
    const bool isModuleChannel = !isVirtual && segment.isModuleChannel;
    const bool pinValid = (isVirtual || isModuleChannel) ? isVirtualPin(segment.pin) : isLocalGpioPin(segment.pin);
    const bool bindingValid =
        isModuleChannel ? (isValidHwModuleId(segment.nodeId) && isValidHwModuleChannel(segment.remotePin))
                        : (!isVirtual || (isValidAuxNodeId(segment.nodeId) && isValidAuxRemotePin(segment.remotePin)));

    if (UNLIKELY(segment.id[0] == '\0' || !pinValid || !bindingValid ||
                 segment.rule.highActionCount > MAX_RULE_ACTIONS_PER_SIDE ||
                 segment.rule.lowActionCount > MAX_RULE_ACTIONS_PER_SIDE ||
                 segment.rule.analogRangeCount > MAX_ANALOG_RANGE_RULES)) {
      writeOk = false;
      uniuno::fmt_util::serialPrintf("[SegStorage] Refusing invalid segment at slot %d\n", slotIdx);
      return false;
    }

    StoredSegmentHeaderV6 hdr{};
    strlcpy(hdr.id, segment.id, sizeof(hdr.id));
    strlcpy(hdr.type, segment.type, sizeof(hdr.type));
    hdr.pin = static_cast<int16_t>(segment.pin);
    hdr.autoOffDelay = static_cast<uint16_t>(segment.autoOffDelay < 0 ? 0 : segment.autoOffDelay);

    hdr.pwmResolution = static_cast<uint8_t>(
        uniuno::xtensa_asm::asm_clamp_u16(segment.pwmResolution, MIN_PWM_RESOLUTION, MAX_PWM_RESOLUTION));
    hdr.pwmFrequency = uniuno::xtensa_asm::asm_clamp_u16(segment.pwmFrequency, MIN_PWM_FREQUENCY, MAX_PWM_FREQUENCY);

    const uint8_t adcRes = static_cast<uint8_t>(
        uniuno::xtensa_asm::asm_clamp_u16(segment.adcResolution, MIN_ADC_RESOLUTION, MAX_ADC_RESOLUTION));
    const uint16_t maxAdcVal = static_cast<uint16_t>((1UL << adcRes) - 1UL);
    const uint16_t adcAth = uniuno::xtensa_asm::asm_clamp_u16(segment.adcHighThreshold, 0U, maxAdcVal);

    hdr.adcResolution = adcRes;
    hdr.adcSampleIntervalMs = uniuno::xtensa_asm::asm_clamp_u16(
        segment.adcSampleIntervalMs, MIN_ADC_SAMPLE_INTERVAL_MS, MAX_ADC_SAMPLE_INTERVAL_MS);
    hdr.adcDeltaThreshold =
        uniuno::xtensa_asm::asm_clamp_u16(segment.adcDeltaThreshold, MIN_ADC_DELTA_THRESHOLD, maxAdcVal);
    hdr.adcHighThreshold = adcAth;
    hdr.adcLowThreshold =
        (adcAth == 0U) ? 0U : uniuno::xtensa_asm::asm_clamp_u16(segment.adcLowThreshold, 0U, adcAth);

    hdr.flags = static_cast<uint8_t>((isVirtual ? 0x01U : 0x00U) | (segment.rule.active ? 0x02U : 0x00U) |
                                     (isModuleChannel ? 0x04U : 0x00U));
    hdr.nodeId = (isVirtual || isModuleChannel) ? segment.nodeId : AUX_NODE_ID_LOCAL;
    hdr.remotePin = (isVirtual || isModuleChannel) ? segment.remotePin : REMOTE_PIN_UNSET;
    hdr.highActionCount = static_cast<uint8_t>(segment.rule.highActionCount);
    hdr.lowActionCount = static_cast<uint8_t>(segment.rule.lowActionCount);
    hdr.analogRangeCount = segment.rule.analogRangeCount;

    size_t offset = 0;
    memcpy(blob + offset, &hdr, sizeof(hdr));
    offset += sizeof(hdr);

    for (int a = 0; a < hdr.highActionCount; ++a) {
      const RuleAction& srcAct = segment.rule.highActions[a];
      StoredRuleAction act{};
      copyActionToStorage(srcAct, act);
      memcpy(blob + offset, &act, sizeof(act));
      offset += sizeof(act);
      blob[offset++] = encodeConditionMeta(srcAct.conditionCount, srcAct.conditionLogic);
      offset = writeConditionsToBlob(srcAct.conditions, srcAct.conditionCount, blob, offset);
      if (srcAct.analogMode == RULE_ANALOG_MODE_EFFECT) {
        offset = writeEffectToBlob(srcAct.effect, blob, offset);
      }
      if (srcAct.actionType == ACTION_PERIODIC) {
        if (!isValidRulePeriodicTiming(srcAct.periodicIntervalSec, srcAct.periodicDurationSec)) {
          writeOk = false;
          return false;
        }
        offset = writePeriodicToBlob(srcAct.periodicIntervalSec, srcAct.periodicDurationSec, blob, offset);
      }
    }
    for (int a = 0; a < hdr.lowActionCount; ++a) {
      const RuleAction& srcAct = segment.rule.lowActions[a];
      StoredRuleAction act{};
      copyActionToStorage(srcAct, act);
      memcpy(blob + offset, &act, sizeof(act));
      offset += sizeof(act);
      blob[offset++] = encodeConditionMeta(srcAct.conditionCount, srcAct.conditionLogic);
      offset = writeConditionsToBlob(srcAct.conditions, srcAct.conditionCount, blob, offset);
      if (srcAct.analogMode == RULE_ANALOG_MODE_EFFECT) {
        offset = writeEffectToBlob(srcAct.effect, blob, offset);
      }
      if (srcAct.actionType == ACTION_PERIODIC) {
        if (!isValidRulePeriodicTiming(srcAct.periodicIntervalSec, srcAct.periodicDurationSec)) {
          writeOk = false;
          return false;
        }
        offset = writePeriodicToBlob(srcAct.periodicIntervalSec, srcAct.periodicDurationSec, blob, offset);
      }
    }
    for (uint8_t r = 0; r < hdr.analogRangeCount; ++r) {
      const AnalogRangeRule& sourceRange = segment.rule.analogRanges[r];
      if (sourceRange.enterActionCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ||
          sourceRange.exitActionCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ||
          sourceRange.proportionalActionCount > MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS ||
          sourceRange.conditionCount > MAX_RULE_CONDITIONS_PER_ACTION) {
        writeOk = false;
        return false;
      }
      uint16_t minValue = uniuno::xtensa_asm::asm_clamp_u16(sourceRange.minValue, 0U, maxAdcVal);
      uint16_t maxValue = uniuno::xtensa_asm::asm_clamp_u16(sourceRange.maxValue, 0U, maxAdcVal);
      if (minValue > maxValue) {
        const uint16_t tmp = minValue;
        minValue = maxValue;
        maxValue = tmp;
      }
      const uint16_t maxHysteresis = static_cast<uint16_t>(maxAdcVal >> 1);
      StoredAnalogRangeHeaderV8 rangeHeader{};
      rangeHeader.minValue = minValue;
      rangeHeader.maxValue = maxValue;
      rangeHeader.hysteresis = uniuno::xtensa_asm::asm_clamp_u16(sourceRange.hysteresis, 0U, maxHysteresis);
      rangeHeader.flags = static_cast<uint8_t>((sourceRange.enabled ? 0x01U : 0x00U) |
                                               (sourceRange.proportionalActionCount > 0 ? 0x02U : 0x00U) |
                                               (sourceRange.triggerOnBoot ? 0x04U : 0x00U));
      rangeHeader.enterActionCount = sourceRange.enterActionCount;
      rangeHeader.exitActionCount = sourceRange.exitActionCount;
      rangeHeader.conditionMeta = encodeConditionMeta(sourceRange.conditionCount, sourceRange.conditionLogic);
      memcpy(blob + offset, &rangeHeader, sizeof(rangeHeader));
      offset += sizeof(rangeHeader);
      offset = writeConditionsToBlob(sourceRange.conditions, sourceRange.conditionCount, blob, offset);

      for (uint8_t a = 0; a < sourceRange.enterActionCount; ++a) {
        const AnalogRangeAction& srcAct = sourceRange.onEnterActions[a];
        StoredAnalogRangeActionV8 action{};
        if (!copyRangeActionToStorage(srcAct, action)) {
          writeOk = false;
          return false;
        }
        memcpy(blob + offset, &action, sizeof(action));
        offset += sizeof(action);
        if (srcAct.analogMode == RULE_ANALOG_MODE_EFFECT) {
          offset = writeEffectToBlob(srcAct.effect, blob, offset);
        }
        if (srcAct.actionType == ACTION_PERIODIC) {
          offset = writePeriodicToBlob(srcAct.periodicIntervalSec, srcAct.periodicDurationSec, blob, offset);
        }
      }
      for (uint8_t a = 0; a < sourceRange.exitActionCount; ++a) {
        const AnalogRangeAction& srcAct = sourceRange.onExitActions[a];
        StoredAnalogRangeActionV8 action{};
        if (!copyRangeActionToStorage(srcAct, action)) {
          writeOk = false;
          return false;
        }
        memcpy(blob + offset, &action, sizeof(action));
        offset += sizeof(action);
        if (srcAct.analogMode == RULE_ANALOG_MODE_EFFECT) {
          offset = writeEffectToBlob(srcAct.effect, blob, offset);
        }
        if (srcAct.actionType == ACTION_PERIODIC) {
          offset = writePeriodicToBlob(srcAct.periodicIntervalSec, srcAct.periodicDurationSec, blob, offset);
        }
      }
      if (sourceRange.proportionalActionCount > 0) {
        blob[offset++] = sourceRange.proportionalActionCount;
        for (uint8_t a = 0; a < sourceRange.proportionalActionCount; ++a) {
          const AnalogRangeProportionalAction& srcProp = sourceRange.proportionalActions[a];
          const uint8_t unitRaw = (srcProp.unit == RULE_ANALOG_STEP_RAW) ? 1U : 0U;
          const uint16_t maxBound = unitRaw == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100U;
          if (!isValidManagedPin(srcProp.targetPin) || srcProp.outMin > maxBound || srcProp.outMax > maxBound) {
            writeOk = false;
            return false;
          }
          StoredAnalogRangeProportionalV10 rawProp{};
          rawProp.targetPin = srcProp.targetPin;
          rawProp.flags = unitRaw;
          rawProp.outMin = srcProp.outMin;
          rawProp.outMax = srcProp.outMax;
          memcpy(blob + offset, &rawProp, sizeof(rawProp));
          offset += sizeof(rawProp);
        }
      }
    }

    nvs_helper::formatBankIndexKey(key, targetBank, savedCount);
    if (prefs.putBytes(key, blob, offset) != offset) {
      writeOk = false;
      uniuno::fmt_util::serialPrintf("[SegStorage] Failed writing record %s\n", key);
      return false;
    }
    ++savedCount;
    return true;
  };

  if (parsed != nullptr) {
    for (int i = 0; i < MAX_SEGMENTS; ++i) {
      if (!parsed->segments[i].valid) continue;
      if (!writeSingleSegment(parsed->segments[i], i)) break;
    }
  } else if (pinManager != nullptr) {
    // O(active_pins) via Xtensa nsau bitmask — avoids resetting/scanning inactive slots!
    uint64_t mask = activeSlotMask;
    while (mask != 0ULL) {
      const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
      if (!pinManager->exportConfigSegmentAt(static_cast<int>(i), *segmentPtr)) continue;
      if (!writeSingleSegment(*segmentPtr, static_cast<int>(i))) break;
    }
  }

  if (writeOk) {
    const char* countKey = nvs_helper::getBankCountKey(targetBank);
    const char* versionKey = nvs_helper::getBankVersionKey(targetBank);
    const int previousBankCount = prefs.getInt(countKey, 0);
    const int cleanupLimit =
        (previousBankCount > savedCount && previousBankCount <= MAX_SEGMENTS) ? previousBankCount : savedCount;
    for (int i = savedCount; i < cleanupLimit; ++i) {
      nvs_helper::formatBankIndexKey(key, targetBank, i);
      prefs.remove(key);
    }

    writeOk = prefs.putInt(countKey, savedCount) == sizeof(int) &&
              prefs.putUChar(versionKey, STORAGE_VERSION) == sizeof(uint8_t);
  }

  if (writeOk) {
    // Commit point: a failed write leaves the previous active bank untouched.
    writeOk = prefs.putString("active", bankName) > 0;
  }

  prefs.end();
  if (writeOk) {
    uniuno::fmt_util::serialPrintf("[SegStorage] Saved %d segments (v8) to NVS bank %c\n", savedCount, targetBank);
  } else {
    Serial.println("[SegStorage] Save failed; previous active NVS bank was preserved");
  }
  return writeOk;
}

bool NvsSegmentStorage::saveSegmentConfig(const ParseResult& parsed) {
  return saveSegmentConfigSnapshot(&parsed, nullptr);
}

bool NvsSegmentStorage::saveSegmentConfig(const PinManager& pinManager) {
  return saveSegmentConfigSnapshot(nullptr, &pinManager);
}

/**
 * Load the active bank as an all-or-nothing snapshot. If it is damaged, try
 * the previous bank before considering the legacy flat-key format. A valid
 * zero-record bank is an intentional empty configuration, not a cache miss.
 */
bool NvsSegmentStorage::loadSegmentConfig(SegmentCallback onSegment, void* userData) {
  Preferences prefs;
  if (!prefs.begin(NVS_NAMESPACE, true)) {
    Serial.println("[SegStorage] No segment config in NVS");
    return false;
  }

  std::unique_ptr<SegmentConfig> scratch(new (std::nothrow) SegmentConfig());
  std::unique_ptr<NvsBankRecordBuf> recordBuf(new (std::nothrow) NvsBankRecordBuf());
  if (!scratch || !recordBuf) {
    prefs.end();
    Serial.println("[SegStorage] Out of heap memory allocating NVS load buffer");
    return false;
  }

  const char active = nvs_helper::readActiveBankChar(prefs);
  if (active == 'a' || active == 'b') {
    const char backup = (active == 'a') ? 'b' : 'a';
    int loadedCount = 0;

    // Pass 1 validates every record before emitting any segments downstream.
    if (loadBank(prefs, active, *scratch, *recordBuf, nullptr, nullptr, loadedCount)) {
      if (onSegment != nullptr && loadedCount > 0) {
        loadBank(prefs, active, *scratch, *recordBuf, onSegment, userData, loadedCount);
      }
      prefs.end();
      uniuno::fmt_util::serialPrintf("[SegStorage] Loaded %d segments with rules from active NVS bank %c\n",
                                     loadedCount, active);
      return true;
    }

    uniuno::fmt_util::serialPrintf("[SegStorage] Active bank %c is invalid; checking backup bank %c\n", active, backup);
    if (loadBank(prefs, backup, *scratch, *recordBuf, nullptr, nullptr, loadedCount)) {
      if (onSegment != nullptr && loadedCount > 0) {
        loadBank(prefs, backup, *scratch, *recordBuf, onSegment, userData, loadedCount);
      }
      prefs.end();
      uniuno::fmt_util::serialPrintf("[SegStorage] Recovered %d segments with rules from backup NVS bank %c\n",
                                     loadedCount, backup);
      return true;
    }

    prefs.end();
    Serial.println("[SegStorage] Both versioned NVS banks are invalid; refusing stale legacy fallback");
    return false;
  }

  int legacyCount = 0;
  bool legacyLoaded = loadLegacyConfig(prefs, *scratch, nullptr, nullptr, legacyCount);
  if (legacyLoaded && onSegment != nullptr && legacyCount > 0) {
    legacyLoaded = loadLegacyConfig(prefs, *scratch, onSegment, userData, legacyCount);
  }
  prefs.end();
  if (legacyLoaded) {
    uniuno::fmt_util::serialPrintf("[SegStorage] Loaded %d legacy segments; legacy format did not contain rules\n",
                                   legacyCount);
  }
  return legacyLoaded;
}

bool NvsSegmentStorage::loadSegmentConfig(ParseResult& out) {
  out.reset();
  auto collectSegment = [](const SegmentConfig& seg, void* userData) {
    auto* result = static_cast<ParseResult*>(userData);
    if (result != nullptr && result->count < MAX_SEGMENTS) {
      result->segments[result->count++] = seg;
    }
  };
  if (!loadSegmentConfig(collectSegment, &out)) {
    out.reset();
    return false;
  }
  out.success = true;
  out.segmentsProvided = true;
  return true;
}

} // namespace uniuno
