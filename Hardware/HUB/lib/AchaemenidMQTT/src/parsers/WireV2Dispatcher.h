#pragma once

#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <cstddef>
#include <cstdint>

namespace uniuno {

/**
 * @brief Direct zero-bus callback for hot Wire v2 pin/PWM commands (0x80..0x83).
 *        `analogValue < 0` selects digital `state`; `origin` is `static_cast<uint8_t>(PinStateChangeOrigin)`.
 */
using HotPinCommandFn = void (*)(int pin, bool state, int16_t analogValue, int autoOffSec, uint8_t origin);

/**
 * @brief Registers an optional IRAM/fast-path handler that bypasses EventBus dispatch for 0x80..0x83.
 *        Pass nullptr to restore default EventBus dispatch (e.g. in unit tests).
 */
void setHotPinCommandHandler(HotPinCommandFn fn) noexcept;

/**
 * @brief O(1) switch-dispatched decoder for Achaemenid Wire v2 downlink opcodes (0x80..0x8C).
 * @return true if the opcode was recognized as a v2 command frame.
 */
HOT_PATH bool dispatchWireV2(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);

} // namespace uniuno

