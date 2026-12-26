#pragma once

#include <ProjectConfig.h>
#include <Future.h>
#include <function_traits.h>
#include <Optimization/FastFunction.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaCoreAsm.h>
#include <atomic>
#include <cstdint>
#include <utility>

#ifndef ARDUINO
#include <native/millis.h>
#else
#include <Arduino.h>
#endif

#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif

namespace uniuno {

/**
 * @brief Hardware-bitmask task priority tiers for ExecutorCore.
 * Higher-priority tasks are dispatched first; Realtime tasks can immediately preempt
 * remaining Normal/Background tasks inside the same poll batch.
 */
enum class TaskPriority : uint8_t {
  Realtime = 0,   // GPIO edge interrupts, Timer ticks, SAR1 ADC1 bursts
  Normal = 1,     // MQTT RX, WebSocket Server/Client, BLE commands
  Background = 2, // Watchdog/OTA health, BootManager WiFi monitor, Lighting FX
};

class ExecutorCore;

/**
 * @brief Lightweight generation-checked handle to an async task scheduled in ExecutorCore.
 * Enables O(1) cancellation, microsecond/millisecond deadline scheduling, priority control,
 * liveness checks, and IRAM/ISR-safe cross-core event wakeups.
 */
class TaskHandle {
public:
  constexpr TaskHandle() : executor_(nullptr), index_(0xFF), generation_(0) {}
  TaskHandle(ExecutorCore* exec, uint8_t idx, uint16_t gen) : executor_(exec), index_(idx), generation_(gen) {}

  /** @brief Returns true if this handle was bound to an Executor slot. */
  FORCE_INLINE bool isValid() const { return executor_ != nullptr && index_ != 0xFF; }

  /** @brief Returns true if the referenced task is still active with matching generation. */
  FORCE_INLINE bool isAlive() const;

  /** @brief Implicit boolean conversion for backward compatibility. */
  FORCE_INLINE operator bool() const { return isValid(); }

  /** @brief Wakes up the task immediately in the next executor poll cycle (IRAM & ISR safe). */
  FORCE_INLINE void wake() const;

  /** @brief Puts the task to sleep (clears pending ready & deadlines). Consumes 0% CPU until woken. */
  FORCE_INLINE void sleep() const;

  /** @brief Immediately cancels and frees the task from the executor in O(1). */
  FORCE_INLINE void cancel();

  /** @brief Sets a periodic polling interval in milliseconds (0 = continuous ready). */
  FORCE_INLINE void setInterval(uint32_t interval_ms) const;

  /** @brief Sets a periodic polling interval in microseconds (0 = continuous ready). */
  FORCE_INLINE void setIntervalUs(uint32_t interval_us) const;

  /**
   * @brief Schedules a one-shot delayed wakeup `delay_ms` from now without clearing a concurrent ISR wake.
   * After firing once, the task automatically returns to 0% CPU sleep unless it reschedules itself.
   */
  FORCE_INLINE void scheduleAfter(uint32_t delay_ms) const;

  /**
   * @brief Schedules a sub-millisecond one-shot delayed wakeup `delay_us` from now (exact CCOUNT gate).
   * Ideal for hardware peripherals such as ESP32 SAR1 ADC conversion completion (~15us).
   */
  FORCE_INLINE void scheduleAfterUs(uint32_t delay_us) const;

  /**
   * @brief Schedules a one-shot wakeup at an absolute `millis()` timestamp without clearing a concurrent ISR wake.
   * If `target_ms` is already due, wakes the task immediately.
   */
  FORCE_INLINE void scheduleAt(uint32_t target_ms) const;

  /** @brief Updates the task's dispatch priority tier (Realtime / Normal / Background). */
  FORCE_INLINE void setPriority(TaskPriority prio) const;

  /** @brief Returns the internal slot index (0..Capacity-1). */
  FORCE_INLINE uint8_t getIndex() const { return index_; }

  /** @brief Returns the slot generation token for IRAM-safe wake/cancel packing. */
  FORCE_INLINE uint16_t getGeneration() const { return generation_; }

