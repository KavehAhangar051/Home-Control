#pragma once

#include <Events/IEventDispatcher.h>
#include <Optimization/CompilerTraits.h>
#include <cstddef>
#include <cstdint>

namespace uniuno {

/**
 * @brief O(1) switch-dispatched decoder for Achaemenid Wire v2 downlink opcodes (0x80..0x8C).
 * @return true if the opcode was recognized as a v2 command frame.
 */
HOT_PATH bool dispatchWireV2(const uint8_t* payload, size_t len, IEventDispatcher* dispatcher);

} // namespace uniuno

