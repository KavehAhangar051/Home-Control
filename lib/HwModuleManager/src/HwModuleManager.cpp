#include "HwModuleManager.h"
#include <Utilities/logging.h>
#include <cstring>

namespace {

const char* moduleKindLabel(HwModuleKind kind) {
  switch (kind) {
  case HW_MODULE_74HC595:
    return "74HC595";
  case HW_MODULE_UNKNOWN:
  default:
    return "Unknown";
  }
}

bool sameModuleLayout(const HwModuleConfig& a, const HwModuleConfig& b) {
  if (a.kind != b.kind || a.channelCount != b.channelCount || a.param0 != b.param0) {
    return false;
  }
  for (uint8_t i = 0; i < MAX_HW_MODULE_PINS; ++i) {
    if (a.pins[i] != b.pins[i]) return false;
  }
  return true;
}

} // namespace

HwModuleManager::HwModuleManager() : _batching(false) {
  clearAllModules();
}

bool HwModuleManager::isOutputGpioAllowed(int8_t pin) {
  if (!isLocalGpioPin(pin)) return false;
  // ESP32-Classic GPIO 34..39 are strictly input-only hardware pads and cannot drive a
  // shift register. ESP32-S3 makes them bidirectional, so they are valid outputs there.
#if !defined(CONFIG_IDF_TARGET_ESP32S3)
  if (pin >= 34 && pin <= 39) return false;
#endif
  return true;
}

bool HwModuleManager::validateConfig(const HwModuleConfig& config) {
  if (!isValidHwModuleId(config.moduleId)) return false;

  switch (config.kind) {
  case HW_MODULE_74HC595: {
    const uint8_t chipCount = (config.param0 >= 1 && config.param0 <= MAX_SHIFT_REG_CHIPS)
                                  ? config.param0
                                  : static_cast<uint8_t>(config.channelCount / 8U);
    if (chipCount < 1 || chipCount > MAX_SHIFT_REG_CHIPS) return false;
    if (config.channelCount != static_cast<uint8_t>(chipCount * 8U)) return false;

    const int8_t ds = config.pins[0];
    const int8_t shcp = config.pins[1];
    const int8_t stcp = config.pins[2];
    if (!isOutputGpioAllowed(ds) || !isOutputGpioAllowed(shcp) || !isOutputGpioAllowed(stcp)) {
      return false;
    }
    if (ds == shcp || shcp == stcp || ds == stcp) {
      return false;
    }
    return true;
  }
  case HW_MODULE_UNKNOWN:
  default:
    return false;
  }
}

void HwModuleManager::initSlotHardware(ModuleSlot& slot) {
  if (!slot.config.valid) return;

  switch (slot.config.kind) {
  case HW_MODULE_74HC595: {
    for (uint8_t i = 0; i < 3; ++i) {
      const uint8_t gpio = static_cast<uint8_t>(slot.config.pins[i]);
      pinMode(gpio, OUTPUT);
      digitalWrite(gpio, LOW);
    }
    slot.hardwareReady = true;
    flushSlotHardware(slot);
    break;
  }
  case HW_MODULE_UNKNOWN:
  default:
    slot.hardwareReady = false;
    break;
  }
}

void HwModuleManager::flushSlotHardware(ModuleSlot& slot) {
  if (!slot.config.valid || !slot.hardwareReady) return;

  switch (slot.config.kind) {
  case HW_MODULE_74HC595: {
    const uint8_t dataPin = static_cast<uint8_t>(slot.config.pins[0]);
    const uint8_t clockPin = static_cast<uint8_t>(slot.config.pins[1]);
    const uint8_t latchPin = static_cast<uint8_t>(slot.config.pins[2]);
    const uint8_t chipCount = static_cast<uint8_t>(slot.config.channelCount / 8U);

    digitalWrite(latchPin, LOW);
    // Shift highest daisy-chained chip first, MSB-first per 74HC595 shift order.
    for (int chip = static_cast<int>(chipCount) - 1; chip >= 0; --chip) {
      const uint8_t byteVal = static_cast<uint8_t>((slot.outputStateMask >> (chip * 8)) & 0xFFU);
      for (int bit = 7; bit >= 0; --bit) {
        digitalWrite(dataPin, ((byteVal >> bit) & 0x01U) ? HIGH : LOW);
        digitalWrite(clockPin, HIGH);
        digitalWrite(clockPin, LOW);
      }
    }
    digitalWrite(latchPin, HIGH);
    slot.dirty = false;
    break;
  }
  case HW_MODULE_UNKNOWN:
  default:
    break;
  }
}

