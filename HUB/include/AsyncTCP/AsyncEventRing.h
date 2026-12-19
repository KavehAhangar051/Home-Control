/**
 * @file AsyncEventRing.h
 * @brief Zero-copy, batch-draining two-priority DRAM event ring buffer with TaskNotify wakeups for AsyncTCP.
 * @author uniuno
 *
 * Replaces FreeRTOS xQueue + separate malloc/free pointer pool with a bounded
 * power-of-2 DRAM circular buffer pair, batch-pop interrupt reduction, non-blocking
 * LwIP RX push (zero tcpip_thread stall), and active-batch safe event invalidation.
 */

#pragma once

#include <cstdint>
#include <cstddef>
#include "esp_heap_caps.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/portmacro.h"
#include "Optimization/CompilerTraits.h"
#include "Optimization/XtensaMemAsm.h"

extern "C" {
#include "lwip/ip_addr.h"
#include "lwip/pbuf.h"
struct tcp_pcb;
}

class AsyncClient;

typedef enum {
  LWIP_TCP_SENT,
  LWIP_TCP_RECV,
  LWIP_TCP_FIN,
  LWIP_TCP_ERROR,
  LWIP_TCP_POLL,
  LWIP_TCP_CLEAR,
  LWIP_TCP_ACCEPT,
  LWIP_TCP_CONNECTED,
  LWIP_TCP_DNS
} lwip_event_t;

typedef struct {
  lwip_event_t event;
  void* arg;
  union {
    struct {
      void* pcb;
      int8_t err;
    } connected;
    struct {
      int8_t err;
    } error;
    struct {
      tcp_pcb* pcb;
      uint16_t len;
    } sent;
    struct {
      tcp_pcb* pcb;
      pbuf* pb;
      int8_t err;
    } recv;
    struct {
      tcp_pcb* pcb;
      int8_t err;
    } fin;
    struct {
      tcp_pcb* pcb;
    } poll;
    struct {
      AsyncClient* client;
    } accept;
    struct {
      const char* name;
      ip_addr_t addr;
    } dns;
  };
} lwip_event_packet_t;

static_assert((sizeof(lwip_event_packet_t) & 3U) == 0U, "lwip_event_packet_t size must be a multiple of 4 bytes");

