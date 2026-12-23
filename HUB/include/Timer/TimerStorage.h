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
#ifdef TIMER_ENABLE_INTERVAL_UNTIL
    node->~TimerNode();
    new (node) TimerNode();
#else
    node->callback.clear();
#endif
    node->id = INVALID_TIMER_ID;
    node->state = TimerState::Inactive;
    node->heap_idx = -1;
    free_nodes_.push_back(node);
  }

  HOT_PATH void addActiveNode(TimerNode* node) {
    if (UNLIKELY(active_timers_.full())) {
      freeNode(node); // Pool leak fix
      return;
    }

    const size_t idx = active_timers_.size();
    active_timers_.push_back(ActiveTimerEntry{node->next_call_ms, node});
    node->heap_idx = static_cast<int8_t>(idx);
    siftUp(idx);
  }

  HOT_PATH TimerNode* popTop() {
    if (UNLIKELY(active_timers_.empty())) return nullptr;
    TimerNode* top = active_timers_[0].node;
    top->heap_idx = -1;
    const size_t lastIdx = active_timers_.size() - 1U;
    if (lastIdx > 0U) {
      active_timers_[0] = active_timers_[lastIdx];
      active_timers_[0].node->heap_idx = 0;
      active_timers_.pop_back();
      siftDown(0U);
    } else {
      active_timers_.pop_back();
    }
    return top;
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
    const int8_t rawIdx = node->heap_idx;
    if (UNLIKELY(rawIdx < 0 || static_cast<size_t>(rawIdx) >= active_timers_.size())) {
      return false;
    }
    const size_t idx = static_cast<size_t>(rawIdx);
    if (UNLIKELY(active_timers_[idx].node != node)) {
      return false;
    }
    node->heap_idx = -1;
    const size_t lastIdx = active_timers_.size() - 1U;
    if (idx < lastIdx) {
      active_timers_[idx] = active_timers_[lastIdx];
      active_timers_[idx].node->heap_idx = static_cast<int8_t>(idx);
      active_timers_.pop_back();
      const size_t moved = siftUp(idx);
      siftDown(moved);
    } else {
      active_timers_.pop_back();
    }
    return true;
  }

#ifdef TIMER_ENABLE_PAUSE
  bool removePausedNode(TimerNode* node) {
    for (size_t i = 0; i < paused_timers_.size(); i++) {
      if (paused_timers_[i] == node) {
        paused_timers_.erase(i);
        return true;
      }
    }
    return false;
  }
#endif

  void clear() {
    active_timers_.clear();
#ifdef TIMER_ENABLE_PAUSE
    paused_timers_.clear();
#endif
    free_nodes_.clear();
    generation_counter_ = 0;
    for (size_t i = 0; i < MaxTimers; i++) {
      if (pool_[i].state != TimerState::Inactive) {
        pool_[i].~TimerNode();
        new (&pool_[i]) TimerNode();
      }
      pool_[i].state = TimerState::Inactive;
      pool_[i].heap_idx = -1;
      free_nodes_.push_back(&pool_[i]);
    }
    timeout_count_ = 0;
    interval_count_ = 0;
  }

#ifdef TIMER_ENABLE_PAUSE
  inline size_t count() const { return active_timers_.size() + paused_timers_.size(); }
#else
  inline size_t count() const { return active_timers_.size(); }
#endif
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
#ifdef TIMER_ENABLE_PAUSE
  StaticArray<TimerNode*, MaxTimers>& getPausedTimers() { return paused_timers_; }
#endif

private:
  static FORCE_INLINE bool isBefore(const ActiveTimerEntry& a, const ActiveTimerEntry& b) {
    return static_cast<long>(a.next_call_ms - b.next_call_ms) < 0;
  }

  size_t siftUp(size_t idx) {
    while (idx > 0U) {
      const size_t parent = (idx - 1U) >> 1;
      if (!isBefore(active_timers_[idx], active_timers_[parent])) break;
      const ActiveTimerEntry tmp = active_timers_[idx];
      active_timers_[idx] = active_timers_[parent];
      active_timers_[idx].node->heap_idx = static_cast<int8_t>(idx);
      active_timers_[parent] = tmp;
      active_timers_[parent].node->heap_idx = static_cast<int8_t>(parent);
      idx = parent;
    }
    return idx;
  }

  void siftDown(size_t idx) {
    const size_t n = active_timers_.size();
    for (;;) {
      const size_t left = (idx << 1) + 1U;
      if (left >= n) break;
      size_t smallest = left;
      const size_t right = left + 1U;
      if (right < n && isBefore(active_timers_[right], active_timers_[left])) {
        smallest = right;
      }
      if (!isBefore(active_timers_[smallest], active_timers_[idx])) break;
      const ActiveTimerEntry tmp = active_timers_[idx];
      active_timers_[idx] = active_timers_[smallest];
      active_timers_[idx].node->heap_idx = static_cast<int8_t>(idx);
      active_timers_[smallest] = tmp;
      active_timers_[smallest].node->heap_idx = static_cast<int8_t>(smallest);
      idx = smallest;
    }
  }

  TimerNode pool_[MaxTimers];
  StaticArray<TimerNode*, MaxTimers> free_nodes_;
  StaticArray<ActiveTimerEntry, MaxTimers> active_timers_;
#ifdef TIMER_ENABLE_PAUSE
  StaticArray<TimerNode*, MaxTimers> paused_timers_;
#endif

  uint16_t generation_counter_;
  uint16_t timeout_count_;
  uint16_t interval_count_;
};

} // namespace uniuno
