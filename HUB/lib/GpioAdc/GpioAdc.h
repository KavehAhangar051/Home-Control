#ifndef GPIO_ADC_H
#define GPIO_ADC_H

#include <Arduino.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <cstdint>

// Direct non-blocking SAR1 hardware trigger (~4 CPU cycles, zero blocking analogRead() stall):
// - ESP32 Classic: SENS.sar_meas_start1 / sar_read_ctrl / sar_slave_addr1 (<soc/sens_struct.h>)
// - ESP32-S3:      SENS_SAR_MEAS1_CTRL2_REG / SENS_SAR_READER1_CTRL_REG (<soc/sens_reg.h>)
// Both paths include a boot-time self-check and bounded 2ms timeout fallback to portable analogRead().
#if defined(ESP32) && __has_include(<soc/sens_struct.h>) && !defined(CONFIG_IDF_TARGET_ESP32S3)
#include <soc/sens_struct.h>
#define GPIO_ADC_DIRECT_SAR1_CLASSIC 1
#define GPIO_ADC_DIRECT_SAR1_S3 0
#elif defined(ESP32) && defined(CONFIG_IDF_TARGET_ESP32S3) && __has_include(<soc/sens_reg.h>)
#include <soc/soc.h>
#include <soc/sens_reg.h>
#if defined(SENS_SAR_MEAS1_CTRL2_REG) && defined(SENS_MEAS1_DONE_SAR) && defined(SENS_MEAS1_START_SAR) &&              \
    defined(SENS_MEAS1_START_FORCE) && defined(SENS_SAR1_EN_PAD_FORCE) && defined(SENS_SAR1_EN_PAD_S)
#define GPIO_ADC_DIRECT_SAR1_CLASSIC 0
#define GPIO_ADC_DIRECT_SAR1_S3 1
#else
#define GPIO_ADC_DIRECT_SAR1_CLASSIC 0
#define GPIO_ADC_DIRECT_SAR1_S3 0
#endif
#else
#define GPIO_ADC_DIRECT_SAR1_CLASSIC 0
#define GPIO_ADC_DIRECT_SAR1_S3 0
#endif

#define GPIO_ADC_DIRECT_SAR1 (GPIO_ADC_DIRECT_SAR1_CLASSIC || GPIO_ADC_DIRECT_SAR1_S3)

/**
 * @struct AdcSampleResult
 * @brief Lightweight value-returned result from GpioAdc::sample() / readNow() / pollAsyncBurst().
 */
struct AdcSampleResult {
  uint16_t value;
  bool sampled : 1;          // True when hardware ADC burst finished during this call
  bool valueChanged : 1;     // True when filtered value crossed deltaThreshold or hit rail
  bool thresholdChanged : 1; // True when Schmitt-trigger logical state flipped
  bool thresholdState : 1;   // Current logical state (true = HIGH, false = LOW)

  AdcSampleResult() : value(0), sampled(false), valueChanged(false), thresholdChanged(false), thresholdState(false) {}
};

/**
 * @class GpioAdc
 * @brief Ultra-fast, zero-heap, non-blocking ESP32 / ESP32-S3 ADC1 analog input driver.
 *
 * Optimization architecture:
 * - Zero dynamic allocation (embedded inline inside PinEntry; 28B single cache line on ESP32-S3)
 * - Strictly validates WiFi-safe ADC1 pins (ESP32-S3: GPIO 1..10; Classic: GPIO 32,33,34,35,36,39)
 * - Non-blocking asynchronous 4x oversampling pipeline (startAsyncBurst / pollAsyncBurst):
 *   * ESP32 Classic & ESP32-S3: direct SAR1 hardware trigger (~4 CPU cycles, zero loop() stall)
 *   * Automatic safe fallback to time-sliced 1-sample-per-tick analogRead() if needed
 * - Combined single-shift oversample averaging + resolution scaling (`_osTotalShift`)
 * - Branchless Xtensa LX6/LX7 ASM DSP (EMA + rail snap, Schmitt-trigger hysteresis, abs-diff)
 * - Compatible with both Arduino-ESP32 Core v2.x and Core v3.x
 */
