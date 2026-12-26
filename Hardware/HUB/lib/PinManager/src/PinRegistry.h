#ifndef PIN_REGISTRY_H
#define PIN_REGISTRY_H

#include "PinEntry.h"
#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <Optimization/XtensaPinAsm.h>
#include <Timer/Optimization/TimerAsm.h>
#include <cstring>

static const int MAX_PINS = MAX_SEGMENTS;

/**
 * @brief High-performance registry for pin entries with O(1) direct pointer LUTs,
 * Xtensa `nsau` active-slot bitmask scanning, and hardware-accelerated DJB2 ID lookup.
 * Supports local ESP32 GPIOs (0..39) and virtual auxiliary ESP / module pins (40..127).
 */
class PinRegistry {
public:
  PinRegistry()
      : _activeMask(0ULL)
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
        ,
        _coldMeta(nullptr)
#endif
  {
    for (int i = 0; i < MAX_PINS; i++) {
#if !(defined(ESP32) && defined(BOARD_HAS_PSRAM))
      _coldMeta[i].id[0] = '\0';
      _coldMeta[i].hash = 0U;
#endif
      _entries[i].active = false;
      _entries[i].isVirtual = false;
      _entries[i].isModuleChannel = false;
      _entries[i].virtualState = false;
      _entries[i].hasGpio = false;
      _entries[i].hasPwm = false;
      _entries[i].hasAdc = false;
      _entries[i].pinNumber = -1;
      _entries[i].nodeId = AUX_NODE_ID_LOCAL;
      _entries[i].remotePin = REMOTE_PIN_UNSET;
      _entries[i].type = SegmentType::Output;
      _entries[i].autoOffDelay = 0;
      _entries[i].pendingRuleActionAnalogValue = RULE_ANALOG_VALUE_UNSET;
      _entries[i].virt.analogValue = 0;
      _entries[i].virt.lastNonZeroValue = 0;
      _entries[i].virt.pwmFrequency = DEFAULT_PWM_FREQUENCY;
      _entries[i].virt.adcSampleIntervalMs = DEFAULT_ADC_SAMPLE_INTERVAL_MS;
      _entries[i].virt.adcDeltaThreshold = DEFAULT_ADC_DELTA_THRESHOLD;
      _entries[i].virt.adcHighThreshold = 0;
      _entries[i].virt.adcLowThreshold = 0;
      _entries[i].virt.pwmResolution = DEFAULT_PWM_RESOLUTION;
      _entries[i].virt.adcResolution = DEFAULT_ADC_RESOLUTION;
      _entries[i].lastInputState = false;
      _entries[i].pendingRuleActionState = false;
      _entries[i].isHandled = false;
      _entries[i].clickCount = 0;
      _entries[i].clickPolarity = false;
      _entries[i].analogRangeActiveMask = 0;
      _entries[i].stateStartTime = 0;
      _entries[i].lastDebounceTime = 0;
      _entries[i].lastClickTimeMs = 0;
      _entries[i].inputState = nullptr;
      _entries[i].rule = nullptr;
    }
    for (int i = 0; i < TOTAL_PIN_SLOTS; i++) {
      _pinToEntry[i] = nullptr;
    }
  }

  ~PinRegistry() {
    for (int i = 0; i < MAX_PINS; i++) {
      _entries[i].clearRule();
      _entries[i].clearInputState();
    }
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    uniuno::psramFree(_coldMeta);
    _coldMeta = nullptr;
#endif
  }

  /**
   * @brief O(1) Space-for-Time direct pointer lookup (1 unsigned compare + 1 indexed load;
   * eliminates idx<0 branch and idx*sizeof(PinEntry) multiply on every pin access).
   */
  HOT_PATH FORCE_INLINE PinEntry* getEntryByPin(int pin) {
    if (UNLIKELY(static_cast<unsigned int>(pin) >= static_cast<unsigned int>(TOTAL_PIN_SLOTS))) return nullptr;
    return _pinToEntry[pin];
  }

  HOT_PATH FORCE_INLINE const PinEntry* getEntryByPinConst(int pin) const {
    if (UNLIKELY(static_cast<unsigned int>(pin) >= static_cast<unsigned int>(TOTAL_PIN_SLOTS))) return nullptr;
    return _pinToEntry[pin];
  }

