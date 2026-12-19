#include "GpioAdc.h"
#include <Timer/Optimization/TimerAsm.h>

#if defined(ESP32) || defined(UNIUNO_TEST_ESP32_ADC)
#define GPIO_ADC_HAS_ESP32_HAL 1
#else
#define GPIO_ADC_HAS_ESP32_HAL 0
#endif

#ifdef ESP32
#define GPIO_ADC_IRAM IRAM_ATTR
#else
#define GPIO_ADC_IRAM
#endif

namespace {
#if GPIO_ADC_DIRECT_SAR1_CLASSIC
// SENS.sar_meas_start1 bit layout (verified across ESP-IDF v4.4 & v5.x soc/sens_struct.h):
//   bits  0..15: meas1_data_sar (12-bit result in bits 0..11)
//   bit  16:     meas1_done_sar
//   bit  17:     meas1_start_sar
//   bit  18:     meas1_start_force
//   bits 19..30: sar1_en_pad (1 << adc1_channel)
//   bit  31:     sar1_en_pad_force
constexpr uint32_t SAR1_DONE_MASK = (1UL << 16);
constexpr uint32_t SAR1_START_BIT = (1UL << 17);
constexpr uint32_t SAR1_START_FORCE_BIT = (1UL << 18);
constexpr uint32_t SAR1_PAD_FORCE_BIT = (1UL << 31);
constexpr uint32_t SAR1_DATA_MASK = 0x0FFFUL;
constexpr uint32_t SAR1_TIMEOUT_CYCLES = uniuno::asm_opt::ms_to_cycles(2);
#elif GPIO_ADC_DIRECT_SAR1_S3
constexpr uint32_t SAR1_DONE_MASK = SENS_MEAS1_DONE_SAR;
constexpr uint32_t SAR1_DATA_MASK = 0x0FFFUL;
constexpr uint32_t SAR1_TIMEOUT_CYCLES = uniuno::asm_opt::ms_to_cycles(2);
#endif
constexpr uint16_t OVERSAMPLE_ROUND_BIAS = GpioAdc::OVERSAMPLE_COUNT >> 1;
} // namespace

GpioAdc::GpioAdc()
    :
#if GPIO_ADC_DIRECT_SAR1
      _sarStartLow(0),
      _sarStartHigh(0),
      _burstStartCycle(0),
#endif
      _lastSampleTime(0),
      _sampleIntervalMs(DEFAULT_SAMPLE_INTERVAL_MS),
      _deltaThreshold(DEFAULT_DELTA_THRESHOLD),
      _highThreshold(0),
      _lowThreshold(0),
      _maxValue(maxValueForResolution(DEFAULT_RESOLUTION)),
      _filteredValue(0),
      _lastReportedValue(0),
      _osSum(0),
      _pin(-1),
      _adc1Channel(-1),
      _resolution(DEFAULT_RESOLUTION),
      _osTotalShift(static_cast<uint8_t>(2U + (MAX_RESOLUTION - DEFAULT_RESOLUTION))),
      _osCount(0),
      _thresholdState(false),
      _initialized(false),
      _attached(false),
      _burstActive(false)
#if GPIO_ADC_DIRECT_SAR1
      ,
      _awaitingTrigger(false)
#endif
{
}

GpioAdc::GpioAdc(int8_t pin, uint8_t resolution, uint16_t sampleIntervalMs, uint16_t deltaThreshold,
                 uint16_t highThreshold, uint16_t lowThreshold)
    :
#if GPIO_ADC_DIRECT_SAR1
      _sarStartLow(0),
      _sarStartHigh(0),
      _burstStartCycle(0),
