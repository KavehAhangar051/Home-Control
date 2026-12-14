/**
 * @file IEventDispatcher.h
 * @brief Interface for event dispatching system (EventBus v2)
 * @author uniuno
 *
 * PURPOSE: Decouple components from concrete EventDispatcher implementation
 * BENEFIT: Testability, Extensibility, Dependency Inversion, Zero Heap, Async Posting
 */

#pragma once

#include <cstdint>
#include <cstddef>
#include <type_traits>
#include "EventHash.h"
#include "EventTypes.h"
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @class IEventDispatcher
 * @brief Abstract interface for synchronous and asynchronous event dispatching.
 */
class IEventDispatcher {
public:
  virtual ~IEventDispatcher() = default;

  /**
   * @brief Dispatch event via compile-time pre-computed hash.
   * Pure virtual to allow concrete storage and mock implementations.
   */
  virtual void dispatchByHash(void* event, uint32_t event_hash) = 0;

  /**
   * @brief Dispatch event to registered listeners by string name (runtime).
   */
  virtual void dispatch(void* event, const char* event_name) = 0;

  /**
   * @brief Enqueue a trivially-copyable event into the lock-free async ring (non-blocking).
   * Default fallback dispatches synchronously via dispatchByHash() so mock subclasses
   * remain 100% backward compatible without needing to override postRaw().
   */
  virtual bool postRaw(EventTypeId event_id, uint32_t event_hash, const void* payload, uint16_t payload_size,
                       EventPriority priority = EventPriority::Normal, uint32_t coalesce_key = 0U) {
    (void)event_id;
    (void)payload_size;
    (void)priority;
    (void)coalesce_key;
    this->dispatchByHash(const_cast<void*>(payload), event_hash);
    return true;
  }

  /**
   * @brief Strongly-typed dispatch helper for any EventType struct with static Name.
   * Computes kEventHash<EventType> at compile-time with 0 runtime string overhead!
   */
  template <typename EventType> FORCE_INLINE void dispatch(EventType& event) {
    this->dispatchByHash(&event, kEventHash<EventType>);
  }

  /**
   * @brief Strongly-typed non-blocking async event post (trivially-copyable events).
   */
  template <typename EventType>
  FORCE_INLINE bool post(const EventType& event, EventPriority priority = EventPriority::Normal) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "IEventDispatcher::post<T> requires a trivially-copyable event struct.");
    return this->postRaw(EventTypeTag<EventType>::id(), kEventHash<EventType>, &event,
                         static_cast<uint16_t>(sizeof(EventType)), priority, 0U);
  }

  /**
   * @brief Strongly-typed async post with lock-free read-ahead coalescing by key.
   * If a newer event with the same (EventType, coalesce_key) is already queued, older ones are skipped.
   */
  template <typename EventType>
  FORCE_INLINE bool postCoalesced(const EventType& event, uint32_t coalesce_key,
                                  EventPriority priority = EventPriority::Normal) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "IEventDispatcher::postCoalesced<T> requires a trivially-copyable event struct.");
    return this->postRaw(EventTypeTag<EventType>::id(), kEventHash<EventType>, &event,
                         static_cast<uint16_t>(sizeof(EventType)), priority, coalesce_key != 0U ? coalesce_key : 1U);
  }

  /**
   * @brief Register raw C-style event listener
   */
  virtual uint32_t registerListener(const char* event_name, void (*callback)(void*), bool is_once = false) = 0;

  /**
   * @brief Remove a specific listener by its subscription ID
   */
  virtual bool removeListenerById(const char* event_name, uint32_t listener_id) = 0;

  /**
   * @brief Remove a specific listener by compile-time hash and subscription ID.
   * Default returns false for legacy mocks that only implement the string-based overload.
   */
  virtual bool removeListenerByHashAndId(uint32_t event_hash, uint32_t listener_id) {
    (void)event_hash;
    (void)listener_id;
    return false;
  }

  /**
   * @brief Remove all listeners for a specific event
   */
  virtual size_t removeListener(const char* event_name) = 0;
};

} // namespace uniuno
