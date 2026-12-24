#include "BusParsers.h"
#include <AchaemenidBinaryProtocol.generated.h>
#include <Optimization/CompilerTraits.h>
#include <Utilities/logging.h>
#include <cstring>

namespace uniuno {
namespace {

FORCE_INLINE uint16_t readU16LE(const uint8_t* p) noexcept {
  return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

FORCE_INLINE int16_t readI16LE(const uint8_t* p) noexcept {
  return static_cast<int16_t>(readU16LE(p));
}

FORCE_INLINE uint32_t readU32LE(const uint8_t* p) noexcept {
  return static_cast<uint32_t>(p[0]) | (static_cast<uint32_t>(p[1]) << 8) | (static_cast<uint32_t>(p[2]) << 16) |
         (static_cast<uint32_t>(p[3]) << 24);
}

} // namespace

BusParsers::BusParsers(bus::BusEngine* engine) : engine_(engine) {}

bool BusParsers::canHandle(uint8_t cmdType) const {
  return cmdType >= binary_protocol::OPCODE_UPSERT_BUS && cmdType <= binary_protocol::OPCODE_DELETE_BUS_RULE;
}

void BusParsers::handle(const uint8_t* payload, size_t len, IEventDispatcher*) {
  if (UNLIKELY(engine_ == nullptr || payload == nullptr || len == 0U)) {
    return;
  }

  const uint8_t opcode = payload[0];
  switch (opcode) {
  case binary_protocol::OPCODE_UPSERT_BUS: {
    if (len < binary_protocol::UPSERT_BUS_FRAME_SIZE) return;
    bus::BusConfig cfg{};
    cfg.busId = payload[1];
    if (payload[2] > static_cast<uint8_t>(bus::BusKind::Ir)) return;
    cfg.kind = static_cast<bus::BusKind>(payload[2]);
    cfg.flags = payload[3];
    for (uint8_t p = 0; p < bus::BUS_MAX_PINS; ++p) {
      cfg.pins[p] = static_cast<int8_t>(payload[4 + p]);
    }
    cfg.param = readU32LE(payload + 8);
    cfg.valid = true;
    engine_->upsertBus(cfg);
    break;
  }

  case binary_protocol::OPCODE_DELETE_BUS: {
    if (len < binary_protocol::DELETE_BUS_FRAME_SIZE) return;
    const bool cascade = (payload[2] & binary_protocol::BUS_DELETE_CASCADE_FLAG) != 0U;
    engine_->deleteBus(payload[1], cascade);
    break;
  }

  case binary_protocol::OPCODE_UPSERT_BUS_CODE: {
    if (len < binary_protocol::UPSERT_BUS_CODE_HEADER_SIZE) return;
    const uint16_t payloadLen = readU16LE(payload + 11);
    if (payloadLen > ACHAEMENID_BUS_MAX_FRAME_BYTES ||
        binary_protocol::UPSERT_BUS_CODE_HEADER_SIZE + payloadLen > len) {
      return;
    }
    if (payload[3] > static_cast<uint8_t>(bus::BusCodeDirection::TxSend) ||
        payload[4] > static_cast<uint8_t>(bus::BusCodeEncoding::IrRaw)) {
      return;
    }
    bus::BusCodeMeta meta{};
    meta.codeId = payload[1];
    meta.busId = payload[2];
    meta.direction = static_cast<bus::BusCodeDirection>(payload[3]);
    meta.encoding = static_cast<bus::BusCodeEncoding>(payload[4]);
    meta.flags = payload[5];
    meta.targetAddr = payload[6];
    meta.regAddr = payload[7];
    meta.readLen = payload[8];
    meta.pollIntervalMs = readU16LE(payload + 9);
    meta.valid = true;
    engine_->upsertCode(meta, payload + binary_protocol::UPSERT_BUS_CODE_HEADER_SIZE, payloadLen);
    break;
  }

  case binary_protocol::OPCODE_DELETE_BUS_CODE: {
    if (len < binary_protocol::DELETE_BUS_CODE_FRAME_SIZE) return;
    engine_->deleteCode(payload[1]);
    break;
  }

  case binary_protocol::OPCODE_SEND_BUS_CODE: {
    if (len < binary_protocol::SEND_BUS_CODE_FRAME_SIZE) return;
    engine_->enqueueSendCode(payload[1], payload[2]);
    break;
  }

  case binary_protocol::OPCODE_BUS_SEND_RAW: {
    if (len < binary_protocol::BUS_SEND_RAW_HEADER_SIZE) return;
    const uint16_t rawLen = readU16LE(payload + 5);
    if (rawLen > ACHAEMENID_BUS_MAX_FRAME_BYTES || binary_protocol::BUS_SEND_RAW_HEADER_SIZE + rawLen > len) {
      return;
    }
    if (payload[3] > static_cast<uint8_t>(bus::BusCodeEncoding::IrRaw)) return;
    engine_->sendRawImmediate(payload[1], static_cast<bus::BusCodeEncoding>(payload[3]), payload[2], 0U,
                              payload + binary_protocol::BUS_SEND_RAW_HEADER_SIZE, rawLen);
    break;
  }

  case binary_protocol::OPCODE_UPSERT_BUS_RULE: {
    if (len < binary_protocol::UPSERT_BUS_RULE_HEADER_SIZE) return;
    const uint8_t condMeta = payload[10];
    const uint8_t condCount = condMeta & binary_protocol::RULE_CONDITION_COUNT_MASK;
    if (condCount > MAX_RULE_CONDITIONS_PER_ACTION) return;
    const size_t expected = binary_protocol::UPSERT_BUS_RULE_HEADER_SIZE +
                            static_cast<size_t>(condCount) * binary_protocol::RULE_CONDITION_SIZE;
    if (expected > len) return;
    if (payload[5] > static_cast<uint8_t>(bus::BusRuleActionKind::BusSendCode)) return;

    bus::BusRuleEntry rule{};
    rule.ruleId = payload[1];
    rule.busId = payload[2];
    rule.codeId = payload[3];
    rule.flags = payload[4];
    rule.actionKind = static_cast<bus::BusRuleActionKind>(payload[5]);
    rule.targetId = payload[6];
    rule.actionParam = readI16LE(payload + 7);
    rule.delaySec = payload[9];
    rule.conditionCount = condCount;
    rule.conditionLogic = ((condMeta & binary_protocol::RULE_CONDITION_LOGIC_OR_MASK) != 0U) ? 1U : 0U;

    const uint8_t* condPtr = payload + binary_protocol::UPSERT_BUS_RULE_HEADER_SIZE;
    for (uint8_t i = 0; i < condCount; ++i) {
      const uint8_t* c = condPtr + static_cast<size_t>(i) * binary_protocol::RULE_CONDITION_SIZE;
      rule.conditions[i].sourcePin = static_cast<int8_t>(c[0]);
      rule.conditions[i].op = c[1];
      rule.conditions[i].value = readU16LE(c + 2);
      rule.conditions[i].maxValue = readU16LE(c + 4);
      if (!isValidRuleCondition(rule.conditions[i])) {
        WARNINGF(FMT_COMPILE("[BusParsers] Rejected bus rule {:d}: invalid condition {:d}"), rule.ruleId, i);
        return;
      }
    }
    rule.valid = true;
    engine_->upsertRule(rule);
    break;
  }

  case binary_protocol::OPCODE_DELETE_BUS_RULE: {
    if (len < binary_protocol::DELETE_BUS_RULE_FRAME_SIZE) return;
    engine_->deleteRule(payload[1]);
    break;
  }

  default:
    break;
  }
}

} // namespace uniuno

