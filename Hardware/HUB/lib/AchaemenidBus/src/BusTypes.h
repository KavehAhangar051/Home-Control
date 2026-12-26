/**
 * @file BusTypes.h
 * @brief Compact, protocol-agnostic data types and events for the Generic BusEngine (UART / I2C / SPI).
 *
 * Reuses generated binary protocol bounds and RuleCondition from AchaemenidConfigProtocol
 * so rules and codes stay tiny, zero-heap on the hot path, and extensible for variable-length frames.
 */

#ifndef ACHAEMENID_BUS_TYPES_H
#define ACHAEMENID_BUS_TYPES_H

#include <AchaemenidBinaryProtocol.generated.h>
#include <AchaemenidConfigProtocol.h>
#include <Optimization/CompilerTraits.h>
#include <ProjectConfig.h>
#include <cstddef>
#include <cstdint>

#ifndef ACHAEMENID_BUS_MAX_BUSES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_BUS_MAX_BUSES 6
#else
#define ACHAEMENID_BUS_MAX_BUSES 4
#endif
#endif

#ifndef ACHAEMENID_BUS_MAX_CODES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_BUS_MAX_CODES 32
#else
#define ACHAEMENID_BUS_MAX_CODES 16
#endif
#endif

#ifndef ACHAEMENID_BUS_MAX_RULES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_BUS_MAX_RULES 32
#else
#define ACHAEMENID_BUS_MAX_RULES 16
#endif
#endif

#ifndef ACHAEMENID_BUS_ARENA_BYTES
#if ACHAEMENID_TARGET_ESP32S3
#define ACHAEMENID_BUS_ARENA_BYTES 4096U
#else
#define ACHAEMENID_BUS_ARENA_BYTES 1024U
#endif
#endif

#ifndef ACHAEMENID_BUS_UART_RX_BUF
#define ACHAEMENID_BUS_UART_RX_BUF 256U
#endif

#ifndef ACHAEMENID_BUS_TX_QUEUE_CAP
#define ACHAEMENID_BUS_TX_QUEUE_CAP 16U
#endif

#ifndef ACHAEMENID_BUS_MAX_FRAME_BYTES
#define ACHAEMENID_BUS_MAX_FRAME_BYTES uniuno::binary_protocol::MAX_BUS_FRAME_BYTES
#endif

namespace uniuno {
namespace bus {

static constexpr uint8_t BUS_ID_INVALID = 0xFFU;
static constexpr uint8_t BUS_ID_PIN_TRIGGER = 0xFEU; // Sentinel: rule triggered by PinStateChangedEvent (codeId=pin)
static constexpr uint8_t BUS_CODE_ID_INVALID = 0xFFU;
static constexpr uint8_t BUS_RULE_ID_INVALID = 0xFFU;
static constexpr uint8_t BUS_MAX_PINS = 4U;

static constexpr uint8_t BUS_RULE_FLAG_ENABLED = 0x01U;
static constexpr uint8_t BUS_RULE_FLAG_TRIGGER_HIGH = 0x02U;
static constexpr uint8_t BUS_RULE_FLAG_TRIGGER_ANY = 0x04U;

enum class BusKind : uint8_t {
  Uart = 0,
  I2c = 1,
  Spi = 2,
  Ir = 3,
};

enum class UartFrameMode : uint8_t {
  Delimiter = 0,   // Split on '\n' (strips trailing '\r')
  StartEnd = 1,    // Capture between payload[0] and payload[last] (e.g. DFPlayer 0x7E..0xEF)
  FixedLen = 2,    // Emit every N bytes (configured by first RX code length on the bus)
  IdleTimeout = 3, // Emit after short inter-byte silence (non-blocking ms check)
};

enum class BusCodeDirection : uint8_t {
  RxMatch = 0,
  TxSend = 1,
};

enum class BusCodeEncoding : uint8_t {
  RawBytes = 0,
  AsciiText = 1,
  I2cReg = 2,
  SpiXfer = 3,
  IrNec = 4,
  IrRaw = 5,
};

enum class BusMatchMode : uint8_t {
  Exact = 0,
  Contains = 1,
  Prefix = 2,
};

enum class BusRuleActionKind : uint8_t {
  GpioDigital = 0,
  GpioAnalog = 1,
  BusSendCode = 2,
};

struct BusConfig {
  uint32_t param = 0; // UART baudRate / I2C clockHz / SPI clockHz
  int8_t pins[BUS_MAX_PINS] = {-1, -1, -1, -1};
  uint8_t busId = BUS_ID_INVALID;
  BusKind kind = BusKind::Uart;
  uint8_t flags = 0; // bit0=enabled, bits1..2=UartFrameMode
  bool valid = false;

  FORCE_INLINE bool enabled() const noexcept { return valid && (flags & binary_protocol::BUS_FLAG_ENABLED) != 0U; }
  FORCE_INLINE UartFrameMode uartFrameMode() const noexcept { return static_cast<UartFrameMode>((flags >> 1) & 0x03U); }

