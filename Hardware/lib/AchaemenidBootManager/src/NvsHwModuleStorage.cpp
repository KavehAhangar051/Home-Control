#include "NvsHwModuleStorage.h"
#include <HwModuleManager.h>
#include <Arduino.h>
#include <cstdio>
#include <cstring>

namespace uniuno {
namespace {

constexpr uint8_t HW_MODULE_STORAGE_VERSION = 1;
constexpr char HW_MOD_NVS_NAMESPACE[] = "AchaemenidMods";

#pragma pack(push, 1)
struct StoredHwModuleV1 {
  uint8_t moduleId;
  uint8_t kind;
  uint8_t channelCount;
  uint8_t param0;
  int8_t pins[MAX_HW_MODULE_PINS];
};
#pragma pack(pop)

static_assert(sizeof(StoredHwModuleV1) == 8, "Unexpected StoredHwModuleV1 layout");

bool isValidStoredModule(const StoredHwModuleV1& r) {
  if (!isValidHwModuleId(r.moduleId)) return false;
  if (r.kind != static_cast<uint8_t>(HW_MODULE_74HC595)) return false;
  if (r.param0 < 1 || r.param0 > MAX_SHIFT_REG_CHIPS) return false;
  if (r.channelCount != static_cast<uint8_t>(r.param0 * 8U)) return false;
  for (uint8_t i = 0; i < 3; ++i) {
    if (!isLocalGpioPin(r.pins[i])) return false;
    // ESP32-Classic GPIO 34..39 are input-only and cannot drive a 74HC595 shift register.
    // ESP32-S3 makes them bidirectional, so they are valid hw-module pins there.
#if !defined(CONFIG_IDF_TARGET_ESP32S3)
    if (r.pins[i] >= 34 && r.pins[i] <= 39) return false;
#endif
  }
  return r.pins[0] != r.pins[1] && r.pins[1] != r.pins[2] && r.pins[0] != r.pins[2];
}

template <typename OutResult> bool loadModuleBank(Preferences& prefs, char bank, OutResult& out) {
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    out.hwModules[i].reset();
  }
  out.hwModuleCount = 0;

  char countKey[8];
  char versionKey[8];
  snprintf(countKey, sizeof(countKey), "%cCount", bank);
  snprintf(versionKey, sizeof(versionKey), "%cVer", bank);

  const int count = prefs.getInt(countKey, -1);
  const uint8_t version = prefs.getUChar(versionKey, 0);
  if (version != HW_MODULE_STORAGE_VERSION || count < 0 || count > MAX_HW_MODULES) {
    return false;
  }

  char key[16];
  for (int i = 0; i < count; ++i) {
    snprintf(key, sizeof(key), "%c%d", bank, i);
    if (prefs.getBytesLength(key) != sizeof(StoredHwModuleV1)) {
      return false;
    }

    StoredHwModuleV1 record{};
    if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record) || !isValidStoredModule(record)) {
      Serial.printf("[HwModStorage] Bank %c rejected: invalid module %s\n", bank, key);
      return false;
    }

    for (int prev = 0; prev < out.hwModuleCount; ++prev) {
      if (out.hwModules[prev].moduleId == record.moduleId) {
        Serial.printf("[HwModStorage] Bank %c rejected: duplicate moduleId %u\n", bank, record.moduleId);
        return false;
      }
    }

    HwModuleConfig& mod = out.hwModules[out.hwModuleCount++];
    mod.reset();
    mod.moduleId = record.moduleId;
    mod.kind = static_cast<HwModuleKind>(record.kind);
    mod.channelCount = record.channelCount;
    mod.param0 = record.param0;
    for (uint8_t p = 0; p < MAX_HW_MODULE_PINS; ++p) {
      mod.pins[p] = record.pins[p];
    }
    mod.valid = true;
  }

  out.hwModulesProvided = true;
  return true;
}

