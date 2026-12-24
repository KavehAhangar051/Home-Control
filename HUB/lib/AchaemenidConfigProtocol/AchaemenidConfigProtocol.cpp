#include "AchaemenidConfigProtocol.h"
#include "NetworkConfigHelper.h"
#include <Utilities/modern_format.h>
#include <memory>
#include <new>
#include <string.h>
#include <stdlib.h>

namespace uniuno {

static void decodeValue(const char* input, char* output, size_t outputSize) {
  size_t out = 0;
  for (size_t i = 0; input[i] && out + 1 < outputSize; ++i) {
    if (input[i] == '%' && input[i + 1] && input[i + 2]) {
      char hex[3] = {input[i + 1], input[i + 2], '\0'};
      char* end = nullptr;
      long value = strtol(hex, &end, 16);
      if (end && *end == '\0') {
        output[out++] = static_cast<char>(value);
        i += 2;
        continue;
      }
    }
    output[out++] = input[i];
  }
  output[out] = '\0';
}

class KeyValueParser {
  const char* start;
  const char* end;

public:
  KeyValueParser(const char* s, const char* e) : start(s), end(e) {}

  // returns true if key exists, fills value buffer
  bool getValue(const char* key, char* outVal, size_t maxLen) {
    size_t keyLen = strlen(key);
    const char* p = start;
    while (p < end) {
      // Check if p starts with key followed by '='
      if (end - p > keyLen && strncmp(p, key, keyLen) == 0 && p[keyLen] == '=') {
        const char* valStart = p + keyLen + 1;
        const char* valEnd = valStart;
        while (valEnd < end && *valEnd != ' ' && *valEnd != '\r')
          valEnd++;

        size_t valLen = valEnd - valStart;
        if (valLen >= maxLen) valLen = maxLen - 1;
        strncpy(outVal, valStart, valLen);
        outVal[valLen] = '\0';
        return true;
      }
      // Move to next space
      while (p < end && *p != ' ' && *p != '\r')
        p++;
      while (p < end && (*p == ' ' || *p == '\r'))
        p++;
    }
    return false;
  }