  void reset() noexcept {
    param = 0;
    pins[0] = pins[1] = pins[2] = pins[3] = -1;
    busId = BUS_ID_INVALID;
    kind = BusKind::Uart;
    flags = 0;
    valid = false;
  }
};

struct BusCodeMeta {
  uint16_t arenaOffset = 0;
  uint16_t length = 0;
  uint16_t pollIntervalMs = 0;
  uint16_t hash16 = 0; // Fast pre-filter for Exact/Prefix matching
  uint8_t codeId = BUS_CODE_ID_INVALID;
  uint8_t busId = BUS_ID_INVALID;
  BusCodeDirection direction = BusCodeDirection::RxMatch;
  BusCodeEncoding encoding = BusCodeEncoding::RawBytes;
  uint8_t flags = 0; // bit0=enabled, bits1..2=BusMatchMode
  uint8_t targetAddr = 0;
  uint8_t regAddr = 0;
  uint8_t readLen = 0;
  uint8_t firstByte = 0;
  uint8_t lastByte = 0;
  bool valid = false;

  FORCE_INLINE bool enabled() const noexcept {
    return valid && (flags & binary_protocol::BUS_CODE_FLAG_ENABLED) != 0U;
  }
  FORCE_INLINE BusMatchMode matchMode() const noexcept { return static_cast<BusMatchMode>((flags >> 1) & 0x03U); }

  void reset() noexcept {
    arenaOffset = 0;
    length = 0;
    pollIntervalMs = 0;
    hash16 = 0;
    codeId = BUS_CODE_ID_INVALID;
    busId = BUS_ID_INVALID;
    direction = BusCodeDirection::RxMatch;
    encoding = BusCodeEncoding::RawBytes;
    flags = 0;
    targetAddr = 0;
    regAddr = 0;
    readLen = 0;
    firstByte = 0;
    lastByte = 0;
    valid = false;
  }
};

struct BusRuleEntry {
  RuleCondition conditions[MAX_RULE_CONDITIONS_PER_ACTION]{};
  int16_t actionParam = 0; // digital state (0/1/2=toggle), PWM duty, or target codeId
  uint8_t ruleId = BUS_RULE_ID_INVALID;
  uint8_t busId = BUS_ID_INVALID;
  uint8_t codeId = BUS_CODE_ID_INVALID;
  uint8_t flags = 0; // bit0=enabled
  BusRuleActionKind actionKind = BusRuleActionKind::GpioDigital;
  uint8_t targetId = 0; // target GPIO pin or target busId
  uint8_t delaySec = 0;
  uint8_t conditionCount = 0;
  uint8_t conditionLogic = 0; // 0=AND, 1=OR
  bool valid = false;

  FORCE_INLINE bool enabled() const noexcept { return valid && (flags & 0x01U) != 0U; }

  void reset() noexcept {
    actionParam = 0;
    ruleId = BUS_RULE_ID_INVALID;
    busId = BUS_ID_INVALID;
    codeId = BUS_CODE_ID_INVALID;
    flags = 0;
    actionKind = BusRuleActionKind::GpioDigital;
    targetId = 0;
    delaySec = 0;
    conditionCount = 0;
    conditionLogic = 0;
    valid = false;
  }
};

struct BusTxRequest {
  uint8_t busId = BUS_ID_INVALID;
  uint8_t codeId = BUS_CODE_ID_INVALID;
};

/**
 * @brief Lightweight 16-bit FNV-1a hash used to reject non-matching RX frames before memcmp.
 */
FORCE_INLINE uint16_t fnv1a16(const uint8_t* data, size_t len) noexcept {
  uint32_t h = 2166136261UL;
  for (size_t i = 0; i < len; ++i) {
    h ^= static_cast<uint32_t>(data[i]);
    h *= 16777619UL;
  }
  return static_cast<uint16_t>((h >> 16) ^ (h & 0xFFFFU));
}

} // namespace bus

/**
 * @struct BusCodeMatchedEvent
 * @brief Compact trivially-copyable event fired when any bus matches an incoming RX code.
 */
struct BusCodeMatchedEvent {
  static constexpr const char* Name = "bus.code_matched";
  uint8_t busId;
  uint8_t codeId;
  uint16_t payloadLen;
};

/**
 * @struct BusSendRequestEvent
 * @brief Compact trivially-copyable request event to enqueue a stored bus TX code.
 */
struct BusSendRequestEvent {
  static constexpr const char* Name = "bus.send_request";
  uint8_t busId;
  uint8_t codeId;
};

/**
 * @struct BusConfigChangedEvent
 * @brief Emitted whenever buses, codes, or bus rules are mutated so NVS persistence coalesces writes.
 */
struct BusConfigChangedEvent {
  static constexpr const char* Name = "bus.config_changed";
  uint8_t reasonCode; // 1=bus, 2=code, 3=rule
};

/**
 * @struct IrFrameLearnedEvent
 * @brief Broadcasts captured IR frame hex to Dashboard for one-click IR Learn (no manual HEX lookup).
 */
struct IrFrameLearnedEvent {
  static constexpr const char* Name = "bus.ir_learned";
  uint8_t busId;
  uint8_t encoding; // 4=IrNec, 5=IrRaw
  uint16_t payloadLen;
  const uint8_t* data;
};

} // namespace uniuno

#endif // ACHAEMENID_BUS_TYPES_H

