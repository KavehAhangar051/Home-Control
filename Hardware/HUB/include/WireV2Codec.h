#pragma once

#include <AchaemenidBinaryProtocol.generated.h>
#include <Optimization/CompilerTraits.h>
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace uniuno {
namespace wire_v2 {

FORCE_INLINE uint16_t readU16LE(const uint8_t* p) noexcept {
  return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

FORCE_INLINE int16_t readI16LE(const uint8_t* p) noexcept {
  return static_cast<int16_t>(readU16LE(p));
}

FORCE_INLINE void writeU16LE(uint8_t* p, uint16_t v) noexcept {
  p[0] = static_cast<uint8_t>(v & 0xFFU);
  p[1] = static_cast<uint8_t>((v >> 8) & 0xFFU);
}

/**
 * @brief Encode v2 PIN_STATE (0x90): 3B digital or 5B analog.
 *        [0x90][state:1|pin:7][origin:3|hasVal:1|res:4][opt val:u16LE]
 */
FORCE_INLINE size_t encodePinState(uint8_t* out, uint8_t pin, bool state, uint8_t origin, int16_t analogVal,
                                   uint8_t res) noexcept {
  const bool hasVal = (analogVal >= 0);
  out[0] = binary_protocol::OPCODE_V2_PIN_STATE;
  out[1] = static_cast<uint8_t>((pin & binary_protocol::V2_PIN_MASK) | (state ? binary_protocol::V2_STATE_BIT : 0U));
  out[2] = static_cast<uint8_t>(((origin & 0x07U) << 5) | (hasVal ? binary_protocol::V2_STATE_FLAG_HAS_VAL : 0U) |
                                (res & 0x0FU));
  if (hasVal) {
    writeU16LE(out + 3, static_cast<uint16_t>(analogVal));
    return binary_protocol::V2_PIN_STATE_ANALOG_SIZE;
  }
  return binary_protocol::V2_PIN_STATE_BASE_SIZE;
}

/**
 * @brief Encode v2 CMD_ACK (0x91): 3B digital or 5B analog.
 *        [0x91][ok:1|pin:7][state:1|hasVal:1|res:4|rsv:2][opt val:u16LE]
 */
FORCE_INLINE size_t encodeCmdAck(uint8_t* out, uint8_t pin, bool ok, bool state, int16_t analogVal,
                                 uint8_t res) noexcept {
  const bool hasVal = (analogVal >= 0);
  out[0] = binary_protocol::OPCODE_V2_CMD_ACK;
  out[1] = static_cast<uint8_t>((pin & binary_protocol::V2_PIN_MASK) | (ok ? binary_protocol::V2_ACK_OK_BIT : 0U));
  out[2] = static_cast<uint8_t>((state ? binary_protocol::V2_STATE_BIT : 0U) | (hasVal ? 0x40U : 0U) |
                                ((res & 0x0FU) << 2));
  if (hasVal) {
    writeU16LE(out + 3, static_cast<uint16_t>(analogVal));
    return binary_protocol::V2_CMD_ACK_ANALOG_SIZE;
  }
  return binary_protocol::V2_CMD_ACK_BASE_SIZE;
}

/**
 * @brief Encode v2 FX_STATUS (0x92): 3B.
 *        [0x92][active:1|fxFade:1|rsv:6][pin:u8]
 */
FORCE_INLINE size_t encodeFxStatus(uint8_t* out, uint8_t pin, bool active, bool isFade) noexcept {
  out[0] = binary_protocol::OPCODE_V2_FX_STATUS;
  out[1] = static_cast<uint8_t>((active ? binary_protocol::V2_FX_ACTIVE_BIT : 0U) |
                                (isFade ? binary_protocol::V2_FX_FADE_BIT : 0U));
  out[2] = pin;
  return binary_protocol::V2_FX_STATUS_SIZE;
}

/**
 * @brief Encode v2 AUX_ACK delete (0x93): 2B.
 */
FORCE_INLINE size_t encodeAuxAckDelete(uint8_t* out, uint8_t nodeId, bool ok) noexcept {
  out[0] = binary_protocol::OPCODE_V2_AUX_ACK;
  out[1] = static_cast<uint8_t>(binary_protocol::V2_AUX_ACK_DELETE_BIT |
                                (ok ? binary_protocol::V2_AUX_ACK_OK_BIT : 0U) | (nodeId & 0x3FU));
  return binary_protocol::V2_AUX_ACK_DELETE_SIZE;
}

/**
 * @brief Encode v2 AUX_ACK upsert (0x93): 10B.
 */
FORCE_INLINE size_t encodeAuxAckUpsert(uint8_t* out, uint8_t nodeId, bool ok, const uint8_t mac[6], uint8_t cap,
                                       uint8_t chip) noexcept {
  out[0] = binary_protocol::OPCODE_V2_AUX_ACK;
  out[1] = static_cast<uint8_t>((ok ? binary_protocol::V2_AUX_ACK_OK_BIT : 0U) | (nodeId & 0x3FU));
  std::memcpy(out + 2, mac, 6);
  out[8] = cap;
  out[9] = chip;
  return binary_protocol::V2_AUX_ACK_UPSERT_SIZE;
}

/**
 * @brief Encode v2 IR_LEARNED (0x95): 5B header + raw bytes.
 */
FORCE_INLINE size_t encodeIrLearned(uint8_t* out, size_t outCap, uint8_t busId, uint8_t enc, const uint8_t* data,
                                    uint16_t dataLen) noexcept {
  if (out == nullptr || data == nullptr || outCap < binary_protocol::V2_IR_LEARNED_HEADER_SIZE) return 0U;
  const size_t maxBytes = outCap - binary_protocol::V2_IR_LEARNED_HEADER_SIZE;
  const uint16_t copyLen = static_cast<uint16_t>(dataLen > maxBytes ? maxBytes : dataLen);
  out[0] = binary_protocol::OPCODE_V2_IR_LEARNED;
  out[1] = busId;
  out[2] = enc;
  writeU16LE(out + 3, copyLen);
  std::memcpy(out + 5, data, copyLen);
  return binary_protocol::V2_IR_LEARNED_HEADER_SIZE + copyLen;
}

/**
 * @brief Encode v2 PONG (0x96): 1B.
 */
FORCE_INLINE size_t encodePong(uint8_t* out) noexcept {
  out[0] = binary_protocol::OPCODE_V2_PONG;
  return binary_protocol::V2_PONG_SIZE;
}

} // namespace wire_v2
} // namespace uniuno