  int getInt(const char* key, int defVal = 0) {
    char buf[16];
    if (getValue(key, buf, sizeof(buf))) {
      return atoi(buf);
    }
    return defVal;
  }
};

static HwModuleKind parseHwModuleKind(const char* rawKind) {
  if (rawKind == nullptr || rawKind[0] == '\0') return HW_MODULE_UNKNOWN;
  if (strcmp(rawKind, "595") == 0 || strcmp(rawKind, "74hc595") == 0 || strcmp(rawKind, "1") == 0) {
    return HW_MODULE_74HC595;
  }
  return HW_MODULE_UNKNOWN;
}

static uint8_t parseModulePinList(const char* rawPins, int8_t outPins[MAX_HW_MODULE_PINS]) {
  for (uint8_t i = 0; i < MAX_HW_MODULE_PINS; ++i) {
    outPins[i] = -1;
  }
  if (rawPins == nullptr || rawPins[0] == '\0') return 0;

  uint8_t count = 0;
  const char* cursor = rawPins;
  while (*cursor != '\0' && count < MAX_HW_MODULE_PINS) {
    char* nextEnd = nullptr;
    const long val = strtol(cursor, &nextEnd, 10);
    if (nextEnd == cursor) break;
    outPins[count++] = (val >= -1 && val <= LOCAL_GPIO_MAX) ? static_cast<int8_t>(val) : -1;
    cursor = nextEnd;
    if (*cursor == ',') {
      ++cursor;
    } else {
      break;
    }
  }
  return count;
}

static void parseTextEffectConfig(KeyValueParser& kvp, RuleEffectConfig& effect) {
  const int rawType = kvp.getInt("fx", LIGHT_EFFECT_BLINK);
  const int rawInterval = kvp.getInt("fxi", DEFAULT_EFFECT_INTERVAL_MS);
  const int rawRepeat = kvp.getInt("fxr", 0);
  const int rawMin = kvp.getInt("fxmn", 0);
  const int rawMax = kvp.getInt("fxmx", EFFECT_PEAK_CURRENT);
  const int rawEnd = kvp.getInt("fxe", LIGHT_EFFECT_END_RESTORE);
  const int clampedInterval = rawInterval < MIN_EFFECT_INTERVAL_MS
                                  ? MIN_EFFECT_INTERVAL_MS
                                  : (rawInterval > MAX_EFFECT_INTERVAL_MS ? MAX_EFFECT_INTERVAL_MS : rawInterval);
  const int clampedMin = rawMin < 0 ? 0 : (rawMin > 100 ? 100 : rawMin);
  const int clampedMax = (rawMax == EFFECT_PEAK_CURRENT)
                             ? EFFECT_PEAK_CURRENT
                             : (rawMax < clampedMin ? clampedMin : (rawMax > 100 ? 100 : rawMax));
  const LightingEffectType fxType = (rawType == LIGHT_EFFECT_FADE) ? LIGHT_EFFECT_FADE : LIGHT_EFFECT_BLINK;
  const LightingEffectEndBehavior fxEnd = (rawEnd >= 0 && rawEnd <= LIGHT_EFFECT_END_ON)
                                              ? static_cast<LightingEffectEndBehavior>(rawEnd)
                                              : LIGHT_EFFECT_END_RESTORE;
  effect.intervalMs = static_cast<uint16_t>(clampedInterval);
  effect.repeatCount = static_cast<uint8_t>(
      rawRepeat < 0 ? 0 : (rawRepeat > MAX_EFFECT_REPEAT_COUNT ? MAX_EFFECT_REPEAT_COUNT : rawRepeat));
  effect.minPercent = static_cast<uint8_t>(clampedMin);
  effect.maxPercent = static_cast<uint8_t>(clampedMax);
  effect.setFlags(fxType, fxEnd);
}

static void parseTextConditions(KeyValueParser& kvp, RuleCondition* outConds, uint8_t& outCount, uint8_t& outLogic) {
  outCount = 0;
  outLogic = COND_LOGIC_AND;
  char logicBuf[8] = {0};
  if (kvp.getValue("clog", logicBuf, sizeof(logicBuf)) && (strcmp(logicBuf, "or") == 0 || strcmp(logicBuf, "1") == 0)) {
    outLogic = COND_LOGIC_OR;
  }
  char cndBuf[128] = {0};
  if (!kvp.getValue("cnd", cndBuf, sizeof(cndBuf)) || cndBuf[0] == '\0') {
    return;
  }
  const char* cur = cndBuf;
  while (*cur && outCount < MAX_RULE_CONDITIONS_PER_ACTION) {
    const char* comma = strchr(cur, ',');
    const char* segEnd = comma ? comma : (cur + strlen(cur));
    char item[36] = {0};
    size_t itemLen = static_cast<size_t>(segEnd - cur);
    if (itemLen >= sizeof(item)) itemLen = sizeof(item) - 1;
    memcpy(item, cur, itemLen);
    item[itemLen] = '\0';
    int pin = -1;
    int op = 0;
    int val = 0;
    int maxVal = 0;
    if (sscanf(item, "%d:%d:%d:%d", &pin, &op, &val, &maxVal) >= 2) {
      RuleCondition rc;
      rc.sourcePin = static_cast<int8_t>(pin);
      rc.op = static_cast<uint8_t>(op < 0 ? 0 : op);
      rc.value = static_cast<uint16_t>(val < 0 ? 0 : (val > MAX_ANALOG_OUTPUT_VALUE ? MAX_ANALOG_OUTPUT_VALUE : val));
      rc.maxValue =
          static_cast<uint16_t>(maxVal < 0 ? 0 : (maxVal > MAX_ANALOG_OUTPUT_VALUE ? MAX_ANALOG_OUTPUT_VALUE : maxVal));
      if (isValidManagedPin(pin) && op >= 0 && op <= COND_OP_MAX && isValidRuleCondition(rc)) {
        outConds[outCount++] = rc;
      }
    }
    if (!comma) break;
    cur = comma + 1;
  }
}

bool AchaemenidConfigProtocol::parseStream(const char* payload, ConfigHeaderResult* outHeader,
                                           SegmentCallback onSegment, void* userData) {
  if (outHeader != nullptr) {
    outHeader->reset();
  }

  if (!payload || payload[0] == '\0') {
    Serial.println("[ACP] Empty payload received.");
    return false;
  }

  // بررسی هدر نسخه
  if (strncmp(payload, "ESP_CFG_V2", 10) != 0) {
    Serial.println("[ACP] Invalid protocol header.");
    return false;
  }

  std::unique_ptr<SegmentConfig> activeSegPtr;
  if (onSegment != nullptr) {
    activeSegPtr.reset(new (std::nothrow) SegmentConfig());
    if (!activeSegPtr) {
      Serial.println("[ACP] Out of heap memory allocating segment scratch buffer.");
      return false;
    }
  }

  const char* p = payload;
  int validSegmentCount = 0;
  bool hasActiveSeg = false;

  auto flushActiveSegment = [&]() {
    if (hasActiveSeg && activeSegPtr != nullptr) {
      if (activeSegPtr->valid && onSegment != nullptr) {
        onSegment(*activeSegPtr, userData);
      }
      activeSegPtr->reset();
    }
    hasActiveSeg = false;
  };

  while (*p) {
    const char* eol = strchr(p, '\n');
    if (!eol) eol = p + strlen(p);

    // Skip empty lines
    if (eol == p || (eol == p + 1 && *p == '\r')) {
      if (*eol == '\0') break;
      p = eol + 1;
      continue;
    }

    KeyValueParser kvp(p, eol);

    if (strncmp(p, "C ", 2) == 0) {
      char markerBuf[4] = {0};
      if (outHeader != nullptr && kvp.getValue("n", markerBuf, sizeof(markerBuf))) {
        outHeader->segmentsProvided = true;
      }
    } else if (strncmp(p, "E ", 2) == 0) {
      if (outHeader != nullptr) {
        char markerBuf[8] = {0};
        if (kvp.getValue("n", markerBuf, sizeof(markerBuf))) {
          outHeader->auxNodesProvided = true;
        }

        char macBuf[32] = {0};
        const int rawNodeId = kvp.getInt("id", 0);
        const bool hasMac = kvp.getValue("mac", macBuf, sizeof(macBuf));
        if (hasMac && isValidAuxNodeId(rawNodeId)) {
          outHeader->auxNodesProvided = true;
          uint8_t parsedMac[6] = {0};
          const int rawCap = kvp.getInt("cap", 4);
          const int rawChip = kvp.getInt("chip", 0);
          char nameEncBuf[96] = {0};
          char nameBuf[32] = {0};
          if (kvp.getValue("name", nameEncBuf, sizeof(nameEncBuf))) {
            decodeValue(nameEncBuf, nameBuf, sizeof(nameBuf));
          }

          if (parseMacAddress(macBuf, parsedMac) && rawCap >= 1 &&
              rawCap <= static_cast<int>(MAX_AUX_NODE_PIN_CAPACITY)) {
            int targetIdx = -1;
            for (int idx = 0; idx < outHeader->auxNodeCount; ++idx) {
              if (outHeader->auxNodes[idx].nodeId == static_cast<uint8_t>(rawNodeId) ||
                  macEquals(outHeader->auxNodes[idx].mac, parsedMac)) {
                targetIdx = idx;
                break;
              }
            }
            if (targetIdx < 0 && outHeader->auxNodeCount < MAX_AUX_NODES) {
              targetIdx = outHeader->auxNodeCount++;
            }
            if (targetIdx >= 0) {
              AuxNodeConfig& node = outHeader->auxNodes[targetIdx];
              node.reset();
              node.nodeId = static_cast<uint8_t>(rawNodeId);
              memcpy(node.mac, parsedMac, 6);
              node.pinCapacity = static_cast<uint8_t>(rawCap);
              node.chipType = (rawChip >= 0 && rawChip <= static_cast<int>(AUX_CHIP_MAX))
                                  ? static_cast<AuxChipType>(rawChip)
                                  : AUX_CHIP_UNKNOWN;
              if (nameBuf[0] != '\0') {
                net_config::copySafeString(node.name, sizeof(node.name), nameBuf);
              } else {
                uniuno::fmt_util::format_bounded(node.name, sizeof(node.name), FMT_COMPILE("Node-{}"), rawNodeId);
              }
              node.online = false;
              node.valid = true;
            }
          } else {
            uniuno::fmt_util::serialPrintf("[ACP] Warning: Rejected invalid aux node line (id=%d mac=%s cap=%d).\n",
                                           rawNodeId, macBuf, rawCap);
          }
        }
      }
    } else if (strncmp(p, "H ", 2) == 0) {
      if (outHeader != nullptr) {
        char markerBuf[8] = {0};
        if (kvp.getValue("n", markerBuf, sizeof(markerBuf))) {
          outHeader->hwModulesProvided = true;
        }

        const int rawModId = kvp.getInt("id", 0);
        char kindBuf[16] = {0};
        char pinsBuf[32] = {0};
        const bool hasKind = kvp.getValue("kind", kindBuf, sizeof(kindBuf));
        const bool hasPins = kvp.getValue("p", pinsBuf, sizeof(pinsBuf));
        if (hasKind && hasPins && isValidHwModuleId(rawModId)) {
          outHeader->hwModulesProvided = true;
          const HwModuleKind kind = parseHwModuleKind(kindBuf);
          const int rawCh = kvp.getInt("ch", 8);
          int8_t parsedPins[MAX_HW_MODULE_PINS];
          const uint8_t pinCount = parseModulePinList(pinsBuf, parsedPins);

          bool validMod = false;
          uint8_t param0 = 0;
          if (kind == HW_MODULE_74HC595 && pinCount >= 3 && rawCh >= 8 && rawCh <= MAX_HW_MODULE_CHANNELS &&
              (rawCh % 8) == 0) {
            param0 = static_cast<uint8_t>(rawCh / 8);
            validMod =
                isLocalGpioPin(parsedPins[0]) && isLocalGpioPin(parsedPins[1]) && isLocalGpioPin(parsedPins[2]) &&
// ESP32-Classic GPIO 34..39 are input-only; ESP32-S3 makes them bidirectional.
#if !defined(CONFIG_IDF_TARGET_ESP32S3)
                !(parsedPins[0] >= 34 && parsedPins[0] <= 39) && !(parsedPins[1] >= 34 && parsedPins[1] <= 39) &&
                !(parsedPins[2] >= 34 && parsedPins[2] <= 39) &&
#endif
                parsedPins[0] != parsedPins[1] && parsedPins[1] != parsedPins[2] && parsedPins[0] != parsedPins[2];
          }

          if (validMod) {
            int targetIdx = -1;
            for (int idx = 0; idx < outHeader->hwModuleCount; ++idx) {
              if (outHeader->hwModules[idx].moduleId == static_cast<uint8_t>(rawModId)) {
                targetIdx = idx;
                break;
              }
            }
            if (targetIdx < 0 && outHeader->hwModuleCount < MAX_HW_MODULES) {
              targetIdx = outHeader->hwModuleCount++;
            }
            if (targetIdx >= 0) {
              HwModuleConfig& mod = outHeader->hwModules[targetIdx];
              mod.reset();
              mod.moduleId = static_cast<uint8_t>(rawModId);
              mod.kind = kind;
              mod.channelCount = static_cast<uint8_t>(rawCh);
              mod.param0 = param0;
              for (uint8_t pi = 0; pi < MAX_HW_MODULE_PINS; ++pi) {
                mod.pins[pi] = parsedPins[pi];
              }
              mod.valid = true;
            }
          } else {
            uniuno::fmt_util::serialPrintf(
                "[ACP] Warning: Rejected invalid hardware module line (id=%d kind=%s ch=%d p=%s).\n", rawModId, kindBuf,
                rawCh, pinsBuf);
          }
        }
      }
    } else if (strncmp(p, "S ", 2) == 0) {
      flushActiveSegment();
      if (validSegmentCount >= MAX_SEGMENTS) {
        uniuno::fmt_util::serialPrintf("[ACP] Max segments (%d) reached.\n", MAX_SEGMENTS);
        break;
      }
      char idBuf[32] = {0};
      char typeBuf[16] = {0};
      char pinBuf[16] = {0};

      bool hasId = kvp.getValue("id", idBuf, sizeof(idBuf));
      bool hasType = kvp.getValue("type", typeBuf, sizeof(typeBuf));
      bool hasPin = kvp.getValue("pin", pinBuf, sizeof(pinBuf));

      if (hasId && hasType && hasPin) {
        const int pinNum = parsePinNumber(pinBuf);
        const int rawVirt = kvp.getInt("virt", 0);
        const int rawNode = kvp.getInt("node", AUX_NODE_ID_LOCAL);
        const int rawRpin = kvp.getInt("rpin", -1);
        const int rawMod = kvp.getInt("mod", HW_MODULE_ID_NONE);
        const int rawCh = kvp.getInt("ch", -1);
        const bool isModCh = isValidHwModuleId(rawMod) && isValidHwModuleChannel(rawCh);
        const bool isVirt = !isModCh && ((rawVirt == 1) || isVirtualPin(pinNum));

        bool valid = (strlen(idBuf) > 0) && (strlen(typeBuf) > 0);
        if (isModCh) {
          valid = valid && isVirtualPin(pinNum);
        } else if (isVirt) {
          valid = valid && isVirtualPin(pinNum) && isValidAuxNodeId(rawNode) && isValidAuxRemotePin(rawRpin);
        } else {
          valid = valid && isLocalGpioPin(pinNum);
        }

        if (valid) {
          hasActiveSeg = true;
          validSegmentCount++;
          if (outHeader != nullptr) {
            outHeader->segmentsProvided = true;
            outHeader->segmentCount = validSegmentCount;
          }
          if (activeSegPtr != nullptr) {
            SegmentConfig& seg = *activeSegPtr;
            seg.reset();
            seg.rule.workerHigh = kvp.getInt("wh", 0) > 0;
            seg.rule.workerLow = kvp.getInt("wl", 0) > 0;
            seg.rule.workerRangeEnterMask = static_cast<uint8_t>(kvp.getInt("we", 0) & 0x3F);
            seg.rule.workerRangeExitMask = static_cast<uint8_t>(kvp.getInt("wx", 0) & 0x3F);
            seg.rule.workerRangeGuardMask = static_cast<uint8_t>(kvp.getInt("wrg", 0) & 0x3F);
            uniuno::fmt_util::format_bounded(seg.id, sizeof(seg.id), FMT_COMPILE("{}"), idBuf);
            uniuno::fmt_util::format_bounded(seg.type, sizeof(seg.type), FMT_COMPILE("{}"), typeBuf);

            const bool isAnalogInput = (strcmp(typeBuf, "analog_input") == 0 || strcmp(typeBuf, "adc_input") == 0);

            int rawRes = kvp.getInt("res", isAnalogInput ? DEFAULT_ADC_RESOLUTION : DEFAULT_PWM_RESOLUTION);
            if (rawRes < MIN_PWM_RESOLUTION) rawRes = MIN_PWM_RESOLUTION;
            if (rawRes > MAX_PWM_RESOLUTION) rawRes = MAX_PWM_RESOLUTION;

            int rawFreq = kvp.getInt("freq", DEFAULT_PWM_FREQUENCY);
            if (rawFreq < MIN_PWM_FREQUENCY) rawFreq = MIN_PWM_FREQUENCY;
            if (rawFreq > MAX_PWM_FREQUENCY) rawFreq = MAX_PWM_FREQUENCY;

            const uint16_t maxScale = static_cast<uint16_t>((1UL << rawRes) - 1UL);
            int rawVal = kvp.getInt("val", 0);
            if (rawVal < 0) rawVal = 0;
            if (rawVal > static_cast<int>(maxScale)) rawVal = static_cast<int>(maxScale);

            int rawSint = kvp.getInt("sint", DEFAULT_ADC_SAMPLE_INTERVAL_MS);
            if (rawSint < MIN_ADC_SAMPLE_INTERVAL_MS) rawSint = MIN_ADC_SAMPLE_INTERVAL_MS;
            if (rawSint > MAX_ADC_SAMPLE_INTERVAL_MS) rawSint = MAX_ADC_SAMPLE_INTERVAL_MS;

            int rawDelta = kvp.getInt("delta", DEFAULT_ADC_DELTA_THRESHOLD);
            if (rawDelta < MIN_ADC_DELTA_THRESHOLD) rawDelta = MIN_ADC_DELTA_THRESHOLD;
            if (rawDelta > static_cast<int>(maxScale)) rawDelta = static_cast<int>(maxScale);

            int rawAth = kvp.getInt("ath", 0);
            if (rawAth < 0) rawAth = 0;
            if (rawAth > static_cast<int>(maxScale)) rawAth = static_cast<int>(maxScale);

            int rawAtl = kvp.getInt("atl", 0);
            if (rawAth == 0 || rawAtl < 0) rawAtl = 0;
            if (rawAtl > rawAth) rawAtl = rawAth;

            seg.pin = pinNum;
            seg.isVirtual = isVirt;
            seg.isModuleChannel = isModCh;
            seg.nodeId =
                isModCh ? static_cast<uint8_t>(rawMod) : (isVirt ? static_cast<uint8_t>(rawNode) : AUX_NODE_ID_LOCAL);
            seg.remotePin =
                isModCh ? static_cast<uint8_t>(rawCh) : (isVirt ? static_cast<uint8_t>(rawRpin) : REMOTE_PIN_UNSET);
            seg.pwmResolution = isAnalogInput ? DEFAULT_PWM_RESOLUTION : static_cast<uint8_t>(rawRes);
            seg.pwmFrequency = static_cast<uint16_t>(rawFreq);
            seg.adcResolution = isAnalogInput ? static_cast<uint8_t>(rawRes) : DEFAULT_ADC_RESOLUTION;
            seg.adcSampleIntervalMs = static_cast<uint16_t>(rawSint);
            seg.adcDeltaThreshold = static_cast<uint16_t>(rawDelta);
            seg.adcHighThreshold = static_cast<uint16_t>(rawAth);
            seg.adcLowThreshold = static_cast<uint16_t>(rawAtl);
            seg.analogValue = static_cast<uint16_t>(rawVal);
            seg.value = (rawVal > 0);
            seg.autoOffDelay = kvp.getInt("ao", 0);
            seg.valid = true;
          }
        }
      }
    } else if (strncmp(p, "RH ", 3) == 0 || strncmp(p, "RL ", 3) == 0) {
      if (hasActiveSeg && activeSegPtr != nullptr && activeSegPtr->valid) {
        bool isHigh = (p[1] == 'H');
        char tgtBuf[16] = {0};

        if (kvp.getValue("tgt", tgtBuf, sizeof(tgtBuf))) {
          int targetPin = parsePinNumber(tgtBuf);
          if (isValidManagedPin(targetPin)) {
            const int rawAval = kvp.getInt("aval", RULE_ANALOG_VALUE_UNSET);
            const int rawMode = kvp.getInt("am", RULE_ANALOG_MODE_SET);
            const int rawStep = kvp.getInt("sd", 10);
            const int rawUnit = kvp.getInt("su", RULE_ANALOG_STEP_PERCENT);
            const bool powerToggle = kvp.getInt("pt", 0) > 0;
            const RuleAnalogMode analogMode = rawMode == RULE_ANALOG_MODE_EFFECT  ? RULE_ANALOG_MODE_EFFECT
                                              : rawMode == RULE_ANALOG_MODE_STEP  ? RULE_ANALOG_MODE_STEP
                                              : rawMode == RULE_ANALOG_MODE_POWER ? RULE_ANALOG_MODE_POWER
                                                                                  : RULE_ANALOG_MODE_SET;
            const RuleAnalogStepUnit stepUnit =
                rawUnit == RULE_ANALOG_STEP_RAW ? RULE_ANALOG_STEP_RAW : RULE_ANALOG_STEP_PERCENT;
            const int stepBound = stepUnit == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100;
            const int clampedStep =
                rawStep == 0 ? 10 : (rawStep < -stepBound ? -stepBound : (rawStep > stepBound ? stepBound : rawStep));
            const bool hasAnalogVal = rawAval >= 0 && rawAval <= MAX_ANALOG_OUTPUT_VALUE;
            const int16_t targetVal =
                analogMode == RULE_ANALOG_MODE_STEP
                    ? static_cast<int16_t>(clampedStep)
                    : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                           ? RULE_ANALOG_VALUE_UNSET
                           : (hasAnalogVal ? static_cast<int16_t>(rawAval) : RULE_ANALOG_VALUE_UNSET));

            int holdTime = 0;
            char hldBuf[16] = {0};
            if (kvp.getValue("hld", hldBuf, sizeof(hldBuf))) {
              if (strcmp(hldBuf, "dc") == 0 || strcmp(hldBuf, "double_click") == 0) {
                holdTime = RULE_TRIGGER_DOUBLE_CLICK;
              } else {
                holdTime = atoi(hldBuf);
              }
            }
            if (!isValidDigitalHoldTime(holdTime)) {
              holdTime = 0;
            }

            activeSegPtr->rule.active = true;
            if (isHigh) {
              int c = activeSegPtr->rule.highActionCount;
              if (c < static_cast<int>(MAX_RULE_ACTIONS_PER_SIDE)) {
                RuleAction& act = activeSegPtr->rule.highActions[c];
                act.reset();
                act.workerOnly = kvp.getInt("w", 0) > 0;
                act.workerHasTimeCondition = kvp.getInt("wt", 0) > 0;
                const int rawActionIndex = kvp.getInt("ix", c);
                int boundedActionIndex = rawActionIndex;
                if (boundedActionIndex < 0) {
                  boundedActionIndex = 0;
                } else if (boundedActionIndex >= MAX_RULE_ACTIONS_PER_SIDE) {
                  boundedActionIndex = MAX_RULE_ACTIONS_PER_SIDE - 1;
                }
                act.actionIndex = static_cast<uint8_t>(boundedActionIndex);
                act.targetPin = targetPin;
                act.requiredHoldTime = holdTime;
                act.targetValue = targetVal;
                act.analogMode = analogMode;
                act.stepUnit = stepUnit;
                const int rawActionType = kvp.getInt("atp", 0);
                const RuleActionType actionType =
                    (rawActionType >= ACTION_IMMEDIATE && rawActionType <= ACTION_PERIODIC)
                        ? static_cast<RuleActionType>(rawActionType)
                        : ACTION_IMMEDIATE;
                const int rawDelay = kvp.getInt("dly", 0);
                const int rawInterval = kvp.getInt("piv", 1);
                act.actionType = actionType;
                act.powerToggle =
                    (analogMode == RULE_ANALOG_MODE_POWER || actionType == ACTION_PERIODIC) && powerToggle;
                act.actionState =
                    (analogMode == RULE_ANALOG_MODE_SET && hasAnalogVal) ? (targetVal > 0) : (kvp.getInt("ast", 1) > 0);
                if (actionType == ACTION_PERIODIC) {
                  const uint16_t clampedInterval = static_cast<uint16_t>(
                      rawInterval < 1 ? 1
                                      : (rawInterval > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                             ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                             : rawInterval));
                  const uint16_t clampedDuration = static_cast<uint16_t>(
                      rawDelay < static_cast<int>(clampedInterval)
                          ? static_cast<int>(clampedInterval)
                          : (rawDelay > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                 ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                 : rawDelay));
                  act.delay = 0;
                  act.periodicIntervalSec = clampedInterval;
                  act.periodicDurationSec = clampedDuration;
                } else {
                  act.delay = rawDelay < 0 ? 0 : (rawDelay > 60 ? 60 : rawDelay);
                }
                if (analogMode == RULE_ANALOG_MODE_EFFECT) {
                  parseTextEffectConfig(kvp, act.effect);
                }
                parseTextConditions(kvp, act.conditions, act.conditionCount, act.conditionLogic);
                activeSegPtr->rule.highActionCount++;
              }
            } else {
              int c = activeSegPtr->rule.lowActionCount;
              if (c < static_cast<int>(MAX_RULE_ACTIONS_PER_SIDE)) {
                RuleAction& act = activeSegPtr->rule.lowActions[c];
                act.reset();
                act.workerOnly = kvp.getInt("w", 0) > 0;
                act.workerHasTimeCondition = kvp.getInt("wt", 0) > 0;
                const int rawActionIndex = kvp.getInt("ix", c);
                int boundedActionIndex = rawActionIndex;
                if (boundedActionIndex < 0) {
                  boundedActionIndex = 0;
                } else if (boundedActionIndex >= MAX_RULE_ACTIONS_PER_SIDE) {
                  boundedActionIndex = MAX_RULE_ACTIONS_PER_SIDE - 1;
                }
                act.actionIndex = static_cast<uint8_t>(boundedActionIndex);
                act.targetPin = targetPin;
                act.requiredHoldTime = holdTime;
                act.targetValue = targetVal;
                act.analogMode = analogMode;
                act.stepUnit = stepUnit;
                const int rawActionType = kvp.getInt("atp", 0);
                const RuleActionType actionType =
                    (rawActionType >= ACTION_IMMEDIATE && rawActionType <= ACTION_PERIODIC)
                        ? static_cast<RuleActionType>(rawActionType)
                        : ACTION_IMMEDIATE;
                const int rawDelay = kvp.getInt("dly", 0);
                const int rawInterval = kvp.getInt("piv", 1);
                act.actionType = actionType;
                act.powerToggle =
                    (analogMode == RULE_ANALOG_MODE_POWER || actionType == ACTION_PERIODIC) && powerToggle;
                act.actionState =
                    (analogMode == RULE_ANALOG_MODE_SET && hasAnalogVal) ? (targetVal > 0) : (kvp.getInt("ast", 0) > 0);
                if (actionType == ACTION_PERIODIC) {
                  const uint16_t clampedInterval = static_cast<uint16_t>(
                      rawInterval < 1 ? 1
                                      : (rawInterval > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                             ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                             : rawInterval));
                  const uint16_t clampedDuration = static_cast<uint16_t>(
                      rawDelay < static_cast<int>(clampedInterval)
                          ? static_cast<int>(clampedInterval)
                          : (rawDelay > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                 ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                 : rawDelay));
                  act.delay = 0;
                  act.periodicIntervalSec = clampedInterval;
                  act.periodicDurationSec = clampedDuration;
                } else {
                  act.delay = rawDelay < 0 ? 0 : (rawDelay > 60 ? 60 : rawDelay);
                }
                if (analogMode == RULE_ANALOG_MODE_EFFECT) {
                  parseTextEffectConfig(kvp, act.effect);
                }
                parseTextConditions(kvp, act.conditions, act.conditionCount, act.conditionLogic);
                activeSegPtr->rule.lowActionCount++;
              }
            }
          }
        }
      }
    } else if (strncmp(p, "RG ", 3) == 0) {
      // Range header. The following RA records append ordered actions to this range.
      if (hasActiveSeg && activeSegPtr != nullptr && activeSegPtr->valid) {
        RuleConfig& rule = activeSegPtr->rule;
        const uint8_t c = rule.analogRangeCount;
        const int rangeId = kvp.getInt("rid", c);
        if (rangeId == c && c < MAX_ANALOG_RANGE_RULES) {
          const uint8_t res = activeSegPtr->adcResolution;
          const int maxScale = static_cast<int>((1UL << res) - 1UL);
          int rawMin = kvp.getInt("min", 0);
          int rawMax = kvp.getInt("max", maxScale);
          rawMin = rawMin < 0 ? 0 : (rawMin > maxScale ? maxScale : rawMin);
          rawMax = rawMax < 0 ? 0 : (rawMax > maxScale ? maxScale : rawMax);
          if (rawMin > rawMax) {
            const int tmp = rawMin;
            rawMin = rawMax;
            rawMax = tmp;
          }
          int rawHyst = kvp.getInt("hyst", 0);
          rawHyst = rawHyst < 0 ? 0 : (rawHyst > (maxScale >> 1) ? (maxScale >> 1) : rawHyst);

          AnalogRangeRule& range = rule.analogRanges[c];
          range.reset();
          range.minValue = static_cast<uint16_t>(rawMin);
          range.maxValue = static_cast<uint16_t>(rawMax);
          range.hysteresis = static_cast<uint16_t>(rawHyst);
          range.enabled = true;
          range.triggerOnBoot = kvp.getInt("tb", 0) > 0;
          parseTextConditions(kvp, range.conditions, range.conditionCount, range.conditionLogic);
          rule.analogRangeCount = static_cast<uint8_t>(c + 1);
          rule.active = true;
        }
      }
    } else if (strncmp(p, "RA ", 3) == 0) {
      // One ordered action for a previously declared range: RA rid=0 edge=enter tgt=18 aval=128 atp=0 dly=0
      if (hasActiveSeg && activeSegPtr != nullptr && activeSegPtr->valid) {
        RuleConfig& rule = activeSegPtr->rule;
        const int rangeId = kvp.getInt("rid", -1);
        char edgeBuf[12] = {0};
        char targetBuf[16] = {0};
        if (rangeId >= 0 && rangeId < rule.analogRangeCount && kvp.getValue("edge", edgeBuf, sizeof(edgeBuf)) &&
            kvp.getValue("tgt", targetBuf, sizeof(targetBuf))) {
          const bool isEnter = strcmp(edgeBuf, "enter") == 0;
          const bool isExit = strcmp(edgeBuf, "exit") == 0;
          const int targetPin = parsePinNumber(targetBuf);
          AnalogRangeRule& range = rule.analogRanges[rangeId];
          uint8_t& actionCount = isExit ? range.exitActionCount : range.enterActionCount;
          AnalogRangeAction* actions = isExit ? range.onExitActions : range.onEnterActions;
          if ((isEnter || isExit) && isValidManagedPin(targetPin) && actionCount < MAX_ANALOG_RANGE_ACTIONS_PER_EDGE) {
            const int rawAval = kvp.getInt("aval", RULE_ANALOG_VALUE_UNSET);
            const int rawMode = kvp.getInt("am", RULE_ANALOG_MODE_SET);
            const int rawStep = kvp.getInt("sd", 10);
            const int rawUnit = kvp.getInt("su", RULE_ANALOG_STEP_PERCENT);
            const bool powerToggle = kvp.getInt("pt", 0) > 0;
            const RuleAnalogMode analogMode = rawMode == RULE_ANALOG_MODE_EFFECT  ? RULE_ANALOG_MODE_EFFECT
                                              : rawMode == RULE_ANALOG_MODE_STEP  ? RULE_ANALOG_MODE_STEP
                                              : rawMode == RULE_ANALOG_MODE_POWER ? RULE_ANALOG_MODE_POWER
                                                                                  : RULE_ANALOG_MODE_SET;
            const RuleAnalogStepUnit stepUnit =
                rawUnit == RULE_ANALOG_STEP_RAW ? RULE_ANALOG_STEP_RAW : RULE_ANALOG_STEP_PERCENT;
            const int stepBound = stepUnit == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100;
            const int clampedStep =
                rawStep == 0 ? 10 : (rawStep < -stepBound ? -stepBound : (rawStep > stepBound ? stepBound : rawStep));
            const bool hasAnalogValue = rawAval >= 0 && rawAval <= MAX_ANALOG_OUTPUT_VALUE;
            const int16_t targetValue =
                analogMode == RULE_ANALOG_MODE_STEP
                    ? static_cast<int16_t>(clampedStep)
                    : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                           ? RULE_ANALOG_VALUE_UNSET
                           : (hasAnalogValue ? static_cast<int16_t>(rawAval) : RULE_ANALOG_VALUE_UNSET));
            int rawAtp = kvp.getInt("atp", 0);
            rawAtp = rawAtp < 0 || rawAtp > ACTION_PERIODIC ? ACTION_IMMEDIATE : rawAtp;
            const RuleActionType actionType = static_cast<RuleActionType>(rawAtp);
            int rawDelay = kvp.getInt("dly", 0);
            int rawInterval = kvp.getInt("piv", 1);

            AnalogRangeAction& action = actions[actionCount++];
            action.reset();
            action.targetPin = static_cast<int8_t>(targetPin);
            action.targetValue = targetValue;
            action.analogMode = analogMode;
            action.stepUnit = stepUnit;
            action.powerToggle =
                (analogMode == RULE_ANALOG_MODE_POWER || actionType == ACTION_PERIODIC) && powerToggle;
            action.actionState =
                (analogMode == RULE_ANALOG_MODE_SET && hasAnalogValue) ? rawAval > 0 : kvp.getInt("ast", 1) > 0;
            action.actionType = actionType;
            if (actionType == ACTION_PERIODIC) {
              const uint16_t clampedInterval = static_cast<uint16_t>(
                  rawInterval < 1 ? 1
                                  : (rawInterval > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                         ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                                         : rawInterval));
              const uint16_t clampedDuration = static_cast<uint16_t>(
                  rawDelay < static_cast<int>(clampedInterval)
                      ? static_cast<int>(clampedInterval)
                      : (rawDelay > static_cast<int>(MAX_RULE_PERIODIC_SEC)
                             ? static_cast<int>(MAX_RULE_PERIODIC_SEC)
                             : rawDelay));
              action.delay = 0;
              action.periodicIntervalSec = clampedInterval;
              action.periodicDurationSec = clampedDuration;
            } else {
              rawDelay = rawDelay < 0 ? 0 : (rawDelay > 60 ? 60 : rawDelay);
              action.delay = static_cast<uint8_t>(rawDelay);
            }
            if (analogMode == RULE_ANALOG_MODE_EFFECT) {
              parseTextEffectConfig(kvp, action.effect);
            }
          }
        }
      }
    } else if (strncmp(p, "RP ", 3) == 0) {
      // One proportional output mapping for a previously declared range: RP rid=0 tgt=18 min=0 max=100 unit=0
      if (hasActiveSeg && activeSegPtr != nullptr && activeSegPtr->valid) {
        RuleConfig& rule = activeSegPtr->rule;
        const int rangeId = kvp.getInt("rid", -1);
        char targetBuf[16] = {0};
        if (rangeId >= 0 && rangeId < rule.analogRangeCount && kvp.getValue("tgt", targetBuf, sizeof(targetBuf))) {
          const int targetPin = parsePinNumber(targetBuf);
          AnalogRangeRule& range = rule.analogRanges[rangeId];
          if (isValidManagedPin(targetPin) && range.proportionalActionCount < MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS) {
            const int rawUnit = kvp.getInt("unit", RULE_ANALOG_STEP_PERCENT);
            const RuleAnalogStepUnit unit =
                rawUnit == RULE_ANALOG_STEP_RAW ? RULE_ANALOG_STEP_RAW : RULE_ANALOG_STEP_PERCENT;
            const int maxBound = unit == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100;
            int rawMin = kvp.getInt("min", 0);
            int rawMax = kvp.getInt("max", maxBound);
            rawMin = rawMin < 0 ? 0 : (rawMin > maxBound ? maxBound : rawMin);
            rawMax = rawMax < 0 ? 0 : (rawMax > maxBound ? maxBound : rawMax);
            AnalogRangeProportionalAction& prop = range.proportionalActions[range.proportionalActionCount++];
            prop.reset();
            prop.targetPin = static_cast<int8_t>(targetPin);
            prop.unit = unit;
            prop.outMin = static_cast<uint16_t>(rawMin);
            prop.outMax = static_cast<uint16_t>(rawMax);
          }
        }
      }
    } else if (strncmp(p, "RR ", 3) == 0) {
      // Legacy single-action range record. Convert it into the matching edge list.
      if (hasActiveSeg && activeSegPtr != nullptr && activeSegPtr->valid) {
        char targetBuf[16] = {0};
        if (kvp.getValue("tgt", targetBuf, sizeof(targetBuf))) {
          const int targetPin = parsePinNumber(targetBuf);
          RuleConfig& rule = activeSegPtr->rule;
          const uint8_t c = rule.analogRangeCount;
          if (isValidManagedPin(targetPin) && c < MAX_ANALOG_RANGE_RULES) {
            const uint8_t res = activeSegPtr->adcResolution;
            const int maxScale = static_cast<int>((1UL << res) - 1UL);
            int rawMin = kvp.getInt("min", 0);
            int rawMax = kvp.getInt("max", maxScale);
            rawMin = rawMin < 0 ? 0 : (rawMin > maxScale ? maxScale : rawMin);
            rawMax = rawMax < 0 ? 0 : (rawMax > maxScale ? maxScale : rawMax);
            if (rawMin > rawMax) {
              const int tmp = rawMin;
              rawMin = rawMax;
              rawMax = tmp;
            }
            int rawHyst = kvp.getInt("hyst", 0);
            rawHyst = rawHyst < 0 ? 0 : (rawHyst > (maxScale >> 1) ? (maxScale >> 1) : rawHyst);
            char triggerBuf[12] = {0};
            const bool isExit = kvp.getValue("trg", triggerBuf, sizeof(triggerBuf)) &&
                                (strcmp(triggerBuf, "exit") == 0 || atoi(triggerBuf) == 1);
            const int rawAval = kvp.getInt("aval", RULE_ANALOG_VALUE_UNSET);
            const bool hasAnalogValue = rawAval >= 0 && rawAval <= MAX_ANALOG_OUTPUT_VALUE;
            int rawAtp = kvp.getInt("atp", 0);
            rawAtp = rawAtp < 0 || rawAtp > ACTION_FOR_DURATION ? ACTION_IMMEDIATE : rawAtp;
            int rawDelay = kvp.getInt("dly", 0);
            rawDelay = rawDelay < 0 ? 0 : (rawDelay > 60 ? 60 : rawDelay);

            AnalogRangeRule& range = rule.analogRanges[c];
            range.reset();
            range.minValue = static_cast<uint16_t>(rawMin);
            range.maxValue = static_cast<uint16_t>(rawMax);
            range.hysteresis = static_cast<uint16_t>(rawHyst);
            range.enabled = true;
            AnalogRangeAction& action = isExit ? range.onExitActions[0] : range.onEnterActions[0];
            action.targetPin = static_cast<int8_t>(targetPin);
            action.targetValue = hasAnalogValue ? static_cast<int16_t>(rawAval) : RULE_ANALOG_VALUE_UNSET;
            action.actionState = hasAnalogValue ? rawAval > 0 : (kvp.getInt("ast", 1) > 0);
            action.actionType = static_cast<RuleActionType>(rawAtp);
            action.delay = static_cast<uint8_t>(rawDelay);
            if (isExit) {
              range.exitActionCount = 1;
            } else {
              range.enterActionCount = 1;
            }
            parseTextConditions(kvp, range.conditions, range.conditionCount, range.conditionLogic);
            rule.analogRangeCount = static_cast<uint8_t>(c + 1);
            rule.active = true;
          }
        }
      }
    } else if (strncmp(p, "M ", 2) == 0) {
      // تجزیه تنظیمات MQTT
      if (outHeader != nullptr) {
        char hostBuf[192] = {0};
        char topicBuf[192] = {0};
        char userBuf[100] = {0};
        char passBuf[100] = {0};

        bool hasHost = kvp.getValue("h", hostBuf, sizeof(hostBuf));
        bool hasTopic = kvp.getValue("t", topicBuf, sizeof(topicBuf));

        if (hasHost && hasTopic) {
          char decodedHost[64] = {0};
          char decodedTopic[64] = {0};
          char normalizedTopic[64] = {0};
          decodeValue(hostBuf, decodedHost, sizeof(decodedHost));
          decodeValue(topicBuf, decodedTopic, sizeof(decodedTopic));

          if (net_config::isValidMqttHost(decodedHost) &&
              net_config::normalizeMqttBaseTopic(decodedTopic, normalizedTopic, sizeof(normalizedTopic))) {
            net_config::copySafeString(outHeader->mqtt.host, sizeof(outHeader->mqtt.host), decodedHost);
            net_config::copySafeString(outHeader->mqtt.baseTopic, sizeof(outHeader->mqtt.baseTopic), normalizedTopic);
            outHeader->mqtt.port = net_config::sanitizeMqttPort(kvp.getInt("p", net_config::kDefaultMqttPort));
            outHeader->mqtt.qos = net_config::sanitizeMqttQos(kvp.getInt("q", net_config::kDefaultMqttQos));

            if (kvp.getValue("u", userBuf, sizeof(userBuf))) {
              decodeValue(userBuf, outHeader->mqtt.user, sizeof(outHeader->mqtt.user));
            } else {
              outHeader->mqtt.user[0] = '\0';
            }
            if (kvp.getValue("pw", passBuf, sizeof(passBuf))) {
              decodeValue(passBuf, outHeader->mqtt.password, sizeof(outHeader->mqtt.password));
            } else {
              outHeader->mqtt.password[0] = '\0';
            }

            outHeader->mqtt.valid = true;
            uniuno::fmt_util::serialPrintf("[ACP] MQTT Config Parsed: host=%s port=%d topic=%s qos=%d\n",
                                           outHeader->mqtt.host, outHeader->mqtt.port, outHeader->mqtt.baseTopic,
                                           outHeader->mqtt.qos);
          } else {
            outHeader->mqtt.reset();
            Serial.println("[ACP] Warning: Rejected invalid MQTT config (empty/malformed host or topic).");
          }
        }
      }
    } else if (strncmp(p, "W ", 2) == 0) {
      // تجزیه تنظیمات وای‌فای
      if (outHeader != nullptr) {
        char ssidBuf[128] = {0};
        char passBuf[200] = {0};

        char markerBuf[4] = {0};
        if (kvp.getValue("n", markerBuf, sizeof(markerBuf))) outHeader->wifiProvided = true;
        bool hasSsid = kvp.getValue("s", ssidBuf, sizeof(ssidBuf));
        bool hasPass = kvp.getValue("p", passBuf, sizeof(passBuf));

        if (hasSsid) {
          if (!hasPass) {
            passBuf[0] = '\0';
          }
          outHeader->wifiProvided = true;
          if (outHeader->wifiCount < 5) {
            char decodedSsid[33] = {0};
            char decodedPass[64] = {0};
            decodeValue(ssidBuf, decodedSsid, sizeof(decodedSsid));
            decodeValue(passBuf, decodedPass, sizeof(decodedPass));

            if (net_config::isValidWifiCredential(decodedSsid, decodedPass)) {
              int c = outHeader->wifiCount;
              net_config::copySafeString(outHeader->wifi[c].ssid, sizeof(outHeader->wifi[c].ssid), decodedSsid);
              net_config::copySafeString(outHeader->wifi[c].password, sizeof(outHeader->wifi[c].password), decodedPass);
              outHeader->wifi[c].valid = true;
              outHeader->wifiCount++;
              uniuno::fmt_util::serialPrintf("[ACP] WiFi Config Parsed: ssid=%s\n", outHeader->wifi[c].ssid);
            } else if (decodedSsid[0] != '\0' || decodedPass[0] != '\0') {
              uniuno::fmt_util::serialPrintf("[ACP] Warning: Skipped invalid WiFi entry (ssid='%s', passLen=%u).\n",
                                             decodedSsid, static_cast<unsigned int>(strlen(decodedPass)));
            }
          } else {
            Serial.println("[ACP] Warning: Max 5 WiFi networks supported; ignoring extra entry.");
          }
        }
      }
    } else if (strncmp(p, "A ", 2) == 0) {
      if (outHeader != nullptr) {
        char ssidBuf[128] = {0};
        char passBuf[200] = {0};
        char mdnsBuf[128] = {0};
        const bool hasSsid = kvp.getValue("s", ssidBuf, sizeof(ssidBuf));
        const bool hasPass = kvp.getValue("p", passBuf, sizeof(passBuf));
        if (hasSsid && hasPass) {
          char decodedSsid[33] = {0};
          char decodedPass[64] = {0};
          decodeValue(ssidBuf, decodedSsid, sizeof(decodedSsid));
          decodeValue(passBuf, decodedPass, sizeof(decodedPass));

          const bool isExplicitClear = (decodedSsid[0] == '\0' && decodedPass[0] == '\0');
          const bool isValidAp = net_config::isValidSoftApCredential(decodedSsid, decodedPass);

          if (isExplicitClear) {
            outHeader->apProvided = true;
            outHeader->apValid = false;
            outHeader->apSsid[0] = '\0';
            outHeader->apPassword[0] = '\0';
          } else if (isValidAp) {
            outHeader->apProvided = true;
            outHeader->apValid = true;
            net_config::copySafeString(outHeader->apSsid, sizeof(outHeader->apSsid), decodedSsid);
            net_config::copySafeString(outHeader->apPassword, sizeof(outHeader->apPassword), decodedPass);
          } else {
            Serial.println("[ACP] Warning: Ignored partial/invalid AP config (keeping existing NVS AP settings).");
          }
        }
        if (kvp.getValue("m", mdnsBuf, sizeof(mdnsBuf))) {
          decodeValue(mdnsBuf, outHeader->mdnsHost, sizeof(outHeader->mdnsHost));
          outHeader->mdnsProvided = true;
        }
      }
    } else if (strncmp(p, "N ", 2) == 0) {
      if (outHeader != nullptr) {
        char mdnsBuf[128] = {0};
        if (kvp.getValue("m", mdnsBuf, sizeof(mdnsBuf))) {
          decodeValue(mdnsBuf, outHeader->mdnsHost, sizeof(outHeader->mdnsHost));
          outHeader->mdnsProvided = true;
        }
      }
    }

