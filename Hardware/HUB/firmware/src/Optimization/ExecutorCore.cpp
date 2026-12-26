/**
 * @file ExecutorCore.cpp
 * @brief Out-of-line 100% IRAM Priority Reactor implementation for uniuno::ExecutorCore (Executor v2.1).
 *
 * Compiled automatically in ALL 4 ESP32 hybrid targets (firmware/src tree) AND ALL 3 native
 * host test targets (platformio.ini: build_src_filter = -<*> +<Optimization/>).
 *
 * Key Low-Level Upgrades (ESP32-S3 Xtensa LX7 7-Stage Pipeline):
 *  - Merged CCOUNT Stop Gate (`asm_reactor_spin_gate`): 5-instruction register-resident idle loop
 *    with L32I/RSR load-use interleaving (~20ns reaction, single CCOUNT read, zero DRAM deadline loads).
 *  - O(1) `earliest_slot_idx_` Deadline Tracking: avoids `esp_timer_get_time()` APB reads and
 *    `recomputeDeadlineGate()` scans when non-earliest tasks reschedule themselves.
 *  - Single-Bit Fast Path + Branchless Round-Robin (`asm_pick_rr_bit`) & Next-Task Prefetch.
 *  - Dedicated `-O3` codegen on `runSlice()` and `pollSlowPath()`.
 */

#include <Core/Async/Executor.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <limits>

#ifdef ESP32
#include <esp_timer.h>
#if (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif
#define EXEC_IRAM IRAM_ATTR
#else
#define EXEC_IRAM
#endif

#if defined(__GNUC__) && !defined(__clang__)
#define EXEC_HOT_O3 __attribute__((optimize("-O3")))
#else
#define EXEC_HOT_O3
#endif

namespace uniuno {

#if __cplusplus < 201703L
constexpr size_t ExecutorCore::kMaxSlots;
constexpr size_t ExecutorCore::kFutureSlots;
constexpr uint32_t ExecutorCore::kValidMask;
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
constexpr uint8_t ExecutorCore::kValidFutureMask;
#endif
constexpr uint32_t ExecutorCore::kMaxCcountGateUs;
constexpr uint8_t ExecutorCore::kNoEarliestSlot;
#endif

namespace {

constexpr uint64_t kInfDeadlineUs = std::numeric_limits<uint64_t>::max();
constexpr uint32_t kMaxCcountGateCycles = uniuno::xtensa_asm::us_to_cycles(ExecutorCore::kMaxCcountGateUs);

static_assert(sizeof(std::atomic<uint32_t>) == sizeof(uint32_t) &&
                  alignof(std::atomic<uint32_t>) == alignof(uint32_t),
              "ExecutorCore requires lock-free 32-bit std::atomic<uint32_t> layout.");

/**
 * @brief Exact monotonic microsecond clock.
 *  - ESP32: IRAM-resident `esp_timer_get_time()` (zero 64-bit division).
 *  - Native tests: deterministic `millis() * 1000ULL` so fakeMillis tests remain exact.
 */
FORCE_INLINE uint64_t readNowUs() {
#ifdef ESP32
  return static_cast<uint64_t>(esp_timer_get_time());
#else
  return static_cast<uint64_t>(millis()) * 1000ULL;
#endif
}

/**
 * @brief Non-IRAM fallback for 64-bit division by 1000 (only hit if scheduleAt() is idle >71.5 min).
 * Kept out of IRAM so `__udivdi3` is never pulled into hot IRAM code.
 */
__attribute__((noinline)) uint64_t slowDiv1000U64(uint64_t us) {
  return us / 1000ULL;
}

} // namespace

ExecutorCore::ExecutorCore()
    : ready_mask_(0U),
#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
      parked_(0U),
      owner_task_(nullptr),
#endif
      next_deadline_cycle_(uniuno::xtensa_asm::asm_ccount() + kMaxCcountGateCycles),
      interval_mask_(0U),
      active_mask_(0U),
      sleep_mask_(0U),
      oneshot_mask_(0U),
      prio_realtime_mask_(0U),
      prio_normal_mask_(0U),
      next_deadline_us_(kInfDeadlineUs),
      base_us_(0ULL),
      base_ms_(0ULL),
      rr_cursor_rt_(0U),
      rr_cursor_norm_(0U),
      rr_cursor_bg_(0U),
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
      future_active_mask_(0U),
#endif
      earliest_slot_idx_(kNoEarliestSlot),
      deadline_dirty_(false) {
  for (size_t i = 0; i < kMaxSlots; ++i) {
    generations_[i].store(1U, std::memory_order_relaxed);
    intervals_us_[i] = 0ULL;
    next_poll_us_[i] = 0ULL;
    raw_tasks_[i] = {nullptr, nullptr};
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
    future_slot_map_[i] = 0xFF;
#endif
  }
}

#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
EXEC_IRAM AsyncState ExecutorCore::futureSlotThunk(void* ctx) {
  auto* fn = static_cast<FastFunction<AsyncState(void), 128>*>(ctx);
  return (*fn)();
}
#endif

EXEC_IRAM uint64_t ExecutorCore::nowUsToMs64(uint64_t now_us) {
  if (LIKELY(now_us >= base_us_)) {
    const uint64_t delta_us = now_us - base_us_;
    if (LIKELY(delta_us <= 0xFFFFFFFFULL)) {
      const uint32_t delta_ms = uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(delta_us));
      const uint64_t now_ms64 = base_ms_ + static_cast<uint64_t>(delta_ms);
      // Periodically rebase (~every 16 minutes) while preserving exact invariant base_us_ == base_ms_ * 1000ULL
      if (UNLIKELY(delta_us >= 1000000000ULL)) {
        base_ms_ = now_ms64;
        base_us_ += static_cast<uint64_t>(delta_ms) * 1000ULL;
      }
      return now_ms64;
    }
  }
  const uint64_t ms64 = slowDiv1000U64(now_us);
  base_ms_ = ms64;
  base_us_ = ms64 * 1000ULL;
  return ms64;
}

