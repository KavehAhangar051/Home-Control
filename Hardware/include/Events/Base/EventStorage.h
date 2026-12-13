#pragma once

#include "ListenerEntry.h"
#include <ProjectConfig.h>
#include <Optimization/StaticArray.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <ErrorHandler.h>

namespace uniuno {

/**
 * @brief Represents a group of listeners for a specific event.
 * Enhanced with single-persistent fast-path cache to eliminate loop and depth tracking.
 */
template <size_t MaxListeners = 8> struct EventGroup {
  uint32_t event_hash = 0;
  bool active = false;
  bool single_persistent = false;
  ListenerEntry* primary_listener = nullptr;
  StaticArray<ListenerEntry, MaxListeners> listeners;

  void updateFastPath() {
    if (listeners.size() == 1 && !listeners[0].is_once() && !listeners[0].is_marked_for_removal()) {
      single_persistent = true;
      primary_listener = &listeners[0];
    } else {
      single_persistent = false;
      primary_listener = nullptr;
    }
  }
};

/**
 * @class EventStorage
 * @brief Ultra-fast Direct Open-Addressing Hash Storage with Direct Memory Pointers.
 *
 * Memory-for-Speed:
 * 1. 128 buckets: Load factor < 15% eliminates linear probing collisions on 99%+ events.
 * 2. Direct pointers: Buckets store EventGroup* instead of group_idx, completely
 *    eliminating runtime multiplications by sizeof(EventGroup).
 * 3. On ESP32-S3-N16R8, the large EventGroup array is lazily allocated in 8 MB PSRAM
 *    while buckets_ stays in internal SRAM for 1-cycle lookup.
 * 4. Generation tracking for Template Static Group Cache synchronization.
 */
template <size_t MaxEvents = 32, size_t MaxListeners = 8> class EventStorage {
  using GroupArray = StaticArray<EventGroup<MaxListeners>, MaxEvents>;

  // 64 buckets for <=20 events (~25% load factor), 128 for <=32 events
  static constexpr size_t kBuckets = (MaxEvents <= 20) ? 64 : (MaxEvents <= 32) ? 128 : (MaxEvents <= 64) ? 256 : 512;

  struct HashBucket {
    uint32_t hash;
    EventGroup<MaxListeners>* group;
  };

public:
  EventStorage() : generation_(1) { clear(); }

#if ACHAEMENID_TARGET_ESP32S3
  ~EventStorage() {
    if (groups_ != nullptr) {
      groups_->~GroupArray();
      psramFree(groups_);
      groups_ = nullptr;
    }
  }
#else
  ~EventStorage() = default;
#endif

  EventStorage(const EventStorage&) = delete;
  EventStorage& operator=(const EventStorage&) = delete;

  /**
   * @brief Fast inlined direct pointer lookup for a group by event hash.
   * Returns direct pointer in 1 memory load on first bucket probe.
   */
  HOT_PATH FORCE_INLINE EventGroup<MaxListeners>* findGroup(uint32_t event_hash) {
    constexpr uint32_t mask = kBuckets - 1;
    uint32_t idx = event_hash & mask;
    const uint32_t start = idx;

    do {
      if (buckets_[idx].group == nullptr) return nullptr;
      if (LIKELY(buckets_[idx].hash == event_hash)) {
        return buckets_[idx].group; // Direct pointer load! Zero multiplication!
      }
      idx = (idx + 1) & mask;
    } while (idx != start);

    return nullptr;
  }

  FORCE_INLINE const EventGroup<MaxListeners>* findGroup(uint32_t event_hash) const {
    constexpr uint32_t mask = kBuckets - 1;
    uint32_t idx = event_hash & mask;
    const uint32_t start = idx;

    do {
      if (buckets_[idx].group == nullptr) return nullptr;
      if (LIKELY(buckets_[idx].hash == event_hash)) {
        return buckets_[idx].group;
      }
      idx = (idx + 1) & mask;
    } while (idx != start);

    return nullptr;
  }

  /**
   * @brief Find existing group or allocate a new slot.
   */
  EventGroup<MaxListeners>* getOrCreateGroup(uint32_t event_hash) {
    EventGroup<MaxListeners>* existing = findGroup(event_hash);
    if (existing) return existing;

    GroupArray* groups = ensureGroups();
    if (UNLIKELY(groups == nullptr || groups->full())) {
      ErrorHandler::getInstance().reportError("EventStorage", "Max events reached", ErrorSeverity::WARNING);
      return nullptr;
    }

    uint8_t new_idx = static_cast<uint8_t>(groups->size());
    EventGroup<MaxListeners> new_group;
    new_group.event_hash = event_hash;
    new_group.active = true;
    new_group.single_persistent = false;
    new_group.primary_listener = nullptr;
    groups->push_back(std::move(new_group));

    constexpr uint32_t mask = kBuckets - 1;
    uint32_t idx = event_hash & mask;
    while (buckets_[idx].group != nullptr) {
      idx = (idx + 1) & mask;
    }
    buckets_[idx].hash = event_hash;
    buckets_[idx].group = &(*groups)[new_idx];
    generation_++;

    return &(*groups)[new_idx];
  }

  void clear() {
#if ACHAEMENID_TARGET_ESP32S3
    if (groups_ != nullptr) {
      groups_->clear();
    }
#else
    groups_.clear();
#endif
    for (size_t i = 0; i < kBuckets; ++i) {
      buckets_[i].hash = 0;
      buckets_[i].group = nullptr;
    }
    generation_++;
  }

  FORCE_INLINE uint32_t generation() const { return generation_; }

  const GroupArray* getGroupsPtr() const {
#if ACHAEMENID_TARGET_ESP32S3
    return groups_;
#else
    return &groups_;
#endif
  }

  GroupArray* getGroupsPtr() {
#if ACHAEMENID_TARGET_ESP32S3
    return groups_;
#else
    return &groups_;
#endif
  }

private:
  GroupArray* ensureGroups() {
#if ACHAEMENID_TARGET_ESP32S3
    if (UNLIKELY(groups_ == nullptr)) {
      groups_ = psramNew<GroupArray>();
    }
    return groups_;
#else
    return &groups_;
#endif
  }

#if ACHAEMENID_TARGET_ESP32S3
  GroupArray* groups_ = nullptr;
#else
  GroupArray groups_;
#endif
  HashBucket buckets_[kBuckets];
  uint32_t generation_;
};

} // namespace uniuno
