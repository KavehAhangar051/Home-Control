#pragma once

#include "EventStorage.h"
#include "EventBusKernel.h"

namespace uniuno {

/**
 * @class BaseEventDispatcher
 * @brief Core EventBus v2 dispatch engine with Dual-Tier Listeners, O(1) EventTypeId routing,
 *        re-entrancy-safe fast-path, priority ordering, propagation control, and lock-free
 *        MPSC Async Ring integrated natively with Executor v2.
 */
template <size_t MaxEvents = ACHAEMENID_EVENT_BUS_MAX_EVENTS, size_t MaxListeners = ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
          size_t ClosureSlots = ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>
class BaseEventDispatcher {
public:
  BaseEventDispatcher()
      : storage_(), async_ring_(), next_listener_id_(1U), dispatch_depth_(0U), deferred_flags_(0U) {}

  virtual ~BaseEventDispatcher() { detail::detachEventBusPump(&async_ring_); }

  BaseEventDispatcher(const BaseEventDispatcher&) = delete;
  BaseEventDispatcher& operator=(const BaseEventDispatcher&) = delete;

  // =========================================================================
  // EXECUTOR v2 INTEGRATION (Zero-Idle-Cost Wake-on-Post Async Pump)
  // =========================================================================

  /**
   * @brief Attaches this EventBus to an ExecutorCore so `post()` and `EventDelivery::Async`
   *        listeners drain automatically with 0% idle CPU overhead.
   * @param exec Pointer to ExecutorCore (pass nullptr to detach).
   * @param pump_priority TaskPriority value: 0=Realtime, 1=Normal (default), 2=Background.
   */
  void attachExecutor(ExecutorCore* exec, uint8_t pump_priority = 1U) {
    if (exec == nullptr) {
      detail::detachEventBusPump(&async_ring_);
      return;
    }
    detail::attachEventBusPump(exec, &async_ring_, &BaseEventDispatcher::drainPumpThunk, this, pump_priority);
  }

  void detachExecutor() { detail::detachEventBusPump(&async_ring_); }

  FORCE_INLINE bool hasExecutor() const { return async_ring_.hasExecutor(); }

  // =========================================================================
  // LISTENER REGISTRATION (Tier 1 Direct Raw + Tier 2 Shared ClosurePool)
  // =========================================================================

  /**
   * @brief Tier 1 zero-overhead registration (0 ClosurePool slots, 16B ListenerSlot only).
   */
  uint32_t addRawListener(uint32_t event_hash, EventTypeId event_id, RawEventInvoker invoker, ListenerCtx ctx,
                          ListenerOptions opts = ListenerOptions(), uint16_t async_payload_size = 0U) {
    if (UNLIKELY(invoker == nullptr)) return 0U;

    auto* group = storage_.getOrCreateGroup(event_hash, event_id);
    if (UNLIKELY(group == nullptr)) return 0U;

    if (UNLIKELY(group->listeners.full())) {
      ErrorHandler::getInstance().reportError("BaseEventDispatcher", "Listeners full", ErrorSeverity::WARNING);
      return 0U;
    }

    if (opts.delivery == EventDelivery::Async && async_payload_size > 0U && group->async_payload_size == 0U) {
      group->async_payload_size = async_payload_size;
    }

    const uint32_t id = allocateListenerId();
    uint8_t slot_flags = 0U;
    if (opts.once) slot_flags |= ListenerSlot::kFlagOnce;
    if (opts.delivery == EventDelivery::Async) slot_flags |= ListenerSlot::kFlagAsync;

    ListenerSlot slot(invoker, ctx, id, slot_flags, opts.priority, ListenerSlot::kNoClosure);
    insertSlot(group, slot);
    group->updateFastPath();
    return id;
  }