EXEC_IRAM void ExecutorCore::updateDeadlineForSlot(uint8_t idx, uint64_t target_us, uint64_t now_us) {
  if (target_us < next_deadline_us_) {
    next_deadline_us_ = target_us;
    earliest_slot_idx_ = idx;
#if defined(__XTENSA__) || defined(ESP32)
    const uint64_t rem_us = (target_us > now_us) ? (target_us - now_us) : 0ULL;
    const uint32_t clamped_us =
        (rem_us > static_cast<uint64_t>(kMaxCcountGateUs)) ? kMaxCcountGateUs : static_cast<uint32_t>(rem_us);
    next_deadline_cycle_ = uniuno::xtensa_asm::asm_ccount() + uniuno::xtensa_asm::us_to_cycles(clamped_us);
#else
    (void)now_us;
#endif
  } else if (earliest_slot_idx_ == idx) {
    // Only mark dirty when the previously-earliest slot moved later; non-earliest updates stay O(1).
    deadline_dirty_ = true;
  }
}

EXEC_IRAM void ExecutorCore::recomputeDeadlineGate(uint64_t now_us) {
  deadline_dirty_ = false;
  uint32_t mask = interval_mask_ & active_mask_;
  if (mask == 0U) {
    next_deadline_us_ = kInfDeadlineUs;
    earliest_slot_idx_ = kNoEarliestSlot;
#if defined(__XTENSA__) || defined(ESP32)
    next_deadline_cycle_ = uniuno::xtensa_asm::asm_ccount() + kMaxCcountGateCycles;
#endif
    return;
  }

  uint64_t earliest_us = kInfDeadlineUs;
  uint8_t earliest_idx = kNoEarliestSlot;
  while (mask != 0U) {
    uint32_t bit = 0U;
    const uint32_t idx = uniuno::xtensa_asm::asm_pop_lsb32_with_bit(mask, bit);
    const uint64_t d = next_poll_us_[idx];
    if (d < earliest_us) {
      earliest_us = d;
      earliest_idx = static_cast<uint8_t>(idx);
    }
  }

  next_deadline_us_ = earliest_us;
  earliest_slot_idx_ = earliest_idx;
#if defined(__XTENSA__) || defined(ESP32)
  const uint64_t rem_us = (earliest_us > now_us) ? (earliest_us - now_us) : 0ULL;
  const uint32_t clamped_us =
      (rem_us > static_cast<uint64_t>(kMaxCcountGateUs)) ? kMaxCcountGateUs : static_cast<uint32_t>(rem_us);
  next_deadline_cycle_ = uniuno::xtensa_asm::asm_ccount() + uniuno::xtensa_asm::us_to_cycles(clamped_us);
#else
  (void)now_us;
#endif
}

