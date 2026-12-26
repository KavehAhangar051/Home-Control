#ifndef ANALOG_RANGE_EVALUATOR_H
#define ANALOG_RANGE_EVALUATOR_H

#include "../RuleEngine.h"
#include "../cache/CompiledRuleCache.h"
#include <AchaemenidConfigProtocol.h>
#include <Optimization/CompilerTraits.h>

namespace uniuno {
namespace rules {

/**
 * @brief Evaluates independent multi-range analog rules [minValue .. maxValue] with per-range hysteresis.
 *
 * Optimization highlights:
 * - PSRAM-backed CompiledAnalogPlan packs all 6 range bounds + precomputed hysteresis exit bounds
 *   into 48 contiguous bytes (2 ESP32-S3 cache lines vs 52 cache lines of raw AnalogRangeRule).
 * - Pipeline-interleaved Xtensa `loopnez` batch evaluator (`asm_eval_range_batch`) with zero branches.
 * - Division-free proportional PWM mapping (`asm_proportional_map_u16`) eliminating ~160-cycle __divdi3.
 * - Direct `AnalogRangeAction` dispatch eliminating 44-byte `toRuleAction()` stack copies.
 */
class AnalogRangeEvaluator {
public:
  explicit AnalogRangeEvaluator(RuleContext& ctx, CompiledRuleCache* cache = nullptr);

  HOT_PATH uint8_t evaluate(int sourcePin, uint16_t value, uint8_t resolution, const RuleConfig& rule);

private:
  RuleContext& _ctx;
  CompiledRuleCache* _cache;
};

} // namespace rules
} // namespace uniuno

#endif // ANALOG_RANGE_EVALUATOR_H