namespace uniuno {
namespace asynctcp_detail {

constexpr size_t kNormRingCap = 256U;
constexpr size_t kNormRingMask = kNormRingCap - 1U;
constexpr size_t kHighRingCap = 32U;
constexpr size_t kHighRingMask = kHighRingCap - 1U;
constexpr uint32_t kPopBatchCap = 8U;
constexpr uint32_t kPushFallbackRetries = 16U;
constexpr uint32_t kPacketWords = static_cast<uint32_t>(sizeof(lwip_event_packet_t) / sizeof(uint32_t));
constexpr uint32_t kHotPacketWords = 5U;

static_assert(kHotPacketWords <= kPacketWords, "kHotPacketWords exceeds lwip_event_packet_t word count");
static_assert(offsetof(lwip_event_packet_t, recv) + sizeof(static_cast<const lwip_event_packet_t*>(nullptr)->recv) <=
                  (kHotPacketWords * sizeof(uint32_t)),
              "recv payload exceeds kHotPacketWords");
static_assert(offsetof(lwip_event_packet_t, sent) + sizeof(static_cast<const lwip_event_packet_t*>(nullptr)->sent) <=
                  (kHotPacketWords * sizeof(uint32_t)),
              "sent payload exceeds kHotPacketWords");
static_assert(offsetof(lwip_event_packet_t, fin) + sizeof(static_cast<const lwip_event_packet_t*>(nullptr)->fin) <=
                  (kHotPacketWords * sizeof(uint32_t)),
              "fin payload exceeds kHotPacketWords");
static_assert(offsetof(lwip_event_packet_t, connected) +
                      sizeof(static_cast<const lwip_event_packet_t*>(nullptr)->connected) <=
                  (kHotPacketWords * sizeof(uint32_t)),
              "connected payload exceeds kHotPacketWords");

struct alignas(32) AsyncEventRingState {
  lwip_event_packet_t* norm_ring;
  lwip_event_packet_t* high_ring;
  uint32_t norm_head;
  uint32_t norm_tail;
  uint32_t high_head;
  uint32_t high_tail;
  lwip_event_packet_t* active_batch;
  uint32_t active_idx;
  uint32_t active_cnt;
  bool task_sleeping;
  portMUX_TYPE mux;
};

static AsyncEventRingState s_ring = {
    nullptr, nullptr, 0U, 0U, 0U, 0U, nullptr, 0U, 0U, false, portMUX_INITIALIZER_UNLOCKED};

/**
 * @brief Copies only the live payload words of an event packet (5 unrolled words for
 *        99.99% of events; full struct only for LWIP_TCP_DNS) to minimize interrupt-disabled time.
 */
FORCE_INLINE void copy_event_packet(lwip_event_packet_t* __restrict__ dst, const lwip_event_packet_t* __restrict__ src) {
  uint32_t* __restrict__ d = reinterpret_cast<uint32_t*>(dst);
  const uint32_t* __restrict__ s = reinterpret_cast<const uint32_t*>(src);
  if (LIKELY(src->event != LWIP_TCP_DNS)) {
    const uint32_t w0 = s[0];
    const uint32_t w1 = s[1];
    const uint32_t w2 = s[2];
    const uint32_t w3 = s[3];
    const uint32_t w4 = s[4];
    d[0] = w0;
    d[1] = w1;
    d[2] = w2;
    d[3] = w3;
    d[4] = w4;
  } else {
    xtensa_asm::asm_copy_words(d, s, kPacketWords);
  }
}

/**
 * @brief Lazily allocates normal (256) and high-priority (32) event rings in internal 8-bit DRAM.
 * @return true if both rings are ready for use.
 */
inline bool init_event_rings() {
  if (LIKELY(s_ring.norm_ring != nullptr && s_ring.high_ring != nullptr)) {
    return true;
  }
  lwip_event_packet_t* norm = nullptr;
  lwip_event_packet_t* high = nullptr;

  portENTER_CRITICAL(&s_ring.mux);
  const bool need_norm = (s_ring.norm_ring == nullptr);
  const bool need_high = (s_ring.high_ring == nullptr);
  portEXIT_CRITICAL(&s_ring.mux);

  if (need_norm) {
    norm = static_cast<lwip_event_packet_t*>(
        heap_caps_malloc(sizeof(lwip_event_packet_t) * kNormRingCap, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
  }
  if (need_high) {
    high = static_cast<lwip_event_packet_t*>(
        heap_caps_malloc(sizeof(lwip_event_packet_t) * kHighRingCap, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
  }

  portENTER_CRITICAL(&s_ring.mux);
  if (s_ring.norm_ring == nullptr && norm != nullptr) {
    s_ring.norm_ring = norm;
    norm = nullptr;
  }
  if (s_ring.high_ring == nullptr && high != nullptr) {
    s_ring.high_ring = high;
    high = nullptr;
  }
  const bool ready = (s_ring.norm_ring != nullptr && s_ring.high_ring != nullptr);
  portEXIT_CRITICAL(&s_ring.mux);

  if (UNLIKELY(norm != nullptr)) heap_caps_free(norm);
  if (UNLIKELY(high != nullptr)) heap_caps_free(high);
  return ready;
}

/**
 * @brief Non-blocking, zero-syscall fast push into the DRAM event ring.
 *        Used directly by LwIP _tcp_recv and _tcp_poll so Core 0 tcpip_thread NEVER stalls.
 * @return true on enqueue, false immediately if the target ring is full.
 */
FORCE_INLINE bool try_push_event(const lwip_event_packet_t& ev, bool high_prio, TaskHandle_t service_task) {
  if (UNLIKELY(s_ring.norm_ring == nullptr || s_ring.high_ring == nullptr)) {
    if (!init_event_rings()) {
      return false;
    }
  }

  bool pushed = false;
  bool wake = false;

  portENTER_CRITICAL(&s_ring.mux);
  if (UNLIKELY(high_prio)) {
    if (LIKELY((s_ring.high_head - s_ring.high_tail) < kHighRingCap)) {
      copy_event_packet(&s_ring.high_ring[s_ring.high_head & kHighRingMask], &ev);
      s_ring.high_head++;
      pushed = true;
    }
  } else {
    if (LIKELY((s_ring.norm_head - s_ring.norm_tail) < kNormRingCap)) {
      copy_event_packet(&s_ring.norm_ring[s_ring.norm_head & kNormRingMask], &ev);
      s_ring.norm_head++;
      pushed = true;
    }
  }
  if (LIKELY(pushed) && s_ring.task_sleeping) {
    s_ring.task_sleeping = false;
    wake = true;
  }
  portEXIT_CRITICAL(&s_ring.mux);

  if (UNLIKELY(wake) && LIKELY(service_task != nullptr)) {
    xTaskNotifyGive(service_task);
  }
  return pushed;
}

/**
 * @brief Enqueues a lifecycle/control event with zero-overhead fast path and short bounded retry on full.
 *        Avoids calling xTaskGetCurrentTaskHandle() on the 99.99% non-full fast path.
 */
inline bool push_event(const lwip_event_packet_t& ev, bool high_prio, TaskHandle_t service_task) {
  if (LIKELY(try_push_event(ev, high_prio, service_task))) {
    return true;
  }
  // Cold fallback: only reached when ring is saturated. Never block if called from worker task itself.
  if (xTaskGetCurrentTaskHandle() == service_task) {
    return false;
  }
  for (uint32_t attempt = 0U; attempt < kPushFallbackRetries; ++attempt) {
    vTaskDelay(1);
    if (try_push_event(ev, high_prio, service_task)) {
      return true;
    }
  }
  return false;
}

/**
 * @brief Drains up to max_count pending events (high priority first) in a SINGLE critical section.
 *        Registers out_batch so clear_events_for_arg() also invalidates strictly remaining batch slots.
 * @return Number of events popped (0 means both rings were empty and task_sleeping is now armed).
 */
FORCE_INLINE uint32_t pop_events_batch(lwip_event_packet_t* out_batch, uint32_t max_count) {
  uint32_t count = 0U;
  portENTER_CRITICAL(&s_ring.mux);
  s_ring.active_batch = nullptr;
  s_ring.active_idx = 0U;
  s_ring.active_cnt = 0U;

  while (UNLIKELY(s_ring.high_head != s_ring.high_tail) && count < max_count) {
    copy_event_packet(&out_batch[count], &s_ring.high_ring[s_ring.high_tail & kHighRingMask]);
    s_ring.high_tail++;
    ++count;
  }
  while (s_ring.norm_head != s_ring.norm_tail && count < max_count) {
    copy_event_packet(&out_batch[count], &s_ring.norm_ring[s_ring.norm_tail & kNormRingMask]);
    s_ring.norm_tail++;
    ++count;
  }

  if (LIKELY(count > 0U)) {
    s_ring.active_batch = out_batch;
    s_ring.active_idx = 0U;
    s_ring.active_cnt = count;
  } else {
    s_ring.task_sleeping = true;
  }
  portEXIT_CRITICAL(&s_ring.mux);
  return count;
}

/**
 * @brief Advances the active-batch cursor before dispatching batch[next_idx - 1].
 */
FORCE_INLINE void mark_batch_index(uint32_t next_idx) {
  __atomic_store_n(&s_ring.active_idx, next_idx, __ATOMIC_RELEASE);
}

/**
 * @brief Single-event pop convenience wrapper.
 */
FORCE_INLINE bool pop_event(lwip_event_packet_t& out_ev) {
  return pop_events_batch(&out_ev, 1U) != 0U;
}

/**
 * @brief Invalidates all queued AND strictly remaining in-flight batch events belonging to a closing AsyncClient.
 * @param arg Client pointer to match against queued events.
 * @param service_task Worker task handle to wake if invalidated RECV pbufs need freeing.
 */
inline void clear_events_for_arg(void* arg, TaskHandle_t service_task) {
  if (UNLIKELY(arg == nullptr || s_ring.norm_ring == nullptr)) {
    return;
  }
  bool wake_for_pbuf = false;

  portENTER_CRITICAL(&s_ring.mux);
  for (uint32_t i = s_ring.high_tail; i != s_ring.high_head; ++i) {
    lwip_event_packet_t& pkt = s_ring.high_ring[i & kHighRingMask];
    if (pkt.arg == arg) {
      pkt.arg = nullptr;
    }
  }
  for (uint32_t i = s_ring.norm_tail; i != s_ring.norm_head; ++i) {
    lwip_event_packet_t& pkt = s_ring.norm_ring[i & kNormRingMask];
    if (pkt.arg == arg) {
      pkt.arg = nullptr;
      if (pkt.event == LWIP_TCP_RECV && pkt.recv.pb != nullptr && s_ring.task_sleeping) {
        s_ring.task_sleeping = false;
        wake_for_pbuf = true;
      }
    }
  }
  if (s_ring.active_batch != nullptr) {
    const uint32_t start = __atomic_load_n(&s_ring.active_idx, __ATOMIC_ACQUIRE);
    const uint32_t end = s_ring.active_cnt;
    for (uint32_t i = start; i < end; ++i) {
      lwip_event_packet_t& pkt = s_ring.active_batch[i];
      if (__atomic_load_n(&pkt.arg, __ATOMIC_RELAXED) == arg) {
        __atomic_store_n(&pkt.arg, static_cast<void*>(nullptr), __ATOMIC_RELEASE);
      }
    }
  }
  portEXIT_CRITICAL(&s_ring.mux);

  if (wake_for_pbuf && service_task != nullptr) {
    xTaskNotifyGive(service_task);
  }
}

} // namespace asynctcp_detail
} // namespace uniuno