#endif
      _lastSampleTime(0),
      _sampleIntervalMs(normalizeSampleInterval(sampleIntervalMs)),
      _deltaThreshold(normalizeDelta(deltaThreshold, resolution)),
      _highThreshold(highThreshold),
      _lowThreshold(lowThreshold),
      _maxValue(maxValueForResolution(resolution)),
      _filteredValue(0),
      _lastReportedValue(0),
      _osSum(0),
      _pin(pin),
      _adc1Channel(pinToAdc1Channel(pin)),
      _resolution(normalizeResolution(resolution)),
      _osTotalShift(static_cast<uint8_t>(2U + (MAX_RESOLUTION - normalizeResolution(resolution)))),
      _osCount(0),
      _thresholdState(false),
      _initialized(false),
      _attached(false),
      _burstActive(false)
#if GPIO_ADC_DIRECT_SAR1
      ,
      _awaitingTrigger(false)
#endif
{
  normalizeThresholds(_highThreshold, _lowThreshold, _resolution);
}

void GpioAdc::configure(int8_t pin, uint8_t resolution, uint16_t sampleIntervalMs, uint16_t deltaThreshold,
                        uint16_t highThreshold, uint16_t lowThreshold) {
  if (_attached) {
    end();
  }
  _pin = pin;
  _adc1Channel = pinToAdc1Channel(pin);
  _resolution = normalizeResolution(resolution);
  _maxValue = static_cast<uint16_t>((1UL << _resolution) - 1UL);
  _osTotalShift = static_cast<uint8_t>(2U + (MAX_RESOLUTION - _resolution));
  _sampleIntervalMs = normalizeSampleInterval(sampleIntervalMs);
  _deltaThreshold = normalizeDelta(deltaThreshold, _resolution);
  _highThreshold = highThreshold;
  _lowThreshold = lowThreshold;
  normalizeThresholds(_highThreshold, _lowThreshold, _resolution);
  _filteredValue = 0;
  _lastReportedValue = 0;
  _thresholdState = false;
  _initialized = false;
  _burstActive = false;
  _osSum = 0;
  _osCount = 0;
  _lastSampleTime = 0;
#if GPIO_ADC_DIRECT_SAR1
  _awaitingTrigger = false;
  _sarStartLow = 0;
  _sarStartHigh = 0;
#endif
}

void GpioAdc::updateParameters(uint16_t sampleIntervalMs, uint16_t deltaThreshold, uint16_t highThreshold,
                               uint16_t lowThreshold, uint8_t resolution) {
  if (resolution >= MIN_RESOLUTION && resolution <= MAX_RESOLUTION && resolution != _resolution) {
    // Rescale current cached values proportionally to the new bit depth
    if (resolution > _resolution) {
      const uint8_t shift = static_cast<uint8_t>(resolution - _resolution);
      _filteredValue = static_cast<uint16_t>(_filteredValue << shift);
      _lastReportedValue = static_cast<uint16_t>(_lastReportedValue << shift);
    } else {
      const uint8_t shift = static_cast<uint8_t>(_resolution - resolution);
      _filteredValue = static_cast<uint16_t>(_filteredValue >> shift);
      _lastReportedValue = static_cast<uint16_t>(_lastReportedValue >> shift);
    }
    _resolution = resolution;
    _maxValue = static_cast<uint16_t>((1UL << _resolution) - 1UL);
    _osTotalShift = static_cast<uint8_t>(2U + (MAX_RESOLUTION - _resolution));
  }

  _sampleIntervalMs = normalizeSampleInterval(sampleIntervalMs);
  _deltaThreshold = normalizeDelta(deltaThreshold, _resolution);
  _highThreshold = highThreshold;
  _lowThreshold = lowThreshold;
  normalizeThresholds(_highThreshold, _lowThreshold, _resolution);

  if (_initialized) {
    _thresholdState =
        uniuno::xtensa_asm::asm_schmitt_eval(_filteredValue, _highThreshold, _lowThreshold, _thresholdState);
  } else if (_highThreshold == 0) {
    _thresholdState = false;
  }
}