template <typename ModuleProvider> void writeHwModules(Preferences& prefs, ModuleProvider getSlotModule) {
  const String currentBank = prefs.getString("active", "");
  const char targetBank = (currentBank == "a") ? 'b' : 'a';
  const char* bankName = (targetBank == 'a') ? "a" : "b";
  char key[16];
  int savedCount = 0;
  bool writeOk = true;

  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    const HwModuleConfig* mod = getSlotModule(i);
    if (mod == nullptr || !mod->valid) continue;

    StoredHwModuleV1 record{};
    record.moduleId = mod->moduleId;
    record.kind = static_cast<uint8_t>(mod->kind);
    record.channelCount = mod->channelCount;
    record.param0 = mod->param0;
    for (uint8_t p = 0; p < MAX_HW_MODULE_PINS; ++p) {
      record.pins[p] = mod->pins[p];
    }

    if (!isValidStoredModule(record)) {
      writeOk = false;
      Serial.printf("[HwModStorage] Refusing invalid module at slot %d\n", i);
      break;
    }

    snprintf(key, sizeof(key), "%c%d", targetBank, savedCount);
    if (prefs.putBytes(key, &record, sizeof(record)) != sizeof(record)) {
      writeOk = false;
      break;
    }
    ++savedCount;
  }

  if (writeOk) {
    for (int i = savedCount; i < MAX_HW_MODULES; ++i) {
      snprintf(key, sizeof(key), "%c%d", targetBank, i);
      if (prefs.isKey(key)) prefs.remove(key);
    }

    char countKey[8];
    char versionKey[8];
    snprintf(countKey, sizeof(countKey), "%cCount", targetBank);
    snprintf(versionKey, sizeof(versionKey), "%cVer", targetBank);
    writeOk = prefs.putInt(countKey, savedCount) == sizeof(int) &&
              prefs.putUChar(versionKey, HW_MODULE_STORAGE_VERSION) == sizeof(uint8_t);
  }

  if (writeOk) {
    writeOk = prefs.putString("active", bankName) > 0;
  }

  prefs.end();
  if (writeOk) {
    Serial.printf("[HwModStorage] Saved %d hardware module(s) to NVS bank %c\n", savedCount, targetBank);
  } else {
    Serial.println("[HwModStorage] Save failed; previous active NVS bank preserved");
  }
}

template <typename OutResult> bool loadHwModulesImpl(OutResult& out) {
  for (int i = 0; i < MAX_HW_MODULES; ++i) {
    out.hwModules[i].reset();
  }
  out.hwModuleCount = 0;
  out.hwModulesProvided = false;

  Preferences prefs;
  if (!prefs.begin(HW_MOD_NVS_NAMESPACE, true)) {
    return false;
  }

  const String activeBank = prefs.getString("active", "");
  if (activeBank == "a" || activeBank == "b") {
    const char active = activeBank[0];
    const char backup = (active == 'a') ? 'b' : 'a';

    if (loadModuleBank(prefs, active, out)) {
      prefs.end();
      Serial.printf("[HwModStorage] Loaded %d hardware module(s) from active NVS bank %c\n", out.hwModuleCount, active);
      return true;
    }

    if (loadModuleBank(prefs, backup, out)) {
      prefs.end();
      Serial.printf("[HwModStorage] Recovered %d hardware module(s) from backup NVS bank %c\n", out.hwModuleCount,
                    backup);
      return true;
    }
  }

  prefs.end();
  return false;
}

} // namespace

void NvsHwModuleStorage::saveHwModules(const ParseResult& parsed) {
  Preferences prefs;
  if (!prefs.begin(HW_MOD_NVS_NAMESPACE, false)) return;
  writeHwModules(prefs, [&parsed](int slot) -> const HwModuleConfig* { return &parsed.hwModules[slot]; });
}

void NvsHwModuleStorage::saveHwModules(const HwModuleManager& hwModules) {
  Preferences prefs;
  if (!prefs.begin(HW_MOD_NVS_NAMESPACE, false)) return;
  writeHwModules(prefs, [&hwModules](int slot) -> const HwModuleConfig* { return hwModules.getModuleBySlot(slot); });
}

bool NvsHwModuleStorage::loadHwModules(ParseResult& out) {
  return loadHwModulesImpl(out);
}

bool NvsHwModuleStorage::loadHwModules(ConfigHeaderResult& out) {
  return loadHwModulesImpl(out);
}

} // namespace uniuno