    if (*eol == '\0') break;
    p = eol + 1;
  }

  flushActiveSegment();
  if (outHeader != nullptr) {
    outHeader->success = true;
  }
  uniuno::fmt_util::serialPrintf("[ACP] Parsed %d valid segments.\n", validSegmentCount);
  return true;
}

bool AchaemenidConfigProtocol::parse(const char* payload, ParseResult& outResult) {
  outResult.reset();
  std::unique_ptr<ConfigHeaderResult> header(new (std::nothrow) ConfigHeaderResult());
  if (!header) {
    Serial.println("[ACP] Out of heap memory allocating config header.");
    return false;
  }

  auto collectSegment = [](const SegmentConfig& seg, void* userData) {
    auto* result = static_cast<ParseResult*>(userData);
    if (result != nullptr && result->count < MAX_SEGMENTS) {
      result->segments[result->count++] = seg;
    }
  };

  if (!parseStream(payload, header.get(), collectSegment, &outResult)) {
    return false;
  }

  for (int i = 0; i < MAX_AUX_NODES; ++i) {
    outResult.auxNodes[i] = header->auxNodes[i];
  }
  outResult.auxNodeCount = header->auxNodeCount;
  outResult.auxNodesProvided = header->auxNodesProvided;
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    outResult.hwModules[i] = header->hwModules[i];
  }
  outResult.hwModuleCount = header->hwModuleCount;
  outResult.hwModulesProvided = header->hwModulesProvided;
  outResult.mqtt = header->mqtt;
  for (int i = 0; i < 5; ++i) {
    outResult.wifi[i] = header->wifi[i];
  }
  outResult.wifiCount = header->wifiCount;
  outResult.wifiProvided = header->wifiProvided;
  memcpy(outResult.apSsid, header->apSsid, sizeof(outResult.apSsid));
  memcpy(outResult.apPassword, header->apPassword, sizeof(outResult.apPassword));
  memcpy(outResult.mdnsHost, header->mdnsHost, sizeof(outResult.mdnsHost));
  outResult.apValid = header->apValid;
  outResult.apProvided = header->apProvided;
  outResult.mdnsProvided = header->mdnsProvided;
  outResult.segmentsProvided = header->segmentsProvided;
  outResult.success = header->success;
  return outResult.success;
}

