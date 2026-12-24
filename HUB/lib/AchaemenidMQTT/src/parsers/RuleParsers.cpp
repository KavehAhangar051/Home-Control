#include "RuleParsers.h"
#include <AchaemenidBinaryProtocol.generated.h>
#include <AchaemenidConfigProtocol.h>
#include <AppEvents.h>
#include <Utilities/logging.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {

bool RuleParsers::canHandle(uint8_t cmdType) const {
  return cmdType == binary_protocol::OPCODE_UPDATE_RULE || cmdType == binary_protocol::OPCODE_UPDATE_RULE_ANALOG ||
         cmdType == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES ||
         cmdType == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL ||
         cmdType == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL ||
         cmdType == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_V3;
}

void RuleParsers::handle(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (len == 0 || payload == nullptr) return;
  const uint8_t op = payload[0];
  if (op == binary_protocol::OPCODE_UPDATE_RULE || op == binary_protocol::OPCODE_UPDATE_RULE_ANALOG ||
      op == binary_protocol::OPCODE_UPDATE_RULE_CONDITIONAL) {
    parseUpdateRule(payload, len, dispatcher);
  } else if (op == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES ||
             op == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_CONDITIONAL ||
             op == binary_protocol::OPCODE_UPDATE_ANALOG_RANGE_RULES_V3) {
    parseUpdateAnalogRangeRules(payload, len, dispatcher);
  }
}

HOT_PATH void RuleParsers::parseUpdateRule(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher) {
  if (payload == nullptr || dispatcher == nullptr || len < binary_protocol::RULE_FRAME_MIN_SIZE) return;

  auto evt = uniuno::ruleEventPool().acquireOrHeap();
  if (!evt) {
    WARNING("[MQTT Handler] Out of memory acquiring UPDATE_RULE event");
    return;
  }

  if (!rule_codec::parseBinaryRuleUpdate(payload, len, evt->pin, evt->rule)) {
    WARNINGF(FMT_COMPILE("[MQTT Handler] Rejected binary rule frame (0x{:02X}, len={:d})"), payload[0],
             static_cast<unsigned int>(len));
    return;
  }

  dispatcher->dispatch(*evt);
  INFOF(FMT_COMPILE("[MQTT Handler] Binary Update Rule (0x{:02X}): input_gpio={:d} high={:d} low={:d} active={:d}"),
        payload[0], evt->pin, evt->rule.highActionCount, evt->rule.lowActionCount, evt->rule.active);
}

HOT_PATH void RuleParsers::parseUpdateAnalogRangeRules(const uint8_t* payload, size_t len,
                                                       IEventDispatcher* dispatcher) {
  if (payload == nullptr || dispatcher == nullptr || len < binary_protocol::ANALOG_RANGE_HEADER_SIZE) return;

  auto evt = uniuno::ruleEventPool().acquireOrHeap();
  if (!evt) {
    WARNING("[MQTT Handler] Out of memory acquiring UPDATE_ANALOG_RANGE_RULES event");
    return;
  }

  if (!rule_codec::parseBinaryAnalogRangeUpdate(payload, len, evt->pin, evt->rule)) {
    WARNINGF(FMT_COMPILE("[MQTT Handler] Rejected binary analog range frame (0x{:02X}, len={:d})"), payload[0],
             static_cast<unsigned int>(len));
    return;
  }

  dispatcher->dispatch(*evt);
  INFOF(FMT_COMPILE(
            "[MQTT Handler] Binary Update Analog Range Rules (0x{:02X}): input_gpio={:d} ranges={:d} active={:d}"),
        payload[0], evt->pin, static_cast<unsigned int>(evt->rule.analogRangeCount), evt->rule.active);
}

} // namespace uniuno
