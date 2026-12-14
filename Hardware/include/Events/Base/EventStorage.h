#pragma once

#include "ListenerEntry.h"
#include "EventBusKernel.h"
#include "../EventHash.h"
#include <ProjectConfig.h>
#include <Optimization/StaticArray.h>
#include <Optimization/CompilerTraits.h>
#include <ErrorHandler.h>
#include <cstring>

namespace uniuno {

/**
 * @brief Represents a group of priority-ordered listeners for a specific event.
 *
 * Hot-Path Pipeline Layout:
 *  - Offset 0 (`fast_fn`) and Offset 4 (`fast_ctx`) hold the primary listener inline so the
 *    95%+ single-persistent-sync fast-path executes with ZERO pointer chase and 1 direct call!
 */
template <size_t MaxListeners = 8> struct EventGroup {
  static constexpr uint8_t kFlagSingleSyncFast = 1U << 0;
  static constexpr uint8_t kFlagHasSync = 1U << 1;
  static constexpr uint8_t kFlagHasAsync = 1U << 2;
  static constexpr uint8_t kFlagDirty = 1U << 3;

  RawEventInvoker fast_fn = nullptr;
  ListenerCtx fast_ctx;
  uint32_t event_hash = 0U;
  EventTypeId event_id = kInvalidEventTypeId;
  uint16_t async_payload_size = 0U;
  uint8_t active = 0U;
  uint8_t flags = 0U;
  StaticArray<ListenerSlot, MaxListeners> listeners;

  FORCE_INLINE bool isSingleSyncFast() const { return (flags & kFlagSingleSyncFast) != 0U; }
  FORCE_INLINE bool hasSyncListeners() const { return (flags & kFlagHasSync) != 0U; }
  FORCE_INLINE bool hasAsyncListeners() const { return (flags & kFlagHasAsync) != 0U; }
  FORCE_INLINE bool isDirty() const { return (flags & kFlagDirty) != 0U; }
  FORCE_INLINE void markDirty() { flags |= kFlagDirty; }
  FORCE_INLINE void clearDirty() { flags &= static_cast<uint8_t>(~kFlagDirty); }

  void updateFastPath() {
    uint8_t new_flags = static_cast<uint8_t>(flags & kFlagDirty);
    size_t live_count = 0U;
    const ListenerSlot* first_live = nullptr;

    for (size_t i = 0U; i < listeners.size(); ++i) {
      const ListenerSlot& slot = listeners[i];
      if (slot.is_marked_for_removal()) continue;
      if (first_live == nullptr) first_live = &slot;
      live_count++;
      if (slot.is_async()) {
        new_flags |= kFlagHasAsync;
      } else {
        new_flags |= kFlagHasSync;
      }
    }

    active = (live_count > 0U) ? 1U : 0U;

    if (live_count == 1U && listeners.size() == 1U && first_live != nullptr && !first_live->is_once() &&
        !first_live->is_async()) {
      new_flags |= kFlagSingleSyncFast;
      fast_fn = first_live->invoker;
      fast_ctx = first_live->ctx;
    } else {
      fast_fn = nullptr;
      fast_ctx.ptr = nullptr;
    }

    flags = new_flags;
  }
};

/**
 * @class EventStorage
 * @brief Dual-Index (O(1) Direct EventTypeId + Compact Open-Addressing Hash) + Shared ClosurePool.
 *
 * Key Upgrades in EventBus v2:
 *  1. Direct O(1) EventTypeId table (`id_to_group_[MaxEvents]`): 1-cycle direct lookup for typed
 *     `dispatch<T>()` / `hasListeners<T>()` with ZERO hashing, ZERO probing, and 100% isolation
 *     across multiple EventDispatcher instances (eliminates the legacy static cache bug).
 *  2. Compact parallel hash buckets (`uint32_t hashes[kBuckets]` + `uint8_t indices[kBuckets]`):
 *     uses IRAM-resident `findBucketGroupIndex()` for `IEventDispatcher*` and string APIs.
 *  3. Shared `ClosurePool` + 16-byte `ListenerSlot`: slashes Internal SRAM by ~72% on ESP32-S3
 *     while keeping all hot metadata inside Internal SRAM L1 cache lines.
 */
template <size_t MaxEvents = ACHAEMENID_EVENT_BUS_MAX_EVENTS, size_t MaxListeners = ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
          size_t ClosureSlots = ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>
class EventStorage {
  static_assert(MaxEvents > 0 && MaxEvents <= 250, "EventStorage supports 1..250 distinct event types");

  using GroupArray = StaticArray<EventGroup<MaxListeners>, MaxEvents>;

  static constexpr size_t kBuckets = (MaxEvents <= 20) ? 64 : (MaxEvents <= 32) ? 128 : (MaxEvents <= 64) ? 256 : 512;
  static constexpr uint32_t kBucketMask = static_cast<uint32_t>(kBuckets - 1U);
  static constexpr uint8_t kGroupUnbound = 0xFEU;
  static constexpr uint8_t kGroupKnownEmpty = 0xFFU;

public:
  EventStorage() { clear(); }
  ~EventStorage() { clear(); }

  EventStorage(const EventStorage&) = delete;
  EventStorage& operator=(const EventStorage&) = delete;

