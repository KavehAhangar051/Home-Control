#ifndef COMPILED_RULE_CACHE_H
#define COMPILED_RULE_CACHE_H

#include <AchaemenidConfigProtocol.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/PsramAlloc.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <Optimization/XtensaRuleAsm.h>
#include <PinManager.h>
#include <ProjectConfig.h>
#include <cstdint>

namespace uniuno {
namespace rules {

/**
 * @brief Pre-indexed bitmask execution plan for one digital polarity (HIGH or LOW).
 *
 * Space-for-Time optimization: reduces up to 11 full scans over RuleAction[12]
 * (~528 bytes per scan) down to O(1) bitmask tests and O(popcount) Xtensa `nsau`
 * bit iteration.
 */
struct CompiledDigitalSidePlan {
  uint16_t workerMask;          ///< Bit i = 1 iff actions[i].workerOnly
  uint16_t doubleClickMask;     ///< Bit i = 1 iff !workerOnly && requiredHoldTime == -1
  uint16_t immediateUncondMask; ///< Bit i = 1 iff !workerOnly && hld == 0 && condCount == 0
  uint16_t immediateCondMask;   ///< Bit i = 1 iff !workerOnly && hld == 0 && condCount > 0
  uint16_t hold3UncondMask;     ///< Bit i = 1 iff !workerOnly && hld == 3 && condCount == 0
  uint16_t hold3CondMask;       ///< Bit i = 1 iff !workerOnly && hld == 3 && condCount > 0
  uint16_t hold5UncondMask;     ///< Bit i = 1 iff !workerOnly && hld == 5 && condCount == 0
  uint16_t hold5CondMask;       ///< Bit i = 1 iff !workerOnly && hld == 5 && condCount > 0
  uint16_t hold10UncondMask;    ///< Bit i = 1 iff !workerOnly && hld == 10 && condCount == 0
  uint16_t hold10CondMask;      ///< Bit i = 1 iff !workerOnly && hld == 10 && condCount > 0
  uint16_t holdRepeatMask;      ///< Bit i = 1 iff !workerOnly && isHoldRepeatTrigger(hld)
  int16_t maxPositiveHold;      ///< Largest positive requiredHoldTime (0 if none)
  int8_t maxPositiveIdx;        ///< Action index owning maxPositiveHold (-1 if none)
  uint8_t safeCount;            ///< Clamped action count in [0 .. MAX_RULE_ACTIONS_PER_SIDE]

  void reset() {
    workerMask = 0U;
    doubleClickMask = 0U;
    immediateUncondMask = 0U;
    immediateCondMask = 0U;
    hold3UncondMask = 0U;
    hold3CondMask = 0U;
    hold5UncondMask = 0U;
    hold5CondMask = 0U;
    hold10UncondMask = 0U;
    hold10CondMask = 0U;
    holdRepeatMask = 0U;
    maxPositiveHold = 0;
    maxPositiveIdx = -1;
    safeCount = 0U;
  }

  /**
   * @brief Resolve pre-indexed (unconditional, conditional) masks for a standard hold bracket.
   * @return true if bracket is one of the pre-indexed values (0, 3, 5, 10).
   */
  FORCE_INLINE bool getMasksForHoldTime(int matchHoldTime, uint16_t& outUncond, uint16_t& outCond) const {
    switch (matchHoldTime) {
    case 0:
      outUncond = immediateUncondMask;
      outCond = immediateCondMask;
      return true;
    case 3:
      outUncond = hold3UncondMask;
      outCond = hold3CondMask;
      return true;
    case 5:
      outUncond = hold5UncondMask;
      outCond = hold5CondMask;
      return true;
    case 10:
      outUncond = hold10UncondMask;
      outCond = hold10CondMask;
      return true;
    default:
      outUncond = 0U;
      outCond = 0U;
      return false;
    }
  }

  HOT_PATH static void compile(const RuleAction* actions, int count, CompiledDigitalSidePlan& out);
};

/**
 * @brief Cached duty endpoints for one proportional analog output target.
 * Eliminates repeated percent-to-duty division on every ADC sample while auto-refreshing
 * if the target pin's PWM resolution changes dynamically.
 */
struct CompiledProportionalTarget {
  uint16_t outMinDuty;
  uint16_t outMaxDuty;
  uint16_t targetMaxDuty;
  uint8_t cachedTargetRes;
  uint8_t valid;

  void reset() {
    outMinDuty = 0U;
    outMaxDuty = 0U;
    targetMaxDuty = 0U;
    cachedTargetRes = 0U;
    valid = 0U;
  }

