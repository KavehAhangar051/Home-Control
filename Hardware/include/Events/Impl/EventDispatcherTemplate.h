#pragma once

#include "EventDispatcherInterface.h"
#include "../EventHandle.h"
#include <type_traits>

namespace uniuno {

namespace event_detail {

template <typename EventType>
inline EventPropagation invokeStatelessVoid(ListenerCtx ctx, void* event_data) {
  auto cb = reinterpret_cast<void (*)(EventType*)>(ctx.fn);
  cb(static_cast<EventType*>(event_data));
  return EventPropagation::Continue;
}

template <typename EventType>
inline EventPropagation invokeStatelessConstVoid(ListenerCtx ctx, void* event_data) {
  auto cb = reinterpret_cast<void (*)(const EventType*)>(ctx.fn);
  cb(static_cast<const EventType*>(event_data));
  return EventPropagation::Continue;
}

template <typename EventType>
inline EventPropagation invokeStatelessControl(ListenerCtx ctx, void* event_data) {
  auto cb = reinterpret_cast<EventPropagation (*)(EventType*)>(ctx.fn);
  return cb(static_cast<EventType*>(event_data));
}

template <typename EventType>
inline EventPropagation invokeStatelessConstControl(ListenerCtx ctx, void* event_data) {
  auto cb = reinterpret_cast<EventPropagation (*)(const EventType*)>(ctx.fn);
  return cb(static_cast<const EventType*>(event_data));
}

template <typename EventType, typename Obj, void (Obj::*Method)(EventType*)>
inline EventPropagation invokeMemberVoid(ListenerCtx ctx, void* event_data) {
  (static_cast<Obj*>(ctx.ptr)->*Method)(static_cast<EventType*>(event_data));
  return EventPropagation::Continue;
}

template <typename EventType, typename Obj, void (Obj::*Method)(const EventType*)>
inline EventPropagation invokeMemberConstVoid(ListenerCtx ctx, void* event_data) {
  (static_cast<Obj*>(ctx.ptr)->*Method)(static_cast<const EventType*>(event_data));
  return EventPropagation::Continue;
}

template <typename EventType, typename Obj, EventPropagation (Obj::*Method)(EventType*)>
inline EventPropagation invokeMemberControl(ListenerCtx ctx, void* event_data) {
  return (static_cast<Obj*>(ctx.ptr)->*Method)(static_cast<EventType*>(event_data));
}

template <typename EventType, typename Functor>
inline EventPropagation invokeFunctorPtrVoid(ListenerCtx ctx, void* event_data) {
  (*static_cast<Functor*>(ctx.ptr))(static_cast<EventType*>(event_data));
  return EventPropagation::Continue;
}

template <typename EventType, typename Functor>
inline EventPropagation invokeFunctorPtrControl(ListenerCtx ctx, void* event_data) {
  return (*static_cast<Functor*>(ctx.ptr))(static_cast<EventType*>(event_data));
}

template <typename F, typename EventType>
using InvokeReturnT = decltype(std::declval<F&>()(std::declval<EventType*>()));

template <typename F, typename EventType>
using ReturnsPropagation = std::is_same<InvokeReturnT<F, EventType>, EventPropagation>;

// Compile-time C++14 dispatch tag selector:
//  0 = convertible to void(*)(EventType*)              -> Tier 1 zero-closure
//  1 = convertible to void(*)(const EventType*)        -> Tier 1 zero-closure
//  2 = convertible to EventPropagation(*)(EventType*)  -> Tier 1 zero-closure
//  3 = convertible to EventPropagation(*)(const T*)    -> Tier 1 zero-closure
//  4 = capturing callable returning EventPropagation   -> Tier 2 ClosurePool
//  5 = capturing callable returning void               -> Tier 2 ClosurePool
template <typename DecayF, typename EventType>
struct CallableTier {
  static constexpr int value =
      std::is_convertible<DecayF, void (*)(EventType*)>::value                    ? 0
      : std::is_convertible<DecayF, void (*)(const EventType*)>::value            ? 1
      : std::is_convertible<DecayF, EventPropagation (*)(EventType*)>::value      ? 2
      : std::is_convertible<DecayF, EventPropagation (*)(const EventType*)>::value ? 3
      : ReturnsPropagation<DecayF, EventType>::value                              ? 4
                                                                                  : 5;
};

} // namespace event_detail

/**
 * @class EventDispatcherBase
 * @brief Strongly-typed EventBus v2 API with O(1) direct EventTypeId dispatch,
 *        Tier-1 zero-closure stateless/member routing, priority ordering, propagation control,
 *        RAII ScopedEventSubscription handles, and lock-free Async post/coalescing.
 */
template <size_t MaxEvents = ACHAEMENID_EVENT_BUS_MAX_EVENTS, size_t MaxListeners = ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
          size_t ClosureSlots = ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>
class EventDispatcherBase : public EventDispatcherCoreBase<MaxEvents, MaxListeners, ClosureSlots> {
  using CoreBase = EventDispatcherCoreBase<MaxEvents, MaxListeners, ClosureSlots>;
  using StorageBase = BaseEventDispatcher<MaxEvents, MaxListeners, ClosureSlots>;

public:
  using CoreBase::dispatch;
  using CoreBase::post;
  using CoreBase::postCoalesced;
  using CoreBase::removeListener;
  using CoreBase::removeListenerById;
  using CoreBase::count;

