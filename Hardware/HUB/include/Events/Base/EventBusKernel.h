#pragma once

#include <ProjectConfig.h>
#include <atomic>
#include <cstdint>
#include <cstddef>
#include "../EventTypes.h"
#include "ListenerEntry.h"
#include <Optimization/CompilerTraits.h>

namespace uniuno {

// Forward declaration keeps Events/ completely decoupled from Executor.h header chain.
class ExecutorCore;

static constexpr size_t kEventBusAsyncCapacity = ACHAEMENID_EVENT_BUS_ASYNC_QUEUE_CAPACITY;
static constexpr size_t kEventBusAsyncMaxPayload = ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD;
static constexpr size_t kEventBusDrainBudget = ACHAEMENID_EVENT_BUS_DRAIN_BUDGET;

static_assert((kEventBusAsyncCapacity & (kEventBusAsyncCapacity - 1U)) == 0U && kEventBusAsyncCapacity >= 2U,
              "ACHAEMENID_EVENT_BUS_ASYNC_QUEUE_CAPACITY must be a power of two >= 2");

/**
 * @brief Delivery filter bitmask for invokeListenersLoop.
 */
enum ListenerDeliveryFilter : uint8_t {
  kFilterSyncOnly = 1U << 0,
  kFilterAsyncOnly = 1U << 1,
  kFilterAll = (1U << 0) | (1U << 1)
};

/**
 * @brief Async dispatch routing mode stored inside each queued event record.
 */
enum AsyncTargetMode : uint8_t {
  kAsyncTargetAll = 0U,      // Posted via post() -> runs both Sync and Async listeners
  kAsyncTargetAsyncOnly = 1U // Auto-deferred from dispatch() -> runs Async listeners only
};

/**
 * @brief Cache-line-packed 32-byte lock-free Vyukov MPSC slot (exact 2 slots per 64B ESP32-S3 D-Cache line).
 *        Eliminates split-line loads and shrinks AsyncEventRing by 512 B internal SRAM.
 */
struct AsyncEventSlot {
  std::atomic<uint32_t> seq;
  uint8_t event_id;
  uint8_t payload_size;
  uint8_t coalesce_key;
  uint8_t meta; // bits 0..1: priority, bit 2: target_mode
  alignas(8) uint8_t payload[kEventBusAsyncMaxPayload];

  FORCE_INLINE uint8_t priority() const { return static_cast<uint8_t>(meta & 0x03U); }
  FORCE_INLINE uint8_t targetMode() const { return static_cast<uint8_t>((meta >> 2) & 0x01U); }
  FORCE_INLINE void setMeta(uint8_t prio, uint8_t mode) {
    meta = static_cast<uint8_t>((prio & 0x03U) | ((mode & 0x01U) << 2));
  }
};

#if ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD == 24
static_assert(sizeof(AsyncEventSlot) == 32, "AsyncEventSlot must stay 32 bytes exact (2 slots per 64B cache line)");
#endif

/**
 * @brief Stack-local copy popped by the Core 1 consumer before releasing the ring slot.
 */
struct AsyncEventRecord {
  uint32_t event_hash;
  uint32_t coalesce_key;
  uint16_t event_id;
  uint16_t payload_size;
  uint8_t priority;
  uint8_t target_mode;
  alignas(8) uint8_t payload[kEventBusAsyncMaxPayload];
};

/**
 * @brief Cache-line-separated Lock-Free Multi-Producer Single-Consumer (MPSC) Async Event Ring.
 *
 * - Producer cache line: `head_`, `dropped_`, `high_watermark_`, `pump_executor_`, `pump_slot_packed_`
 * - Consumer cache line: `tail_`, `coalesced_`, `dispatched_`, `drain_fn_`, `drain_ctx_`
 * - Safe for simultaneous producers across Core 0 (Wi-Fi/MQTT/BLE), Core 1, and hardware ISRs
 *   using native 32-bit Xtensa `s32c1i` atomics with zero spinlocks and zero Flash libatomic calls.
 */
struct AsyncEventRing {
  static constexpr uint32_t kPumpDetached = 0xFFFFFFFFUL;
  static constexpr uint32_t kMask = static_cast<uint32_t>(kEventBusAsyncCapacity - 1U);