  /**
   * @brief Tier 2 stateful registration using the bus-wide shared SBO ClosurePool.
   */
  uint32_t addClosureListener(uint32_t event_hash, EventTypeId event_id, EventControlCallback&& callback,
                              ListenerOptions opts = ListenerOptions(), uint16_t async_payload_size = 0U) {
    if (UNLIKELY(!callback)) return 0U;

    auto* group = storage_.getOrCreateGroup(event_hash, event_id);
    if (UNLIKELY(group == nullptr)) return 0U;

    if (UNLIKELY(group->listeners.full())) {
      ErrorHandler::getInstance().reportError("BaseEventDispatcher", "Listeners full", ErrorSeverity::WARNING);
      return 0U;
    }

    const uint8_t c_idx = storage_.closurePool().allocate(std::move(callback));
    if (UNLIKELY(c_idx == ListenerSlot::kNoClosure)) {
      ErrorHandler::getInstance().reportError("BaseEventDispatcher", "Closure pool full", ErrorSeverity::WARNING);
      return 0U;
    }

    if (opts.delivery == EventDelivery::Async && async_payload_size > 0U && group->async_payload_size == 0U) {
      group->async_payload_size = async_payload_size;
    }

    const uint32_t id = allocateListenerId();
    uint8_t slot_flags = ListenerSlot::kFlagHasClosure;
    if (opts.once) slot_flags |= ListenerSlot::kFlagOnce;
    if (opts.delivery == EventDelivery::Async) slot_flags |= ListenerSlot::kFlagAsync;

    ListenerSlot slot(&ClosurePool<ClosureSlots>::invokeClosureThunk,
                      ListenerCtx(storage_.closurePool().get(c_idx)), id, slot_flags, opts.priority, c_idx);
    insertSlot(group, slot);
    group->updateFastPath();
    return id;
  }

  /**
   * @brief Backward-compatible EventCallback overload.
   */
  uint32_t addListener(uint32_t event_hash, EventCallback callback, bool is_once = false) {
    if (UNLIKELY(!callback)) return 0U;
    EventControlCallback wrapped([cb = std::move(callback)](void* event_data) mutable -> EventPropagation {
      cb(event_data);
      return EventPropagation::Continue;
    });
    return addClosureListener(event_hash, kInvalidEventTypeId, std::move(wrapped),
                              ListenerOptions(EventPriority::Normal, EventDelivery::Sync, is_once), 0U);
  }

  // =========================================================================
  // LISTENER REMOVAL (Re-entrancy & Closure-Pool Safe)
  // =========================================================================

  bool removeListenerById(uint32_t event_hash, uint32_t listener_id) {
    auto* group = storage_.findGroup(event_hash);
    if (UNLIKELY(group == nullptr)) return false;

    for (size_t i = 0U; i < group->listeners.size(); ++i) {
      ListenerSlot& slot = group->listeners[i];
      if (slot.get_id() == listener_id && !slot.is_marked_for_removal()) {
        if (dispatch_depth_ > 0U) {
          slot.mark_for_removal();
          group->markDirty();
          deferred_flags_ |= kDeferredDirty;
        } else {
          if (slot.has_closure()) {
            storage_.closurePool().release(slot.closure_idx);
          }
          group->listeners.erase(group->listeners.begin() + i);
        }
        group->updateFastPath();
        return true;
      }
    }
    return false;
  }

  size_t removeListener(uint32_t event_hash) {
    auto* group = storage_.findGroup(event_hash);
    if (UNLIKELY(group == nullptr)) return 0U;

    size_t removed = 0U;
    if (dispatch_depth_ > 0U) {
      for (size_t i = 0U; i < group->listeners.size(); ++i) {
        if (!group->listeners[i].is_marked_for_removal()) {
          group->listeners[i].mark_for_removal();
          removed++;
        }
      }
      if (removed > 0U) {
        group->markDirty();
        deferred_flags_ |= kDeferredDirty;
      }
    } else {
      for (size_t i = 0U; i < group->listeners.size(); ++i) {
        if (group->listeners[i].has_closure()) {
          storage_.closurePool().release(group->listeners[i].closure_idx);
        }
      }
      removed = group->listeners.size();
      group->listeners.clear();
    }
    group->updateFastPath();
    return removed;
  }

  // =========================================================================
  // HOT-PATH SYNCHRONOUS & HYBRID DISPATCH
  // =========================================================================

