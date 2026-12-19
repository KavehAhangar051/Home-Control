/**
 * @file AsyncMqttAsm.h
 * @brief Low-level Xtensa LX6/LX7 assembly and hardware-accelerated primitives for AsyncMqttClient.
 * @author uniuno
 *
 * PURPOSE: Accelerate MQTT 3.1.1 protocol hot paths using Xtensa hardware instructions
 *          with zero pipeline stalls and portable C++14 fallbacks for host native tests.
 *
 * PRIMITIVES:
 *   - fast_millis(): Division-free FreeRTOS 1000 Hz tick timestamp (avoids 64-bit __udivdi3).
 *   - asm_min() / asm_min_u32(): 1-cycle Xtensa hardware `minu` instruction.
 *   - asm_extract_header() / asm_extract_publish_flags(): 1-cycle Xtensa `extui` bit-field extraction.
 *   - asm_load_be16() / asm_store_be16(): Unaligned-safe big-endian 16-bit network integer I/O.
 *   - asm_pack_ack4_u32(): Single-word 4-byte MQTT ACK wire encoder for zero-copy TCP TX.
 *   - asm_next_packet_id(): Branchless 1..65535 Packet ID generator (skips forbidden 0).
 *   - asm_find_u16(): Tight Xtensa `l16ui` register-loop scanner for pending QoS 2 packet IDs.
 *   - asm_strlen(): 4-byte aligned Mycroft word-wise string length scanner.
 */

#pragma once

#include <cstddef>
#include <cstdint>
#ifdef ESP32
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#elif defined(LIBRETINY)
#include "FreeRTOS.h"
#include "task.h"
#endif
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaMemAsm.h>

