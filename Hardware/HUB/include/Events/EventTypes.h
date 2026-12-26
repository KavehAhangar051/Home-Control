#pragma once

#include <cstdint>
#include <cstddef>
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @brief Dense monotonic event type identifier for O(1) direct array indexing.
 * Assigned once per concrete EventType across all translation units.
 */
using EventTypeId = uint16_t;
static constexpr EventTypeId kInvalidEventTypeId = 0xFFFFU;

/**
 * @brief Listener execution priority tier (lower numeric value = runs first).
 * Listeners within the same tier preserve FIFO registration order.
 */
enum class EventPriority : uint8_t {
  Realtime = 0, // Hardware-critical local actions (GPIO, RuleEngine, Effects)
  High = 1,     // Fast local state / wireless bridges (ESP-NOW)
  Normal = 2,   // Default application handlers & LAN WebSocket
  Low = 3       // Cloud sync, telemetry, MQTT logging, background analytics
};

/**
 * @brief Delivery mode for an individual listener subscription.
 */
enum class EventDelivery : uint8_t {
  Sync = 0,  // Invoked inline on dispatch() call stack (default)
  Async = 1  // Automatically deferred into lock-free ring & pumped by Executor v2
};

/**
 * @brief Optional return value from propagation-aware event listeners.
 */
enum class EventPropagation : uint8_t {
  Continue = 0, // Continue invoking remaining listeners
  Stop = 1      // Halt dispatch to lower-priority / subsequent listeners
};

/**
 * @brief Configuration options when subscribing to an event.
 */
struct ListenerOptions {
  EventPriority priority = EventPriority::Normal;
  EventDelivery delivery = EventDelivery::Sync;
  bool once = false;

  constexpr ListenerOptions() = default;
  constexpr ListenerOptions(EventPriority prio, EventDelivery deliv = EventDelivery::Sync, bool is_once = false)
      : priority(prio), delivery(deliv), once(is_once) {}
};

/**
 * @brief Generic function-pointer storage (void(*)(void) is explicitly exempt from GCC -Wcast-function-type).
 */
using RawGenericFn = void (*)(void);

/**
 * @brief Backward-compatible C callback signature for IEventDispatcher::registerListener.
 */
using RawVoidCallback = void (*)(void*);

/**
 * @brief Scalar 1-register context passed to every ListenerSlot invoker.
 * Holds either a user/closure `void*` pointer or a type-erased stateless function pointer
 * without violating ISO C++ function-to-object pointer conversion rules.
 */
union ListenerCtx {
  void* ptr;
  RawGenericFn fn;

  FORCE_INLINE ListenerCtx() : ptr(nullptr) {}
  FORCE_INLINE explicit ListenerCtx(void* p) : ptr(p) {}
  FORCE_INLINE explicit ListenerCtx(RawGenericFn f) : fn(f) {}
};

/**
 * @brief Unified direct listener invoker signature.
 * Returns EventPropagation::Continue (0) or EventPropagation::Stop (1).
 */
using RawEventInvoker = EventPropagation (*)(ListenerCtx ctx, void* event_data);

/**
 * @brief Lightweight diagnostic counters for EventBus v2.
 */
struct EventBusStats {
  size_t active_groups = 0;
  size_t total_listeners = 0;
  size_t closure_pool_used = 0;
  size_t closure_pool_capacity = 0;
  uint32_t async_queued = 0;
  uint32_t async_capacity = 0;
  uint32_t async_high_watermark = 0;
  uint32_t async_dropped = 0;
  uint32_t async_coalesced = 0;
  uint32_t async_dispatched = 0;
  bool executor_attached = false;
};

} // namespace uniuno
