/**
 * @file EventBusCore.cpp
 * @brief Out-of-line 100% IRAM kernel for uniuno::EventBus v2.
 *
 * Compiled automatically in ALL 4 ESP32 hybrid targets (firmware/src tree) AND ALL 3 native
 * host test targets (platformio.ini: build_src_filter = -<*> +<Optimization/>).
 *
 * Responsibilities kept in zero-wait-state IRAM:
 *  1. Atomic monotonic EventTypeId allocator (unique across all translation units).
 *  2. Open-addressing hash-to-group-index lookup (`findBucketGroupIndex`).
 *  3. Multi-listener invocation loop (`invokeListenersLoop`) with next-slot prefetch,
 *     delivery filtering (Sync/Async), once-marking, and EventPropagation::Stop.
 *  4. Lock-free Vyukov MPSC Async Event Ring (`asyncRingPushAndWake`, `asyncRingPopCoalesced`,
 *     `asyncRingHasPending`) — safe for Core 0, Core 1, and hardware GPIO/Timer ISRs.
 *  5. Native Wake-on-Post Executor v2 pump integration (`attachEventBusPump` / `detachEventBusPump`).
 */

#include <Events/EventHash.h>
#include <Events/Base/EventBusKernel.h>
#include <Core/Async/Executor.h>
#include <Optimization/XtensaMemAsm.h>
#include <atomic>
#include <cstring>

#ifdef ESP32
#include <esp_attr.h>
#define EVENT_IRAM IRAM_ATTR
#else
#define EVENT_IRAM
#endif

