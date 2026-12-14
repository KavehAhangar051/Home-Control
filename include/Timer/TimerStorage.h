#pragma once

#include "TimerConfig.h"
#include "TimerTypes.h"
#include "Optimization/StaticArray.h"
#include "Optimization/SortStrategy.h"
#include "Optimization/CompilerTraits.h"
#include <algorithm>

namespace uniuno {

/**
 * @brief Compact 8-byte cache-line-packed min-heap entry (4/line on Classic, 8/line on ESP32-S3).
 * Eliminates pointer chasing into TimerNode pool during push_heap / pop_heap / getNextExpiry.
 */
struct ActiveTimerEntry {
  unsigned long next_call_ms;
  TimerNode* node;
};

struct ActiveTimerMinHeapCmp {
  FORCE_INLINE bool operator()(const ActiveTimerEntry& a, const ActiveTimerEntry& b) const {
    return static_cast<long>(a.next_call_ms - b.next_call_ms) > 0; // Min-Heap
  }
};

/**
 * @class TimerStorage
 * @brief Manages memory pools and O(1) id->node lookups for timers.
 *
 * Uses Generational Slot Map for absolute O(1) lookup without any Hash Maps.
 * Uses flat cache-friendly Min-Heap for O(log N) fast insertions with zero pointer chasing.
 */
template <size_t MaxTimers = 32> class TimerStorage {
public:
  TimerStorage() : generation_counter_(0), timeout_count_(0), interval_count_(0) {
    for (size_t i = 0; i < MaxTimers; i++) {
      free_nodes_.push_back(&pool_[i]);
    }
  }

  ~TimerStorage() = default;

  TimerNode* allocateNode(TimerId& out_id) {
    if (UNLIKELY(free_nodes_.empty())) return nullptr;
    TimerNode* node = free_nodes_.back();
    free_nodes_.pop_back();

    uint16_t index = node - pool_;
    uint16_t gen = ++generation_counter_;
    if (gen == 0) gen = ++generation_counter_; // Skip 0

    out_id = TimerId{((uint32_t)gen << 16) | index};
    return node;
  }

  void freeNode(TimerNode* node) {
    node->~TimerNode();
    new (node) TimerNode(); // Re-construct to clean state
    node->state = TimerState::Inactive;
    free_nodes_.push_back(node);
  }

  HOT_PATH void addActiveNode(TimerNode* node) {
    if (UNLIKELY(active_timers_.full())) {
      freeNode(node); // Pool leak fix
      return;
    }

    HeapSortStrategy::add_sorted(active_timers_, ActiveTimerEntry{node->next_call_ms, node}, ActiveTimerMinHeapCmp{});
  }

  TimerNode* lookup(TimerId id) {
    if (id.value == 0) return nullptr;
    uint16_t index = id.getIndex();
    if (index >= MaxTimers) return nullptr;
    TimerNode* node = &pool_[index];
    if (node->id == id && node->state != TimerState::Inactive) return node;
    return nullptr;
  }

  const TimerNode* lookup_const(TimerId id) const {
    if (id.value == 0) return nullptr;
    uint16_t index = id.getIndex();
    if (index >= MaxTimers) return nullptr;
    const TimerNode* node = &pool_[index];
    if (node->id == id && node->state != TimerState::Inactive) return node;
    return nullptr;
  }

  bool removeActiveNode(TimerNode* node) {
    for (size_t i = 0; i < active_timers_.size(); i++) {
      if (active_timers_[i].node == node) {
        active_timers_.erase_unordered(i);
        std::make_heap(active_timers_.begin(), active_timers_.end(), ActiveTimerMinHeapCmp{});
        return true;
      }
    }
    return false;
  }

  bool removePausedNode(TimerNode* node) {
    for (size_t i = 0; i < paused_timers_.size(); i++) {
      if (paused_timers_[i] == node) {
        paused_timers_.erase(i);
        return true;
      }
    }
    return false;
  }

  void clear() {
    active_timers_.clear();
    paused_timers_.clear();
    free_nodes_.clear();
    generation_counter_ = 0;
    for (size_t i = 0; i < MaxTimers; i++) {
      if (pool_[i].state != TimerState::Inactive) {
        pool_[i].~TimerNode();
        new (&pool_[i]) TimerNode();
      }
      pool_[i].state = TimerState::Inactive;
      free_nodes_.push_back(&pool_[i]);
    }
    timeout_count_ = 0;
    interval_count_ = 0;
  }

  inline size_t count() const { return active_timers_.size() + paused_timers_.size(); }
  inline size_t countTimeouts() const { return timeout_count_; }
  inline size_t countIntervals() const { return interval_count_; }

  inline void incTimeouts() { timeout_count_++; }
  inline void decTimeouts() {
    if (timeout_count_ > 0) timeout_count_--;
  }
  inline void incIntervals() { interval_count_++; }
  inline void decIntervals() {
    if (interval_count_ > 0) interval_count_--;
  }

  StaticArray<ActiveTimerEntry, MaxTimers>& getActiveTimers() { return active_timers_; }
  const StaticArray<ActiveTimerEntry, MaxTimers>& getActiveTimers() const { return active_timers_; }
  StaticArray<TimerNode*, MaxTimers>& getPausedTimers() { return paused_timers_; }

private:
  TimerNode pool_[MaxTimers];
  StaticArray<TimerNode*, MaxTimers> free_nodes_;
  StaticArray<ActiveTimerEntry, MaxTimers> active_timers_;
  StaticArray<TimerNode*, MaxTimers> paused_timers_;

  uint16_t generation_counter_;
  uint16_t timeout_count_;
  uint16_t interval_count_;
};

} // namespace uniuno