  HOT_PATH FORCE_INLINE bool hasPin(int pin) const {
    if (UNLIKELY(static_cast<unsigned int>(pin) >= static_cast<unsigned int>(TOTAL_PIN_SLOTS))) return false;
    return _pinToEntry[pin] != nullptr;
  }

  HOT_PATH FORCE_INLINE int findIndexByPin(int pin) const {
    if (UNLIKELY(static_cast<unsigned int>(pin) >= static_cast<unsigned int>(TOTAL_PIN_SLOTS))) return -1;
    const PinEntry* e = _pinToEntry[pin];
    return (e != nullptr) ? static_cast<int>(e - _entries) : -1;
  }

  HOT_PATH FORCE_INLINE int getIndexOfEntry(const PinEntry* entry) const {
    if (UNLIKELY(entry == nullptr)) return -1;
    const ptrdiff_t idx = entry - _entries;
    return (idx >= 0 && idx < MAX_PINS) ? static_cast<int>(idx) : -1;
  }

  const char* getSegmentId(int index) const {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return "";
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    if (_coldMeta == nullptr) return "";
#endif
    return _coldMeta[index].id;
  }

  const char* getSegmentIdForEntry(const PinEntry* entry) const { return getSegmentId(getIndexOfEntry(entry)); }

  void setSegmentId(int index, const char* id) {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return;
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    if (_coldMeta == nullptr) {
      _coldMeta = static_cast<SegmentMeta*>(uniuno::psramPreferMalloc(sizeof(SegmentMeta) * MAX_PINS));
      if (_coldMeta == nullptr) return;
      std::memset(_coldMeta, 0, sizeof(SegmentMeta) * MAX_PINS);
    }
#endif
    if (id == nullptr) {
      _coldMeta[index].id[0] = '\0';
      _coldMeta[index].hash = 0U;
      return;
    }
    std::strncpy(_coldMeta[index].id, id, sizeof(_coldMeta[index].id) - 1U);
    _coldMeta[index].id[sizeof(_coldMeta[index].id) - 1U] = '\0';
    _coldMeta[index].hash = uniuno::xtensa_asm::asm_djb2_hash(_coldMeta[index].id);
  }

  void clearSegmentId(int index) {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return;
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    if (_coldMeta == nullptr) return;
#endif
    _coldMeta[index].id[0] = '\0';
    _coldMeta[index].hash = 0U;
  }

  HOT_PATH FORCE_INLINE PinEntry* getEntryByIndex(int index) {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return nullptr;
    return &_entries[index];
  }

  HOT_PATH FORCE_INLINE const PinEntry* getEntryByIndexConst(int index) const {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return nullptr;
    return &_entries[index];
  }

  HOT_PATH FORCE_INLINE PinEntry* getEntryByIndexUnchecked(uint8_t index) { return &_entries[index]; }

  HOT_PATH FORCE_INLINE const PinEntry* getEntryByIndexConstUnchecked(uint8_t index) const { return &_entries[index]; }

  HOT_PATH FORCE_INLINE uint64_t getActiveMask() const { return _activeMask; }

  /**
   * @brief Finds an empty slot in O(1) using inline Xtensa `nsau` 64-bit trailing-zero scan.
   */
  HOT_PATH FORCE_INLINE int findEmptySlot() const {
    static constexpr uint64_t kValidMask = (MAX_PINS >= 64) ? ~0ULL : ((1ULL << MAX_PINS) - 1ULL);
    const uint64_t inactive = (~_activeMask) & kValidMask;
    if (UNLIKELY(inactive == 0ULL)) return -1;
    return static_cast<int>(uniuno::xtensa_asm::asm_ctz64(inactive));
  }

  /**
   * @brief Returns active pin count using inline branchless SWAR popcount (zero libgcc call).
   */
  HOT_PATH FORCE_INLINE int getActiveCount() const {
    return static_cast<int>(uniuno::xtensa_asm::asm_popcount64(_activeMask));
  }