bool GpioAdc::begin() {
  if (UNLIKELY(!isValidAdcPin(_pin))) {
    return false;
  }

  if (_attached) {
    end();
  }

  _adc1Channel = pinToAdc1Channel(_pin);
  _maxValue = static_cast<uint16_t>((1UL << _resolution) - 1UL);
  _osTotalShift = static_cast<uint8_t>(2U + (MAX_RESOLUTION - _resolution));
  _burstActive = false;
#if GPIO_ADC_DIRECT_SAR1
  _awaitingTrigger = false;
#endif
  _osSum = 0;
  _osCount = 0;

  pinMode(static_cast<uint8_t>(_pin), INPUT);

#if GPIO_ADC_HAS_ESP32_HAL
  // One-time HAL initialization configures 12-bit width and ADC_11db attenuation (~0..3.3V)
  // identically on Core v2 & Core v3.
  analogReadResolution(MAX_RESOLUTION);
  analogSetPinAttenuation(static_cast<uint8_t>(_pin), ADC_11db);
#endif

#if GPIO_ADC_DIRECT_SAR1_CLASSIC
  // Prime real ESP32 RTC pad analog mux & ADC1 clock via Arduino HAL once before direct SAR1 access
  (void)analogRead(static_cast<uint8_t>(_pin));
  if (LIKELY(_adc1Channel >= 0 && _adc1Channel < MAX_ADC1_CHANNELS)) {
    // Ensure RTC SAR1 controller owns ADC1 with standard non-inverted 12-bit output
    SENS.sar_read_ctrl.sar1_dig_force = 0;
    SENS.sar_read_ctrl.sar1_data_inv = 1;
    SENS.sar_read_ctrl.sar1_sample_bit = 3; // 12-bit

    // Precompute the two single-store 32-bit trigger words (4-cycle start, zero RMW!)
    _sarStartLow = SAR1_PAD_FORCE_BIT | (static_cast<uint32_t>(1U << static_cast<uint8_t>(_adc1Channel)) << 19) |
                   SAR1_START_FORCE_BIT;
    _sarStartHigh = _sarStartLow | SAR1_START_BIT;
  }
#elif GPIO_ADC_DIRECT_SAR1_S3
  // Prime ESP32-S3 RTC pad mux, attenuation, and ADC1 peripheral clock via Arduino HAL once
  (void)analogRead(static_cast<uint8_t>(_pin));
  if (LIKELY(_adc1Channel >= 0 && _adc1Channel < MAX_ADC1_CHANNELS)) {
#if defined(SENS_SAR_PERI_CLK_GATE_CONF_REG) && defined(SENS_SARADC_CLK_EN)
    REG_SET_BIT(SENS_SAR_PERI_CLK_GATE_CONF_REG, SENS_SARADC_CLK_EN);
#endif
#if defined(SENS_SAR_POWER_XPD_SAR_REG) && defined(SENS_FORCE_XPD_SAR_M) && defined(SENS_FORCE_XPD_SAR_S)
    REG_WRITE(SENS_SAR_POWER_XPD_SAR_REG,
              (REG_READ(SENS_SAR_POWER_XPD_SAR_REG) & ~static_cast<uint32_t>(SENS_FORCE_XPD_SAR_M)) |
                  (3UL << SENS_FORCE_XPD_SAR_S));
#endif
#if defined(SENS_SAR_READER1_CTRL_REG)
#if defined(SENS_SAR1_DIG_FORCE)
    REG_CLR_BIT(SENS_SAR_READER1_CTRL_REG, SENS_SAR1_DIG_FORCE);
#endif
#if defined(SENS_SAR1_DATA_INV)
    REG_SET_BIT(SENS_SAR_READER1_CTRL_REG, SENS_SAR1_DATA_INV);
#endif
#endif
    const uint32_t startLow = SENS_SAR1_EN_PAD_FORCE |
                              (static_cast<uint32_t>(1U << static_cast<uint8_t>(_adc1Channel)) << SENS_SAR1_EN_PAD_S) |
                              SENS_MEAS1_START_FORCE;
    const uint32_t startHigh = startLow | SENS_MEAS1_START_SAR;

    // One-time hardware readiness self-check: verify direct SAR1 completes cleanly before enabling fast-path
    REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, startLow);
    REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, startHigh);
    uint32_t probeGuard = 8192;
    while ((REG_READ(SENS_SAR_MEAS1_CTRL2_REG) & SAR1_DONE_MASK) == 0UL && --probeGuard) {
    }
    if (LIKELY(probeGuard > 0U)) {
      _sarStartLow = startLow;
      _sarStartHigh = startHigh;
    } else {
      _sarStartLow = 0;
      _sarStartHigh = 0;
    }
  }
