#include "NvsAuxNodeStorage.h"
#include <Utilities/modern_format.h>
#include "NvsStorageHelper.h"
#include <AuxNodeManager.h>
#include <Arduino.h>
#include <cstdio>
#include <cstring>

namespace uniuno {
namespace {

constexpr uint8_t AUX_NODE_STORAGE_VERSION = 1;
constexpr char AUX_NVS_NAMESPACE[] = "AchaemenidNodes";

#pragma pack(push, 1)
struct StoredAuxNodeV1 {
  uint8_t nodeId;
  uint8_t mac[6];
  uint8_t pinCapacity;
  uint8_t chipType;
  uint8_t reserved;
  char name[32];
};
#pragma pack(pop)

static_assert(sizeof(StoredAuxNodeV1) == 42, "Unexpected StoredAuxNodeV1 layout");

template <typename OutResult> bool loadAuxBank(Preferences& prefs, char bank, OutResult& out) {
  for (int i = 0; i < MAX_AUX_NODES; ++i) {
    out.auxNodes[i].reset();
  }
  out.auxNodeCount = 0;

  const char* countKey = nvs_helper::getBankCountKey(bank);
  const char* versionKey = nvs_helper::getBankVersionKey(bank);

  const int count = prefs.getInt(countKey, -1);
  const uint8_t version = prefs.getUChar(versionKey, 0);
  if (version != AUX_NODE_STORAGE_VERSION || count < 0 || count > MAX_AUX_NODES) {
    return false;
  }

  uint32_t seenNodeMask = 0U;
  char key[8];
  for (int i = 0; i < count; ++i) {
    nvs_helper::formatBankIndexKey(key, bank, i);
    if (prefs.getBytesLength(key) != sizeof(StoredAuxNodeV1)) {
      uniuno::fmt_util::serialPrintf("[NodeStorage] Bank %c rejected: invalid size for %s\n", bank, key);
      return false;
    }

    StoredAuxNodeV1 record{};
    if (prefs.getBytes(key, &record, sizeof(record)) != sizeof(record)) {
      uniuno::fmt_util::serialPrintf("[NodeStorage] Bank %c rejected: failed reading %s\n", bank, key);
      return false;
    }

    const bool nameTerminated = memchr(record.name, '\0', sizeof(record.name)) != nullptr;
    if (!nameTerminated || !isValidAuxNodeId(record.nodeId) || !isValidUnicastMac(record.mac) ||
        record.pinCapacity < 1 || record.pinCapacity > MAX_AUX_NODE_PIN_CAPACITY ||
        record.chipType > static_cast<uint8_t>(AUX_CHIP_MAX)) {
      uniuno::fmt_util::serialPrintf("[NodeStorage] Bank %c rejected: invalid node record %s\n", bank, key);
      return false;
    }

    const uint32_t nodeBit = 1UL << record.nodeId;
    if ((seenNodeMask & nodeBit) != 0U) {
      uniuno::fmt_util::serialPrintf("[NodeStorage] Bank %c rejected: duplicate nodeId or MAC in %s\n", bank, key);
      return false;
    }
    for (int prev = 0; prev < out.auxNodeCount; ++prev) {
      if (macEquals(out.auxNodes[prev].mac, record.mac)) {
        uniuno::fmt_util::serialPrintf("[NodeStorage] Bank %c rejected: duplicate nodeId or MAC in %s\n", bank, key);
        return false;
      }
    }
    seenNodeMask |= nodeBit;

    AuxNodeConfig& node = out.auxNodes[out.auxNodeCount++];
    node.reset();
    node.nodeId = record.nodeId;
    memcpy(node.mac, record.mac, 6);
    node.pinCapacity = record.pinCapacity;
    node.chipType = static_cast<AuxChipType>(record.chipType);
    strlcpy(node.name, record.name, sizeof(node.name));
    node.online = false;
    node.valid = true;
  }

  out.auxNodesProvided = true;
  return true;
}

template <typename NodeProvider> void writeAuxNodes(Preferences& prefs, NodeProvider getSlotNode) {
  const char currentBank = nvs_helper::readActiveBankChar(prefs);
  const char targetBank = (currentBank == 'a') ? 'b' : 'a';
  const char* bankName = (targetBank == 'a') ? "a" : "b";
  char key[8];
  int savedCount = 0;
  bool writeOk = true;

  for (int i = 0; i < MAX_AUX_NODES; ++i) {
    const AuxNodeConfig* node = getSlotNode(i);
    if (node == nullptr || !node->valid) continue;
    if (savedCount >= MAX_AUX_NODES) {
      writeOk = false;
      break;
    }

    if (!isValidAuxNodeId(node->nodeId) || !isValidUnicastMac(node->mac) || node->pinCapacity < 1 ||
        node->pinCapacity > MAX_AUX_NODE_PIN_CAPACITY) {
      writeOk = false;
      uniuno::fmt_util::serialPrintf("[NodeStorage] Refusing invalid aux node at slot %d\n", i);
      break;
    }

    StoredAuxNodeV1 record{};
    record.nodeId = node->nodeId;
    memcpy(record.mac, node->mac, 6);
    record.pinCapacity = node->pinCapacity;
    record.chipType = (static_cast<uint8_t>(node->chipType) <= static_cast<uint8_t>(AUX_CHIP_MAX))
                          ? static_cast<uint8_t>(node->chipType)
                          : static_cast<uint8_t>(AUX_CHIP_UNKNOWN);
    record.reserved = 0;
    strlcpy(record.name, node->name, sizeof(record.name));

    nvs_helper::formatBankIndexKey(key, targetBank, savedCount);
    if (prefs.putBytes(key, &record, sizeof(record)) != sizeof(record)) {
      writeOk = false;
      uniuno::fmt_util::serialPrintf("[NodeStorage] Failed writing record %s\n", key);
      break;
    }
    ++savedCount;
  }

  if (writeOk) {
    const char* countKey = nvs_helper::getBankCountKey(targetBank);
    const char* versionKey = nvs_helper::getBankVersionKey(targetBank);
    const int previousBankCount = prefs.getInt(countKey, 0);
    const int cleanupLimit =
        (previousBankCount > savedCount && previousBankCount <= MAX_AUX_NODES) ? previousBankCount : savedCount;
    for (int i = savedCount; i < cleanupLimit; ++i) {
      nvs_helper::formatBankIndexKey(key, targetBank, i);
      prefs.remove(key);
    }

    writeOk = prefs.putInt(countKey, savedCount) == sizeof(int) &&
              prefs.putUChar(versionKey, AUX_NODE_STORAGE_VERSION) == sizeof(uint8_t);
  }

  if (writeOk) {
    writeOk = prefs.putString("active", bankName) > 0;
  }

  prefs.end();
  if (writeOk) {
    uniuno::fmt_util::serialPrintf("[NodeStorage] Saved %d auxiliary ESP node(s) to NVS bank %c\n", savedCount,
                                   targetBank);
  } else {
    Serial.println("[NodeStorage] Save failed; previous active NVS bank was preserved");
  }
}

template <typename OutResult> bool loadAuxNodesImpl(OutResult& out) {
  for (int i = 0; i < MAX_AUX_NODES; ++i) {
    out.auxNodes[i].reset();
  }
  out.auxNodeCount = 0;
  out.auxNodesProvided = false;

  Preferences prefs;
  if (!prefs.begin(AUX_NVS_NAMESPACE, true)) {
    return false;
  }

  const char active = nvs_helper::readActiveBankChar(prefs);
  if (active == 'a' || active == 'b') {
    const char backup = (active == 'a') ? 'b' : 'a';

    if (loadAuxBank(prefs, active, out)) {
      prefs.end();
      uniuno::fmt_util::serialPrintf("[NodeStorage] Loaded %d auxiliary ESP node(s) from active NVS bank %c\n",
                                     out.auxNodeCount, active);
      return true;
    }

    uniuno::fmt_util::serialPrintf("[NodeStorage] Active bank %c is invalid; checking backup bank %c\n", active,
                                   backup);
    if (loadAuxBank(prefs, backup, out)) {
      prefs.end();
      uniuno::fmt_util::serialPrintf("[NodeStorage] Recovered %d auxiliary ESP node(s) from backup NVS bank %c\n",
                                     out.auxNodeCount, backup);
      return true;
    }
  }

  prefs.end();
  for (int i = 0; i < MAX_AUX_NODES; ++i) {
    out.auxNodes[i].reset();
  }
  out.auxNodeCount = 0;
  out.auxNodesProvided = false;
  return false;
}

} // namespace

void NvsAuxNodeStorage::saveAuxNodes(const ParseResult& parsed) {
  Preferences prefs;
  if (!prefs.begin(AUX_NVS_NAMESPACE, false)) {
    Serial.println("[NodeStorage] Failed to open AuxNode Preferences for writing");
    return;
  }
  writeAuxNodes(prefs, [&parsed](int slot) -> const AuxNodeConfig* { return &parsed.auxNodes[slot]; });
}

void NvsAuxNodeStorage::saveAuxNodes(const AuxNodeManager& auxNodes) {
  Preferences prefs;
  if (!prefs.begin(AUX_NVS_NAMESPACE, false)) {
    Serial.println("[NodeStorage] Failed to open AuxNode Preferences for writing");
    return;
  }
  writeAuxNodes(prefs, [&auxNodes](int slot) -> const AuxNodeConfig* { return auxNodes.getNodeBySlot(slot); });
}

bool NvsAuxNodeStorage::loadAuxNodes(ParseResult& out) {
  return loadAuxNodesImpl(out);
}

bool NvsAuxNodeStorage::loadAuxNodes(ConfigHeaderResult& out) {
  return loadAuxNodesImpl(out);
}

} // namespace uniuno
