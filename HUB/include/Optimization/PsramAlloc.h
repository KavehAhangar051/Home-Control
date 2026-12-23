#pragma once

#include <cstddef>
#include <cstdlib>
#include <new>
#include <utility>

#ifdef ESP32
#include <esp_heap_caps.h>
#endif

namespace uniuno {

/**
 * @brief Allocate memory preferring external PSRAM (8 MB OPI on ESP32-S3-N16R8),
 *        with transparent fallback to internal 8-bit DRAM if PSRAM is absent or unavailable.
 *
 * Safe for non-ISR, non-DMA subsystems (EventBus storage, Timer pools, WebSocket/MQTT/Boot
 * managers, JSON/StateSync buffers).
 */
inline void* psramPreferMalloc(size_t bytes) {
  if (bytes == 0) bytes = 1;
#ifdef ESP32
  void* ptr = heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (ptr != nullptr) {
    return ptr;
  }
  return heap_caps_malloc(bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
#else
  return std::malloc(bytes);
#endif
}

inline void* psramPreferRealloc(void* ptr, size_t bytes) {
  if (bytes == 0) bytes = 1;
#ifdef ESP32
  void* next = heap_caps_realloc(ptr, bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (next != nullptr) {
    return next;
  }
  return heap_caps_realloc(ptr, bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
#else
  return std::realloc(ptr, bytes);
#endif
}

inline void psramFree(void* ptr) {
  if (ptr == nullptr) return;
#ifdef ESP32
  heap_caps_free(ptr);
#else
  std::free(ptr);
#endif
}

/**
 * @brief Construct an object in external PSRAM (falling back to internal DRAM if unavailable).
 */
template <typename T, typename... Args> inline T* psramNew(Args&&... args) {
  void* mem = psramPreferMalloc(sizeof(T));
  if (mem == nullptr) {
    return nullptr;
  }
  return new (mem) T(std::forward<Args>(args)...);
}

template <typename T> inline void psramDelete(T* ptr) {
  if (ptr == nullptr) return;
  ptr->~T();
  psramFree(ptr);
}

struct PsramDeleter {
  void operator()(void* ptr) const noexcept { psramFree(ptr); }
};

} // namespace uniuno
