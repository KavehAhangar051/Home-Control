#pragma once

#include <ProjectConfig.h>
#include "../IEventDispatcher.h"
#include "../Base/BaseEventDispatcher.h"
#include "../EventHash.h"
#include <utility>

namespace uniuno {

template <size_t MaxEvents = ACHAEMENID_EVENT_BUS_MAX_EVENTS, size_t MaxListeners = ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
          size_t ClosureSlots = ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>
class EventDispatcherCoreBase : public IEventDispatcher,
                                protected BaseEventDispatcher<MaxEvents, MaxListeners, ClosureSlots> {
  using Base = BaseEventDispatcher<MaxEvents, MaxListeners, ClosureSlots>;

  static EventPropagation invokeRawVoidCallback(ListenerCtx ctx, void* event_data) {
    auto cb = reinterpret_cast<RawVoidCallback>(ctx.fn);
    cb(event_data);
    return EventPropagation::Continue;
  }

public:
  EventDispatcherCoreBase() : Base() {}

  void dispatchByHash(void* event, uint32_t event_hash) override { this->dispatchEvent(event, event_hash); }

  bool postRaw(EventTypeId event_id, uint32_t event_hash, const void* payload, uint16_t payload_size,
               EventPriority priority = EventPriority::Normal, uint32_t coalesce_key = 0U) override {
    return this->enqueueAsync(event_id, event_hash, payload, payload_size, priority, coalesce_key);
  }

  // -------------------------------------------------------------------------
  // IEventDispatcher interface — string-based API (used via IEventDispatcher*)
  // -------------------------------------------------------------------------
  void dispatch(void* event, const char* event_name) override {
    if (UNLIKELY(!event_name)) return;
    this->dispatchEvent(event, hash_event_name(event_name));
  }

  uint32_t registerListener(const char* event_name, void (*callback)(void*), bool is_once = false) override {
    if (UNLIKELY(!event_name || !callback)) return 0U;
    return this->addRawListener(hash_event_name(event_name), kInvalidEventTypeId, &invokeRawVoidCallback,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(callback)),
                                ListenerOptions(EventPriority::Normal, EventDelivery::Sync, is_once), 0U);
  }

  bool removeListenerById(const char* event_name, uint32_t listener_id) override {
    if (UNLIKELY(!event_name)) return false;
    return this->Base::removeListenerById(hash_event_name(event_name), listener_id);
  }

  bool removeListenerByHashAndId(uint32_t event_hash, uint32_t listener_id) override {
    return this->Base::removeListenerById(event_hash, listener_id);
  }

  size_t removeListener(const char* event_name) override {
    if (UNLIKELY(!event_name)) return 0U;
    return this->Base::removeListener(hash_event_name(event_name));
  }

  // Expose Executor v2 integration, async draining, lifecycle & diagnostics
  using Base::attachExecutor;
  using Base::detachExecutor;
  using Base::hasExecutor;
  using Base::drainAsync;
  using Base::hasPendingAsync;
  using Base::getStats;

  void clear() { this->Base::clear(); }
  size_t count() const { return this->Base::count(); }

  size_t count(const char* event_name) const {
    if (UNLIKELY(!event_name)) return 0U;
    return this->Base::count(hash_event_name(event_name));
  }
};

using EventDispatcherCore =
    EventDispatcherCoreBase<ACHAEMENID_EVENT_BUS_MAX_EVENTS, ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
                            ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>;

} // namespace uniuno