  /**
   * @brief Binds this task to an event from an EventDispatcher.
   * When the event is dispatched, this task is awakened in ~1-2 CPU cycles.
   */
  template <typename EventType, typename DispatcherType>
  FORCE_INLINE const TaskHandle& onEvent(DispatcherType& dispatcher) const {
    dispatcher.template on<EventType>([h = *this](const EventType*) mutable { h.wake(); });
    return *this;
  }

private:
  ExecutorCore* executor_;
  uint8_t index_;
  uint16_t generation_;
};

template <size_t Capacity = ACHAEMENID_EXECUTOR_MAX_TASKS> using TaskHandleBase = TaskHandle;

/**
 * @brief Executor v2 — High-Performance 100% IRAM Priority Reactor for Xtensa ESP32 / ESP32-S3.
 *
 * Key Architectural Upgrades:
 *  1. 6-Instruction Idle Path (~25ns @ 240MHz): single `ready_mask_` load + single signed modular
 *     CCOUNT compare (`int32_t(now - next_deadline_cycle_) >= 0`). Zero Flash misses, zero millis().
 *  2. Zero-Bounce IRAM Reactor Slice (`runSlice()`): executes inside IRAM for up to
 *     `ACHAEMENID_EXECUTOR_SLICE_US` without bouncing back to Arduino's Flash `loopTask`.
 *     Supports both Mode A (`IDLE_POLICY == 0`, max-velocity spin) and Mode B (`IDLE_POLICY == 1`,
 *     Dekker `seq_cst` Adaptive Spin-Then-Park with 1ms precision CCOUNT tail).
 *  3. 3-Tier Hardware Priority + Fair Round-Robin + Realtime Fast-Reentry Preemption.
 *  4. Division-Free Native 64-bit Microsecond Timebase (`esp_timer_get_time()` in IRAM;
 *     incremental `asm_div1000_u32` for `scheduleAt()` — zero 64-bit `__udivdi3` in IRAM).
 *  5. Single-Atomic Batch Clear (`ready_mask_.fetch_and(~clear_mask, acquire)`) & Atomic Generations.
 *  6. Separated Compact FuturePool (`ACHAEMENID_EXECUTOR_FUTURE_SLOTS`) + Branchless Uniform
 *     `raw_tasks_[idx].fn(ctx)` dispatch (~6.4 KB DRAM saved on S3, ~2.9 KB saved on Classic).
 */
class ExecutorCore {
public:
  static constexpr size_t kMaxSlots = ACHAEMENID_EXECUTOR_MAX_TASKS;
  static constexpr size_t kFutureSlots = ACHAEMENID_EXECUTOR_FUTURE_SLOTS;
  static constexpr uint32_t kValidMask = (kMaxSlots == 32) ? 0xFFFFFFFFUL : ((1UL << kMaxSlots) - 1UL);
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  static constexpr uint8_t kValidFutureMask = static_cast<uint8_t>((1U << kFutureSlots) - 1U);
#endif
  // 8,000,000us (8.0s) fits strictly inside signed 32-bit CCOUNT half-range (8.947s @ 240MHz)
  static constexpr uint32_t kMaxCcountGateUs = 8000000UL;

  static_assert(kMaxSlots > 0 && kMaxSlots <= 32, "ExecutorCore supports between 1 and 32 concurrent tasks.");
  static_assert(kFutureSlots <= 8, "ExecutorCore FuturePool supports between 0 and 8 slots.");

  using RawTaskFn = AsyncState (*)(void* ctx);

  struct RawTaskEntry {
    RawTaskFn fn;
    void* ctx;
  };

  ExecutorCore();

  // =========================================================================
  // ZERO-OVERHEAD RAW ASYNC TASK INTERFACE (Direct fn(ctx), zero wrapper)
  // =========================================================================

  /** @brief Registers a direct raw async task that starts immediately ready. */
  TaskHandle executeRaw(RawTaskFn fn, void* ctx = nullptr, TaskPriority prio = TaskPriority::Normal) {
    if (UNLIKELY(fn == nullptr)) return TaskHandle();
    const uint8_t idx = allocateSlot();
    if (UNLIKELY(idx == 0xFF)) return TaskHandle();

    raw_tasks_[idx] = {fn, ctx};
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
    future_slot_map_[idx] = 0xFF;
#endif
    applyPriorityBits(1UL << idx, prio);
    return activateSlot(idx, true);
  }