EXEC_IRAM void ExecutorCore::releaseSlotUnlocked(uint8_t idx, uint32_t bit) {
  const uint32_t inv_bit = ~bit;
  const bool had_deadline = (interval_mask_ & bit) != 0U;

  active_mask_ &= inv_bit;
  interval_mask_ &= inv_bit;
  oneshot_mask_ &= inv_bit;
  sleep_mask_ &= inv_bit;
  prio_realtime_mask_ &= inv_bit;
  prio_normal_mask_ &= inv_bit;

  // Increment generation (wrapped in 16-bit range to match TaskHandle::generation_) with release ordering
  const uint32_t next_gen = (generations_[idx].load(std::memory_order_relaxed) + 1U) & 0xFFFFU;
  generations_[idx].store(next_gen, std::memory_order_release);

  raw_tasks_[idx] = {nullptr, nullptr};
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  const uint8_t fIdx = future_slot_map_[idx];
  if (UNLIKELY(fIdx != 0xFF)) {
    future_slot_map_[idx] = 0xFF;
    future_pool_[fIdx].clear();
    future_active_mask_ &= static_cast<uint8_t>(~(1U << fIdx));
  }
#endif

  if (UNLIKELY(ready_mask_.load(std::memory_order_relaxed) & bit)) {
    ready_mask_.fetch_and(inv_bit, std::memory_order_relaxed);
  }
  if (had_deadline && earliest_slot_idx_ == idx) {
    deadline_dirty_ = true;
  }
}

EXEC_IRAM void ExecutorCore::sleep(uint8_t idx, uint16_t gen) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
    deadline_dirty_ = true;
  }
  sleep_mask_ |= bit;
  interval_mask_ &= inv_bit;
  oneshot_mask_ &= inv_bit;
  if (ready_mask_.load(std::memory_order_relaxed) & bit) {
    ready_mask_.fetch_and(inv_bit, std::memory_order_relaxed);
  }
}

EXEC_IRAM void ExecutorCore::cancel(uint8_t idx, uint16_t gen) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  if (active_mask_ & bit) {
    releaseSlotUnlocked(idx, bit);
  }
}

EXEC_IRAM void ExecutorCore::setPriority(uint8_t idx, uint16_t gen, TaskPriority prio) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  applyPriorityBits(1UL << idx, prio);
}

EXEC_IRAM void ExecutorCore::setIntervalUs(uint8_t idx, uint16_t gen, uint32_t interval_us) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  if (interval_us > 0U) {
    const uint64_t now_us = readNowUs();
    const uint64_t target_us = now_us + static_cast<uint64_t>(interval_us);
    intervals_us_[idx] = static_cast<uint64_t>(interval_us);
    next_poll_us_[idx] = target_us;
    interval_mask_ |= bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ &= inv_bit;
    if (ready_mask_.load(std::memory_order_relaxed) & bit) {
      ready_mask_.fetch_and(inv_bit, std::memory_order_relaxed);
    }
    updateDeadlineForSlot(idx, target_us, now_us);
  } else {
    if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
      deadline_dirty_ = true;
    }
    interval_mask_ &= inv_bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ &= inv_bit;
    wake(idx, gen);
  }
}

