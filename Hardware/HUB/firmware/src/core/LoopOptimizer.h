/**
 * @file LoopOptimizer.h
 * @brief بهینه‌سازی‌های Memory-for-Speed برای تابع loop() اصلی ESP32
 *
 * معماری Executor v2 (100% IRAM Priority Reactor):
 *  1. IRAM_ATTR            — loop() و ExecutorCore::runSlice() ۱۰۰٪ در IRAM/DRAM (بدون Flash Cache miss)
 *  2. Pre-cached Callbacks — StaticFunction یک‌بار در setup() ساخته و به PinManager متصل می‌شود
 *  3. Exact-Deadline Gate  — تمام تایمرها، سوکت‌ها، Watchdog و ADC با زمان‌بندی میکروثانیه‌ای در Executor
 */

#pragma once

#include <Arduino.h>
#include <ProjectConfig.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/StaticFunction.h>
#include <AchaemenidConfigProtocol.h>
#include <PinEntry.h>

// ============================================================================
// IRAM_ATTR برای قرارگیری حلقه اصلی در Instruction RAM
// ============================================================================
#define LOOP_IRAM_ATTR IRAM_ATTR

namespace uniuno {

// ============================================================================
// Pre-cached Callbacks (تخصیص یک‌باره در setup — بدون bind در hot path)
// ============================================================================
using InputCb = StaticFunction<void, int, bool, unsigned long, const RuleConfig&>;
using AnalogCb = StaticFunction<void, const AnalogInputChange&, const RuleConfig&>;

DRAM_ATTR static InputCb s_cachedInputCb;
DRAM_ATTR static AnalogCb s_cachedAnalogCb;

} // namespace uniuno