int AchaemenidConfigProtocol::parsePinNumber(const char* pinStr) {
  if (!pinStr || pinStr[0] == '\0' || pinStr[0] == 'A') {
    return -1;
  }
  int val = atoi(pinStr);
  if (val == 0 && strcmp(pinStr, "0") != 0) {
    return -1;
  }
  return val;
}

void AchaemenidConfigProtocol::printResult(const ParseResult* result) {
  if (!result) return;
  Serial.println("========= ACP Parse Result =========");
  uniuno::fmt_util::serialPrintf("  Success: %s\n", result->success ? "YES" : "NO");
  uniuno::fmt_util::serialPrintf("  Valid segments: %d\n", result->count);

  for (int i = 0; i < MAX_SEGMENTS; i++) {
    if (!result->segments[i].valid) continue;

    if (strcmp(result->segments[i].type, "analog_output") == 0 || strcmp(result->segments[i].type, "pwm_output") == 0) {
      uniuno::fmt_util::serialPrintf("  [%d] id=%s  type=%s  pin=%d  val=%u (%u-bit @ %uHz)\n", i,
                                     result->segments[i].id, result->segments[i].type, result->segments[i].pin,
                                     result->segments[i].analogValue, result->segments[i].pwmResolution,
                                     result->segments[i].pwmFrequency);
    } else if (strcmp(result->segments[i].type, "analog_input") == 0 ||
               strcmp(result->segments[i].type, "adc_input") == 0) {
      uniuno::fmt_util::serialPrintf(
          "  [%d] id=%s  type=%s  pin=%d  (%u-bit sint=%ums delta=%u ath=%u atl=%u ranges=%u)\n", i,
          result->segments[i].id, result->segments[i].type, result->segments[i].pin, result->segments[i].adcResolution,
          result->segments[i].adcSampleIntervalMs, result->segments[i].adcDeltaThreshold,
          result->segments[i].adcHighThreshold, result->segments[i].adcLowThreshold,
          static_cast<unsigned int>(result->segments[i].rule.analogRangeCount));
    } else {
      uniuno::fmt_util::serialPrintf("  [%d] id=%s  type=%s  pin=%d  val=%s\n", i, result->segments[i].id,
                                     result->segments[i].type, result->segments[i].pin,
                                     result->segments[i].value ? "ON" : "OFF");
    }
  }

  Serial.println("=======================================");
}

