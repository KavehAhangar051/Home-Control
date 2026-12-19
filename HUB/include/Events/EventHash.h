#pragma once

#include <cstdint>
#include "EventTypes.h"
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @brief Compile-time and runtime djb2 hash for event names.
 * When called with a constexpr string literal, the compiler evaluates
 * this entirely at compile-time — zero runtime cost.
 */
constexpr uint32_t hash_event_name(const char* str) {
  if (!str) return 0;
  uint32_t hash = 5381;
  while (*str) {
    hash = ((hash << 5) + hash) + static_cast<uint32_t>(*str++);
  }
  return hash;
}

/**
 * @brief Compile-time event hash — evaluated once per EventType, stored in Flash.
 * Usage: kEventHash<MyEvent>  instead of  hash_event_name(MyEvent::Name)
 * Eliminates the runtime string loop from every dispatch<T> and on<T> call.
 */
template <typename EventType> static constexpr uint32_t kEventHash = hash_event_name(EventType::Name);

namespace detail {
/**
 * @brief Out-of-line atomic monotonic ID allocator (implemented in EventBusCore.cpp).
 * Guarantees a single dense EventTypeId per concrete EventType across all translation units.
 */
EventTypeId allocateEventTypeId();
} // namespace detail

/**
 * @brief Per-type dense integer identifier for O(1) direct table indexing.
 * Unlike a static EventGroup* cache, this ID is pure metadata and is 100% safe across
 * multiple EventDispatcher instances and unit test lifecycles.
 */
template <typename EventType> struct EventTypeTag {
  static FORCE_INLINE EventTypeId id() {
    static const EventTypeId s_id = detail::allocateEventTypeId();
    return s_id;
  }
};

} // namespace uniuno
