#pragma once

#include "TimerStorage.h"
#include "TimerCore.h"
#include "TimerEvents.h"
#include "Optimization/StaticArray.h"
#include "Optimization/TimerAsm.h"
#include "Optimization/CompilerTraits.h"

#ifdef TIMER_EVENTS_ENABLED
#include <Events/EventDispatcher.h>
#else
namespace uniuno {
class EventDispatcher {};
} // namespace uniuno
#endif

namespace uniuno {

static FORCE_INLINE bool timer_due(unsigned long current, unsigned long deadline) {
  return uniuno::asm_opt::is_timer_expired(current, deadline);
}

/**
 * @class TimerProcessor
 * @brief Handles the execution loop for timers, separated from storage.
 */
template <size_t MaxTimers = 32> class TimerProcessor {
public:
  TimerProcessor(const TimerCore* core, EventDispatcher* dispatcher) : core_(core), dispatcher_(dispatcher) {}

  HOT_PATH void process(TimerStorage<MaxTimers>& storage, unsigned long cached_time) {
    auto& active_timers_ = storage.getActiveTimers();
    // Zero-stack fast exit: check flat heap root directly before touching stack queue
    if (active_timers_.empty() || LIKELY(!timer_due(cached_time, active_timers_[0].next_call_ms))) {
      return;
    }

    TimerNode* execution_queue[MaxTimers];
    size_t exec_count = 0;

    while (!active_timers_.empty()) {
      if (LIKELY(!timer_due(cached_time, active_timers_[0].next_call_ms))) break;

      TimerNode* top = storage.popTop();
      if (UNLIKELY(top == nullptr)) break;

      top->state = TimerState::Processing;
#ifdef TIMER_ENABLE_PAUSE
      top->pause_requested = false;
#endif
      top->remove_requested = false;
      execution_queue[exec_count++] = top;
    }

#ifdef TIMER_ENABLE_PAUSE
    auto& paused_timers_ = storage.getPausedTimers();
#endif

    for (size_t i = 0; i < exec_count; ++i) {
      TimerNode* node = execution_queue[i];
      if (i + 1 < exec_count) {
        asm_prefetch_read(execution_queue[i + 1]);
      }
#ifdef TIMER_EVENT_EXPIRED
      if (dispatcher_) {
        long drift = asm_opt::calculate_drift(cached_time, node->next_call_ms);
        TimerExpiredEvent event{node->id, node->next_call_ms, cached_time, drift, node->is_interval};
        dispatcher_->dispatch(event);
      }
#endif

      bool should_stop = !node->is_interval;

#ifdef TIMER_ENABLE_INTERVAL_UNTIL
      if (node->is_until) {
        if (node->until.until_callback) {
          should_stop = node->until.until_callback();
          if (!should_stop && node->until.until_timeout_callback && timer_due(cached_time, node->until_timeout_ms)) {
            node->until.until_timeout_callback();
            should_stop = true;
          }
        }
      } else if (node->callback) {
        node->callback();
      }
#else
      if (node->callback) node->callback();
#endif

      if (node->repeat_count > 0) {
        node->repeat_count--;
        if (node->repeat_count == 0) should_stop = true;
      }

      if (node->remove_requested) {
        freeFinishedNode(storage, node);
        continue;
      }

#ifdef TIMER_ENABLE_PAUSE
      if (node->pause_requested) {
        node->state = TimerState::Paused;
        unsigned long now = core_->now();
        node->remaining_ms = timer_due(now, node->next_call_ms) ? 0 : (node->next_call_ms - now);
        paused_timers_.push_back(node);
        continue;
      }
#endif

      if (!should_stop) {
        node->next_call_ms = cached_time + node->interval_ms;
        node->state = TimerState::Active;
#ifdef TIMER_EVENT_RESCHEDULED
        if (dispatcher_) {
          TimerRescheduledEvent event{node->id, node->next_call_ms, node->interval_ms};
          dispatcher_->dispatch(event);
        }
#endif
        storage.addActiveNode(node);
      } else {
        freeFinishedNode(storage, node);
      }
    }
  }

private:
  void freeFinishedNode(TimerStorage<MaxTimers>& storage, TimerNode* node) {
    if (node->is_interval)
      storage.decIntervals();
    else
      storage.decTimeouts();
    storage.freeNode(node);
  }

  const TimerCore* core_;
  EventDispatcher* dispatcher_;
};

} // namespace uniuno