EXEC_IRAM void ExecutorCore::setInterval(uint8_t idx, uint16_t gen, uint32_t interval_ms) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  if (interval_ms > 0U) {
    const uint64_t now_us = readNowUs();
    const uint64_t interval_us = static_cast<uint64_t>(interval_ms) * 1000ULL;
    const uint64_t target_us = now_us + interval_us;
    intervals_us_[idx] = interval_us;
    next_poll_us_[idx] = target_us;
    interval_mask_ |= bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ &= inv_bit;
    if (ready_mask_.load(std::memory_order_relaxed) & bit) {
      ready_mask_.fetch_and(inv_bit, std::memory_order_relaxed);
    }
    updateDeadlineForSlot(idx, target_us, now_us);
  } else {
    if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
      deadline_dirty_ = true;
    }
    interval_mask_ &= inv_bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ &= inv_bit;
    wake(idx, gen);
  }
}

EXEC_IRAM void ExecutorCore::scheduleAfterUs(uint8_t idx, uint16_t gen, uint32_t delay_us) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  if (delay_us == 0U) {
    if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
      deadline_dirty_ = true;
    }
    interval_mask_ &= inv_bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ |= bit;
    wake(idx, gen);
    return;
  }
  const uint64_t now_us = readNowUs();
  const uint64_t target_us = now_us + static_cast<uint64_t>(delay_us);
  next_poll_us_[idx] = target_us;
  interval_mask_ |= bit;
  oneshot_mask_ |= bit;
  sleep_mask_ |= bit;
  updateDeadlineForSlot(idx, target_us, now_us);
}

EXEC_IRAM void ExecutorCore::scheduleAfter(uint8_t idx, uint16_t gen, uint32_t delay_ms) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  if (delay_ms == 0U) {
    if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
      deadline_dirty_ = true;
    }
    interval_mask_ &= inv_bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ |= bit;
    wake(idx, gen);
    return;
  }
  const uint64_t now_us = readNowUs();
  const uint64_t target_us = now_us + static_cast<uint64_t>(delay_ms) * 1000ULL;
  next_poll_us_[idx] = target_us;
  interval_mask_ |= bit;
  oneshot_mask_ |= bit;
  sleep_mask_ |= bit;
  updateDeadlineForSlot(idx, target_us, now_us);
}

EXEC_IRAM void ExecutorCore::scheduleAt(uint8_t idx, uint16_t gen, uint32_t target_ms) {
  if (UNLIKELY(idx >= kMaxSlots || generations_[idx].load(std::memory_order_relaxed) != gen)) {
    return;
  }
  const uint32_t bit = 1UL << idx;
  const uint32_t inv_bit = ~bit;
  const uint64_t now_us = readNowUs();
  const uint64_t now_ms64 = nowUsToMs64(now_us);
  const int32_t rem_ms = static_cast<int32_t>(target_ms - static_cast<uint32_t>(now_ms64));
  if (rem_ms <= 0) {
    if ((interval_mask_ & bit) != 0U && earliest_slot_idx_ == idx) {
      deadline_dirty_ = true;
    }
    interval_mask_ &= inv_bit;
    oneshot_mask_ &= inv_bit;
    sleep_mask_ |= bit;
    wake(idx, gen);
    return;
  }
  const uint64_t target_us = (now_ms64 + static_cast<uint64_t>(static_cast<uint32_t>(rem_ms))) * 1000ULL;
  next_poll_us_[idx] = target_us;
  interval_mask_ |= bit;
  oneshot_mask_ |= bit;
  sleep_mask_ |= bit;
  updateDeadlineForSlot(idx, target_us, now_us);
}

