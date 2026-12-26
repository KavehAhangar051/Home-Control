#pragma once

#include <Optimization/CompilerTraits.h>
#include <atomic>
#include <utility>

namespace uniuno {

/**
 * @brief Custom lightweight smart pointer designed to completely replace
 * std::shared_ptr and avoid the massive Flash/RAM bloat of libstdc++.
 */
template <typename T> class AtomicSharedPtr {
private:
  struct State {
    T value;
    std::atomic<int> m_ref_count;
    template <typename... Args> State(Args&&... args) : value(std::forward<Args>(args)...), m_ref_count(1) {}
  };
  State* state;

public:
  FORCE_INLINE AtomicSharedPtr() noexcept : state(nullptr) {}
  FORCE_INLINE AtomicSharedPtr(T initial) : state(new State(std::move(initial))) {}

  template <typename... Args> static FORCE_INLINE AtomicSharedPtr make(Args&&... args) {
    AtomicSharedPtr ptr;
    ptr.state = new State(std::forward<Args>(args)...);
    return ptr;
  }

  FORCE_INLINE AtomicSharedPtr(const AtomicSharedPtr& other) noexcept : state(other.state) {
    if (state) {
      state->m_ref_count.fetch_add(1, std::memory_order_relaxed);
    }
  }

  FORCE_INLINE AtomicSharedPtr& operator=(const AtomicSharedPtr& other) noexcept {
    if (this != &other) {
      reset();
      state = other.state;
      if (state) {
        state->m_ref_count.fetch_add(1, std::memory_order_relaxed);
      }
    }
    return *this;
  }

  FORCE_INLINE AtomicSharedPtr(AtomicSharedPtr&& other) noexcept : state(other.state) { other.state = nullptr; }

  FORCE_INLINE AtomicSharedPtr& operator=(AtomicSharedPtr&& other) noexcept {
    if (this != &other) {
      reset();
      state = other.state;
      other.state = nullptr;
    }
    return *this;
  }

  FORCE_INLINE ~AtomicSharedPtr() { reset(); }

  FORCE_INLINE void reset() noexcept {
    if (state) {
      if (state->m_ref_count.fetch_sub(1, std::memory_order_acq_rel) == 1) {
        delete state;
      }
      state = nullptr;
    }
  }

  FORCE_INLINE explicit operator bool() const noexcept { return state != nullptr; }
  FORCE_INLINE T& operator*() const noexcept { return state->value; }
  FORCE_INLINE T* operator->() const noexcept { return &state->value; }
};

} // namespace uniuno