  // =========================================================================
  // on<EventType> — Tier 1 Zero-Closure Function Pointers
  // =========================================================================

  template <typename EventType>
  uint32_t on(void (*callback)(EventType*), ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!callback)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessVoid<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(callback)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType>
  uint32_t on(void (*callback)(const EventType*), ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!callback)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessConstVoid<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(callback)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType>
  uint32_t on(EventPropagation (*callback)(EventType*), ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!callback)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessControl<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(callback)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType>
  uint32_t on(EventPropagation (*callback)(const EventType*), ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!callback)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessConstControl<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(callback)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // Priority convenience overloads for function pointers
  template <typename EventType> uint32_t on(void (*callback)(EventType*), EventPriority prio) {
    return on<EventType>(callback, ListenerOptions(prio, EventDelivery::Sync, false));
  }

  // =========================================================================
  // on<EventType> — Tier 1 Zero-Closure Class Member Delegates
  // Usage: eventBus.on<MyEvent, MyClass, &MyClass::handle>(this);
  // =========================================================================

  template <typename EventType, typename Obj, void (Obj::*Method)(EventType*)>
  uint32_t on(Obj* instance, ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!instance)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeMemberVoid<EventType, Obj, Method>, ListenerCtx(instance), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType, typename Obj, void (Obj::*Method)(const EventType*)>
  uint32_t on(Obj* instance, ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!instance)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeMemberConstVoid<EventType, Obj, Method>, ListenerCtx(instance),
                                opts, asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType, typename Obj, EventPropagation (Obj::*Method)(EventType*)>
  uint32_t on(Obj* instance, ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!instance)) return 0U;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeMemberControl<EventType, Obj, Method>, ListenerCtx(instance), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // =========================================================================
  // onRaw<EventType> — Tier 1 Zero-Closure Direct (invoker, void* ctx)
  // =========================================================================