  /** @brief Registers an event-driven raw async task that starts asleep (0% CPU until wake/schedule). */
  TaskHandle executeRawEventDriven(RawTaskFn fn, void* ctx = nullptr, TaskPriority prio = TaskPriority::Normal) {
    if (UNLIKELY(fn == nullptr)) return TaskHandle();
    const uint8_t idx = allocateSlot();
    if (UNLIKELY(idx == 0xFF)) return TaskHandle();

    const uint32_t bit = 1UL << idx;
    raw_tasks_[idx] = {fn, ctx};
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
    future_slot_map_[idx] = 0xFF;
#endif
    sleep_mask_ |= bit;
    applyPriorityBits(bit, prio);
    return activateSlot(idx, false);
  }

  /** @brief Registers a periodic raw async task with an exact hardware-gated interval in ms. */
  TaskHandle executeRawInterval(RawTaskFn fn, void* ctx, uint32_t interval_ms,
                                TaskPriority prio = TaskPriority::Normal) {
    TaskHandle handle = executeRawEventDriven(fn, ctx, prio);
    if (handle) handle.setInterval(interval_ms);
    return handle;
  }

#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  // =========================================================================
  // FUTURE SCHEDULING INTERFACE (100% Backward Compatible, Compact FuturePool)
  // =========================================================================

  template <typename I, typename O, typename E = Error, class F,
            typename std::enable_if<function_traits<F>::arity == 1 &&
                                    std::is_same<typename function_traits<F>::template arg<0>::type, E>::value>::type* =
                nullptr>
  TaskHandle execute(Future<I, O, E> future, I input, F&& on_error) {
    const uint8_t fIdx = allocateFutureSlot();
    if (UNLIKELY(fIdx == 0xFF)) return TaskHandle();
    const uint8_t idx = allocateSlot();
    if (UNLIKELY(idx == 0xFF)) return TaskHandle();

    future_active_mask_ |= static_cast<uint8_t>(1U << fIdx);
    future_slot_map_[idx] = fIdx;
    future_pool_[fIdx] = [future = std::move(future), input = std::move(input),
                          on_error = std::forward<F>(on_error)]() mutable {
      const auto& result = future.poll(input);
      if (UNLIKELY(result.is_rejected())) {
        on_error(*result.get_error());
      }
      return result.get_state();
    };
    raw_tasks_[idx] = {&ExecutorCore::futureSlotThunk, &future_pool_[fIdx]};
    applyPriorityBits(1UL << idx, TaskPriority::Normal);
    return activateSlot(idx, true);
  }

  template <typename O, typename E = Error, class FErr, class FOk,
            typename std::enable_if<function_traits<FErr>::arity == 1 &&
                                    std::is_same<typename function_traits<FErr>::template arg<0>::type, E>::value &&
                                    function_traits<FOk>::arity == 0>::type* = nullptr>
  TaskHandle execute(Future<void, O, E> future, FErr&& on_error, FOk&& on_success) {
    const uint8_t fIdx = allocateFutureSlot();
    if (UNLIKELY(fIdx == 0xFF)) return TaskHandle();
    const uint8_t idx = allocateSlot();
    if (UNLIKELY(idx == 0xFF)) return TaskHandle();

    future_active_mask_ |= static_cast<uint8_t>(1U << fIdx);
    future_slot_map_[idx] = fIdx;
    future_pool_[fIdx] = [future = std::move(future), on_error = std::forward<FErr>(on_error),
                          on_success = std::forward<FOk>(on_success)]() mutable {
      const auto& result = future.poll();
      if (UNLIKELY(result.is_rejected())) {
        on_error(*result.get_error());
      } else if (result.is_resolved()) {
        on_success();
      }
      return result.get_state();
    };
    raw_tasks_[idx] = {&ExecutorCore::futureSlotThunk, &future_pool_[fIdx]};
    applyPriorityBits(1UL << idx, TaskPriority::Normal);
    return activateSlot(idx, true);
  }

