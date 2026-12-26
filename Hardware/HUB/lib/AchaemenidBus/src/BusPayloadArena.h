/**
 * @file BusPayloadArena.h
 * @brief Variable-length packed byte arena for bus TX/RX payloads (PSRAM-backed on ESP32-S3).
 *
 * Small commands (e.g. 2-byte I2C writes) consume only 2 bytes; large commands (e.g. 160-byte AT/SMS)
 * grow only by their exact length. Eliminates fixed-slot RAM waste and runtime heap fragmentation.
 */

#ifndef ACHAEMENID_BUS_PAYLOAD_ARENA_H
#define ACHAEMENID_BUS_PAYLOAD_ARENA_H

#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <Optimization/XtensaMemAsm.h>
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace uniuno {
namespace bus {

template <size_t CapacityBytes> class BusPayloadArena {
public:
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
  BusPayloadArena() noexcept : data_(static_cast<uint8_t*>(psramPreferMalloc(CapacityBytes))), used_(0U) {}
  ~BusPayloadArena() noexcept {
    psramFree(data_);
    data_ = nullptr;
  }
#else
  BusPayloadArena() noexcept : used_(0U) {}
#endif

  BusPayloadArena(const BusPayloadArena&) = delete;
  BusPayloadArena& operator=(const BusPayloadArena&) = delete;

  FORCE_INLINE size_t usedBytes() const noexcept { return used_; }
  FORCE_INLINE size_t freeBytes() const noexcept { return (CapacityBytes > used_) ? (CapacityBytes - used_) : 0U; }
  FORCE_INLINE static constexpr size_t capacityBytes() noexcept { return CapacityBytes; }

  void clear() noexcept { used_ = 0U; }

  /**
   * @brief Appends `len` bytes into the arena and outputs the starting offset.
   *        Returns false if insufficient free space remains.
   */
  bool append(const uint8_t* src, uint16_t len, uint16_t& outOffset) noexcept {
    if (UNLIKELY(len == 0U)) {
      outOffset = 0U;
      return true;
    }
    if (UNLIKELY(src == nullptr || !ready() || len > freeBytes())) {
      return false;
    }
    outOffset = static_cast<uint16_t>(used_);
    copyFast(data_ + used_, src, len);
    used_ += len;
    return true;
  }

  FORCE_INLINE const uint8_t* slice(uint16_t offset, uint16_t len) const noexcept {
    if (UNLIKELY(len == 0U || !ready() || static_cast<size_t>(offset) + len > used_)) {
      return nullptr;
    }
    return data_ + offset;
  }

  /**
   * @brief Removes a byte range [offset, offset + len) and compacts subsequent bytes left.
   *        Invokes `onShift(removedEnd, removedLen)` so callers adjust stored offsets > offset.
   */
  template <typename ShiftCallback> void erase(uint16_t offset, uint16_t len, ShiftCallback&& onShift) noexcept {
    if (UNLIKELY(len == 0U || !ready())) {
      return;
    }
    const size_t start = static_cast<size_t>(offset);
    const size_t end = start + static_cast<size_t>(len);
    if (UNLIKELY(end > used_)) {
      return;
    }
    const size_t tailLen = used_ - end;
    if (tailLen > 0U) {
      std::memmove(data_ + start, data_ + end, tailLen);
    }
    used_ -= len;
    onShift(static_cast<uint16_t>(end), len);
  }

private:
  FORCE_INLINE bool ready() const noexcept {
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    return data_ != nullptr;
#else
    return true;
#endif
  }

  FORCE_INLINE static void copyFast(uint8_t* dst, const uint8_t* src, size_t len) noexcept {
    if (len >= 16U && ((reinterpret_cast<uintptr_t>(dst) | reinterpret_cast<uintptr_t>(src)) & 3U) == 0U) {
      const uint32_t words = static_cast<uint32_t>(len >> 2U);
      xtensa_asm::asm_copy_words(reinterpret_cast<uint32_t*>(dst), reinterpret_cast<const uint32_t*>(src), words);
      const size_t rem = len & 3U;
      if (rem > 0U) {
        std::memcpy(dst + (words << 2U), src + (words << 2U), rem);
      }
      return;
    }
    std::memcpy(dst, src, len);
  }

#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
  uint8_t* data_;
#else
  alignas(4) uint8_t data_[CapacityBytes];
#endif
  size_t used_;
};

} // namespace bus
} // namespace uniuno

#endif // ACHAEMENID_BUS_PAYLOAD_ARENA_H