  HOT_PATH static void compute(const AnalogRangeProportionalAction& prop, uint8_t targetRes,
                               CompiledProportionalTarget& out);
};

/**
 * @brief Cache-line-compact compiled representation of all analog range rules for a pin.
 *
 * All 6 range bounds + precomputed hysteresis exit bounds sit in a contiguous 48-byte
 * `RangeBoundsHot` array (2 ESP32-S3 cache lines vs 52 cache lines of raw AnalogRangeRule).
 */
struct CompiledAnalogPlan {
  uniuno::xtensa_asm::RangeBoundsHot bounds[MAX_ANALOG_RANGE_RULES];
  uniuno::xtensa_asm::FastDivU32 invInSpan[MAX_ANALOG_RANGE_RULES];
  CompiledProportionalTarget propTargets[MAX_ANALOG_RANGE_RULES][MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS];
  uint8_t count;
  uint8_t resolution;
  uint8_t enabledMask;
  uint8_t propMask;

  void reset() {
    count = 0U;
    resolution = 0U;
    enabledMask = 0U;
    propMask = 0U;
  }

  HOT_PATH static void compile(const RuleConfig& rule, uint8_t safeRes, const PinManager* pinManager,
                               CompiledAnalogPlan& out);
};

/**
 * @brief 32-byte cache-line-aligned compiled rule slot for one managed pin.
 */
struct alignas(32) CompiledPinRuleSlot {
  static constexpr uint8_t FLAG_DIGITAL_VALID = 0x01U;
  static constexpr uint8_t FLAG_ANALOG_VALID = 0x02U;

  const RuleConfig* rulePtr;
  uint16_t ruleVersion;
  uint8_t pinTag;
  uint8_t flags;
  CompiledDigitalSidePlan digitalSides[2]; // [0] = LOW, [1] = HIGH
  CompiledAnalogPlan analog;

  void reset() {
    rulePtr = nullptr;
    ruleVersion = 0U;
    pinTag = 0xFFU;
    flags = 0U;
    digitalSides[0].reset();
    digitalSides[1].reset();
    analog.reset();
  }
};

/**
 * @brief PSRAM-backed Space-for-Time compiled rule cache with O(1) PinEntry version coherency.
 *
 * Memory policy:
 * - ESP32-S3 (8 MB OPI PSRAM): 128 direct-indexed pin slots (~56 KB in PSRAM, 0 B internal SRAM).
 * - ESP32 Classic / native: 8 direct-mapped slots (~3.5 KB lazy heap, 0 B static BSS).
 * - Lazily allocated on first managed rule evaluation; destroyed cleanly on RuleEngine teardown.
 */
class CompiledRuleCache {
public:
#if ACHAEMENID_TARGET_ESP32S3
  static constexpr uint16_t kSlotCount = static_cast<uint16_t>(TOTAL_PIN_SLOTS);
#else
  static constexpr uint16_t kSlotCount = 8U;
#endif

  CompiledRuleCache() noexcept : rawStorage_(nullptr), slots_(nullptr) {}
  ~CompiledRuleCache();

  CompiledRuleCache(const CompiledRuleCache&) = delete;
  CompiledRuleCache& operator=(const CompiledRuleCache&) = delete;

  /**
   * @brief Lookup or compile both digital polarities for a PinManager-owned rule in O(1).
   * @return Pointer to the cached CompiledPinRuleSlot if `rule` is owned by PinManager and
   *         allocation succeeded; nullptr for ad-hoc stack RuleConfig objects.
   */
  HOT_PATH CompiledPinRuleSlot* acquireDigitalSlot(int sourcePin, const RuleConfig& rule, const PinManager* pinManager);

  /**
   * @brief Lookup or compile the analog range plan for a PinManager-owned rule in O(1).
   * @return Pointer to the cached CompiledAnalogPlan if owned by PinManager; nullptr otherwise.
   */
  HOT_PATH CompiledAnalogPlan* acquireAnalogPlan(int sourcePin, uint8_t safeRes, const RuleConfig& rule,
                                                 const PinManager* pinManager);

  void invalidatePin(int pin);
  void invalidateAll();

private:
  bool ensureAllocated();

  FORCE_INLINE static uint16_t slotIndexForPin(int pin) {
#if ACHAEMENID_TARGET_ESP32S3
    return static_cast<uint16_t>(pin);
#else
    return static_cast<uint16_t>(static_cast<uint32_t>(pin) & (kSlotCount - 1U));
#endif
  }

  void* rawStorage_;
  CompiledPinRuleSlot* slots_;
};

} // namespace rules
} // namespace uniuno

#endif // COMPILED_RULE_CACHE_H
