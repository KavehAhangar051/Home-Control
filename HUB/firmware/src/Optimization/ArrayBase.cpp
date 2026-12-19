#include "Optimization/ArrayBase.h"
#include <ProjectConfig.h>
#include <Optimization/PsramAlloc.h>
#include <esp_attr.h>
#ifdef ESP32
#include <esp_heap_caps.h>
#endif

namespace uniuno {

namespace {

constexpr std::size_t kPsramAllocThresholdBytes = 512;

inline void* allocArrayBuffer(std::size_t bytes) {
#if defined(ESP32) && ACHAEMENID_TARGET_ESP32S3
  if (bytes >= kPsramAllocThresholdBytes) {
    return psramPreferMalloc(bytes);
  }
  return heap_caps_malloc(bytes, MALLOC_CAP_8BIT | MALLOC_CAP_INTERNAL);
#elif defined(ESP32)
  return heap_caps_malloc(bytes, MALLOC_CAP_8BIT | MALLOC_CAP_INTERNAL);
#else
  return std::malloc(bytes);
#endif
}

inline void* reallocArrayBuffer(void* ptr, std::size_t bytes) {
#if defined(ESP32) && ACHAEMENID_TARGET_ESP32S3
  if (bytes >= kPsramAllocThresholdBytes) {
    return psramPreferRealloc(ptr, bytes);
  }
  return heap_caps_realloc(ptr, bytes, MALLOC_CAP_8BIT | MALLOC_CAP_INTERNAL);
#elif defined(ESP32)
  return heap_caps_realloc(ptr, bytes, MALLOC_CAP_8BIT | MALLOC_CAP_INTERNAL);
#else
  return std::realloc(ptr, bytes);
#endif
}

} // namespace

void* ArrayBase::mallocForGrow(std::size_t new_cap, std::size_t elem_size) const {
  if (fixed_capacity_) return nullptr;
  return allocArrayBuffer(new_cap * elem_size);
}

void ArrayBase::freeHeap(void* old_data) {
  if (old_data) {
    psramFree(old_data);
  }
}

void ArrayBase::reserve_pod(std::size_t new_cap, std::size_t elem_size) {
  if (fixed_capacity_ || UNLIKELY(new_cap <= capacity_)) return;

  if (is_heap_) {
    void* new_data = reallocArrayBuffer(data_, new_cap * elem_size);
    if (!new_data) return; // Out of memory
    data_ = new_data;
    capacity_ = new_cap;
  } else {
    void* new_data = allocArrayBuffer(new_cap * elem_size);
    if (!new_data) return; // Out of memory

    if (size_ > 0) {
      std::memcpy(new_data, data_, size_ * elem_size);
    }

    data_ = new_data;
    capacity_ = new_cap;
    is_heap_ = true;
  }
}

void ArrayBase::erase_pod(std::size_t index, std::size_t elem_size) {
  if (UNLIKELY(index >= size_)) return;

  if (index < size_ - 1) {
    char* dst = static_cast<char*>(data_) + (index * elem_size);
    const char* src = static_cast<char*>(data_) + ((index + 1) * elem_size);
    std::memmove(dst, src, (size_ - index - 1) * elem_size);
  }
  size_--;
}

void ArrayBase::erase_pod_range(std::size_t start_idx, std::size_t end_idx, std::size_t elem_size) {
  std::size_t count = end_idx - start_idx;
  if (end_idx < size_) {
    char* dst = static_cast<char*>(data_) + (start_idx * elem_size);
    const char* src = static_cast<char*>(data_) + (end_idx * elem_size);
    std::memmove(dst, src, (size_ - end_idx) * elem_size);
  }
  size_ -= count;
}

bool ArrayBase::insert_pod(std::size_t index, const void* value, std::size_t elem_size) {
  if (UNLIKELY(size_ >= capacity_)) {
    if (fixed_capacity_) return false;
    reserve_pod(capacity_ * 2, elem_size);
    if (size_ >= capacity_) return false; // malloc failed
  }

  char* dst = static_cast<char*>(data_) + ((index + 1) * elem_size);
  const char* src = static_cast<char*>(data_) + (index * elem_size);
  std::memmove(dst, src, (size_ - index) * elem_size);

  std::memcpy(static_cast<char*>(data_) + (index * elem_size), value, elem_size);
  size_++;
  return true;
}

} // namespace uniuno