EXEC_IRAM EXEC_HOT_O3 __attribute__((noinline)) bool ExecutorCore::pollSlowPath(uint32_t ready_from_atomic,
                                                                              bool deadline_due) {
  uint32_t to_process = ready_from_atomic & active_mask_;
  uint64_t cached_now_us = 0ULL;
  bool now_cached = false;

  // 1. Evaluate exact 64-bit microsecond deadlines only when the CCOUNT gate actually elapsed
  if (deadline_due && interval_mask_ != 0U) {
    cached_now_us = readNowUs();
    now_cached = true;
    uint32_t pending_intervals = interval_mask_ & active_mask_ & ~to_process;

    while (pending_intervals != 0U) {
      uint32_t bit = 0U;
      const uint32_t idx = uniuno::xtensa_asm::asm_pop_lsb32_with_bit(pending_intervals, bit);
      if (cached_now_us >= next_poll_us_[idx]) {
        to_process |= bit;
        if (oneshot_mask_ & bit) {
          interval_mask_ &= ~bit;
          oneshot_mask_ &= ~bit;
        } else {
          next_poll_us_[idx] = cached_now_us + intervals_us_[idx];
        }
        deadline_dirty_ = true;
      }
    }
  }

  bool ran_any_task = false;

  if (to_process != 0U || ready_from_atomic != 0U) {
    // 2. Single-atomic batch clear with acquire semantics (replaces per-task fetch_and + fence).
    // Clearing BEFORE dispatch preserves any concurrent ISR/Core-0 wakeup during task execution.
    const uint32_t clear_mask = ready_from_atomic & (sleep_mask_ | interval_mask_ | ~active_mask_);
    if (clear_mask != 0U) {
      ready_mask_.fetch_and(~clear_mask, std::memory_order_acquire);
    } else if (ready_from_atomic != 0U) {
      std::atomic_thread_fence(std::memory_order_acquire);
    }

    // Update interval/oneshot metadata for tasks that were woken early by ready_mask_
    uint32_t ready_intervals = ready_from_atomic & active_mask_ & interval_mask_;
    if (UNLIKELY(ready_intervals != 0U)) {
      while (ready_intervals != 0U) {
        uint32_t bit = 0U;
        const uint32_t idx = uniuno::xtensa_asm::asm_pop_lsb32_with_bit(ready_intervals, bit);
        if (oneshot_mask_ & bit) {
          interval_mask_ &= ~bit;
          oneshot_mask_ &= ~bit;
        } else {
          if (!now_cached) {
            cached_now_us = readNowUs();
            now_cached = true;
          }
          next_poll_us_[idx] = cached_now_us + intervals_us_[idx];
        }
        if (earliest_slot_idx_ == static_cast<uint8_t>(idx)) {
          deadline_dirty_ = true;
        }
      }
    }

    // 3. 3-Tier Priority Dispatch with Single-Bit Fast Path, Branchless Round-Robin & Next-Task Prefetch
    while (to_process != 0U) {
      uint32_t tier_mask = to_process & prio_realtime_mask_;
      uint8_t* cursor_ptr = &rr_cursor_rt_;
      bool is_realtime = true;
      if (tier_mask == 0U) {
        tier_mask = to_process & prio_normal_mask_;
        cursor_ptr = &rr_cursor_norm_;
        is_realtime = false;
        if (tier_mask == 0U) {
          tier_mask = to_process;
          cursor_ptr = &rr_cursor_bg_;
        }
      }

      uint32_t idx = 0U;
      const uint32_t bit = uniuno::xtensa_asm::asm_pick_rr_bit(tier_mask, *cursor_ptr, idx);
      to_process ^= bit;

      if (UNLIKELY(!(active_mask_ & bit))) {
        continue;
      }

      // Prefetch the NEXT queued task's context BEFORE running the current task so PSRAM/L1 cache
      // refill overlaps with execution instead of stalling 1 cycle before use.
      if (UNLIKELY(to_process != 0U)) {
        const uint32_t next_idx = uniuno::xtensa_asm::asm_ctz32(to_process);
        void* next_ctx = raw_tasks_[next_idx].ctx;
        if (next_ctx != nullptr) {
          uniuno::asm_prefetch_read(next_ctx);
        }
      }

      const uint32_t gen_before = generations_[idx].load(std::memory_order_relaxed);
      const AsyncState state = raw_tasks_[idx].fn(raw_tasks_[idx].ctx);
      ran_any_task = true;

      if (LIKELY(generations_[idx].load(std::memory_order_relaxed) == gen_before && (active_mask_ & bit))) {
        if (UNLIKELY(state != AsyncState::Pending)) {
          releaseSlotUnlocked(static_cast<uint8_t>(idx), bit);
        }
      }

      // Realtime Fast-Reentry: if a GPIO ISR or Timer woke a Realtime task while a lower-tier task ran,
      // pull it into the current dispatch batch immediately before running remaining Normal/Background work.
      if (!is_realtime && to_process != 0U) {
        const uint32_t urgent_rt = ready_mask_.load(std::memory_order_relaxed) & prio_realtime_mask_ & active_mask_;
        if (UNLIKELY(urgent_rt != 0U)) {
          const uint32_t rt_clear = urgent_rt & (sleep_mask_ | interval_mask_);
          if (rt_clear != 0U) {
            ready_mask_.fetch_and(~rt_clear, std::memory_order_acquire);
          } else {
            std::atomic_thread_fence(std::memory_order_acquire);
          }
          uint32_t rt_int = urgent_rt & interval_mask_;
          if (UNLIKELY(rt_int != 0U)) {
            const uint64_t rt_now = readNowUs();
            while (rt_int != 0U) {
              uint32_t rbit = 0U;
              const uint32_t ridx = uniuno::xtensa_asm::asm_pop_lsb32_with_bit(rt_int, rbit);
              if (oneshot_mask_ & rbit) {
                interval_mask_ &= ~rbit;
                oneshot_mask_ &= ~rbit;
              } else {
                next_poll_us_[ridx] = rt_now + intervals_us_[ridx];
              }
              if (earliest_slot_idx_ == static_cast<uint8_t>(ridx)) {
                deadline_dirty_ = true;
              }
            }
          }
          to_process |= urgent_rt;
        }
      }
    }
  }

  // 4. Re-arm CCOUNT gate ONLY when the earliest deadline was invalidated or the CCOUNT gate elapsed
  if (UNLIKELY(deadline_dirty_ || deadline_due)) {
    const uint64_t gate_now = (ran_any_task || !now_cached) ? readNowUs() : cached_now_us;
    recomputeDeadlineGate(gate_now);
  }

  return ran_any_task;
}