  /**
   * @brief Ultra-fast dispatch for a pre-located EventGroup.
   *
   * - Single persistent Sync listener (95%+ of sync events): inline `fast_fn(fast_ctx, event)`
   *   with ZERO pointer chase and full re-entrancy UAF protection.
   * - Hybrid Sync + Async groups: runs Sync listeners in priority order (respecting
   *   EventPropagation::Stop), then defers Async listeners into the lock-free MPSC ring
   *   when an Executor is attached (with automatic lossless sync fallback if detached/full).
   */
  HOT_PATH FORCE_INLINE void invokeGroup(EventGroup<MaxListeners>* group, void* event) {
    if (UNLIKELY(group == nullptr || group->active == 0U)) return;

    // Fast path: 1 persistent Sync listener (inline fn+ctx at offset 0 of EventGroup!)
    if (LIKELY(group->isSingleSyncFast())) {
      ++dispatch_depth_;
      group->fast_fn(group->fast_ctx, event);
      --dispatch_depth_;
      if (UNLIKELY(dispatch_depth_ == 0U && deferred_flags_ != 0U)) {
        finishDeferredCleanup();
      }
      return;
    }

    invokeGroupSlow(group, event, kFilterAll, true);
  }

  /**
   * @brief Hot path by compile-time dense EventTypeId (O(1) direct index, zero hashing).
   */
  HOT_PATH FORCE_INLINE void dispatchEventById(void* event, EventTypeId event_id, uint32_t event_hash) {
    auto* group = storage_.findGroupById(event_id, event_hash);
    invokeGroup(group, event);
  }

  /**
   * @brief Hot path by 32-bit event hash (IRAM open-addressing lookup for IEventDispatcher*).
   */
  HOT_PATH void dispatchEvent(void* event, uint32_t event_hash) {
    auto* group = storage_.findGroup(event_hash);
    invokeGroup(group, event);
  }

  // =========================================================================
  // LOCK-FREE ASYNC POSTING & DRAINING (Core 0 / Core 1 / Hardware ISR Safe)
  // =========================================================================

  /**
   * @brief Lock-free, IRAM- & ISR-safe enqueue into the MPSC async ring + Wake-on-Post.
   */
  HOT_PATH FORCE_INLINE bool enqueueAsync(EventTypeId event_id, uint32_t event_hash, const void* payload,
                                          uint16_t payload_size, EventPriority priority = EventPriority::Normal,
                                          uint32_t coalesce_key = 0U) {
    return detail::asyncRingPushAndWake(&async_ring_, event_hash, event_id, payload, payload_size,
                                        static_cast<uint8_t>(priority), kAsyncTargetAll, coalesce_key);
  }

  /**
   * @brief Drains up to `max_events` queued async events (with read-ahead coalescing).
   * Called automatically by Executor v2 Wake-on-Post task, or manually in unit tests.
   */
  size_t drainAsync(size_t max_events = kEventBusDrainBudget) {
    size_t processed = 0U;
    AsyncEventRecord record;

    while (processed < max_events && detail::asyncRingPopCoalesced(&async_ring_, &record)) {
      processed++;
      auto* group = (record.event_id != kInvalidEventTypeId)
                        ? storage_.findGroupById(record.event_id, record.event_hash)
                        : storage_.findGroup(record.event_hash);
      if (UNLIKELY(group == nullptr || group->active == 0U)) {
        continue;
      }

      if (record.target_mode == kAsyncTargetAsyncOnly) {
        invokeGroupSlow(group, record.payload, kFilterAsyncOnly, false);
      } else if (LIKELY(group->isSingleSyncFast())) {
        ++dispatch_depth_;
        group->fast_fn(group->fast_ctx, record.payload);
        --dispatch_depth_;
        if (UNLIKELY(dispatch_depth_ == 0U && deferred_flags_ != 0U)) {
          finishDeferredCleanup();
        }
      } else {
        invokeGroupSlow(group, record.payload, kFilterAll, false);
      }
    }

    return processed;
  }

  FORCE_INLINE bool hasPendingAsync() const { return detail::asyncRingHasPending(&async_ring_); }

  // =========================================================================
  // LIFECYCLE & DIAGNOSTICS
  // =========================================================================