#endif

  _attached = true;

  // Capture an initial clean baseline reading without triggering false boot edge events
  const uint16_t baseline = readHardwareSample();
  _filteredValue = baseline;
  _lastReportedValue = baseline;
  _thresholdState = (_highThreshold > 0) ? (baseline >= _highThreshold) : false;
  _initialized = true;
  _lastSampleTime = millis();
  return true;
}

void GpioAdc::end() {
  if (!_attached) {
    return;
  }
  _attached = false;
  _initialized = false;
  _burstActive = false;
  _osSum = 0;
  _osCount = 0;
  _filteredValue = 0;
  _lastReportedValue = 0;
  _thresholdState = false;
  _lastSampleTime = 0;
#if GPIO_ADC_DIRECT_SAR1
  _awaitingTrigger = false;
  _sarStartLow = 0;
  _sarStartHigh = 0;
#endif
}

#if GPIO_ADC_DIRECT_SAR1
HOT_PATH GPIO_ADC_IRAM bool GpioAdc::triggerSar1Conversion() {
  if (UNLIKELY(_sarStartHigh == 0UL)) {
    return false;
  }
#if GPIO_ADC_DIRECT_SAR1_CLASSIC
  // Non-blocking busy check: if SAR1 FSM is momentarily busy, yield back to loop()!
  if (UNLIKELY(SENS.sar_slave_addr1.meas_status != 0)) {
    return false;
  }
  SENS.sar_meas_start1.val = _sarStartLow;
  SENS.sar_meas_start1.val = _sarStartHigh;
#elif GPIO_ADC_DIRECT_SAR1_S3
  REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, _sarStartLow);
  REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, _sarStartHigh);
#endif
  _burstStartCycle = uniuno::asm_opt::get_cpu_cycle_count();
  return true;
}
#endif

HOT_PATH GPIO_ADC_IRAM bool GpioAdc::startAsyncBurst() {
  if (UNLIKELY(!_attached || _pin < 0)) {
    return false;
  }
  _osSum = 0;
  _osCount = 0;
#if GPIO_ADC_DIRECT_SAR1
  _awaitingTrigger = false;
  if (LIKELY(_sarStartHigh != 0UL)) {
    if (!triggerSar1Conversion()) {
      _burstActive = false;
      return false;
    }
  }
#endif
  _burstActive = true;
  return true;
}