#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)

EXEC_IRAM void ExecutorCore::notifyOwnerTask() {
  TaskHandle_t task = owner_task_.load(std::memory_order_acquire);
  if (UNLIKELY(task == nullptr)) {
    return;
  }
  if (xPortInIsrContext()) {
    BaseType_t woken = pdFALSE;
    vTaskNotifyGiveFromISR(task, &woken);
    if (woken != pdFALSE) {
      portYIELD_FROM_ISR();
    }
  } else {
    xTaskNotifyGive(task);
  }
}

void ExecutorCore::parkUntilEventOrDeadline() {
  const uint64_t now_us = readNowUs();
  if (deadline_dirty_) {
    recomputeDeadlineGate(now_us);
  }

  // Leave a 1ms precision tail so the final millisecond always finishes in exact CCOUNT spin
  constexpr uint64_t kTickUs = static_cast<uint64_t>(portTICK_PERIOD_MS) * 1000ULL;
  constexpr uint64_t kPrecisionTailUs = 1000ULL;
  constexpr uint64_t kMinParkUs = kTickUs + kPrecisionTailUs;

  uint32_t sleep_ms = 0U;
  if ((interval_mask_ & active_mask_) == 0U) {
    sleep_ms = 200U;
  } else {
    if (next_deadline_us_ <= now_us) {
      return;
    }
    const uint64_t rem_us = next_deadline_us_ - now_us;
    if (rem_us < kMinParkUs) {
      return;
    }
    const uint64_t park_us = rem_us - kPrecisionTailUs;
    sleep_ms = (park_us >= 200000ULL) ? 200U : uniuno::xtensa_asm::asm_div1000_u32(static_cast<uint32_t>(park_us));
    if (sleep_ms == 0U) {
      return;
    }
  }

  const TickType_t ticks = pdMS_TO_TICKS(sleep_ms);
  if (ticks == 0) {
    return;
  }

  // Dekker seq_cst handshake: publish parked_=1 BEFORE re-checking ready_mask_ (zero lost wakeups)
  parked_.store(1U, std::memory_order_seq_cst);
  if (UNLIKELY((ready_mask_.load(std::memory_order_seq_cst) & active_mask_) != 0U)) {
    parked_.store(0U, std::memory_order_release);
    return;
  }

  ulTaskNotifyTake(pdTRUE, ticks);
  parked_.store(0U, std::memory_order_release);
}

