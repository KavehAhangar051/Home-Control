#include "NvsBusStorage.h"
#include "NvsStorageHelper.h"
#include <Utilities/logging.h>
#include <cstring>

namespace uniuno {
namespace {

constexpr uint8_t BUS_STORAGE_VERSION = 1U;
constexpr char BUS_NVS_NAMESPACE[] = "AchaemenidBus";

#pragma pack(push, 1)
struct StoredBusV1 {
  uint8_t busId;
  uint8_t kind;
  uint8_t flags;
  int8_t pins[bus::BUS_MAX_PINS];
  uint32_t param;
};

struct StoredBusCodeHeaderV1 {
  uint8_t codeId;
  uint8_t busId;
  uint8_t direction;
  uint8_t encoding;
  uint8_t flags;
  uint8_t targetAddr;
  uint8_t regAddr;
  uint8_t readLen;
  uint16_t pollIntervalMs;
  uint16_t payloadLen;
};

struct StoredBusRuleV1 {
  uint8_t ruleId;
  uint8_t busId;
  uint8_t codeId;
  uint8_t flags;
  uint8_t actionKind;
  uint8_t targetId;
  int16_t actionParam;
  uint8_t delaySec;
  uint8_t conditionCount;
  uint8_t conditionLogic;
  RuleCondition conditions[MAX_RULE_CONDITIONS_PER_ACTION];
};
#pragma pack(pop)

void makeKey(char* out, char bank, char section, int index) {
  out[0] = bank;
  out[1] = section;
  if (index < 10) {
    out[2] = static_cast<char>('0' + index);
    out[3] = '\0';
    return;
  }
  const uint32_t u = static_cast<uint32_t>(index);
  const uint32_t tens = (u * 205U) >> 11;
  out[2] = static_cast<char>('0' + tens);
  out[3] = static_cast<char>('0' + (u - tens * 10U));
  out[4] = '\0';
}

const char* countKey(char bank, char section) {
  if (section == 'u') return (bank == 'a') ? "auCnt" : "buCnt";
  if (section == 'c') return (bank == 'a') ? "acCnt" : "bcCnt";
  return (bank == 'a') ? "arCnt" : "brCnt";
}

bool loadBank(Preferences& prefs, char bank, bus::BusEngine& engine) {
  if (prefs.getUChar(nvs_helper::getBankVersionKey(bank), 0U) != BUS_STORAGE_VERSION) {
    return false;
  }
  const int busCount = prefs.getInt(countKey(bank, 'u'), -1);
  const int codeCount = prefs.getInt(countKey(bank, 'c'), -1);
  const int ruleCount = prefs.getInt(countKey(bank, 'r'), -1);
  if (busCount < 0 || busCount > ACHAEMENID_BUS_MAX_BUSES || codeCount < 0 || codeCount > ACHAEMENID_BUS_MAX_CODES ||
      ruleCount < 0 || ruleCount > ACHAEMENID_BUS_MAX_RULES) {
    return false;
  }

  char key[8];
  for (int i = 0; i < busCount; ++i) {
    makeKey(key, bank, 'u', i);
    StoredBusV1 rec{};
    if (prefs.getBytesLength(key) != sizeof(rec) || prefs.getBytes(key, &rec, sizeof(rec)) != sizeof(rec)) {
      return false;
    }
    bus::BusConfig cfg{};
    cfg.busId = rec.busId;
    cfg.kind = static_cast<bus::BusKind>(rec.kind);
    cfg.flags = rec.flags;
    for (uint8_t p = 0; p < bus::BUS_MAX_PINS; ++p) cfg.pins[p] = rec.pins[p];
    cfg.param = rec.param;
    cfg.valid = true;
    engine.upsertBus(cfg, false);
  }

  uint8_t codeBlob[sizeof(StoredBusCodeHeaderV1) + ACHAEMENID_BUS_MAX_FRAME_BYTES];
  for (int i = 0; i < codeCount; ++i) {
    makeKey(key, bank, 'c', i);
    const size_t blobLen = prefs.getBytesLength(key);
    if (blobLen < sizeof(StoredBusCodeHeaderV1) || blobLen > sizeof(codeBlob) ||
        prefs.getBytes(key, codeBlob, blobLen) != blobLen) {
      return false;
    }
    StoredBusCodeHeaderV1 hdr{};
    std::memcpy(&hdr, codeBlob, sizeof(hdr));
    if (hdr.payloadLen > ACHAEMENID_BUS_MAX_FRAME_BYTES || sizeof(hdr) + hdr.payloadLen != blobLen) {
      return false;
    }
    bus::BusCodeMeta meta{};
    meta.codeId = hdr.codeId;
    meta.busId = hdr.busId;
    meta.direction = static_cast<bus::BusCodeDirection>(hdr.direction);
    meta.encoding = static_cast<bus::BusCodeEncoding>(hdr.encoding);
    meta.flags = hdr.flags;
    meta.targetAddr = hdr.targetAddr;
    meta.regAddr = hdr.regAddr;
    meta.readLen = hdr.readLen;
    meta.pollIntervalMs = hdr.pollIntervalMs;
    meta.valid = true;
    engine.upsertCode(meta, codeBlob + sizeof(hdr), hdr.payloadLen, false);
  }

  for (int i = 0; i < ruleCount; ++i) {
    makeKey(key, bank, 'r', i);
    StoredBusRuleV1 rec{};
    if (prefs.getBytesLength(key) != sizeof(rec) || prefs.getBytes(key, &rec, sizeof(rec)) != sizeof(rec)) {
      return false;
    }
    bus::BusRuleEntry rule{};
    rule.ruleId = rec.ruleId;
    rule.busId = rec.busId;
    rule.codeId = rec.codeId;
    rule.flags = rec.flags;
    rule.actionKind = static_cast<bus::BusRuleActionKind>(rec.actionKind);
    rule.targetId = rec.targetId;
    rule.actionParam = rec.actionParam;
    rule.delaySec = rec.delaySec;
    rule.conditionCount = rec.conditionCount;
    rule.conditionLogic = rec.conditionLogic;
    for (uint8_t c = 0; c < MAX_RULE_CONDITIONS_PER_ACTION; ++c) rule.conditions[c] = rec.conditions[c];
    rule.valid = true;
    engine.upsertRule(rule, false);
  }

  return true;
}

} // namespace

bool NvsBusStorage::saveAll(const bus::BusEngine& engine) {
  Preferences prefs;
  if (!prefs.begin(BUS_NVS_NAMESPACE, false)) {
    return false;
  }

  const char currentBank = nvs_helper::readActiveBankChar(prefs);
  const char targetBank = (currentBank == 'a') ? 'b' : 'a';
  char key[8];
  bool ok = true;

  int busSaved = 0;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_BUSES && ok; ++i) {
    const bus::BusConfig* b = engine.getBusBySlot(i);
    if (b == nullptr) continue;
    StoredBusV1 rec{};
    rec.busId = b->busId;
    rec.kind = static_cast<uint8_t>(b->kind);
    rec.flags = b->flags;
    for (uint8_t p = 0; p < bus::BUS_MAX_PINS; ++p) rec.pins[p] = b->pins[p];
    rec.param = b->param;
    makeKey(key, targetBank, 'u', busSaved++);
    ok = (prefs.putBytes(key, &rec, sizeof(rec)) == sizeof(rec));
  }

