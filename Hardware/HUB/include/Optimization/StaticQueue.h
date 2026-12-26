#pragma once

#include <Optimization/CompilerTraits.h>
#include <cstddef>
#include <new>
#include <type_traits>
#include <utility>

namespace uniuno {

/**
 * @brief RAM-oriented fixed-size queue (replaces std::queue)
 *
 * BENEFIT: No dynamic memory allocation, preventing heap fragmentation.
 * ARCHITECTURE: Circular ring buffer with division-free wrap-around.
 */
template <typename T, size_t Capacity> class StaticQueue {
  static_assert(Capacity > 0U, "StaticQueue Capacity must be > 0");
  static constexpr bool kPow2 = (Capacity & (Capacity - 1U)) == 0U;

public:
  FORCE_INLINE StaticQueue() noexcept : head_(0), tail_(0), size_(0) {}

  ~StaticQueue() { clear(); }

  FORCE_INLINE void push(const T& value) {
    if (LIKELY(size_ < Capacity)) {
      new (&buffer_[tail_ * sizeof(T)]) T(value);
      tail_ = nextIndex(tail_);
      ++size_;
    }
  }

  FORCE_INLINE void push(T&& value) {
    if (LIKELY(size_ < Capacity)) {
      new (&buffer_[tail_ * sizeof(T)]) T(std::move(value));
      tail_ = nextIndex(tail_);
      ++size_;
    }
  }

  template <typename... Args> FORCE_INLINE void emplace(Args&&... args) {
    if (LIKELY(size_ < Capacity)) {
      new (&buffer_[tail_ * sizeof(T)]) T(std::forward<Args>(args)...);
      tail_ = nextIndex(tail_);
      ++size_;
    }
  }

  FORCE_INLINE void pop() {
    if (LIKELY(size_ > 0)) {
      destroyAt(head_, std::is_trivially_destructible<T>{});
      head_ = nextIndex(head_);
      --size_;
    }
  }

  FORCE_INLINE T& front() noexcept { return *reinterpret_cast<T*>(&buffer_[head_ * sizeof(T)]); }

  FORCE_INLINE const T& front() const noexcept { return *reinterpret_cast<const T*>(&buffer_[head_ * sizeof(T)]); }

  FORCE_INLINE T& back() noexcept {
    const size_t last = (tail_ == 0) ? (Capacity - 1) : (tail_ - 1);
    return *reinterpret_cast<T*>(&buffer_[last * sizeof(T)]);
  }

  FORCE_INLINE const T& back() const noexcept {
    const size_t last = (tail_ == 0) ? (Capacity - 1) : (tail_ - 1);
    return *reinterpret_cast<const T*>(&buffer_[last * sizeof(T)]);
  }

  FORCE_INLINE bool empty() const noexcept { return size_ == 0; }

  FORCE_INLINE bool full() const noexcept { return size_ == Capacity; }

  FORCE_INLINE size_t size() const noexcept { return size_; }

  static constexpr size_t capacity() noexcept { return Capacity; }

  FORCE_INLINE void clear() { clearImpl(std::is_trivially_destructible<T>{}); }

private:
  static FORCE_INLINE size_t nextIndex(size_t idx) noexcept {
    if (kPow2) {
      return (idx + 1U) & (Capacity - 1U);
    }
    const size_t next = idx + 1U;
    return (next == Capacity) ? 0U : next;
  }

  FORCE_INLINE void destroyAt(size_t, std::true_type) noexcept {}
  FORCE_INLINE void destroyAt(size_t idx, std::false_type) { reinterpret_cast<T*>(&buffer_[idx * sizeof(T)])->~T(); }

  FORCE_INLINE void clearImpl(std::true_type) noexcept {
    head_ = 0U;
    tail_ = 0U;
    size_ = 0U;
  }

  FORCE_INLINE void clearImpl(std::false_type) {
    while (!empty()) {
      pop();
    }
  }

  alignas(T) unsigned char buffer_[Capacity * sizeof(T)];
  size_t head_;
  size_t tail_;
  size_t size_;
};

} // namespace uniuno