EXEC_IRAM EXEC_HOT_O3 void ExecutorCore::runSlice() {
  if (UNLIKELY(owner_task_.load(std::memory_order_relaxed) == nullptr)) {
    owner_task_.store(xTaskGetCurrentTaskHandle(), std::memory_order_release);
  }

  const uint32_t slice_start = uniuno::xtensa_asm::asm_ccount();
  constexpr uint32_t kSliceCycles = uniuno::xtensa_asm::us_to_cycles(ACHAEMENID_EXECUTOR_SLICE_US);
  constexpr uint32_t kSpinCycles = uniuno::xtensa_asm::us_to_cycles(ACHAEMENID_EXECUTOR_SPIN_WINDOW_US);
  const uint32_t slice_end = slice_start + kSliceCycles;
  uint32_t last_active = slice_start;
  const volatile uint32_t* const ready_ptr = reinterpret_cast<const volatile uint32_t*>(&ready_mask_);

  uint32_t now_cycle = slice_start;
  for (;;) {
    const int32_t rem_slice = static_cast<int32_t>(slice_end - now_cycle);
    if (UNLIKELY(rem_slice <= 0)) {
      return;
    }

    const int32_t rem_deadline = static_cast<int32_t>(next_deadline_cycle_ - now_cycle);
    if (UNLIKELY(rem_deadline <= 0)) {
      const uint32_t ready = ready_mask_.load(std::memory_order_relaxed);
      if (pollSlowPath(ready, true)) {
        last_active = uniuno::xtensa_asm::asm_ccount();
        now_cycle = last_active;
      } else {
        now_cycle = uniuno::xtensa_asm::asm_ccount();
      }
      continue;
    }

    const uint32_t spin_end = last_active + kSpinCycles;
    const int32_t rem_spin = static_cast<int32_t>(spin_end - now_cycle);
    if (rem_spin <= 0) {
      parkUntilEventOrDeadline();
      last_active = uniuno::xtensa_asm::asm_ccount();
      now_cycle = last_active;
      if (poll()) {
        last_active = uniuno::xtensa_asm::asm_ccount();
        now_cycle = last_active;
      }
      continue;
    }

    // Merge all 3 gates into a single register-resident stop cycle for the 5-instruction LX7 spin loop
    uint32_t stop_cycle = (rem_deadline < rem_slice) ? next_deadline_cycle_ : slice_end;
    const int32_t rem_stop = (rem_deadline < rem_slice) ? rem_deadline : rem_slice;
    if (rem_spin < rem_stop) {
      stop_cycle = spin_end;
    }

    const uint32_t ready = uniuno::xtensa_asm::asm_reactor_spin_gate(ready_ptr, stop_cycle, now_cycle);
    const bool deadline_due = (static_cast<int32_t>(now_cycle - next_deadline_cycle_) >= 0);
    if (ready != 0U || deadline_due) {
      // Fast path: single active non-interval Realtime task bypasses pollSlowPath completely.
      bool ran_any = false;
      if (LIKELY(!deadline_due && (ready & (ready - 1U)) == 0U &&
                 (ready & active_mask_ & prio_realtime_mask_) != 0U && (ready & interval_mask_) == 0U)) {
        if ((ready & sleep_mask_) != 0U) {
          ready_mask_.fetch_and(~ready, std::memory_order_acquire);
        } else {
          std::atomic_thread_fence(std::memory_order_acquire);
        }
        const uint32_t idx = uniuno::xtensa_asm::asm_bit_to_index32(ready);
        const uint32_t gen_before = generations_[idx].load(std::memory_order_relaxed);
        const AsyncState state = raw_tasks_[idx].fn(raw_tasks_[idx].ctx);
        ran_any = true;
        if (UNLIKELY(state != AsyncState::Pending &&
                     generations_[idx].load(std::memory_order_relaxed) == gen_before &&
                     (active_mask_ & ready) != 0U)) {
          releaseSlotUnlocked(static_cast<uint8_t>(idx), ready);
        }
        if (UNLIKELY(deadline_dirty_)) {
          recomputeDeadlineGate(readNowUs());
        }
      } else {
        ran_any = pollSlowPath(ready, deadline_due);
      }
      if (ran_any) {
        last_active = uniuno::xtensa_asm::asm_ccount();
        now_cycle = last_active;
      } else {
        now_cycle = uniuno::xtensa_asm::asm_ccount();
      }
    }
  }
}