  template <typename EventType>
  uint32_t onRaw(RawEventInvoker invoker, void* ctx = nullptr, ListenerOptions opts = ListenerOptions()) {
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(), invoker, ListenerCtx(ctx), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // =========================================================================
  // on<EventType> — Lambdas & Functors (Auto-routes stateless -> Tier 1, stateful -> Tier 2)
  // =========================================================================

  template <typename EventType, typename Lambda,
            typename std::enable_if<!std::is_pointer<typename std::decay<Lambda>::type>::value>::type* = nullptr>
  uint32_t on(Lambda&& lambda, ListenerOptions opts = ListenerOptions()) {
    using DecayL = typename std::decay<Lambda>::type;
    return registerCallableImpl<EventType>(std::forward<Lambda>(lambda), opts,
                                           std::integral_constant<int, event_detail::CallableTier<DecayL, EventType>::value>());
  }

  template <typename EventType, typename Lambda,
            typename std::enable_if<!std::is_pointer<typename std::decay<Lambda>::type>::value>::type* = nullptr>
  uint32_t on(Lambda&& lambda, EventPriority prio) {
    return on<EventType>(std::forward<Lambda>(lambda), ListenerOptions(prio, EventDelivery::Sync, false));
  }

  // Pointer to functor object — Tier 1 zero-closure!
  template <typename EventType, typename Functor,
            typename std::enable_if<!std::is_function<Functor>::value>::type* = nullptr>
  uint32_t on(Functor* functor, ListenerOptions opts = ListenerOptions()) {
    if (UNLIKELY(!functor)) return 0U;
    return registerFunctorPtrImpl<EventType>(functor, opts, event_detail::ReturnsPropagation<Functor, EventType>());
  }

  // =========================================================================
  // onAsync<EventType> — Deferred Executor v2 Delivery (Compile-Time Validated!)
  // =========================================================================

  template <typename EventType, typename Callable>
  uint32_t onAsync(Callable&& callable, EventPriority prio = EventPriority::Normal, bool is_once = false) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "onAsync<EventType> requires a trivially-copyable event struct (no non-trivial owners).");
    static_assert(sizeof(EventType) <= kEventBusAsyncMaxPayload,
                  "EventType exceeds ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD.");
    return on<EventType>(std::forward<Callable>(callable), ListenerOptions(prio, EventDelivery::Async, is_once));
  }

  // =========================================================================
  // once<EventType> — Fires Once Then Auto-Removes
  // =========================================================================

  template <typename EventType, typename Lambda,
            typename std::enable_if<!std::is_pointer<typename std::decay<Lambda>::type>::value>::type* = nullptr>
  uint32_t once(Lambda&& lambda, EventPriority prio = EventPriority::Normal) {
    return on<EventType>(std::forward<Lambda>(lambda), ListenerOptions(prio, EventDelivery::Sync, true));
  }

  template <typename EventType, typename Functor,
            typename std::enable_if<!std::is_function<Functor>::value>::type* = nullptr>
  uint32_t once(Functor* functor, EventPriority prio = EventPriority::Normal) {
    return on<EventType>(functor, ListenerOptions(prio, EventDelivery::Sync, true));
  }

  template <typename EventType> uint32_t once(void (*callback)(EventType*), EventPriority prio = EventPriority::Normal) {
    return on<EventType>(callback, ListenerOptions(prio, EventDelivery::Sync, true));
  }

  // =========================================================================
  // RAII Scoped Subscriptions (Auto-Unsubscribe on Destruction)
  // =========================================================================

  template <typename EventType, typename Callable>
  ScopedEventSubscription subscribe(Callable&& callable, ListenerOptions opts = ListenerOptions()) {
    const uint32_t id = on<EventType>(std::forward<Callable>(callable), opts);
    return ScopedEventSubscription(EventHandle(this, kEventHash<EventType>, id));
  }

  template <typename EventType, typename Callable>
  ScopedEventSubscription subscribeAsync(Callable&& callable, EventPriority prio = EventPriority::Normal,
                                         bool is_once = false) {
    const uint32_t id = onAsync<EventType>(std::forward<Callable>(callable), prio, is_once);
    return ScopedEventSubscription(EventHandle(this, kEventHash<EventType>, id));
  }

  template <typename EventType> FORCE_INLINE EventHandle makeHandle(uint32_t listener_id) {
    return EventHandle(this, kEventHash<EventType>, listener_id);
  }

  // =========================================================================
  // dispatch<EventType> — 1-Cycle O(1) Direct EventTypeId Lookup (Multi-Instance Safe!)
  // =========================================================================

  template <typename EventType> HOT_PATH FORCE_INLINE void dispatch(EventType& event) {
    this->dispatchEventById(&event, EventTypeTag<EventType>::id(), kEventHash<EventType>);
  }

  // =========================================================================
  // post<EventType> / postCoalesced<EventType> / postFromISR<EventType>
  // Non-blocking lock-free MPSC ring push + IRAM Wake-on-Post
  // =========================================================================

  template <typename EventType>
  HOT_PATH FORCE_INLINE bool post(const EventType& event, EventPriority priority = EventPriority::Normal) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "EventDispatcher::post<T> requires a trivially-copyable event struct.");
    static_assert(sizeof(EventType) <= kEventBusAsyncMaxPayload,
                  "EventType exceeds ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD.");
    return this->enqueueAsync(EventTypeTag<EventType>::id(), kEventHash<EventType>, &event,
                              static_cast<uint16_t>(sizeof(EventType)), priority, 0U);
  }

  template <typename EventType>
  HOT_PATH FORCE_INLINE bool postCoalesced(const EventType& event, uint32_t coalesce_key,
                                           EventPriority priority = EventPriority::Normal) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "EventDispatcher::postCoalesced<T> requires a trivially-copyable event struct.");
    static_assert(sizeof(EventType) <= kEventBusAsyncMaxPayload,
                  "EventType exceeds ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD.");
    return this->enqueueAsync(EventTypeTag<EventType>::id(), kEventHash<EventType>, &event,
                              static_cast<uint16_t>(sizeof(EventType)), priority,
                              coalesce_key != 0U ? coalesce_key : 1U);
  }

  /**
   * @brief Explicit ISR-safe alias for post() (100% IRAM lock-free MPSC + IRAM Executor wake).
   */
  template <typename EventType>
  HOT_PATH FORCE_INLINE bool postFromISR(const EventType& event, EventPriority priority = EventPriority::Realtime,
                                         uint32_t coalesce_key = 0U) {
    static_assert(std::is_trivially_copyable<EventType>::value,
                  "EventDispatcher::postFromISR<T> requires a trivially-copyable event struct.");
    static_assert(sizeof(EventType) <= kEventBusAsyncMaxPayload,
                  "EventType exceeds ACHAEMENID_EVENT_BUS_ASYNC_MAX_PAYLOAD.");
    return this->enqueueAsync(EventTypeTag<EventType>::id(), kEventHash<EventType>, &event,
                              static_cast<uint16_t>(sizeof(EventType)), priority, coalesce_key);
  }

  // =========================================================================
  // hasListeners / removeListener / removeListenerById / count — O(1) Typed Overloads
  // =========================================================================

  template <typename EventType> HOT_PATH FORCE_INLINE bool hasListeners() const {
    const auto* group = this->getStorage().findGroupById(EventTypeTag<EventType>::id(), kEventHash<EventType>);
    return group != nullptr && group->active != 0U;
  }

  template <typename EventType> size_t removeListener() {
    return this->StorageBase::removeListener(kEventHash<EventType>);
  }

  template <typename EventType> bool removeListenerById(uint32_t listener_id) {
    return this->StorageBase::removeListenerById(kEventHash<EventType>, listener_id);
  }

  template <typename EventType> size_t count() const {
    const auto* group = this->getStorage().findGroupById(EventTypeTag<EventType>::id(), kEventHash<EventType>);
    if (group == nullptr || group->active == 0U) return 0U;
    size_t cnt = 0U;
    for (size_t i = 0U; i < group->listeners.size(); ++i) {
      if (!group->listeners[i].is_marked_for_removal()) cnt++;
    }
    return cnt;
  }