class GpioAdc {
public:
  static constexpr uint8_t DEFAULT_RESOLUTION = 12;
  static constexpr uint8_t MIN_RESOLUTION = 8;
  static constexpr uint8_t MAX_RESOLUTION = 12;

  static constexpr uint16_t DEFAULT_SAMPLE_INTERVAL_MS = 500;
  static constexpr uint16_t MIN_SAMPLE_INTERVAL_MS = 50;
  static constexpr uint16_t MAX_SAMPLE_INTERVAL_MS = 60000;

  static constexpr uint16_t DEFAULT_DELTA_THRESHOLD = 40;
  static constexpr uint16_t MIN_DELTA_THRESHOLD = 1;
  static constexpr uint16_t MAX_ADC_VALUE = 4095;

  static constexpr uint8_t OVERSAMPLE_COUNT = 4;

  // --------------------------------------------------------------------------
  // Chip-specific ADC1 constraints (ESP32 Classic vs ESP32-S3)
  // --------------------------------------------------------------------------
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  // ESP32-S3 ADC1 spans GPIO 1..10, with ADC1_CHn mapped directly onto GPIO (n+1):
  // GPIO1=CH0, GPIO2=CH1, ... GPIO10=CH9.
  static constexpr uint64_t VALID_ADC1_PIN_MASK = (0x3FFULL << 1); // GPIO 1..10
  static constexpr uint8_t MAX_ADC1_CHANNELS = 10;
#else
  // ESP32 (Classic) WiFi-safe ADC1 GPIO pins (ADC1_CH0, CH3, CH4, CH5, CH6, CH7):
  // GPIO 32, 33, 34, 35, 36 (VP), 39 (VN).
  static constexpr uint64_t VALID_ADC1_PIN_MASK =
      (1ULL << 32) | (1ULL << 33) | (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
  static constexpr uint8_t MAX_ADC1_CHANNELS = 8;
#endif

  GpioAdc();
  GpioAdc(int8_t pin, uint8_t resolution = DEFAULT_RESOLUTION, uint16_t sampleIntervalMs = DEFAULT_SAMPLE_INTERVAL_MS,
          uint16_t deltaThreshold = DEFAULT_DELTA_THRESHOLD, uint16_t highThreshold = 0, uint16_t lowThreshold = 0);

  /**
   * @brief Branchless 2-cycle ESP32 / ESP32-S3 ADC1 pin safety check (UB-safe for all int values).
   */
  HOT_PATH FORCE_INLINE static constexpr bool isValidAdcPin(int pin) {
    return (static_cast<unsigned int>(pin) < 64U) &&
           (((VALID_ADC1_PIN_MASK >> static_cast<unsigned int>(pin)) & 1ULL) != 0ULL);
  }

  /**
   * @brief O(1) mapping ESP32 / ESP32-S3 GPIO -> ADC1 hardware channel, or -1.
   */
  HOT_PATH FORCE_INLINE static int8_t pinToAdc1Channel(int pin) {
#if defined(CONFIG_IDF_TARGET_ESP32S3)
    // On ESP32-S3 ADC1_CHn maps directly onto GPIO (n+1): GPIO1=CH0 ... GPIO10=CH9.
    if (UNLIKELY(pin < 1 || pin > 10)) return -1;
    return static_cast<int8_t>(pin - 1);
#else
    if (UNLIKELY(pin < 32 || pin >= 40)) return -1;
    static constexpr int8_t LUT[8] = {
        4,  // GPIO 32 -> ADC1_CH4
        5,  // GPIO 33 -> ADC1_CH5
        6,  // GPIO 34 -> ADC1_CH6
        7,  // GPIO 35 -> ADC1_CH7
        0,  // GPIO 36 -> ADC1_CH0 (VP)
        -1, // GPIO 37 (not exposed on devkit)
        -1, // GPIO 38 (not exposed on devkit)
        3   // GPIO 39 -> ADC1_CH3 (VN)
    };
    return LUT[pin - 32];
#endif
  }

  /**
   * @brief 3-cycle direct hardware check for SAR1 conversion completion (zero millis/HAL overhead).
   */
  HOT_PATH FORCE_INLINE static bool isSar1HardwareReady() {
#if GPIO_ADC_DIRECT_SAR1_CLASSIC
    return (SENS.sar_meas_start1.val & (1UL << 16)) != 0UL;
#elif GPIO_ADC_DIRECT_SAR1_S3
    return (REG_READ(SENS_SAR_MEAS1_CTRL2_REG) & SENS_MEAS1_DONE_SAR) != 0UL;
#else
    return true;
#endif
  }

  /**
   * @brief Clamp requested ADC bit resolution into supported range [8..12].
   */
  HOT_PATH FORCE_INLINE static constexpr uint8_t normalizeResolution(int resolution) {
    return (resolution < MIN_RESOLUTION)
               ? MIN_RESOLUTION
               : ((resolution > MAX_RESOLUTION) ? MAX_RESOLUTION : static_cast<uint8_t>(resolution));
  }

  /**
   * @brief Clamp sampling interval into safe range [50..60000] ms.
   */
  HOT_PATH FORCE_INLINE static constexpr uint16_t normalizeSampleInterval(int intervalMs) {
    return (intervalMs < MIN_SAMPLE_INTERVAL_MS)
               ? MIN_SAMPLE_INTERVAL_MS
               : ((intervalMs > MAX_SAMPLE_INTERVAL_MS) ? MAX_SAMPLE_INTERVAL_MS : static_cast<uint16_t>(intervalMs));
  }

  /**
   * @brief Maximum raw count for a given bit resolution.
   */
  HOT_PATH FORCE_INLINE static constexpr uint16_t maxValueForResolution(uint8_t resolution) {
    return static_cast<uint16_t>((1UL << normalizeResolution(resolution)) - 1UL);
  }

  /**
   * @brief Clamp change deadband threshold into [1..maxValueForResolution(res)].
   */
  HOT_PATH FORCE_INLINE static constexpr uint16_t normalizeDelta(int delta, uint8_t resolution = DEFAULT_RESOLUTION) {
    return (delta < MIN_DELTA_THRESHOLD)
               ? MIN_DELTA_THRESHOLD
               : ((delta > static_cast<int>(maxValueForResolution(resolution))) ? maxValueForResolution(resolution)
                                                                                : static_cast<uint16_t>(delta));
  }

  /**
   * @brief Clamp Schmitt-trigger thresholds to [0..maxValue] and guarantee low <= high.
   */
  HOT_PATH FORCE_INLINE static void normalizeThresholds(uint16_t& highThreshold, uint16_t& lowThreshold,
                                                        uint8_t resolution) {
    const uint16_t maxVal = maxValueForResolution(resolution);
    if (highThreshold > maxVal) highThreshold = maxVal;
    if (highThreshold == 0) {
      lowThreshold = 0;
      return;
    }
    if (lowThreshold > highThreshold) {
      lowThreshold = highThreshold;
    }
  }

  // Configure parameters prior to begin()
  void configure(int8_t pin, uint8_t resolution = DEFAULT_RESOLUTION,
                 uint16_t sampleIntervalMs = DEFAULT_SAMPLE_INTERVAL_MS,
                 uint16_t deltaThreshold = DEFAULT_DELTA_THRESHOLD, uint16_t highThreshold = 0,
                 uint16_t lowThreshold = 0);

  // Update runtime parameters without detaching the pin
  void updateParameters(uint16_t sampleIntervalMs, uint16_t deltaThreshold, uint16_t highThreshold,
                        uint16_t lowThreshold,
                        uint8_t resolution = 0 // 0 = keep current resolution
  );

  // Configure hardware pin attenuation/mode, precompute SAR1 masks, and capture baseline sample
  bool begin();

  // Detach and reset internal state
  void end();

  /**
   * @brief Poll ADC synchronously if sampleIntervalMs has elapsed (standalone/blocking API).
   */
  HOT_PATH AdcSampleResult sample(unsigned long nowMs);

  /**
   * @brief Force an immediate ADC reading regardless of sampleIntervalMs or deltaThreshold.
   */
  HOT_PATH AdcSampleResult readNow(unsigned long nowMs);

  /**
   * @brief Kick off a non-blocking 4x oversampled hardware burst.
   * @return true if burst was started, false if SAR1 is momentarily busy.
   */
  HOT_PATH bool startAsyncBurst();

  /**
   * @brief Poll an active non-blocking 4x oversampled burst.
   * @return true when all 4 oversamples finished and outResult is populated; false while still sampling.
   */
  HOT_PATH bool pollAsyncBurst(unsigned long nowMs, AdcSampleResult& outResult);

  /**
   * @brief Abort an in-flight async burst (used before an urgent on-demand readNow()).
   */
  HOT_PATH FORCE_INLINE void abortAsyncBurst() {
    _burstActive = false;
#if GPIO_ADC_DIRECT_SAR1
    _awaitingTrigger = false;
#endif
    _osSum = 0;
    _osCount = 0;
  }

  HOT_PATH FORCE_INLINE bool isAsyncBurstActive() const { return _burstActive; }
  HOT_PATH FORCE_INLINE uint16_t getMaxValue() const { return _maxValue; }
  HOT_PATH FORCE_INLINE uint16_t getValue() const { return _filteredValue; }
  HOT_PATH FORCE_INLINE uint16_t getLastReportedValue() const { return _lastReportedValue; }
  HOT_PATH FORCE_INLINE bool getThresholdState() const { return _thresholdState; }
  HOT_PATH FORCE_INLINE bool hasThreshold() const { return _highThreshold > 0; }
  HOT_PATH FORCE_INLINE int8_t getPin() const { return _pin; }
  HOT_PATH FORCE_INLINE int8_t getAdc1Channel() const { return _adc1Channel; }
  HOT_PATH FORCE_INLINE uint8_t getResolution() const { return _resolution; }
  HOT_PATH FORCE_INLINE uint16_t getSampleIntervalMs() const { return _sampleIntervalMs; }
  HOT_PATH FORCE_INLINE uint16_t getDeltaThreshold() const { return _deltaThreshold; }
  HOT_PATH FORCE_INLINE uint16_t getHighThreshold() const { return _highThreshold; }
  HOT_PATH FORCE_INLINE uint16_t getLowThreshold() const { return _lowThreshold; }
  HOT_PATH FORCE_INLINE unsigned long getLastSampleTime() const { return _lastSampleTime; }
  HOT_PATH FORCE_INLINE bool isAttached() const { return _attached; }

private:
#if GPIO_ADC_DIRECT_SAR1
  // Precomputed direct SAR1 register write words (zero RMW on trigger)
  uint32_t _sarStartLow;
  uint32_t _sarStartHigh;
  uint32_t _burstStartCycle;
#endif
  unsigned long _lastSampleTime;

  uint16_t _sampleIntervalMs;
  uint16_t _deltaThreshold;
  uint16_t _highThreshold;
  uint16_t _lowThreshold;
  uint16_t _maxValue;
  uint16_t _filteredValue;
  uint16_t _lastReportedValue;
  uint16_t _osSum; // Max 4 * 4095 = 16,380 (fits uint16_t with zero overflow)
  int8_t _pin;
  int8_t _adc1Channel;
  uint8_t _resolution;
  uint8_t _osTotalShift; // Precomputed (2 + (MAX_RESOLUTION - _resolution)) for single-shift average+scale
  uint8_t _osCount;
  bool _thresholdState : 1;
  bool _initialized : 1;
  bool _attached : 1;
  bool _burstActive : 1;
#if GPIO_ADC_DIRECT_SAR1
  bool _awaitingTrigger : 1;
#endif

#if GPIO_ADC_DIRECT_SAR1
  HOT_PATH bool triggerSar1Conversion();
#endif
  HOT_PATH uint16_t readHardwareSample() const;
  HOT_PATH AdcSampleResult processReading(uint16_t rawSample, unsigned long nowMs, bool forceReport);
};

#endif // GPIO_ADC_H