  void clear() {
    if (UNLIKELY(dispatch_depth_ > 0U)) {
      deferred_flags_ |= kDeferredClear;
      auto* groups = storage_.getGroupsPtr();
      if (groups != nullptr) {
        for (size_t g = 0U; g < groups->size(); ++g) {
          auto& grp = (*groups)[g];
          for (size_t i = 0U; i < grp.listeners.size(); ++i) {
            grp.listeners[i].mark_for_removal();
          }
          grp.markDirty();
          grp.updateFastPath();
        }
      }
      return;
    }
    deferred_flags_ = 0U;
    storage_.clear();
  }

  size_t count() const {
    const auto* groups = storage_.getGroupsPtr();
    if (groups == nullptr) return 0U;
    size_t total = 0U;
    for (size_t g = 0U; g < groups->size(); ++g) {
      const auto& group = (*groups)[g];
      if (group.active == 0U) continue;
      for (size_t i = 0U; i < group.listeners.size(); ++i) {
        if (!group.listeners[i].is_marked_for_removal()) total++;
      }
    }
    return total;
  }

  size_t count(uint32_t event_hash) const {
    const auto* group = storage_.findGroup(event_hash);
    if (group == nullptr || group->active == 0U) return 0U;
    size_t cnt = 0U;
    for (size_t i = 0U; i < group->listeners.size(); ++i) {
      if (!group->listeners[i].is_marked_for_removal()) cnt++;
    }
    return cnt;
  }

  EventBusStats getStats() const {
    EventBusStats stats;
    const auto* groups = storage_.getGroupsPtr();
    if (groups != nullptr) {
      for (size_t g = 0U; g < groups->size(); ++g) {
        const auto& grp = (*groups)[g];
        if (grp.active == 0U) continue;
        stats.active_groups++;
        for (size_t i = 0U; i < grp.listeners.size(); ++i) {
          if (!grp.listeners[i].is_marked_for_removal()) stats.total_listeners++;
        }
      }
    }
    stats.closure_pool_used = storage_.closurePool().usedCount();
    stats.closure_pool_capacity = ClosurePool<ClosureSlots>::capacity();
    stats.async_queued = async_ring_.approximateQueued();
    stats.async_capacity = static_cast<uint32_t>(kEventBusAsyncCapacity);
    stats.async_high_watermark = async_ring_.high_watermark_.load(std::memory_order_relaxed);
    stats.async_dropped = async_ring_.dropped_.load(std::memory_order_relaxed);
    stats.async_coalesced = async_ring_.coalesced_;
    stats.async_dispatched = async_ring_.dispatched_;
    stats.executor_attached = async_ring_.hasExecutor();
    return stats;
  }

  EventStorage<MaxEvents, MaxListeners, ClosureSlots>& getStorage() { return storage_; }
  const EventStorage<MaxEvents, MaxListeners, ClosureSlots>& getStorage() const { return storage_; }

private:
  static void drainPumpThunk(void* ctx) {
    auto* self = static_cast<BaseEventDispatcher*>(ctx);
    if (LIKELY(self != nullptr)) {
      self->drainAsync(kEventBusDrainBudget);
    }
  }

  FORCE_INLINE uint32_t allocateListenerId() {
    uint32_t id = next_listener_id_++;
    if (UNLIKELY(next_listener_id_ == 0U)) next_listener_id_ = 1U;
    return id;
  }

  void insertSlot(EventGroup<MaxListeners>* group, const ListenerSlot& slot) {
    if (UNLIKELY(dispatch_depth_ > 0U)) {
      // Never shift elements in-place while iterating; append and stable-sort on unwind.
      group->listeners.push_back(slot);
      group->markDirty();
      deferred_flags_ |= kDeferredDirty;
      return;
    }

    size_t insert_pos = group->listeners.size();
    while (insert_pos > 0U && group->listeners[insert_pos - 1U].priority > slot.priority) {
      --insert_pos;
    }

    group->listeners.push_back(slot);
    for (size_t i = group->listeners.size() - 1U; i > insert_pos; --i) {
      group->listeners[i] = group->listeners[i - 1U];
    }
    group->listeners[insert_pos] = slot;
  }

