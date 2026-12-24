#include "NvsHwModuleStorage.h"
#include <Utilities/modern_format.h>
#include "NvsStorageHelper.h"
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

  const char* countKey = nvs_helper::getBankCountKey(bank);
  const char* versionKey = nvs_helper::getBankVersionKey(bank);

  const int count = prefs.getInt(countKey, -1);
  const uint8_t version = prefs.getUChar(versionKey, 0);
  if (version != HW_MODULE_STORAGE_VERSION || count < 0 || count > MAX_HW_MODULES) {
    return false;
  }

  uint16_t seenModMask = 0U;
  char key[8];
  for (int i = 0; i < count; ++i) {
    nvs_helper::formatBankIndexKey(key, bank, i);
    if (prefs.getBytesLength(key) != sizeof(StoredHwModuleV1)) {
      return false;
    }

    StoredHwModuleV1 record{};
    if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record) || !isValidStoredModule(record)) {
      uniuno::fmt_util::serialPrintf("[HwModStorage] Bank %c rejected: invalid module %s\n", bank, key);
      return false;
    }

    const uint16_t modBit = static_cast<uint16_t>(1U << record.moduleId);
    if ((seenModMask & modBit) != 0U) {
      uniuno::fmt_util::serialPrintf("[HwModStorage] Bank %c rejected: duplicate moduleId %u\n", bank, record.moduleId);
      return false;
    }
    seenModMask |= modBit;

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
  const char currentBank = nvs_helper::readActiveBankChar(prefs);
  const char targetBank = (currentBank == 'a') ? 'b' : 'a';
  const char* bankName = (targetBank == 'a') ? "a" : "b";
  char key[8];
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
      uniuno::fmt_util::serialPrintf("[HwModStorage] Refusing invalid module at slot %d\n", i);
      break;
    }

    nvs_helper::formatBankIndexKey(key, targetBank, savedCount);
    if (prefs.putBytes(key, &record, sizeof(record)) != sizeof(record)) {
      writeOk = false;
      break;
    }
    ++savedCount;
  }

  if (writeOk) {
    const char* countKey = nvs_helper::getBankCountKey(targetBank);
    const char* versionKey = nvs_helper::getBankVersionKey(targetBank);
    const int previousBankCount = prefs.getInt(countKey, 0);
    const int cleanupLimit =
        (previousBankCount > savedCount && previousBankCount <= MAX_HW_MODULES) ? previousBankCount : savedCount;
    for (int i = savedCount; i < cleanupLimit; ++i) {
      nvs_helper::formatBankIndexKey(key, targetBank, i);
      prefs.remove(key);
    }

    writeOk = prefs.putInt(countKey, savedCount) == sizeof(int) &&
              prefs.putUChar(versionKey, HW_MODULE_STORAGE_VERSION) == sizeof(uint8_t);
  }

  if (writeOk) {
    writeOk = prefs.putString("active", bankName) > 0;
  }

  prefs.end();
  if (writeOk) {
    uniuno::fmt_util::serialPrintf("[HwModStorage] Saved %d hardware module(s) to NVS bank %c\n", savedCount,
                                   targetBank);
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

  const char active = nvs_helper::readActiveBankChar(prefs);
  if (active == 'a' || active == 'b') {
    const char backup = (active == 'a') ? 'b' : 'a';

    if (loadModuleBank(prefs, active, out)) {
      prefs.end();
      uniuno::fmt_util::serialPrintf("[HwModStorage] Loaded %d hardware module(s) from active NVS bank %c\n",
                                     out.hwModuleCount, active);
      return true;
    }

    if (loadModuleBank(prefs, backup, out)) {
      prefs.end();
      uniuno::fmt_util::serialPrintf("[HwModStorage] Recovered %d hardware module(s) from backup NVS bank %c\n",
                                     out.hwModuleCount, backup);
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