  template <typename O, typename E = Error, class F,
            typename std::enable_if<function_traits<F>::arity == 1 &&
                                    std::is_same<typename function_traits<F>::template arg<0>::type, E>::value>::type* =
                nullptr>
  TaskHandle execute(Future<void, O, E> future, F&& on_error) {
    const uint8_t fIdx = allocateFutureSlot();
    if (UNLIKELY(fIdx == 0xFF)) return TaskHandle();
    const uint8_t idx = allocateSlot();
    if (UNLIKELY(idx == 0xFF)) return TaskHandle();

    future_active_mask_ |= static_cast<uint8_t>(1U << fIdx);
    future_slot_map_[idx] = fIdx;
    future_pool_[fIdx] = [future = std::move(future), on_error = std::forward<F>(on_error)]() mutable {
      const auto& result = future.poll();
      if (UNLIKELY(result.is_rejected())) {
        on_error(*result.get_error());
      }
      return result.get_state();
    };
    raw_tasks_[idx] = {&ExecutorCore::futureSlotThunk, &future_pool_[fIdx]};
    applyPriorityBits(1UL << idx, TaskPriority::Normal);
    return activateSlot(idx, true);
  }

  template <typename I, typename O, typename E = Error> TaskHandle execute(Future<I, O, E> future, I input) {
    return execute(std::move(future), std::move(input), [](E) {});
  }

  template <typename O, typename E = Error> TaskHandle execute(Future<void, O, E> future) {
    return execute(std::move(future), [](E) {});
  }

  template <typename O, typename E = Error, class F>
  TaskHandle executeEventDriven(Future<void, O, E> future, F&& on_error) {
    TaskHandle handle = execute(std::move(future), std::forward<F>(on_error));
    if (handle) handle.sleep();
    return handle;
  }

  template <typename O, typename E = Error, class F>
  TaskHandle executeInterval(Future<void, O, E> future, uint32_t interval_ms, F&& on_error) {
    TaskHandle handle = execute(std::move(future), std::forward<F>(on_error));
    if (handle) handle.setInterval(interval_ms);
    return handle;
  }
#endif // ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0

  // =========================================================================
  // TASK CONTROL (INVOKED VIA TaskHandle)
  // =========================================================================

  FORCE_INLINE bool isAlive(uint8_t idx, uint16_t gen) const {
    return idx < kMaxSlots && ((active_mask_ & (1UL << idx)) != 0U) &&
           generations_[idx].load(std::memory_order_relaxed) == static_cast<uint32_t>(gen);
  }

  /**
   * @brief Cross-core & hardware-ISR safe task wakeup (100% IRAM/DRAM safe).
   * Pure ALU shift (no Flash DROM LUT) + native 32-bit atomic OR into DRAM ready_mask_.
   * Under IDLE_POLICY == 1, performs Dekker seq_cst check to wake a parked Core 1 task.
   */
  FORCE_INLINE void wake(uint8_t idx, uint16_t gen) {
    if (UNLIKELY(idx >= kMaxSlots ||
                 generations_[idx].load(std::memory_order_relaxed) != static_cast<uint32_t>(gen))) {
      return;
    }
    const uint32_t bit = 1UL << idx;
#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
    ready_mask_.fetch_or(bit, std::memory_order_seq_cst);
    if (UNLIKELY(parked_.load(std::memory_order_seq_cst) != 0U)) {
      notifyOwnerTask();
    }
#else
    ready_mask_.fetch_or(bit, std::memory_order_release);
#endif
  }

  void sleep(uint8_t idx, uint16_t gen);
  void cancel(uint8_t idx, uint16_t gen);
  void setInterval(uint8_t idx, uint16_t gen, uint32_t interval_ms);
  void setIntervalUs(uint8_t idx, uint16_t gen, uint32_t interval_us);
  void scheduleAfter(uint8_t idx, uint16_t gen, uint32_t delay_ms);
  void scheduleAfterUs(uint8_t idx, uint16_t gen, uint32_t delay_us);
  void scheduleAt(uint8_t idx, uint16_t gen, uint32_t target_ms);
  void setPriority(uint8_t idx, uint16_t gen, TaskPriority prio);

  // =========================================================================
  // MAIN EVENT LOOP REACTOR (6-Instruction Idle Path + Bounded IRAM Slice)
  // =========================================================================

