#pragma once

#include <ProjectConfig.h>
#include <cstdint>
#include <cstddef>
#include <utility>
#include "../EventTypes.h"
#include <Optimization/FastFunction.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {

/// Backward-compatible void callback alias (kept for external code).
using EventCallback = FastFunction<void(void*), ACHAEMENID_CALLBACK_SBO_BYTES>;

/// Internal unified closure type stored in the shared ClosurePool (same 64B/32B power-of-2 size).
using EventControlCallback = FastFunction<EventPropagation(void*), ACHAEMENID_CALLBACK_SBO_BYTES>;

/**
 * @brief Compact 16-byte (on 32-bit ESP32) Dual-Tier Listener Slot.
 *
 * Tier 1 (Zero-Overhead Direct): Stateless function pointers, captureless lambdas,
 *   raw `(fn, ctx)` pairs, and class member delegates store ONLY `invoker + ctx` here
 *   (0 closure pool slots, 0 FastFunction overhead, 1-level call).
 * Tier 2 (Shared SBO Pool): Capturing lambdas / stateful functors allocate 1 slot from
 *   the bus-wide ClosurePool and store its stable pointer in `ctx.ptr` + `closure_idx`.
 *
 * Trivially copyable so priority-sorted insertions and compaction never invoke closure
 * move constructors or invalidate closure addresses.
 */
struct ListenerSlot {
  static constexpr uint8_t kFlagOnce = 1U << 0;
  static constexpr uint8_t kFlagMarkedForRemoval = 1U << 1;
  static constexpr uint8_t kFlagHasClosure = 1U << 2;
  static constexpr uint8_t kFlagAsync = 1U << 3;
  static constexpr uint8_t kNoClosure = 0xFFU;

  RawEventInvoker invoker = nullptr;
  ListenerCtx ctx;
  uint32_t listener_id = 0U;
  uint8_t flags = 0U;
  uint8_t priority = static_cast<uint8_t>(EventPriority::Normal);
  uint8_t closure_idx = kNoClosure;
  uint8_t reserved = 0U;

  FORCE_INLINE ListenerSlot() = default;

  FORCE_INLINE ListenerSlot(RawEventInvoker inv, ListenerCtx context, uint32_t id, uint8_t slot_flags,
                            EventPriority prio, uint8_t c_idx = kNoClosure)
      : invoker(inv), ctx(context), listener_id(id), flags(slot_flags), priority(static_cast<uint8_t>(prio)),
        closure_idx(c_idx), reserved(0U) {}

  FORCE_INLINE uint32_t get_id() const { return listener_id; }
  FORCE_INLINE bool is_once() const { return (flags & kFlagOnce) != 0U; }
  FORCE_INLINE bool is_marked_for_removal() const { return (flags & kFlagMarkedForRemoval) != 0U; }
  FORCE_INLINE bool has_closure() const { return (flags & kFlagHasClosure) != 0U; }
  FORCE_INLINE bool is_async() const { return (flags & kFlagAsync) != 0U; }
  FORCE_INLINE EventPriority get_priority() const { return static_cast<EventPriority>(priority); }

  FORCE_INLINE void mark_for_removal() { flags |= kFlagMarkedForRemoval; }

  FORCE_INLINE EventPropagation invoke(void* event_data) const {
    if (LIKELY(invoker != nullptr)) {
      return invoker(ctx, event_data);
    }
    return EventPropagation::Continue;
  }

  FORCE_INLINE EventPropagation invokeDirect(void* event_data) const { return invoker(ctx, event_data); }
};

#if UINTPTR_MAX == 0xFFFFFFFFu
static_assert(sizeof(ListenerSlot) == 16, "ListenerSlot must stay compact at 16 bytes on 32-bit ESP32");
#endif

/// Backward-compatible type alias.
using ListenerEntry = ListenerSlot;

/**
 * @brief Shared O(1) bitmask-managed SBO pool for stateful capturing lambdas.
 * Eliminates pre-allocating 256 empty FastFunctions across sparse EventGroups.
 */
template <size_t PoolSlots = ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS> class ClosurePool {
  static_assert(PoolSlots > 0 && PoolSlots <= 32, "ClosurePool supports 1..32 slots");
  static constexpr uint32_t kValidMask = (PoolSlots == 32) ? 0xFFFFFFFFUL : ((1UL << PoolSlots) - 1UL);

public:
  ClosurePool() : used_mask_(0U) {}

  ~ClosurePool() { clear(); }

  ClosurePool(const ClosurePool&) = delete;
  ClosurePool& operator=(const ClosurePool&) = delete;

  static EventPropagation invokeClosureThunk(ListenerCtx ctx, void* event_data) {
    auto* cb = static_cast<EventControlCallback*>(ctx.ptr);
    if (LIKELY(cb != nullptr && static_cast<bool>(*cb))) {
      return (*cb)(event_data);
    }
    return EventPropagation::Continue;
  }

  uint8_t allocate(EventControlCallback&& cb) {
    const uint32_t free_bits = (~used_mask_) & kValidMask;
    if (UNLIKELY(free_bits == 0U)) {
      return ListenerSlot::kNoClosure;
    }
    const uint8_t idx = static_cast<uint8_t>(__builtin_ctz(free_bits));
    used_mask_ |= (1UL << idx);
    slots_[idx] = std::move(cb);
    return idx;
  }

  void release(uint8_t idx) {
    if (UNLIKELY(idx >= PoolSlots)) return;
    const uint32_t bit = 1UL << idx;
    if ((used_mask_ & bit) != 0U) {
      slots_[idx].clear();
      used_mask_ &= ~bit;
    }
  }

  void clear() {
    uint32_t mask = used_mask_;
    while (mask != 0U) {
      const uint8_t idx = static_cast<uint8_t>(__builtin_ctz(mask));
      slots_[idx].clear();
      mask &= (mask - 1U);
    }
    used_mask_ = 0U;
  }

  FORCE_INLINE EventControlCallback* get(uint8_t idx) { return &slots_[idx]; }

  FORCE_INLINE size_t usedCount() const { return static_cast<size_t>(__builtin_popcount(used_mask_)); }
  static constexpr size_t capacity() { return PoolSlots; }

private:
  uint32_t used_mask_;
  EventControlCallback slots_[PoolSlots];
};

} // namespace uniuno