private:
  template <typename EventType>
  static FORCE_INLINE uint16_t asyncPayloadSizeFor(const ListenerOptions& opts) {
    if (opts.delivery != EventDelivery::Async) return 0U;
    return (sizeof(EventType) <= kEventBusAsyncMaxPayload) ? static_cast<uint16_t>(sizeof(EventType)) : 0U;
  }

  // Tag 0: Stateless -> void(*)(EventType*)
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 0>) {
    void (*fp)(EventType*) = lambda;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessVoid<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(fp)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // Tag 1: Stateless -> void(*)(const EventType*)
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 1>) {
    void (*fp)(const EventType*) = lambda;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessConstVoid<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(fp)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // Tag 2: Stateless -> EventPropagation(*)(EventType*)
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 2>) {
    EventPropagation (*fp)(EventType*) = lambda;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessControl<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(fp)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // Tag 3: Stateless -> EventPropagation(*)(const EventType*)
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 3>) {
    EventPropagation (*fp)(const EventType*) = lambda;
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeStatelessConstControl<EventType>,
                                ListenerCtx(reinterpret_cast<RawGenericFn>(fp)), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  // Tag 4: Stateful capturing lambda returning EventPropagation -> Tier 2 ClosurePool
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 4>) {
    EventControlCallback func([cb = std::forward<Lambda>(lambda)](void* event_data) mutable -> EventPropagation {
      return cb(static_cast<EventType*>(event_data));
    });
    return this->addClosureListener(kEventHash<EventType>, EventTypeTag<EventType>::id(), std::move(func), opts,
                                    asyncPayloadSizeFor<EventType>(opts));
  }

  // Tag 5: Stateful capturing lambda returning void -> Tier 2 ClosurePool
  template <typename EventType, typename Lambda>
  uint32_t registerCallableImpl(Lambda&& lambda, ListenerOptions opts, std::integral_constant<int, 5>) {
    EventControlCallback func([cb = std::forward<Lambda>(lambda)](void* event_data) mutable -> EventPropagation {
      cb(static_cast<EventType*>(event_data));
      return EventPropagation::Continue;
    });
    return this->addClosureListener(kEventHash<EventType>, EventTypeTag<EventType>::id(), std::move(func), opts,
                                    asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType, typename Functor>
  uint32_t registerFunctorPtrImpl(Functor* functor, ListenerOptions opts, std::true_type /*returns propagation*/) {
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeFunctorPtrControl<EventType, Functor>, ListenerCtx(functor), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }

  template <typename EventType, typename Functor>
  uint32_t registerFunctorPtrImpl(Functor* functor, ListenerOptions opts, std::false_type /*returns void*/) {
    return this->addRawListener(kEventHash<EventType>, EventTypeTag<EventType>::id(),
                                &event_detail::invokeFunctorPtrVoid<EventType, Functor>, ListenerCtx(functor), opts,
                                asyncPayloadSizeFor<EventType>(opts));
  }
};

using EventDispatcher =
    EventDispatcherBase<ACHAEMENID_EVENT_BUS_MAX_EVENTS, ACHAEMENID_EVENT_BUS_MAX_LISTENERS,
                        ACHAEMENID_EVENT_BUS_CLOSURE_POOL_SLOTS>;

} // namespace uniuno