#elif defined(ESP32)

EXEC_IRAM EXEC_HOT_O3 void ExecutorCore::runSlice() {
  const uint32_t slice_start = uniuno::xtensa_asm::asm_ccount();
  constexpr uint32_t kSliceCycles = uniuno::xtensa_asm::us_to_cycles(ACHAEMENID_EXECUTOR_SLICE_US);
  const uint32_t slice_end = slice_start + kSliceCycles;
  const volatile uint32_t* const ready_ptr = reinterpret_cast<const volatile uint32_t*>(&ready_mask_);

  uint32_t now_cycle = slice_start;
  for (;;) {
    const int32_t rem_slice = static_cast<int32_t>(slice_end - now_cycle);
    if (UNLIKELY(rem_slice <= 0)) {
      return;
    }

    const int32_t rem_deadline = static_cast<int32_t>(next_deadline_cycle_ - now_cycle);
    if (UNLIKELY(rem_deadline <= 0)) {
      const uint32_t ready = ready_mask_.load(std::memory_order_relaxed);
      pollSlowPath(ready, true);
      now_cycle = uniuno::xtensa_asm::asm_ccount();
      continue;
    }

    // Merge slice_end and next_deadline_cycle_ into one register-resident gate:
    // eliminates redundant rsr.ccount, DRAM deadline loads, and extra branches per spin iteration.
    const uint32_t stop_cycle = (rem_deadline < rem_slice) ? next_deadline_cycle_ : slice_end;
    const uint32_t ready = uniuno::xtensa_asm::asm_reactor_spin_gate(ready_ptr, stop_cycle, now_cycle);
    const bool deadline_due = (static_cast<int32_t>(now_cycle - next_deadline_cycle_) >= 0);
    if (LIKELY(ready != 0U || deadline_due)) {
      // Fast path: single active non-interval Realtime task (e.g., GPIO ISR digitalTaskThunk,
      // ESP-NOW rxTaskThunk) skips pollSlowPath prologue, interval/tier scans, and gate recompute.
      if (LIKELY(!deadline_due && (ready & (ready - 1U)) == 0U &&
                 (ready & active_mask_ & prio_realtime_mask_) != 0U && (ready & interval_mask_) == 0U)) {
        if ((ready & sleep_mask_) != 0U) {
          ready_mask_.fetch_and(~ready, std::memory_order_acquire);
        } else {
          std::atomic_thread_fence(std::memory_order_acquire);
        }
        const uint32_t idx = uniuno::xtensa_asm::asm_bit_to_index32(ready);
        const uint32_t gen_before = generations_[idx].load(std::memory_order_relaxed);
        const AsyncState state = raw_tasks_[idx].fn(raw_tasks_[idx].ctx);
        if (UNLIKELY(state != AsyncState::Pending &&
                     generations_[idx].load(std::memory_order_relaxed) == gen_before &&
                     (active_mask_ & ready) != 0U)) {
          releaseSlotUnlocked(static_cast<uint8_t>(idx), ready);
        }
        if (UNLIKELY(deadline_dirty_)) {
          recomputeDeadlineGate(readNowUs());
        }
      } else {
        pollSlowPath(ready, deadline_due);
      }
      now_cycle = uniuno::xtensa_asm::asm_ccount();
    } else {
      // Neither ready_mask_ nor next_deadline_cycle_ fired -> slice_end has elapsed cleanly.
      return;
    }
  }
}

#else

void ExecutorCore::runSlice() {
  poll();
}

#endif

} // namespace uniuno