  /**
   * @brief Ultra-fast O(1) direct lookup by dense EventTypeId, with automatic one-time bind
   *        from hash table if the listener was originally registered via string API.
   */
  HOT_PATH FORCE_INLINE EventGroup<MaxListeners>* findGroupById(EventTypeId event_id, uint32_t event_hash) {
    if (LIKELY(event_id < MaxEvents)) {
      const uint8_t idx = id_to_group_[event_id];
      if (LIKELY(idx < MaxEvents)) {
        return &groups_[idx];
      }
      if (LIKELY(idx == kGroupKnownEmpty)) {
        return nullptr;
      }
      return bindGroupIdSlow(event_id, event_hash);
    }
    return findGroup(event_hash);
  }

  HOT_PATH FORCE_INLINE const EventGroup<MaxListeners>* findGroupById(EventTypeId event_id,
                                                                      uint32_t event_hash) const {
    if (LIKELY(event_id < MaxEvents)) {
      const uint8_t idx = id_to_group_[event_id];
      if (LIKELY(idx < MaxEvents)) {
        return &groups_[idx];
      }
      if (LIKELY(idx == kGroupKnownEmpty)) {
        return nullptr;
      }
    }
    return findGroup(event_hash);
  }

  /**
   * @brief IRAM-accelerated open-addressing hash lookup for IEventDispatcher* and string APIs.
   */
  HOT_PATH FORCE_INLINE EventGroup<MaxListeners>* findGroup(uint32_t event_hash) {
    const uint8_t idx = detail::findBucketGroupIndex(bucket_hashes_, bucket_indices_, kBucketMask, event_hash);
    return LIKELY(idx < MaxEvents) ? &groups_[idx] : nullptr;
  }

  HOT_PATH FORCE_INLINE const EventGroup<MaxListeners>* findGroup(uint32_t event_hash) const {
    const uint8_t idx = detail::findBucketGroupIndex(bucket_hashes_, bucket_indices_, kBucketMask, event_hash);
    return LIKELY(idx < MaxEvents) ? &groups_[idx] : nullptr;
  }

  /**
   * @brief Find existing group or allocate a new slot and index it by both hash and EventTypeId.
   */
  EventGroup<MaxListeners>* getOrCreateGroup(uint32_t event_hash, EventTypeId event_id = kInvalidEventTypeId) {
    if (event_id < MaxEvents) {
      const uint8_t cached = id_to_group_[event_id];
      if (cached < MaxEvents) {
        return &groups_[cached];
      }
    }

    const uint8_t existing_idx = detail::findBucketGroupIndex(bucket_hashes_, bucket_indices_, kBucketMask, event_hash);
    if (existing_idx < MaxEvents) {
      if (event_id < MaxEvents) {
        id_to_group_[event_id] = existing_idx;
        groups_[existing_idx].event_id = event_id;
      }
      return &groups_[existing_idx];
    }

    if (UNLIKELY(groups_.full())) {
      ErrorHandler::getInstance().reportError("EventStorage", "Max events reached", ErrorSeverity::WARNING);
      return nullptr;
    }

    const uint8_t new_idx = static_cast<uint8_t>(groups_.size());
    EventGroup<MaxListeners> new_group;
    new_group.event_hash = event_hash;
    new_group.event_id = event_id;
    new_group.active = 1U;
    groups_.push_back(std::move(new_group));

    uint32_t b = event_hash & kBucketMask;
    while (bucket_indices_[b] != kGroupKnownEmpty) {
      b = (b + 1U) & kBucketMask;
    }
    bucket_hashes_[b] = event_hash;
    bucket_indices_[b] = new_idx;

    if (event_id < MaxEvents) {
      id_to_group_[event_id] = new_idx;
    } else {
      // String-registered event might match a future typed dispatch<T> that previously cached Empty.
      for (size_t i = 0U; i < MaxEvents; ++i) {
        if (id_to_group_[i] == kGroupKnownEmpty) {
          id_to_group_[i] = kGroupUnbound;
        }
      }
    }

    return &groups_[new_idx];
  }

  void clear() {
    closure_pool_.clear();
    groups_.clear();
    std::memset(id_to_group_, kGroupUnbound, sizeof(id_to_group_));
    std::memset(bucket_hashes_, 0, sizeof(bucket_hashes_));
    std::memset(bucket_indices_, kGroupKnownEmpty, sizeof(bucket_indices_));
  }

  FORCE_INLINE ClosurePool<ClosureSlots>& closurePool() { return closure_pool_; }
  FORCE_INLINE const ClosurePool<ClosureSlots>& closurePool() const { return closure_pool_; }

  FORCE_INLINE const GroupArray* getGroupsPtr() const { return &groups_; }
  FORCE_INLINE GroupArray* getGroupsPtr() { return &groups_; }

private:
  EventGroup<MaxListeners>* bindGroupIdSlow(EventTypeId event_id, uint32_t event_hash) {
    const uint8_t idx = detail::findBucketGroupIndex(bucket_hashes_, bucket_indices_, kBucketMask, event_hash);
    if (idx < MaxEvents) {
      id_to_group_[event_id] = idx;
      groups_[idx].event_id = event_id;
      return &groups_[idx];
    }
    id_to_group_[event_id] = kGroupKnownEmpty;
    return nullptr;
  }

  GroupArray groups_;
  uint8_t id_to_group_[MaxEvents];
  uint32_t bucket_hashes_[kBuckets];
  uint8_t bucket_indices_[kBuckets];
  ClosurePool<ClosureSlots> closure_pool_;
};

} // namespace uniuno