  int codeSaved = 0;
  uint8_t codeBlob[sizeof(StoredBusCodeHeaderV1) + ACHAEMENID_BUS_MAX_FRAME_BYTES];
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_CODES && ok; ++i) {
    const bus::BusCodeMeta* c = engine.getCodeBySlot(i);
    if (c == nullptr) continue;
    StoredBusCodeHeaderV1 hdr{};
    hdr.codeId = c->codeId;
    hdr.busId = c->busId;
    hdr.direction = static_cast<uint8_t>(c->direction);
    hdr.encoding = static_cast<uint8_t>(c->encoding);
    hdr.flags = c->flags;
    hdr.targetAddr = c->targetAddr;
    hdr.regAddr = c->regAddr;
    hdr.readLen = c->readLen;
    hdr.pollIntervalMs = c->pollIntervalMs;
    hdr.payloadLen = c->length;
    std::memcpy(codeBlob, &hdr, sizeof(hdr));
    if (c->length > 0U) {
      const uint8_t* payload = engine.getCodePayload(*c);
      if (payload == nullptr) {
        ok = false;
        break;
      }
      std::memcpy(codeBlob + sizeof(hdr), payload, c->length);
    }
    const size_t total = sizeof(hdr) + c->length;
    makeKey(key, targetBank, 'c', codeSaved++);
    ok = (prefs.putBytes(key, codeBlob, total) == total);
  }

  int ruleSaved = 0;
  for (size_t i = 0; i < ACHAEMENID_BUS_MAX_RULES && ok; ++i) {
    const bus::BusRuleEntry* r = engine.getRuleBySlot(i);
    if (r == nullptr) continue;
    StoredBusRuleV1 rec{};
    rec.ruleId = r->ruleId;
    rec.busId = r->busId;
    rec.codeId = r->codeId;
    rec.flags = r->flags;
    rec.actionKind = static_cast<uint8_t>(r->actionKind);
    rec.targetId = r->targetId;
    rec.actionParam = r->actionParam;
    rec.delaySec = r->delaySec;
    rec.conditionCount = r->conditionCount;
    rec.conditionLogic = r->conditionLogic;
    for (uint8_t c = 0; c < MAX_RULE_CONDITIONS_PER_ACTION; ++c) rec.conditions[c] = r->conditions[c];
    makeKey(key, targetBank, 'r', ruleSaved++);
    ok = (prefs.putBytes(key, &rec, sizeof(rec)) == sizeof(rec));
  }

  if (ok) {
    ok = prefs.putInt(countKey(targetBank, 'u'), busSaved) == sizeof(int) &&
         prefs.putInt(countKey(targetBank, 'c'), codeSaved) == sizeof(int) &&
         prefs.putInt(countKey(targetBank, 'r'), ruleSaved) == sizeof(int) &&
         prefs.putUChar(nvs_helper::getBankVersionKey(targetBank), BUS_STORAGE_VERSION) == sizeof(uint8_t) &&
         prefs.putString("active", (targetBank == 'a') ? "a" : "b") == 1;
  }

  prefs.end();
  if (ok) {
    INFOF(FMT_COMPILE("[BusStorage] Saved bank {} (buses={:d} codes={:d} rules={:d} arena={:d} B)"), targetBank,
          busSaved, codeSaved, ruleSaved, static_cast<unsigned>(engine.arenaUsedBytes()));
  } else {
    WARNING("[BusStorage] Failed to save bus bank; previous bank preserved");
  }
  return ok;
}

bool NvsBusStorage::loadAll(bus::BusEngine& engine) {
  Preferences prefs;
  if (!prefs.begin(BUS_NVS_NAMESPACE, true)) {
    return false;
  }
  const char active = nvs_helper::readActiveBankChar(prefs);
  bool loaded = false;
  if (active == 'a' || active == 'b') {
    loaded = loadBank(prefs, active, engine);
    if (!loaded) {
      loaded = loadBank(prefs, (active == 'a') ? 'b' : 'a', engine);
    }
  }
  prefs.end();
  if (loaded) {
    INFOF(FMT_COMPILE("[BusStorage] Loaded buses={:d} codes={:d} rules={:d} arena={:d}/{:d} B"),
          static_cast<unsigned>(engine.activeBusCount()), static_cast<unsigned>(engine.activeCodeCount()),
          static_cast<unsigned>(engine.activeRuleCount()), static_cast<unsigned>(engine.arenaUsedBytes()),
          static_cast<unsigned>(engine.arenaCapacityBytes()));
  }
  return loaded;
}

} // namespace uniuno