HOT_PATH GPIO_ADC_IRAM bool GpioAdc::pollAsyncBurst(unsigned long nowMs, AdcSampleResult& outResult) {
  if (UNLIKELY(!_burstActive || !_attached || _pin < 0)) {
    return false;
  }

#if GPIO_ADC_DIRECT_SAR1
  if (LIKELY(_sarStartHigh != 0UL)) {
    if (UNLIKELY(_awaitingTrigger)) {
      if (triggerSar1Conversion()) {
        _awaitingTrigger = false;
        return false;
      }
      const uint32_t elapsed = uniuno::asm_opt::get_cpu_cycle_count() - _burstStartCycle;
      if (LIKELY(elapsed < SAR1_TIMEOUT_CYCLES)) {
        return false;
      }
      _burstActive = false;
      _awaitingTrigger = false;
      const uint16_t fallback = readHardwareSample();
      outResult = processReading(fallback, nowMs, false);
      return true;
    }

#if GPIO_ADC_DIRECT_SAR1_CLASSIC
    const uint32_t reg = SENS.sar_meas_start1.val;
#else
    const uint32_t reg = REG_READ(SENS_SAR_MEAS1_CTRL2_REG);
#endif
    if ((reg & SAR1_DONE_MASK) == 0UL) {
      // Still converting in silicon -> return immediately (ZERO CPU stall!) unless safety timeout trips
      const uint32_t elapsed = uniuno::asm_opt::get_cpu_cycle_count() - _burstStartCycle;
      if (LIKELY(elapsed < SAR1_TIMEOUT_CYCLES)) {
        return false;
      }
      // Rare timeout safeguard: fall back to Arduino HAL so conversion can never stall indefinitely
      _burstActive = false;
      _awaitingTrigger = false;
      const uint16_t fallback = readHardwareSample();
      outResult = processReading(fallback, nowMs, false);
      return true;
    }

    _osSum = static_cast<uint16_t>(_osSum + static_cast<uint16_t>(reg & SAR1_DATA_MASK));
    ++_osCount;

    if (_osCount < OVERSAMPLE_COUNT) {
      // Immediately fire next oversample conversion (~4 cycles) and yield back to Executor
      if (UNLIKELY(!triggerSar1Conversion())) {
        _awaitingTrigger = true;
        _burstStartCycle = uniuno::asm_opt::get_cpu_cycle_count();
      }
      return false;
    }

    _burstActive = false;
    const uint16_t scaled = static_cast<uint16_t>((_osSum + OVERSAMPLE_ROUND_BIAS) >> _osTotalShift);
    outResult = processReading(scaled, nowMs, false);
    return true;
  }
#endif

#if defined(ESP32)
  // Fallback time-sliced non-blocking 4x oversampling (1 analogRead() per tick)
  const int raw = analogRead(static_cast<uint8_t>(_pin));
  _osSum = static_cast<uint16_t>(_osSum + uniuno::xtensa_asm::asm_clamp_u16(raw, 0, MAX_ADC_VALUE));
  ++_osCount;

  if (_osCount < OVERSAMPLE_COUNT) {
    return false;
  }

  _burstActive = false;
  const uint16_t scaled = static_cast<uint16_t>((_osSum + OVERSAMPLE_ROUND_BIAS) >> _osTotalShift);
  outResult = processReading(scaled, nowMs, false);
  return true;
#else
  // Deterministic single-step native mock path
  _burstActive = false;
  const uint16_t raw = readHardwareSample();
  outResult = processReading(raw, nowMs, false);
  return true;
#endif
}

HOT_PATH GPIO_ADC_IRAM uint16_t GpioAdc::readHardwareSample() const {
  if (UNLIKELY(_pin < 0)) {
    return 0;
  }

  uint32_t sum = 0;

#if GPIO_ADC_DIRECT_SAR1
  if (LIKELY(_sarStartHigh != 0UL)) {
    bool hwOk = true;
    UNROLL_LOOP(4)
    for (uint8_t i = 0; i < OVERSAMPLE_COUNT; ++i) {
#if GPIO_ADC_DIRECT_SAR1_CLASSIC
      uint32_t busyGuard = 4096;
      while (UNLIKELY(SENS.sar_slave_addr1.meas_status != 0) && --busyGuard) {
      }
      if (UNLIKELY(busyGuard == 0)) {
        hwOk = false;
        break;
      }
      SENS.sar_meas_start1.val = _sarStartLow;
      SENS.sar_meas_start1.val = _sarStartHigh;
#else
      REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, _sarStartLow);
      REG_WRITE(SENS_SAR_MEAS1_CTRL2_REG, _sarStartHigh);
#endif

      uint32_t doneGuard = 8192;
      uint32_t reg = 0;
#if GPIO_ADC_DIRECT_SAR1_CLASSIC
      while (((reg = SENS.sar_meas_start1.val) & SAR1_DONE_MASK) == 0UL && --doneGuard) {
      }
#else
      while (((reg = REG_READ(SENS_SAR_MEAS1_CTRL2_REG)) & SAR1_DONE_MASK) == 0UL && --doneGuard) {
      }
#endif
      if (UNLIKELY(doneGuard == 0)) {
        hwOk = false;
        break;
      }
      sum += (reg & SAR1_DATA_MASK);
    }

    if (LIKELY(hwOk)) {
      return static_cast<uint16_t>((sum + OVERSAMPLE_ROUND_BIAS) >> _osTotalShift);
    }
    sum = 0; // Fallback to Arduino HAL if direct guard ever tripped
  }