bool HwModuleManager::upsertModule(const HwModuleConfig& config) {
  if (!validateConfig(config)) {
    WARNINGF("[HwModule] Rejected invalid module #%u (kind=%u, ch=%u, pins=%d,%d,%d)", config.moduleId,
             static_cast<unsigned int>(config.kind), static_cast<unsigned int>(config.channelCount), config.pins[0],
             config.pins[1], config.pins[2]);
    return false;
  }

  ModuleSlot& slot = _slots[config.moduleId - 1];
  const uint32_t validChannelMask =
      (config.channelCount >= 32) ? 0xFFFFFFFFUL : ((1UL << config.channelCount) - 1UL);
  const uint32_t preservedBits =
      (slot.config.valid && sameModuleLayout(slot.config, config)) ? (slot.outputStateMask & validChannelMask) : 0UL;

  slot.config = config;
  if (slot.config.kind == HW_MODULE_74HC595 && slot.config.param0 == 0) {
    slot.config.param0 = static_cast<uint8_t>(slot.config.channelCount / 8U);
  }
  slot.config.valid = true;
  slot.outputStateMask = preservedBits;
  slot.dirty = false;
  initSlotHardware(slot);

  INFOF("[HwModule] Registered module #%u (%s, ch=%u, DS=%d, SHCP=%d, STCP=%d)", slot.config.moduleId,
        moduleKindLabel(slot.config.kind), static_cast<unsigned int>(slot.config.channelCount), slot.config.pins[0],
        slot.config.pins[1], slot.config.pins[2]);
  return true;
}

bool HwModuleManager::removeModule(uint8_t moduleId) {
  if (!isValidHwModuleId(moduleId)) return false;
  ModuleSlot& slot = _slots[moduleId - 1];
  if (!slot.config.valid) return false;

  if (slot.hardwareReady) {
    slot.outputStateMask = 0UL;
    flushSlotHardware(slot);
  }
  slot.config.reset();
  slot.outputStateMask = 0UL;
  slot.hardwareReady = false;
  slot.dirty = false;
  INFOF("[HwModule] Removed module #%u", moduleId);
  return true;
}

void HwModuleManager::clearAllModules() {
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    if (_slots[i].config.valid && _slots[i].hardwareReady) {
      _slots[i].outputStateMask = 0UL;
      flushSlotHardware(_slots[i]);
    }
    _slots[i].config.reset();
    _slots[i].outputStateMask = 0UL;
    _slots[i].hardwareReady = false;
    _slots[i].dirty = false;
  }
}

bool HwModuleManager::hasModuleId(uint8_t moduleId) const {
  return getModuleById(moduleId) != nullptr;
}

const HwModuleConfig* HwModuleManager::getModuleById(uint8_t moduleId) const {
  if (!isValidHwModuleId(moduleId)) return nullptr;
  const ModuleSlot& slot = _slots[moduleId - 1];
  return slot.config.valid ? &slot.config : nullptr;
}

const HwModuleConfig* HwModuleManager::getModuleBySlot(int slotIndex) const {
  if (slotIndex < 0 || slotIndex >= MAX_HW_MODULES) return nullptr;
  const ModuleSlot& slot = _slots[slotIndex];
  return slot.config.valid ? &slot.config : nullptr;
}

int HwModuleManager::getActiveCount() const {
  int count = 0;
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    if (_slots[i].config.valid) ++count;
  }
  return count;
}

bool HwModuleManager::isChannelValid(uint8_t moduleId, uint8_t channel) const {
  const HwModuleConfig* cfg = getModuleById(moduleId);
  return cfg != nullptr && channel < cfg->channelCount;
}

bool HwModuleManager::writeChannel(uint8_t moduleId, uint8_t channel, bool state) {
  if (!isValidHwModuleId(moduleId)) return false;
  ModuleSlot& slot = _slots[moduleId - 1];
  if (!slot.config.valid || channel >= slot.config.channelCount) {
    return false;
  }

  const uint32_t bit = (1UL << channel);
  if (state) {
    slot.outputStateMask |= bit;
  } else {
    slot.outputStateMask &= ~bit;
  }

  if (_batching) {
    slot.dirty = true;
  } else {
    flushSlotHardware(slot);
  }
  return true;
}

bool HwModuleManager::getChannelState(uint8_t moduleId, uint8_t channel) const {
  if (!isValidHwModuleId(moduleId)) return false;
  const ModuleSlot& slot = _slots[moduleId - 1];
  if (!slot.config.valid || channel >= slot.config.channelCount) {
    return false;
  }
  return ((slot.outputStateMask >> channel) & 0x01UL) != 0UL;
}

void HwModuleManager::beginBatch() {
  _batching = true;
}

void HwModuleManager::endBatch() {
  if (!_batching) return;
  _batching = false;
  flushAll();
}

void HwModuleManager::flushAll() {
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    if (_slots[i].config.valid && (_slots[i].dirty || !_slots[i].hardwareReady)) {
      if (!_slots[i].hardwareReady) {
        initSlotHardware(_slots[i]);
      } else {
        flushSlotHardware(_slots[i]);
      }
    }
  }
}

void HwModuleManager::printStatus() const {
  Serial.println("========= HW Module Status =========");
  Serial.printf("  Active modules: %d / %d\n", getActiveCount(), MAX_HW_MODULES);
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    const ModuleSlot& slot = _slots[i];
    if (!slot.config.valid) continue;
    Serial.printf("  [mod#%u] %s ch=%u pins=(%d,%d,%d) mask=0x%08lX\n", slot.config.moduleId,
                  moduleKindLabel(slot.config.kind), static_cast<unsigned int>(slot.config.channelCount),
                  slot.config.pins[0], slot.config.pins[1], slot.config.pins[2],
                  static_cast<unsigned long>(slot.outputStateMask));
  }
  Serial.println("====================================");
}