  HOT_PATH FORCE_INLINE bool isSlotActive(int index) const {
    if (UNLIKELY(static_cast<unsigned int>(index) >= static_cast<unsigned int>(MAX_PINS))) return false;
    return (_activeMask & (1ULL << static_cast<unsigned int>(index))) != 0ULL;
  }

  /**
   * @brief O(active_pins) hash-accelerated segment lookup using Xtensa `nsau` bitmask scan
   * and inline DJB2 hashing, skipping all inactive slots in 0 cycles.
   */
  HOT_PATH int findById(const char* id) const {
    if (UNLIKELY(id == nullptr || id[0] == '\0' || _activeMask == 0ULL)) return -1;
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
    if (UNLIKELY(_coldMeta == nullptr)) return -1;
#endif
    const uint32_t targetHash = uniuno::xtensa_asm::asm_djb2_hash(id);

    uint64_t mask = _activeMask;
    while (mask != 0ULL) {
      const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
      if (UNLIKELY(_coldMeta[i].hash == targetHash) && strcmp(_coldMeta[i].id, id) == 0) {
        return static_cast<int>(i);
      }
    }
    return -1;
  }

  /**
   * @brief Finds an active virtual segment bound to the given (nodeId, remotePin) pair in O(active_pins).
   */
  int findVirtualByNodeAndRemotePin(uint8_t nodeId, uint8_t remotePin) const {
    if (UNLIKELY(!isValidAuxNodeId(nodeId) || !isValidAuxRemotePin(remotePin) || _activeMask == 0ULL)) return -1;
    uint64_t mask = _activeMask;
    while (mask != 0ULL) {
      const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
      const PinEntry& e = _entries[i];
      if (e.isVirtual && e.nodeId == nodeId && e.remotePin == remotePin) {
        return static_cast<int>(i);
      }
    }
    return -1;
  }

  /**
   * @brief Finds an active segment bound to the given (moduleId, channel) pair in O(active_pins).
   */
  int findModuleChannel(uint8_t moduleId, uint8_t channel) const {
    if (UNLIKELY(!isValidHwModuleId(moduleId) || !isValidHwModuleChannel(channel) || _activeMask == 0ULL)) return -1;
    uint64_t mask = _activeMask;
    while (mask != 0ULL) {
      const uint8_t i = uniuno::xtensa_asm::asm_pop_lsb64(mask);
      const PinEntry& e = _entries[i];
      if (e.isModuleChannel && e.nodeId == moduleId && e.remotePin == channel) {
        return static_cast<int>(i);
      }
    }
    return -1;
  }

  HOT_PATH FORCE_INLINE void mapPin(int pin, int index) {
    if (LIKELY(static_cast<unsigned int>(pin) < static_cast<unsigned int>(TOTAL_PIN_SLOTS) &&
               static_cast<unsigned int>(index) < static_cast<unsigned int>(MAX_PINS))) {
      _pinToEntry[pin] = &_entries[index];
      _activeMask |= (1ULL << static_cast<unsigned int>(index));
    }
  }

  HOT_PATH FORCE_INLINE void unmapPin(int pin) {
    if (LIKELY(static_cast<unsigned int>(pin) < static_cast<unsigned int>(TOTAL_PIN_SLOTS))) {
      const PinEntry* e = _pinToEntry[pin];
      if (LIKELY(e != nullptr)) {
        const ptrdiff_t idx = e - _entries;
        if (LIKELY(idx >= 0 && idx < MAX_PINS)) {
          _activeMask &= ~(1ULL << static_cast<unsigned int>(idx));
        }
      }
      _pinToEntry[pin] = nullptr;
    }
  }

private:
  // Cold segment metadata (moved to PSRAM on ESP32-S3: frees 1,728 B Internal SRAM).
  struct SegmentMeta {
    char id[32];
    uint32_t hash;
  };

  // Hot direct pointer LUT placed first for L1 cache locality on every pin lookup
  PinEntry* _pinToEntry[TOTAL_PIN_SLOTS];
  uint64_t _activeMask;
#if defined(ESP32) && defined(BOARD_HAS_PSRAM)
  SegmentMeta* _coldMeta;
#else
  SegmentMeta _coldMeta[MAX_PINS];
#endif
  PinEntry _entries[MAX_PINS];
};

#endif // PIN_REGISTRY_H