namespace rule_codec {

static int32_t readInt32LE(const uint8_t* buf, size_t offset) {
  const uint32_t value = static_cast<uint32_t>(buf[offset]) | (static_cast<uint32_t>(buf[offset + 1]) << 8) |
                         (static_cast<uint32_t>(buf[offset + 2]) << 16) |
                         (static_cast<uint32_t>(buf[offset + 3]) << 24);
  return static_cast<int32_t>(value);
}

static int16_t readInt16LE(const uint8_t* buf, size_t offset) {
  const uint16_t value = static_cast<uint16_t>(buf[offset]) | (static_cast<uint16_t>(buf[offset + 1]) << 8);
  return static_cast<int16_t>(value);
}

static uint16_t readUint16LE(const uint8_t* buf, size_t offset) {
  return static_cast<uint16_t>(buf[offset]) | (static_cast<uint16_t>(buf[offset + 1]) << 8);
}

static bool readBinaryEffectConfig(const uint8_t* payload, size_t len, size_t& offset, RuleEffectConfig& effect) {
  if (offset + binary_protocol::RULE_EFFECT_TRAILER_SIZE > len) return false;
  effect.intervalMs = readUint16LE(payload, offset);
  effect.repeatCount = payload[offset + 2];
  effect.minPercent = payload[offset + 3];
  effect.maxPercent = payload[offset + 4];
  effect.flags = payload[offset + 5];
  offset += binary_protocol::RULE_EFFECT_TRAILER_SIZE;
  return effect.isValid();
}

static bool readBinaryPeriodicConfig(const uint8_t* payload, size_t len, size_t& offset, uint16_t& intervalSec,
                                     uint16_t& durationSec) {
  if (offset + RULE_PERIODIC_TRAILER_SIZE > len) return false;
  intervalSec = readUint16LE(payload, offset);
  durationSec = readUint16LE(payload, offset + 2);
  offset += RULE_PERIODIC_TRAILER_SIZE;
  return isValidRulePeriodicTiming(intervalSec, durationSec);
}

static bool readConditions(const uint8_t* payload, size_t len, size_t& offset, uint8_t condMeta,
                           RuleCondition* outConds, uint8_t& outCount, uint8_t& outLogic) {
  const uint8_t condCount = static_cast<uint8_t>(condMeta & binary_protocol::RULE_CONDITION_COUNT_MASK);
  const uint8_t condLogic = static_cast<uint8_t>((condMeta >> 4) & 0x01U);
  if (condCount > MAX_RULE_CONDITIONS_PER_ACTION) return false;
  if (offset + (static_cast<size_t>(condCount) * binary_protocol::RULE_CONDITION_SIZE) > len) return false;

  outCount = condCount;
  outLogic = (condLogic == COND_LOGIC_OR) ? COND_LOGIC_OR : COND_LOGIC_AND;
  for (uint8_t i = 0; i < condCount; ++i) {
    RuleCondition cond;
    cond.sourcePin = static_cast<int8_t>(payload[offset]);
    cond.op = payload[offset + 1];
    cond.value = readUint16LE(payload, offset + 2);
    cond.maxValue = readUint16LE(payload, offset + 4);
    offset += binary_protocol::RULE_CONDITION_SIZE;
    if (!isValidRuleCondition(cond)) return false;
    outConds[i] = cond;
  }
  return true;
}

static bool readDigitalRuleAction(const uint8_t* payload, size_t len, size_t& offset, RuleAction& action,
                                  uint8_t opcode) {
  const bool withAnalogTarget = (opcode == binary_protocol::OPCODE_UPDATE_RULE_ANALOG ||
                                 opcode == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL);
  const bool withConditions = (opcode == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL);
  const size_t baseSize = withConditions ? binary_protocol::RULE_CONDITIONAL_ACTION_BASE_SIZE
                                         : (withAnalogTarget ? binary_protocol::RULE_ANALOG_ACTION_SIZE
                                                             : binary_protocol::RULE_ACTION_SIZE);
  if (offset + baseSize > len) return false;

  action.reset();
  const int targetPin = static_cast<int8_t>(payload[offset]);
  const int32_t holdTime = readInt32LE(payload, offset + 1);
  const bool actionState = payload[offset + 5] == binary_protocol::PIN_STATE_HIGH;
  const uint8_t packedActionType = payload[offset + 6];
  const uint8_t actionType = packedActionType & 0x03U;
  const uint8_t analogMode = withAnalogTarget ? static_cast<uint8_t>((packedActionType >> 2) & 0x03U) : 0U;
  const uint8_t stepUnit = withAnalogTarget ? static_cast<uint8_t>((packedActionType >> 4) & 0x01U) : 0U;
  const bool powerToggle = withAnalogTarget && (packedActionType & 0x20U) != 0U;
  const int32_t delay = readInt32LE(payload, offset + 7);
  int16_t targetValue = RULE_ANALOG_VALUE_UNSET;
  if (withAnalogTarget) targetValue = readInt16LE(payload, offset + 11);
  const uint8_t condMeta = withConditions ? payload[offset + 13] : 0;
  offset += baseSize;

  const bool powerToggleAllowed = (analogMode == RULE_ANALOG_MODE_POWER) || (actionType == ACTION_PERIODIC);
  const bool validActionType =
      withAnalogTarget ? (actionType <= ACTION_PERIODIC) : (actionType <= ACTION_FOR_DURATION);
  if (!isValidManagedPin(targetPin) || !isValidDigitalHoldTime(holdTime) ||
      (!withAnalogTarget && (packedActionType & 0xFCU) != 0U) ||
      (withAnalogTarget && (packedActionType & 0xC0U) != 0U) || !validActionType ||
      analogMode > RULE_ANALOG_MODE_EFFECT || (powerToggle && !powerToggleAllowed) || delay < 0 ||
      delay > binary_protocol::MAX_RULE_DELAY_SEC) {
    return false;
  }

  const bool validTargetValue =
      analogMode == RULE_ANALOG_MODE_STEP
          ? (targetValue != 0 && targetValue >= -MAX_ANALOG_OUTPUT_VALUE && targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
             (stepUnit != RULE_ANALOG_STEP_PERCENT || (targetValue >= -100 && targetValue <= 100)))
          : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                 ? targetValue == RULE_ANALOG_VALUE_UNSET
                 : (targetValue == RULE_ANALOG_VALUE_UNSET ||
                    (targetValue >= 0 && targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
  if (withAnalogTarget && !validTargetValue) return false;

  action.targetPin = static_cast<int8_t>(targetPin);
  action.requiredHoldTime = static_cast<int16_t>(holdTime);
  action.targetValue = targetValue;
  action.actionState = (analogMode == RULE_ANALOG_MODE_SET && targetValue >= 0) ? targetValue > 0 : actionState;
  action.actionType = static_cast<RuleActionType>(actionType);
  action.analogMode = static_cast<RuleAnalogMode>(analogMode);
  action.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
  action.powerToggle = powerToggle;
  action.delay = (actionType == ACTION_PERIODIC) ? 0U : static_cast<uint8_t>(delay);

  if (withConditions) {
    if (!readConditions(payload, len, offset, condMeta, action.conditions, action.conditionCount,
                        action.conditionLogic)) {
      return false;
    }
  }
  if (analogMode == RULE_ANALOG_MODE_EFFECT) {
    if (!readBinaryEffectConfig(payload, len, offset, action.effect)) {
      return false;
    }
  }
  if (actionType == ACTION_PERIODIC) {
    return readBinaryPeriodicConfig(payload, len, offset, action.periodicIntervalSec, action.periodicDurationSec);
  }
  return true;
}

bool parseBinaryRuleUpdate(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule) {
  outRule.reset();
  if (payload == nullptr || len < binary_protocol::RULE_FRAME_MIN_SIZE) return false;

  const uint8_t opcode = payload[0];
  if (opcode != binary_protocol::OPCODE_UPDATE_RULE && opcode != binary_protocol::OPCODE_UPDATE_RULE_ANALOG &&
      opcode != binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL) {
    return false;
  }

  const int maxActions = (opcode == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL)
                             ? static_cast<int>(MAX_RULE_ACTIONS_PER_SIDE)
                             : static_cast<int>(binary_protocol::MAX_LEGACY_RULE_ACTIONS_PER_SIDE);
  size_t offset = 1;
  const int inputPin = payload[offset++];
  if (!isValidManagedPin(inputPin) || offset >= len) return false;

  const uint8_t highCount = payload[offset++];
  if (highCount > maxActions) return false;
  for (uint8_t i = 0; i < highCount; ++i) {
    RuleAction action;
    if (!readDigitalRuleAction(payload, len, offset, action, opcode)) return false;
    outRule.highActions[outRule.highActionCount++] = action;
  }

  if (offset >= len) return false;
  const uint8_t lowCount = payload[offset++];
  if (lowCount > maxActions) return false;
  for (uint8_t i = 0; i < lowCount; ++i) {
    RuleAction action;
    if (!readDigitalRuleAction(payload, len, offset, action, opcode)) return false;
    outRule.lowActions[outRule.lowActionCount++] = action;
  }

  if (offset != len) return false;
  outRule.active = (outRule.highActionCount > 0 || outRule.lowActionCount > 0);
  outInputPin = inputPin;
  return true;
}

static bool readDigitalRuleActionV2(const uint8_t* payload, size_t len, size_t& offset, RuleAction& action) {
  if (offset + binary_protocol::V2_RULE_ACTION_BASE_SIZE > len) return false;

  action.reset();
  const int targetPin = static_cast<int8_t>(payload[offset]);
  const int16_t holdTime = readInt16LE(payload, offset + 1);
  const uint8_t actionFlags = payload[offset + 3];
  const uint8_t delay = payload[offset + 4];
  const int16_t targetValue = readInt16LE(payload, offset + 5);
  const uint8_t condMeta = payload[offset + 7];
  offset += binary_protocol::V2_RULE_ACTION_BASE_SIZE;

  const bool actionState = (actionFlags & 0x01U) != 0U;
  const uint8_t actionType = static_cast<uint8_t>((actionFlags >> 1) & 0x03U);
  const uint8_t analogMode = static_cast<uint8_t>((actionFlags >> 3) & 0x03U);
  const uint8_t stepUnit = static_cast<uint8_t>((actionFlags >> 5) & 0x01U);
  const bool powerToggle = (actionFlags & 0x40U) != 0U;
  const bool powerToggleAllowed = (analogMode == RULE_ANALOG_MODE_POWER) || (actionType == ACTION_PERIODIC);

  if (!isValidManagedPin(targetPin) || !isValidDigitalHoldTime(holdTime) || (actionFlags & 0x80U) != 0U ||
      actionType > ACTION_PERIODIC || analogMode > RULE_ANALOG_MODE_EFFECT || (powerToggle && !powerToggleAllowed) ||
      delay > binary_protocol::MAX_RULE_DELAY_SEC) {
    return false;
  }

  const bool validTargetValue =
      analogMode == RULE_ANALOG_MODE_STEP
          ? (targetValue != 0 && targetValue >= -MAX_ANALOG_OUTPUT_VALUE && targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
             (stepUnit != RULE_ANALOG_STEP_PERCENT || (targetValue >= -100 && targetValue <= 100)))
          : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                 ? targetValue == RULE_ANALOG_VALUE_UNSET
                 : (targetValue == RULE_ANALOG_VALUE_UNSET ||
                    (targetValue >= 0 && targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
  if (!validTargetValue) return false;

  action.targetPin = static_cast<int8_t>(targetPin);
  action.requiredHoldTime = holdTime;
  action.targetValue = targetValue;
  action.actionState = (analogMode == RULE_ANALOG_MODE_SET && targetValue >= 0) ? targetValue > 0 : actionState;
  action.actionType = static_cast<RuleActionType>(actionType);
  action.analogMode = static_cast<RuleAnalogMode>(analogMode);
  action.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
  action.powerToggle = powerToggle;
  action.delay = (actionType == ACTION_PERIODIC) ? 0U : delay;

  if (!readConditions(payload, len, offset, condMeta, action.conditions, action.conditionCount,
                      action.conditionLogic)) {
    return false;
  }
  if (analogMode == RULE_ANALOG_MODE_EFFECT && !readBinaryEffectConfig(payload, len, offset, action.effect)) {
    return false;
  }
  if (actionType == ACTION_PERIODIC) {
    return readBinaryPeriodicConfig(payload, len, offset, action.periodicIntervalSec, action.periodicDurationSec);
  }
  return true;
}

bool parseBinaryRuleUpdateV2(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule) {
  outRule.reset();
  if (payload == nullptr || len < binary_protocol::RULE_FRAME_MIN_SIZE ||
      payload[0] != binary_protocol::OPCODE_V2_RULE_UPDATE) {
    return false;
  }

  size_t offset = 1;
  const int inputPin = payload[offset++];
  if (!isValidManagedPin(inputPin) || offset >= len) return false;

  const uint8_t highCount = payload[offset++];
  if (highCount > MAX_RULE_ACTIONS_PER_SIDE) return false;
  for (uint8_t i = 0; i < highCount; ++i) {
    RuleAction action;
    if (!readDigitalRuleActionV2(payload, len, offset, action)) return false;
    outRule.highActions[outRule.highActionCount++] = action;
  }

  if (offset >= len) return false;
  const uint8_t lowCount = payload[offset++];
  if (lowCount > MAX_RULE_ACTIONS_PER_SIDE) return false;
  for (uint8_t i = 0; i < lowCount; ++i) {
    RuleAction action;
    if (!readDigitalRuleActionV2(payload, len, offset, action)) return false;
    outRule.lowActions[outRule.lowActionCount++] = action;
  }

  if (offset != len) return false;
  outRule.active = (outRule.highActionCount > 0 || outRule.lowActionCount > 0);
  outInputPin = inputPin;
  return true;
}

bool parseBinaryAnalogRangeUpdate(const uint8_t* payload, size_t len, int& outInputPin, RuleConfig& outRule) {
  outRule.reset();
  if (payload == nullptr || len < binary_protocol::ANALOG_RANGE_HEADER_SIZE) {
    return false;
  }

  const uint8_t opcode = payload[0];
  const int inputPin = payload[1];
  const uint8_t rangeCount = payload[2];
  if (!isValidManagedPin(inputPin) || rangeCount > MAX_ANALOG_RANGE_RULES) {
    return false;
  }

  if (opcode == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_V3) {
    size_t offset = binary_protocol::ANALOG_RANGE_HEADER_SIZE;
    for (uint8_t i = 0; i < rangeCount; ++i) {
      if (offset + binary_protocol::ANALOG_RANGE_V3_RECORD_HEADER_SIZE > len) {
        return false;
      }
      uint16_t minVal = readUint16LE(payload, offset);
      uint16_t maxVal = readUint16LE(payload, offset + 2);
      const uint16_t hysteresis = readUint16LE(payload, offset + 4);
      const uint8_t rangeFlags = payload[offset + 6];
      const uint8_t enterCount = payload[offset + 7];
      const uint8_t exitCount = payload[offset + 8];
      const uint8_t conditionMeta = payload[offset + 9];
      offset += binary_protocol::ANALOG_RANGE_V3_RECORD_HEADER_SIZE;

      if (minVal > MAX_ANALOG_INPUT_VALUE || maxVal > MAX_ANALOG_INPUT_VALUE ||
          hysteresis > (MAX_ANALOG_INPUT_VALUE / 2U) || (rangeFlags & 0xF8U) != 0U ||
          enterCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE || exitCount > MAX_ANALOG_RANGE_ACTIONS_PER_EDGE ||
          (conditionMeta & 0xE0U) != 0U) {
        return false;
      }
      if (minVal > maxVal) {
        const uint16_t tmp = minVal;
        minVal = maxVal;
        maxVal = tmp;
      }

      AnalogRangeRule& range = outRule.analogRanges[outRule.analogRangeCount++];
      range.reset();
      range.minValue = minVal;
      range.maxValue = maxVal;
      range.hysteresis = hysteresis;
      range.enabled = (rangeFlags & binary_protocol::ANALOG_RANGE_FLAG_ENABLED) != 0U;
      range.triggerOnBoot = (rangeFlags & binary_protocol::ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT) != 0U;
      if (!readConditions(payload, len, offset, conditionMeta, range.conditions, range.conditionCount,
                          range.conditionLogic)) {
        return false;
      }

      auto readAction = [&](AnalogRangeAction& action) -> bool {
        if (offset + binary_protocol::ANALOG_RANGE_ACTION_SIZE > len) return false;
        const int8_t targetPin = static_cast<int8_t>(payload[offset]);
        const uint8_t actionFlags = payload[offset + 1];
        const uint8_t delay = payload[offset + 2];
        const int16_t targetValue = readInt16LE(payload, offset + 3);
        offset += binary_protocol::ANALOG_RANGE_ACTION_SIZE;
        const uint8_t actionType = static_cast<uint8_t>((actionFlags >> 1) & 0x03U);
        const uint8_t analogMode = static_cast<uint8_t>((actionFlags >> 3) & 0x03U);
        const uint8_t stepUnit = static_cast<uint8_t>((actionFlags >> 5) & 0x01U);
        const bool powerToggle = (actionFlags & 0x40U) != 0U;
        const bool validTargetValue =
            analogMode == RULE_ANALOG_MODE_STEP
                ? (targetValue != 0 && targetValue >= -MAX_ANALOG_OUTPUT_VALUE &&
                   targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
                   (stepUnit != RULE_ANALOG_STEP_PERCENT || (targetValue >= -100 && targetValue <= 100)))
                : ((analogMode == RULE_ANALOG_MODE_POWER || analogMode == RULE_ANALOG_MODE_EFFECT)
                       ? targetValue == RULE_ANALOG_VALUE_UNSET
                       : (targetValue == RULE_ANALOG_VALUE_UNSET ||
                          (targetValue >= 0 && targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
        const bool powerToggleAllowed = (analogMode == RULE_ANALOG_MODE_POWER) || (actionType == ACTION_PERIODIC);
        if (!isValidManagedPin(targetPin) || (actionFlags & 0x80U) != 0U || actionType > ACTION_PERIODIC ||
            analogMode > RULE_ANALOG_MODE_EFFECT || (powerToggle && !powerToggleAllowed) ||
            delay > binary_protocol::MAX_RULE_DELAY_SEC || !validTargetValue) {
          return false;
        }
        action.reset();
        action.targetPin = targetPin;
        action.actionType = static_cast<RuleActionType>(actionType);
        action.analogMode = static_cast<RuleAnalogMode>(analogMode);
        action.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
        action.powerToggle = powerToggle;
        action.delay = (actionType == ACTION_PERIODIC) ? 0U : delay;
        action.targetValue = targetValue;
        action.actionState =
            (analogMode == RULE_ANALOG_MODE_SET && targetValue >= 0) ? targetValue > 0 : (actionFlags & 0x01U) != 0U;
        if (analogMode == RULE_ANALOG_MODE_EFFECT && !readBinaryEffectConfig(payload, len, offset, action.effect)) {
          return false;
        }
        if (actionType == ACTION_PERIODIC &&
            !readBinaryPeriodicConfig(payload, len, offset, action.periodicIntervalSec, action.periodicDurationSec)) {
          return false;
        }
        return true;
      };

      for (uint8_t actionIndex = 0; actionIndex < enterCount; ++actionIndex) {
        if (!readAction(range.onEnterActions[actionIndex])) {
          return false;
        }
        ++range.enterActionCount;
      }
      for (uint8_t actionIndex = 0; actionIndex < exitCount; ++actionIndex) {
        if (!readAction(range.onExitActions[actionIndex])) {
          return false;
        }
        ++range.exitActionCount;
      }
      if ((rangeFlags & binary_protocol::ANALOG_RANGE_FLAG_HAS_PROPORTIONAL) != 0U) {
        if (offset >= len) {
          return false;
        }
        const uint8_t propCount = payload[offset++];
        if (propCount > MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS ||
            offset + (static_cast<size_t>(propCount) * binary_protocol::ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE) > len) {
          return false;
        }
        for (uint8_t propIndex = 0; propIndex < propCount; ++propIndex) {
          const int8_t targetPin = static_cast<int8_t>(payload[offset]);
          const uint8_t propFlags = payload[offset + 1];
          const uint16_t outMin = readUint16LE(payload, offset + 2);
          const uint16_t outMax = readUint16LE(payload, offset + 4);
          offset += binary_protocol::ANALOG_RANGE_PROPORTIONAL_ACTION_SIZE;
          const uint8_t unitRaw = propFlags & 0x01U;
          const uint16_t maxBound = unitRaw == RULE_ANALOG_STEP_RAW ? MAX_ANALOG_OUTPUT_VALUE : 100U;
          if (!isValidManagedPin(targetPin) || (propFlags & 0xFEU) != 0U || outMin > maxBound || outMax > maxBound) {
            return false;
          }
          AnalogRangeProportionalAction& prop = range.proportionalActions[range.proportionalActionCount++];
          prop.reset();
          prop.targetPin = targetPin;
          prop.unit = static_cast<RuleAnalogStepUnit>(unitRaw);
          prop.outMin = outMin;
          prop.outMax = outMax;
        }
      }
    }
    if (offset != len) {
      return false;
    }
    outRule.active = (outRule.analogRangeCount > 0);
    outInputPin = inputPin;
    return true;
  }

  if (opcode != binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES &&
      opcode != binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL) {
    return false;
  }
  const bool withConditions = (opcode == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL);
  if (!withConditions && len != (binary_protocol::ANALOG_RANGE_HEADER_SIZE +
                                 (static_cast<size_t>(rangeCount) * binary_protocol::ANALOG_RANGE_RECORD_SIZE))) {
    return false;
  }

  size_t offset = binary_protocol::ANALOG_RANGE_HEADER_SIZE;
  for (uint8_t i = 0; i < rangeCount; ++i) {
    if (offset + binary_protocol::ANALOG_RANGE_RECORD_SIZE > len) {
      return false;
    }
    uint16_t minVal = readUint16LE(payload, offset);
    uint16_t maxVal = readUint16LE(payload, offset + 2);
    const uint16_t hysteresis = readUint16LE(payload, offset + 4);
    const int8_t targetPin = static_cast<int8_t>(payload[offset + 6]);
    const uint8_t flags = payload[offset + 7];
    const uint8_t delay = payload[offset + 8];
    const int16_t targetValue = readInt16LE(payload, offset + 9);
    const uint8_t conditionMeta = withConditions ? payload[offset + 11] : 0;
    offset += binary_protocol::ANALOG_RANGE_RECORD_SIZE;

    const bool actionState = (flags & 0x01U) != 0U;
    const uint8_t actionType = static_cast<uint8_t>((flags >> 1) & 0x03U);
    const uint8_t triggerMode = static_cast<uint8_t>((flags >> 3) & 0x01U);
    const uint8_t analogMode = static_cast<uint8_t>((flags >> 4) & 0x03U);
    const uint8_t stepUnit = static_cast<uint8_t>((flags >> 6) & 0x01U);
    const bool powerToggle = (flags & 0x80U) != 0U;
    const bool validTargetValue =
        analogMode == RULE_ANALOG_MODE_STEP
            ? (targetValue != 0 && targetValue >= -MAX_ANALOG_OUTPUT_VALUE && targetValue <= MAX_ANALOG_OUTPUT_VALUE &&
               (stepUnit != RULE_ANALOG_STEP_PERCENT || (targetValue >= -100 && targetValue <= 100)))
            : (analogMode == RULE_ANALOG_MODE_POWER ? targetValue == RULE_ANALOG_VALUE_UNSET
                                                    : (targetValue == RULE_ANALOG_VALUE_UNSET ||
                                                       (targetValue >= 0 && targetValue <= MAX_ANALOG_OUTPUT_VALUE)));
    if (minVal > MAX_ANALOG_INPUT_VALUE || maxVal > MAX_ANALOG_INPUT_VALUE ||
        hysteresis > (MAX_ANALOG_INPUT_VALUE / 2U) || !isValidManagedPin(targetPin) ||
        actionType > ACTION_FOR_DURATION || analogMode > RULE_ANALOG_MODE_POWER ||
        (powerToggle && analogMode != RULE_ANALOG_MODE_POWER) || delay > 60 || !validTargetValue) {
      return false;
    }
    if (minVal > maxVal) {
      const uint16_t tmp = minVal;
      minVal = maxVal;
      maxVal = tmp;
    }

    AnalogRangeRule& range = outRule.analogRanges[outRule.analogRangeCount++];
    range.reset();
    range.minValue = minVal;
    range.maxValue = maxVal;
    range.hysteresis = hysteresis;
    range.enabled = true;
    if (triggerMode == RANGE_ON_EXIT) {
      AnalogRangeAction& action = range.onExitActions[0];
      action.targetPin = targetPin;
      action.delay = delay;
      action.targetValue = targetValue;
      action.actionType = static_cast<RuleActionType>(actionType);
      action.analogMode = static_cast<RuleAnalogMode>(analogMode);
      action.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
      action.powerToggle = powerToggle;
      action.actionState = (analogMode == RULE_ANALOG_MODE_SET && targetValue != RULE_ANALOG_VALUE_UNSET)
                               ? targetValue > 0
                               : actionState;
      range.exitActionCount = 1;
    } else {
      AnalogRangeAction& action = range.onEnterActions[0];
      action.targetPin = targetPin;
      action.delay = delay;
      action.targetValue = targetValue;
      action.actionType = static_cast<RuleActionType>(actionType);
      action.analogMode = static_cast<RuleAnalogMode>(analogMode);
      action.stepUnit = static_cast<RuleAnalogStepUnit>(stepUnit);
      action.powerToggle = powerToggle;
      action.actionState = (analogMode == RULE_ANALOG_MODE_SET && targetValue != RULE_ANALOG_VALUE_UNSET)
                               ? targetValue > 0
                               : actionState;
      range.enterActionCount = 1;
    }
    if (withConditions && !readConditions(payload, len, offset, conditionMeta, range.conditions, range.conditionCount,
                                          range.conditionLogic)) {
      return false;
    }
  }
  if (offset != len) {
    return false;
  }
  outRule.active = (outRule.analogRangeCount > 0);
  outInputPin = inputPin;
  return true;
}

} // namespace rule_codec

} // namespace uniuno