namespace uniuno {

#if __cplusplus < 201703L
constexpr uint8_t ListenerSlot::kFlagOnce;
constexpr uint8_t ListenerSlot::kFlagMarkedForRemoval;
constexpr uint8_t ListenerSlot::kFlagHasClosure;
constexpr uint8_t ListenerSlot::kFlagAsync;
constexpr uint8_t ListenerSlot::kNoClosure;
constexpr uint32_t AsyncEventRing::kPumpDetached;
constexpr uint32_t AsyncEventRing::kMask;
#endif

namespace detail {

namespace {

std::atomic<uint32_t> s_nextEventTypeId(0U);

FORCE_INLINE uint32_t packPumpHandle(uint8_t idx, uint16_t gen) {
  return (static_cast<uint32_t>(gen) << 8) | static_cast<uint32_t>(idx);
}

FORCE_INLINE uint8_t unpackPumpIdx(uint32_t packed) {
  return static_cast<uint8_t>(packed & 0xFFU);
}

FORCE_INLINE uint16_t unpackPumpGen(uint32_t packed) {
  return static_cast<uint16_t>((packed >> 8) & 0xFFFFU);
}

/**
 * @brief IRAM-resident fast payload copy using Xtensa hardware `loopnez` word transfers.
 * Eliminates `call8 memcpy` overhead inside AsyncEventRing push/pop when source is 4-byte aligned
 * (`dst` is always `alignas(8)` in both `AsyncEventSlot` and `AsyncEventRecord`).
 */
FORCE_INLINE void copyEventPayload(uint8_t* __restrict__ dst, const void* __restrict__ src, uint16_t size) {
  if (LIKELY((reinterpret_cast<std::uintptr_t>(src) & 3U) == 0U)) {
    const uint32_t words = static_cast<uint32_t>(size) >> 2;
    if (LIKELY(words > 0U)) {
      uniuno::xtensa_asm::asm_copy_words(reinterpret_cast<uint32_t*>(dst),
                                         reinterpret_cast<const uint32_t*>(src), words);
    }
    const uint32_t tail = static_cast<uint32_t>(size) & 3U;
    if (UNLIKELY(tail != 0U)) {
      const uint32_t offset = words << 2;
      const uint8_t* src_b = static_cast<const uint8_t*>(src) + offset;
      uint8_t* dst_b = dst + offset;
      for (uint32_t i = 0U; i < tail; ++i) {
        dst_b[i] = src_b[i];
      }
    }
  } else {
    std::memcpy(dst, src, size);
  }
}

EVENT_IRAM AsyncState eventBusPumpTaskThunk(void* ctx) {
  auto* ring = static_cast<AsyncEventRing*>(ctx);
  if (UNLIKELY(ring == nullptr || ring->drain_fn_ == nullptr)) {
    return AsyncState::Pending;
  }

  ring->drain_fn_(ring->drain_ctx_);

  // If more async events remain beyond the per-slice drain budget, re-arm the pump
  // so Realtime tasks get a clean turn before the next batch drains.
  if (UNLIKELY(asyncRingHasPending(ring))) {
    const uint32_t packed = ring->pump_slot_packed_.load(std::memory_order_acquire);
    if (LIKELY(packed != AsyncEventRing::kPumpDetached && ring->pump_executor_ != nullptr)) {
      ring->pump_executor_->wake(unpackPumpIdx(packed), unpackPumpGen(packed));
    }
  }
  return AsyncState::Pending;
}

} // namespace

EventTypeId allocateEventTypeId() {
  const uint32_t id = s_nextEventTypeId.fetch_add(1U, std::memory_order_relaxed);
  return (id < static_cast<uint32_t>(kInvalidEventTypeId)) ? static_cast<EventTypeId>(id) : kInvalidEventTypeId;
}

EVENT_IRAM uint8_t findBucketGroupIndex(const uint32_t* hashes, const uint8_t* indices, uint32_t mask,
                                        uint32_t event_hash) {
  uint32_t idx = event_hash & mask;
  const uint32_t start = idx;

  do {
    const uint8_t group_idx = indices[idx];
    if (group_idx == 0xFFU) {
      return 0xFFU;
    }
    if (LIKELY(hashes[idx] == event_hash)) {
      return group_idx;
    }
    idx = (idx + 1U) & mask;
  } while (idx != start);

  return 0xFFU;
}

EVENT_IRAM bool invokeListenersLoop(ListenerSlot* slots, size_t count, void* event_data, uint8_t delivery_filter_mask,
                                    bool& out_needs_cleanup) {
  bool stopped = false;
  for (size_t i = 0U; i < count; ++i) {
    if (i + 1U < count) {
      asm_prefetch_read(&slots[i + 1U]);
    }

    ListenerSlot& slot = slots[i];
    if (UNLIKELY(slot.is_marked_for_removal())) {
      out_needs_cleanup = true;
      continue;
    }

    const uint8_t slot_delivery_bit = slot.is_async() ? kFilterAsyncOnly : kFilterSyncOnly;
    if ((delivery_filter_mask & slot_delivery_bit) == 0U) {
      continue;
    }

    const EventPropagation prop = slot.invoke(event_data);
    if (UNLIKELY(slot.is_once())) {
      slot.mark_for_removal();
      out_needs_cleanup = true;
    }
    if (UNLIKELY(prop == EventPropagation::Stop)) {
      stopped = true;
      break;
    }
  }
  return stopped;
}

EVENT_IRAM bool asyncRingPushAndWake(AsyncEventRing* ring, uint32_t /*event_hash*/, uint16_t event_id,
                                     const void* payload, uint16_t payload_size, uint8_t priority, uint8_t target_mode,
                                     uint32_t coalesce_key) {
  if (UNLIKELY(ring == nullptr || event_id >= 0xFFU || coalesce_key > 0xFFU ||
               payload_size > kEventBusAsyncMaxPayload || (payload_size > 0U && payload == nullptr))) {
    return false;
  }

  uint32_t pos = ring->head_.load(std::memory_order_relaxed);
  for (;;) {
    AsyncEventSlot& slot = ring->slots_[pos & AsyncEventRing::kMask];
    const uint32_t seq = slot.seq.load(std::memory_order_acquire);
    const int32_t diff = static_cast<int32_t>(seq - pos);

    if (LIKELY(diff == 0)) {
      if (LIKELY(ring->head_.compare_exchange_weak(pos, pos + 1U, std::memory_order_relaxed))) {
        slot.event_id = static_cast<uint8_t>(event_id);
        slot.payload_size = static_cast<uint8_t>(payload_size);
        slot.coalesce_key = static_cast<uint8_t>(coalesce_key);
        slot.setMeta(priority, target_mode);
        if (payload_size > 0U) {
          copyEventPayload(slot.payload, payload, payload_size);
        }
        slot.seq.store(pos + 1U, std::memory_order_release);

        // Relaxed high-watermark diagnostic update (lock-free, never blocks producer).
        const uint32_t tail_snap = ring->tail_.load(std::memory_order_relaxed);
        const uint32_t depth = (pos + 1U) - tail_snap;
        uint32_t prev_hwm = ring->high_watermark_.load(std::memory_order_relaxed);
        while (depth > prev_hwm &&
               !ring->high_watermark_.compare_exchange_weak(prev_hwm, depth, std::memory_order_relaxed)) {
        }

        // Wake Executor v2 pump directly in IRAM (~2 cycles; ISR & cross-core safe).
        const uint32_t packed = ring->pump_slot_packed_.load(std::memory_order_acquire);
        if (LIKELY(packed != AsyncEventRing::kPumpDetached && ring->pump_executor_ != nullptr)) {
          ring->pump_executor_->wake(unpackPumpIdx(packed), unpackPumpGen(packed));
        }
        return true;
      }
    } else if (diff < 0) {
      ring->dropped_.fetch_add(1U, std::memory_order_relaxed);
      return false;
    } else {
      pos = ring->head_.load(std::memory_order_relaxed);
    }
  }
}

EVENT_IRAM bool asyncRingHasPending(const AsyncEventRing* ring) {
  if (UNLIKELY(ring == nullptr)) return false;
  const uint32_t pos = ring->tail_.load(std::memory_order_relaxed);
  const uint32_t seq = ring->slots_[pos & AsyncEventRing::kMask].seq.load(std::memory_order_acquire);
  return static_cast<int32_t>(seq - (pos + 1U)) == 0;
}

EVENT_IRAM bool asyncRingPopCoalesced(AsyncEventRing* ring, AsyncEventRecord* out_record) {
  if (UNLIKELY(ring == nullptr || out_record == nullptr)) return false;

  uint32_t pos = ring->tail_.load(std::memory_order_relaxed);
  for (;;) {
    AsyncEventSlot& slot = ring->slots_[pos & AsyncEventRing::kMask];
    const uint32_t seq = slot.seq.load(std::memory_order_acquire);
    if (LIKELY(static_cast<int32_t>(seq - (pos + 1U)) != 0)) {
      return false;
    }

    // Lock-free read-ahead coalescing: if a newer ready slot has the exact same
    // (event_id, coalesce_key, target_mode), skip this stale slot cleanly.
    if (UNLIKELY(slot.coalesce_key != 0U)) {
      const uint8_t target_id = slot.event_id;
      const uint8_t target_key = slot.coalesce_key;
      const uint8_t target_mode = slot.targetMode();
      bool superseded = false;

      for (uint32_t ahead = 1U; ahead < static_cast<uint32_t>(kEventBusAsyncCapacity); ++ahead) {
        const uint32_t scan_pos = pos + ahead;
        const AsyncEventSlot& next_slot = ring->slots_[scan_pos & AsyncEventRing::kMask];
        const uint32_t next_seq = next_slot.seq.load(std::memory_order_acquire);
        if (static_cast<int32_t>(next_seq - (scan_pos + 1U)) != 0) {
          break;
        }
        if (next_slot.event_id == target_id && next_slot.coalesce_key == target_key &&
            next_slot.targetMode() == target_mode) {
          superseded = true;
          break;
        }
      }

      if (superseded) {
        slot.seq.store(pos + static_cast<uint32_t>(kEventBusAsyncCapacity), std::memory_order_release);
        pos = pos + 1U;
        ring->tail_.store(pos, std::memory_order_relaxed);
        ring->coalesced_++;
        continue;
      }
    }

    out_record->event_hash = 0U;
    out_record->coalesce_key = slot.coalesce_key;
    out_record->event_id = slot.event_id;
    out_record->payload_size = slot.payload_size;
    out_record->priority = slot.priority();
    out_record->target_mode = slot.targetMode();
    if (slot.payload_size > 0U) {
      copyEventPayload(out_record->payload, slot.payload, slot.payload_size);
    }

    slot.seq.store(pos + static_cast<uint32_t>(kEventBusAsyncCapacity), std::memory_order_release);
    ring->tail_.store(pos + 1U, std::memory_order_relaxed);
    ring->dispatched_++;
    return true;
  }
}

void attachEventBusPump(ExecutorCore* exec, AsyncEventRing* ring, AsyncEventRing::DrainFn drain_fn, void* drain_ctx,
                        uint8_t task_priority) {
  if (UNLIKELY(ring == nullptr)) return;
  detachEventBusPump(ring);
  if (exec == nullptr || drain_fn == nullptr) return;

  ring->drain_fn_ = drain_fn;
  ring->drain_ctx_ = drain_ctx;
  ring->pump_executor_ = exec;

  const TaskPriority prio = (task_priority == 0U)   ? TaskPriority::Realtime
                            : (task_priority == 2U) ? TaskPriority::Background
                                                    : TaskPriority::Normal;
  TaskHandle handle = exec->executeRawEventDriven(&eventBusPumpTaskThunk, ring, prio);
  if (LIKELY(handle.isValid())) {
    ring->pump_slot_packed_.store(packPumpHandle(handle.getIndex(), handle.getGeneration()),
                                  std::memory_order_release);
    if (asyncRingHasPending(ring)) {
      handle.wake();
    }
  } else {
    ring->pump_executor_ = nullptr;
    ring->drain_fn_ = nullptr;
    ring->drain_ctx_ = nullptr;
  }
}

void detachEventBusPump(AsyncEventRing* ring) {
  if (UNLIKELY(ring == nullptr)) return;
  ExecutorCore* exec = ring->pump_executor_;
  const uint32_t packed = ring->pump_slot_packed_.exchange(AsyncEventRing::kPumpDetached, std::memory_order_acq_rel);
  if (packed != AsyncEventRing::kPumpDetached && exec != nullptr) {
    exec->cancel(unpackPumpIdx(packed), unpackPumpGen(packed));
  }
  ring->pump_executor_ = nullptr;
  ring->drain_fn_ = nullptr;
  ring->drain_ctx_ = nullptr;
}

} // namespace detail
} // namespace uniuno