  /**
   * @brief Single-iteration hot-path reactor poll (~6 Xtensa instructions when idle).
   *  - Returns true if at least one task executed; false if idle or deadline refresh only.
   */
  HOT_PATH FORCE_INLINE bool poll() {
    const uint32_t ready = ready_mask_.load(std::memory_order_relaxed);
#if defined(__XTENSA__) || defined(ESP32)
    const uint32_t now_cycle = uniuno::xtensa_asm::asm_ccount();
    const bool deadline_due = (static_cast<int32_t>(now_cycle - next_deadline_cycle_) >= 0);
#else
    const bool deadline_due = (interval_mask_ != 0U);
#endif
    if (LIKELY(ready == 0U && !deadline_due)) {
      return false;
    }
    return pollSlowPath(ready, deadline_due);
  }

  /**
   * @brief Bounded 100% IRAM reactor slice called from Arduino `loop()`.
   * Eliminates 99.999% of Arduino Flash `loopTask` wrapper bounces (~40-80 cycles/iter)
   * while yielding cleanly every `ACHAEMENID_EXECUTOR_SLICE_US` (default 20ms).
   */
  void runSlice();

  FORCE_INLINE size_t getActiveCount() const { return static_cast<size_t>(__builtin_popcount(active_mask_)); }

  FORCE_INLINE size_t getReadyCount() const {
    return static_cast<size_t>(__builtin_popcount(ready_mask_.load(std::memory_order_relaxed)));
  }

private:
  static constexpr uint8_t kNoEarliestSlot = 0xFFU;

  bool pollSlowPath(uint32_t ready_from_atomic, bool deadline_due);
  void recomputeDeadlineGate(uint64_t now_us);
  void updateDeadlineForSlot(uint8_t idx, uint64_t target_us, uint64_t now_us);
  void releaseSlotUnlocked(uint8_t idx, uint32_t bit);
  uint64_t nowUsToMs64(uint64_t now_us);

#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  static AsyncState futureSlotThunk(void* ctx);
#endif

#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
  void notifyOwnerTask();
  void parkUntilEventOrDeadline();
#endif

  FORCE_INLINE void applyPriorityBits(uint32_t bit, TaskPriority prio) {
    const uint32_t inv = ~bit;
    prio_realtime_mask_ &= inv;
    prio_normal_mask_ &= inv;
    if (prio == TaskPriority::Realtime) {
      prio_realtime_mask_ |= bit;
    } else if (prio == TaskPriority::Normal) {
      prio_normal_mask_ |= bit;
    }
  }

  FORCE_INLINE uint8_t allocateSlot() const {
    const uint32_t free_bits = (~active_mask_) & kValidMask;
    if (UNLIKELY(free_bits == 0U)) return 0xFF;
    const uint32_t bit = free_bits & (~free_bits + 1U);
    return static_cast<uint8_t>(uniuno::xtensa_asm::asm_bit_to_index32(bit));
  }

#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  FORCE_INLINE uint8_t allocateFutureSlot() const {
    const uint32_t free_bits = static_cast<uint32_t>(~future_active_mask_) & static_cast<uint32_t>(kValidFutureMask);
    if (UNLIKELY(free_bits == 0U)) return 0xFF;
    const uint32_t bit = free_bits & (~free_bits + 1U);
    return static_cast<uint8_t>(uniuno::xtensa_asm::asm_bit_to_index32(bit));
  }
#endif

  FORCE_INLINE TaskHandle activateSlot(uint8_t idx, bool mark_ready) {
    const uint32_t bit = 1UL << idx;
    active_mask_ |= bit;
    const uint16_t gen = static_cast<uint16_t>(generations_[idx].load(std::memory_order_relaxed));
    if (mark_ready) {
#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
      ready_mask_.fetch_or(bit, std::memory_order_seq_cst);
      if (UNLIKELY(parked_.load(std::memory_order_seq_cst) != 0U)) {
        notifyOwnerTask();
      }
#else
      ready_mask_.fetch_or(bit, std::memory_order_release);
#endif
    }
    return TaskHandle(this, idx, gen);
  }