  using DrainFn = void (*)(void* ctx);

  // --- PRODUCER CACHE LINE (Core 0 / Core 1 / Hardware ISR) ---
  alignas(ACHAEMENID_CACHE_LINE_BYTES) std::atomic<uint32_t> head_;
  std::atomic<uint32_t> dropped_;
  std::atomic<uint32_t> high_watermark_;
  ExecutorCore* pump_executor_;
  std::atomic<uint32_t> pump_slot_packed_; // (uint32_t(gen) << 8) | slot_idx, or kPumpDetached

  // --- CONSUMER CACHE LINE (Core 1 Executor / drainAsync) ---
  alignas(ACHAEMENID_CACHE_LINE_BYTES) std::atomic<uint32_t> tail_;
  uint32_t coalesced_;
  uint32_t dispatched_;
  DrainFn drain_fn_;
  void* drain_ctx_;

  // --- RING SLOTS ---
  AsyncEventSlot slots_[kEventBusAsyncCapacity];

  AsyncEventRing()
      : head_(0U), dropped_(0U), high_watermark_(0U), pump_executor_(nullptr), pump_slot_packed_(kPumpDetached),
        tail_(0U), coalesced_(0U), dispatched_(0U), drain_fn_(nullptr), drain_ctx_(nullptr) {
    for (uint32_t i = 0U; i < static_cast<uint32_t>(kEventBusAsyncCapacity); ++i) {
      slots_[i].seq.store(i, std::memory_order_relaxed);
      slots_[i].event_id = static_cast<uint8_t>(kInvalidEventTypeId & 0xFFU);
      slots_[i].payload_size = 0U;
      slots_[i].coalesce_key = 0U;
      slots_[i].meta = static_cast<uint8_t>(EventPriority::Normal);
    }
  }

  FORCE_INLINE bool hasExecutor() const {
    return pump_slot_packed_.load(std::memory_order_relaxed) != kPumpDetached && pump_executor_ != nullptr;
  }

  FORCE_INLINE uint32_t approximateQueued() const {
    const uint32_t h = head_.load(std::memory_order_relaxed);
    const uint32_t t = tail_.load(std::memory_order_relaxed);
    return h - t;
  }
};

namespace detail {

/// IRAM-resident open-addressing hash-to-group-index lookup (0xFF if not found).
uint8_t findBucketGroupIndex(const uint32_t* hashes, const uint8_t* indices, uint32_t mask, uint32_t event_hash);

/// IRAM-resident multi-listener invocation loop with prefetch, once tracking, delivery filter & stop propagation.
bool invokeListenersLoop(ListenerSlot* slots, size_t count, void* event_data, uint8_t delivery_filter_mask,
                         bool& out_needs_cleanup);

/// IRAM- & ISR-safe lock-free MPSC enqueue + automatic Executor v2 Wake-on-Post.
bool asyncRingPushAndWake(AsyncEventRing* ring, uint32_t event_hash, uint16_t event_id, const void* payload,
                          uint16_t payload_size, uint8_t priority, uint8_t target_mode, uint32_t coalesce_key);

/// IRAM-resident lock-free consumer pop with read-ahead coalescing by (event_hash, coalesce_key, target_mode).
bool asyncRingPopCoalesced(AsyncEventRing* ring, AsyncEventRecord* out_record);

/// IRAM-resident quick check whether the consumer head slot is ready to pop.
bool asyncRingHasPending(const AsyncEventRing* ring);

/// Attaches the EventBus async pump as a zero-idle-cost Wake-on-Post task in ExecutorCore.
void attachEventBusPump(ExecutorCore* exec, AsyncEventRing* ring, AsyncEventRing::DrainFn drain_fn, void* drain_ctx,
                        uint8_t task_priority);

/// Detaches and cancels the EventBus pump task from ExecutorCore safely.
void detachEventBusPump(AsyncEventRing* ring);

} // namespace detail

} // namespace uniuno