  void invokeGroupSlow(EventGroup<MaxListeners>* group, void* event, uint8_t filter_mask, bool allow_auto_defer) {
    bool stopped = false;
    bool needs_cleanup = false;

    ++dispatch_depth_;

    // Snapshot size so re-entrant addListener() appended at back won't fire mid-dispatch.
    const size_t snap_count = group->listeners.size();

    if (allow_auto_defer && group->hasAsyncListeners()) {
      // Phase A: Invoke Sync listeners inline first (in priority order).
      if (group->hasSyncListeners()) {
        stopped = detail::invokeListenersLoop(group->listeners.data(), snap_count, event, kFilterSyncOnly,
                                              needs_cleanup);
      }

      // Phase B: Auto-defer Async listeners into lock-free ring if Executor is attached.
      if (!stopped) {
        bool deferred_ok = false;
        if (LIKELY(async_ring_.hasExecutor() && group->async_payload_size > 0U &&
                   group->async_payload_size <= kEventBusAsyncMaxPayload)) {
          deferred_ok = detail::asyncRingPushAndWake(&async_ring_, group->event_hash, group->event_id, event,
                                                     group->async_payload_size,
                                                     static_cast<uint8_t>(EventPriority::Normal),
                                                     kAsyncTargetAsyncOnly, 0U);
        }
        // Lossless fallback: if no Executor attached (e.g. tests) or queue full, invoke inline.
        if (UNLIKELY(!deferred_ok)) {
          detail::invokeListenersLoop(group->listeners.data(), snap_count, event, kFilterAsyncOnly, needs_cleanup);
        }
      }
    } else {
      detail::invokeListenersLoop(group->listeners.data(), snap_count, event, filter_mask, needs_cleanup);
    }

    --dispatch_depth_;

    if (UNLIKELY(needs_cleanup)) {
      group->markDirty();
      deferred_flags_ |= kDeferredDirty;
    }
    if (UNLIKELY(dispatch_depth_ == 0U && deferred_flags_ != 0U)) {
      finishDeferredCleanup();
    }
  }

  void finishDeferredCleanup() {
    const uint8_t flags = deferred_flags_;
    deferred_flags_ = 0U;
    if (UNLIKELY((flags & kDeferredClear) != 0U)) {
      storage_.clear();
      return;
    }
    auto* groups = storage_.getGroupsPtr();
    if (groups == nullptr) return;
    for (size_t g = 0U; g < groups->size(); ++g) {
      auto& grp = (*groups)[g];
      if (grp.isDirty()) {
        cleanupAndSortGroup(&grp);
      }
    }
  }

  void cleanupAndSortGroup(EventGroup<MaxListeners>* group) {
    size_t write_idx = 0U;
    for (size_t read_idx = 0U; read_idx < group->listeners.size(); ++read_idx) {
      ListenerSlot& slot = group->listeners[read_idx];
      if (!slot.is_marked_for_removal()) {
        if (write_idx != read_idx) {
          group->listeners[write_idx] = slot;
        }
        write_idx++;
      } else if (slot.has_closure()) {
        storage_.closurePool().release(slot.closure_idx);
        slot.closure_idx = ListenerSlot::kNoClosure;
      }
    }
    while (group->listeners.size() > write_idx) {
      group->listeners.pop_back();
    }

    // Stable insertion sort to restore priority order after any re-entrant additions.
    for (size_t i = 1U; i < group->listeners.size(); ++i) {
      ListenerSlot key = group->listeners[i];
      size_t j = i;
      while (j > 0U && group->listeners[j - 1U].priority > key.priority) {
        group->listeners[j] = group->listeners[j - 1U];
        --j;
      }
      group->listeners[j] = key;
    }

    group->clearDirty();
    group->updateFastPath();
  }

  static constexpr uint8_t kDeferredDirty = 1U << 0;
  static constexpr uint8_t kDeferredClear = 1U << 1;

  EventStorage<MaxEvents, MaxListeners, ClosureSlots> storage_;
  AsyncEventRing async_ring_;
  uint32_t next_listener_id_;
  uint8_t dispatch_depth_;
  uint8_t deferred_flags_;
};

} // namespace uniuno