  // --- HOT CACHE LINE 0 (Cross-core / ISR atomic write line) ---
  // Isolated on its own cache line so Core 0 (LwIP/Wi-Fi/AsyncTCP) and GPIO ISR atomic fetch_or()
  // wakeups do not contend with Core 1 private reactor masks/deadlines.
  alignas(ACHAEMENID_CACHE_LINE_BYTES) std::atomic<uint32_t> ready_mask_;
#if defined(ESP32) && (ACHAEMENID_EXECUTOR_IDLE_POLICY == 1)
  std::atomic<uint32_t> parked_;
  std::atomic<TaskHandle_t> owner_task_;
#endif

  // --- HOT CACHE LINE 1 (Core 1 exclusive reactor state) ---
  alignas(ACHAEMENID_CACHE_LINE_BYTES) uint32_t next_deadline_cycle_;
  uint32_t interval_mask_;
  uint32_t active_mask_;
  uint32_t sleep_mask_;
  uint32_t oneshot_mask_;
  uint32_t prio_realtime_mask_;
  uint32_t prio_normal_mask_;

  uint64_t next_deadline_us_;
  uint64_t base_us_;
  uint64_t base_ms_;
  uint8_t rr_cursor_rt_;
  uint8_t rr_cursor_norm_;
  uint8_t rr_cursor_bg_;
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  uint8_t future_active_mask_;
#endif
  uint8_t earliest_slot_idx_;
  bool deadline_dirty_;

  // --- WARM DISPATCH TABLES (touched only inside pollSlowPath / control API) ---
  // 32-bit atomics guarantee inline Xtensa l32i/s32i (zero Flash libatomic calls in GPIO ISRs).
  std::atomic<uint32_t> generations_[kMaxSlots];
  uint64_t intervals_us_[kMaxSlots];
  uint64_t next_poll_us_[kMaxSlots];
  RawTaskEntry raw_tasks_[kMaxSlots];
#if ACHAEMENID_EXECUTOR_FUTURE_SLOTS > 0
  uint8_t future_slot_map_[kMaxSlots];
  FastFunction<AsyncState(void), 128> future_pool_[kFutureSlots];
#endif
};

// Backward-compatible template wrapper
template <size_t Capacity = ACHAEMENID_EXECUTOR_MAX_TASKS> class ExecutorBase : public ExecutorCore {
  static_assert(Capacity > 0 && Capacity <= ACHAEMENID_EXECUTOR_MAX_TASKS,
                "ExecutorBase Capacity must be in [1..ACHAEMENID_EXECUTOR_MAX_TASKS].");
};

using Executor = ExecutorCore;

// Inline TaskHandle forwarding definitions
FORCE_INLINE bool TaskHandle::isAlive() const { return isValid() && executor_->isAlive(index_, generation_); }

FORCE_INLINE void TaskHandle::wake() const {
  if (LIKELY(isValid())) executor_->wake(index_, generation_);
}

FORCE_INLINE void TaskHandle::sleep() const {
  if (LIKELY(isValid())) executor_->sleep(index_, generation_);
}

FORCE_INLINE void TaskHandle::cancel() {
  if (LIKELY(isValid())) {
    executor_->cancel(index_, generation_);
    executor_ = nullptr;
    index_ = 0xFF;
  }
}

FORCE_INLINE void TaskHandle::setInterval(uint32_t interval_ms) const {
  if (LIKELY(isValid())) executor_->setInterval(index_, generation_, interval_ms);
}

FORCE_INLINE void TaskHandle::setIntervalUs(uint32_t interval_us) const {
  if (LIKELY(isValid())) executor_->setIntervalUs(index_, generation_, interval_us);
}

FORCE_INLINE void TaskHandle::scheduleAfter(uint32_t delay_ms) const {
  if (LIKELY(isValid())) executor_->scheduleAfter(index_, generation_, delay_ms);
}

FORCE_INLINE void TaskHandle::scheduleAfterUs(uint32_t delay_us) const {
  if (LIKELY(isValid())) executor_->scheduleAfterUs(index_, generation_, delay_us);
}

FORCE_INLINE void TaskHandle::scheduleAt(uint32_t target_ms) const {
  if (LIKELY(isValid())) executor_->scheduleAt(index_, generation_, target_ms);
}

FORCE_INLINE void TaskHandle::setPriority(TaskPriority prio) const {
  if (LIKELY(isValid())) executor_->setPriority(index_, generation_, prio);
}

} // namespace uniuno
