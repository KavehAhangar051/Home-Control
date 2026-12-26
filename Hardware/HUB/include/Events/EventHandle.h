#pragma once

#include <cstdint>
#include <utility>
#include "IEventDispatcher.h"
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/**
 * @brief Lightweight copyable subscription handle (mirrors TimerHandle ergonomics).
 * Enables O(1) unsubscription without remembering event type or raw integer IDs.
 */
class EventHandle {
public:
  constexpr EventHandle() : dispatcher_(nullptr), event_hash_(0U), listener_id_(0U) {}

  constexpr EventHandle(IEventDispatcher* dispatcher, uint32_t event_hash, uint32_t listener_id)
      : dispatcher_(dispatcher), event_hash_(event_hash), listener_id_(listener_id) {}

  FORCE_INLINE bool isValid() const { return dispatcher_ != nullptr && listener_id_ != 0U; }
  FORCE_INLINE explicit operator bool() const { return isValid(); }

  FORCE_INLINE uint32_t id() const { return listener_id_; }
  FORCE_INLINE uint32_t eventHash() const { return event_hash_; }

  FORCE_INLINE bool unsubscribe() {
    if (UNLIKELY(!isValid())) return false;
    const bool removed = dispatcher_->removeListenerByHashAndId(event_hash_, listener_id_);
    dispatcher_ = nullptr;
    listener_id_ = 0U;
    return removed;
  }

  FORCE_INLINE void reset() {
    dispatcher_ = nullptr;
    event_hash_ = 0U;
    listener_id_ = 0U;
  }

private:
  IEventDispatcher* dispatcher_;
  uint32_t event_hash_;
  uint32_t listener_id_;
};

/**
 * @brief Move-only RAII subscription guard.
 * Automatically unsubscribes its listener on scope exit / object destruction.
 */
class ScopedEventSubscription {
public:
  FORCE_INLINE ScopedEventSubscription() : handle_() {}
  explicit FORCE_INLINE ScopedEventSubscription(EventHandle handle) : handle_(handle) {}

  ScopedEventSubscription(const ScopedEventSubscription&) = delete;
  ScopedEventSubscription& operator=(const ScopedEventSubscription&) = delete;

  ScopedEventSubscription(ScopedEventSubscription&& other) noexcept : handle_(other.handle_) { other.handle_.reset(); }

  ScopedEventSubscription& operator=(ScopedEventSubscription&& other) noexcept {
    if (this != &other) {
      handle_.unsubscribe();
      handle_ = other.handle_;
      other.handle_.reset();
    }
    return *this;
  }

  ~ScopedEventSubscription() { handle_.unsubscribe(); }

  FORCE_INLINE bool isValid() const { return handle_.isValid(); }
  FORCE_INLINE explicit operator bool() const { return handle_.isValid(); }
  FORCE_INLINE uint32_t id() const { return handle_.id(); }

  FORCE_INLINE bool unsubscribe() { return handle_.unsubscribe(); }

  /** @brief Detaches ownership without unsubscribing and returns the raw handle. */
  FORCE_INLINE EventHandle release() {
    EventHandle h = handle_;
    handle_.reset();
    return h;
  }

private:
  EventHandle handle_;
};

} // namespace uniuno