namespace uniuno {
namespace asyncmqtt_asm {

/**
 * @brief Division-free millisecond timestamp using FreeRTOS 1000 Hz tick count.
 */
FORCE_INLINE uint32_t fast_millis() {
#if (defined(ESP32) || defined(LIBRETINY)) && defined(CONFIG_FREERTOS_HZ) && (CONFIG_FREERTOS_HZ == 1000)
  return static_cast<uint32_t>(xTaskGetTickCount());
#elif (defined(ESP32) || defined(LIBRETINY)) && defined(portTICK_PERIOD_MS)
  return static_cast<uint32_t>(xTaskGetTickCount() * portTICK_PERIOD_MS);
#else
  return 0U;
#endif
}

/**
 * @brief Fast 4-byte aligned string length scanner (handles nullptr safely).
 */
FORCE_INLINE size_t asm_strlen(const char* str) {
  return uniuno::xtensa_asm::asm_strlen(str);
}

/**
 * @brief Single-cycle branchless unsigned minimum using Xtensa hardware `minu`.
 */
FORCE_INLINE size_t asm_min(size_t a, size_t b) {
#if defined(__XTENSA__) && (!defined(XCHAL_HAVE_MINMAX) || XCHAL_HAVE_MINMAX)
  size_t res;
  asm("minu %[res], %[a], %[b]" : [res] "=r"(res) : [a] "r"(a), [b] "r"(b));
  return res;
#else
  return (a < b) ? a : b;
#endif
}

/**
 * @brief Single-cycle branchless unsigned 32-bit minimum using Xtensa hardware `minu`.
 */
FORCE_INLINE uint32_t asm_min_u32(uint32_t a, uint32_t b) {
#if defined(__XTENSA__) && (!defined(XCHAL_HAVE_MINMAX) || XCHAL_HAVE_MINMAX)
  uint32_t res;
  asm("minu %[res], %[a], %[b]" : [res] "=r"(res) : [a] "r"(a), [b] "r"(b));
  return res;
#else
  return (a < b) ? a : b;
#endif
}

/**
 * @brief 1-cycle MQTT fixed header nibble extraction using Xtensa `extui`.
 * Extracts Packet Type (bits 7:4) and Header Flags (bits 3:0).
 */
template <typename TType, typename TFlags>
FORCE_INLINE void asm_extract_header(uint8_t byte, TType& type, TFlags& flags) {
#if defined(__XTENSA__)
  uint32_t raw = byte;
  uint32_t t;
  uint32_t f;
  asm("extui %[t], %[b], 4, 4\n\t"
      "extui %[f], %[b], 0, 4"
      : [t] "=&r"(t), [f] "=r"(f)
      : [b] "r"(raw));
  type = static_cast<TType>(t);
  flags = static_cast<TFlags>(f);
#else
  type = static_cast<TType>(byte >> 4);
  flags = static_cast<TFlags>(byte & 0x0FU);
#endif
}

/**
 * @brief Extracts MQTT PUBLISH header flags (DUP bit 3, QoS bits 2:1, RETAIN bit 0) via Xtensa `extui`.
 */
FORCE_INLINE void asm_extract_publish_flags(uint8_t flags, bool& dup, uint8_t& qos, bool& retain) {
#if defined(__XTENSA__)
  uint32_t raw = flags;
  uint32_t d;
  uint32_t q;
  uint32_t r;
  asm("extui %[d], %[f], 3, 1\n\t"
      "extui %[q], %[f], 1, 2\n\t"
      "extui %[r], %[f], 0, 1"
      : [d] "=&r"(d), [q] "=&r"(q), [r] "=r"(r)
      : [f] "r"(raw));
  dup = (d != 0U);
  qos = static_cast<uint8_t>(q);
  retain = (r != 0U);
#else
  dup = (flags & 0x08U) != 0U;
  qos = static_cast<uint8_t>((flags >> 1) & 0x03U);
  retain = (flags & 0x01U) != 0U;
#endif
}

/**
 * @brief Fast 16-bit big-endian network integer composition.
 */
FORCE_INLINE uint16_t asm_make_uint16(uint8_t msb, uint8_t lsb) {
  return static_cast<uint16_t>((static_cast<uint16_t>(msb) << 8) | lsb);
}

/**
 * @brief Unaligned-safe 16-bit big-endian network integer load from wire buffer.
 */
FORCE_INLINE uint16_t asm_load_be16(const uint8_t* ptr) {
  return static_cast<uint16_t>((static_cast<uint16_t>(ptr[0]) << 8) | ptr[1]);
}

/**
 * @brief Fast 16-bit network integer splitting into network byte order (MSB, LSB).
 */
FORCE_INLINE void asm_split_uint16(uint16_t val, char& msb, char& lsb) {
  msb = static_cast<char>(val >> 8);
  lsb = static_cast<char>(val & 0xFFU);
}

/**
 * @brief Unaligned-safe 16-bit big-endian network integer store into wire buffer.
 */
FORCE_INLINE void asm_store_be16(char* ptr, uint16_t val) {
  ptr[0] = static_cast<char>(val >> 8);
  ptr[1] = static_cast<char>(val & 0xFFU);
}

/**
 * @brief Packs a complete 4-byte MQTT 3.1.1 ACK frame (PUBACK/PUBREC/PUBREL/PUBCOMP)
 *        into a single 32-bit wire-order word for zero-copy DMA/TCP transmission.
 *
 * Wire bytes: [0]=(type<<4)|flag, [1]=0x02, [2]=packetId>>8, [3]=packetId&0xFF.
 */
FORCE_INLINE uint32_t asm_pack_ack4_u32(uint8_t packetType, uint8_t headerFlag, uint16_t packetId) {
  const uint32_t b0 = static_cast<uint32_t>(((packetType & 0x0FU) << 4) | (headerFlag & 0x0FU));
#if !defined(__BYTE_ORDER__) || (__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__)
  return b0 | (0x02U << 8) | (static_cast<uint32_t>(packetId & 0xFF00U) << 8) |
         (static_cast<uint32_t>(packetId & 0x00FFU) << 24);
#else
  return (b0 << 24) | (0x02U << 16) | static_cast<uint32_t>(packetId);
#endif
}

/**
 * @brief Branchless MQTT Packet Identifier generator (1..65535, never returns 0).
 */
FORCE_INLINE uint16_t asm_next_packet_id(uint16_t& counter) {
  const uint16_t id = counter;
  const uint16_t nxt = static_cast<uint16_t>(id + 1U);
  counter = static_cast<uint16_t>(nxt + static_cast<uint16_t>(nxt == 0U));
  return id;
}

/**
 * @brief Tight Xtensa hardware register-loop scanner for 16-bit packet ID arrays.
 * @return Index of first match in [0, count), or count if not found.
 */
FORCE_INLINE size_t asm_find_u16(const uint16_t* data, size_t count, uint16_t target) {
  if (UNLIKELY(count == 0U)) return 0U;
#if defined(__XTENSA__)
  const uint16_t* p = data;
  const uint16_t* end = data + count;
  uint32_t val;
  const uint32_t tgt = target;
  asm volatile("1:                      \n"
               "l16ui  %[v], %[p], 0    \n"
               "beq    %[v], %[t], 2f   \n"
               "addi   %[p], %[p], 2    \n"
               "bltu   %[p], %[e], 1b   \n"
               "2:                      \n"
               : [p] "+&r"(p), [v] "=&r"(val)
               : [e] "r"(end), [t] "r"(tgt)
               : "memory");
  return static_cast<size_t>(p - data);
#else
  for (size_t i = 0U; i < count; ++i) {
    if (data[i] == target) return i;
  }
  return count;
#endif
}

} // namespace asyncmqtt_asm
} // namespace uniuno