#endif

  // Portable / fallback 4x oversampling via Arduino HAL
  UNROLL_LOOP(4)
  for (uint8_t i = 0; i < OVERSAMPLE_COUNT; ++i) {
    const int raw = analogRead(static_cast<uint8_t>(_pin));
    sum += uniuno::xtensa_asm::asm_clamp_u16(raw, 0, MAX_ADC_VALUE);
  }

  return static_cast<uint16_t>((sum + OVERSAMPLE_ROUND_BIAS) >> _osTotalShift);
}

HOT_PATH GPIO_ADC_IRAM AdcSampleResult GpioAdc::processReading(uint16_t rawSample, unsigned long nowMs,
                                                               bool forceReport) {
  AdcSampleResult result;
  result.sampled = true;
  _lastSampleTime = nowMs;

  if (UNLIKELY(!_initialized || forceReport)) {
    _filteredValue = rawSample;
    _initialized = true;
  } else {
    // Branchless Xtensa LX6/LX7 integer EMA (alpha = 0.5) with exact 0 / _maxValue rail snapping
    _filteredValue = uniuno::xtensa_asm::asm_ema50_rail_snap(_filteredValue, rawSample, _maxValue);
  }

  result.value = _filteredValue;

  // 1. Branchless Xtensa Schmitt-trigger hysteresis evaluation
  const bool nextThresholdState =
      uniuno::xtensa_asm::asm_schmitt_eval(_filteredValue, _highThreshold, _lowThreshold, _thresholdState);
  result.thresholdChanged = (nextThresholdState != _thresholdState);
  _thresholdState = nextThresholdState;
  result.thresholdState = nextThresholdState;

  // 2. Branchless 2-cycle Xtensa ABS-DIFF reporting deadband + exact rail hits + threshold flip
  const uint16_t diff = uniuno::xtensa_asm::asm_abs_diff_u16(_filteredValue, _lastReportedValue);
  const bool railTransition = (_filteredValue == 0 && _lastReportedValue != 0) ||
                              (_filteredValue == _maxValue && _lastReportedValue != _maxValue);

  if (UNLIKELY(forceReport || result.thresholdChanged || diff >= _deltaThreshold || railTransition)) {
    _lastReportedValue = _filteredValue;
    result.valueChanged = true;
  }

  return result;
}

HOT_PATH GPIO_ADC_IRAM AdcSampleResult GpioAdc::sample(unsigned long nowMs) {
  AdcSampleResult result;
  if (UNLIKELY(!_attached || _pin < 0)) {
    return result;
  }

  if (LIKELY(!uniuno::asm_opt::is_timer_expired(nowMs, _lastSampleTime + _sampleIntervalMs))) {
    result.value = _filteredValue;
    result.thresholdState = _thresholdState;
    return result;
  }

  const uint16_t raw = readHardwareSample();
  return processReading(raw, nowMs, false);
}

HOT_PATH GPIO_ADC_IRAM AdcSampleResult GpioAdc::readNow(unsigned long nowMs) {
  AdcSampleResult result;
  if (UNLIKELY(!_attached || _pin < 0)) {
    return result;
  }

  // Cancel any in-flight async burst before doing an immediate fresh sample
  abortAsyncBurst();

  // Immediate fresh reading bypasses EMA lag and deadband so on-demand queries reflect true live level
  return processReading(readHardwareSample(), nowMs, true);
}
