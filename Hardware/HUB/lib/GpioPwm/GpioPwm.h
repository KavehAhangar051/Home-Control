#ifndef GPIO_PWM_H
#define GPIO_PWM_H

#include <Arduino.h>
#include <BoardGpio.h>
#include <Optimization/CompilerTraits.h>
#include <Optimization/XtensaAnalogAsm.h>
#include <cstdint>

// Direct LEDC hardware register fast-path (~10 CPU cycles, zero Arduino HAL/Flash call):
// - ESP32 Classic: two-group LEDC.channel_group[] (<soc/ledc_struct.h>)
// - ESP32-S3:      single 8-channel Low-Speed group via <soc/ledc_reg.h> stride registers
#if defined(ESP32) && __has_include(<soc/ledc_struct.h>) && !defined(CONFIG_IDF_TARGET_ESP32S3)
#define GPIO_PWM_DIRECT_REG_CLASSIC 1
#define GPIO_PWM_DIRECT_REG_S3 0
#elif defined(ESP32) && defined(CONFIG_IDF_TARGET_ESP32S3) && __has_include(<soc/ledc_reg.h>)
#include <soc/soc.h>
#include <soc/ledc_reg.h>
#if (defined(LEDC_LSCH0_CONF0_REG) && defined(LEDC_LSCH1_CONF0_REG) && defined(LEDC_LSCH0_DUTY_REG) &&                 \
     defined(LEDC_LSCH0_CONF1_REG) && defined(LEDC_PARA_UP_LSCH0)) ||                                                  \
    (defined(LEDC_CH0_CONF0_REG) && defined(LEDC_CH1_CONF0_REG) && defined(LEDC_CH0_DUTY_REG) &&                       \
     defined(LEDC_CH0_CONF1_REG) && defined(LEDC_PARA_UP_CH0))
#define GPIO_PWM_DIRECT_REG_CLASSIC 0
#define GPIO_PWM_DIRECT_REG_S3 1
#else
#define GPIO_PWM_DIRECT_REG_CLASSIC 0
#define GPIO_PWM_DIRECT_REG_S3 0
#endif
#else
#define GPIO_PWM_DIRECT_REG_CLASSIC 0
#define GPIO_PWM_DIRECT_REG_S3 0
#endif

#define GPIO_PWM_DIRECT_REG (GPIO_PWM_DIRECT_REG_CLASSIC || GPIO_PWM_DIRECT_REG_S3)

/**
 * @class GpioPwm
 * @brief Ultra-fast, zero-heap, inline-embeddable ESP32 LEDC PWM output driver.
 *
 * Optimization architecture:
 * - Zero dynamic allocation (embedded inline inside PinEntry)
 * - Dual Arduino-ESP32 Core v2.x & Core v3.x support with O(1) Xtensa `nsau` bitmask channel allocator
 *   (prioritizes High-Speed LEDC channels 0..7 on ESP32 Classic)
 * - Direct LEDC hardware register fast-path on BOTH ESP32 Classic and ESP32-S3 (~10 cycles/update)
 * - Inline 3-cycle deduplication fast-exit on setValue()/setState() (zero Flash call8 when unchanged)
 * - Branchless Xtensa LX6/LX7 ASM (MAX/MIN/MOVEQZ) for zero 5-stage pipeline flushes
 * - IRAM_ATTR placement on out-of-line hardware update path (zero SPI Flash cache misses)
 */
class GpioPwm {
public:
  static constexpr uint8_t DEFAULT_RESOLUTION = 8;
  static constexpr uint8_t MIN_RESOLUTION = 8;
  static constexpr uint8_t MAX_RESOLUTION = 12;
  static constexpr uint16_t DEFAULT_FREQUENCY = 5000;
  static constexpr uint16_t MIN_FREQUENCY = 100;
  static constexpr uint16_t MAX_FREQUENCY = 40000;

  // --------------------------------------------------------------------------
  // Chip-specific PWM constraints (ESP32 Classic vs ESP32-S3)
  // --------------------------------------------------------------------------
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  static constexpr uint8_t MAX_LEDC_CHANNELS = 8;
#else
  // ESP32 (Classic): GPIO 6..11 are internal SPI flash; 34/35/36/39 are input-only.
  static constexpr uint64_t INVALID_PWM_PIN_MASK =
      (0x3FULL << 6) | (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
  static constexpr uint8_t MAX_LEDC_CHANNELS = 16;
#endif

  GpioPwm();
  GpioPwm(int8_t pin, uint8_t resolution = DEFAULT_RESOLUTION, uint16_t frequency = DEFAULT_FREQUENCY,
          bool activeHigh = true);

  HOT_PATH FORCE_INLINE static constexpr bool isValidPwmPin(int pin) {
#if defined(CONFIG_IDF_TARGET_ESP32S3)
    return uniuno::isBoardGpioAvailable(pin);
#else
    return uniuno::isBoardGpioAvailable(pin) && ((INVALID_PWM_PIN_MASK >> pin) & 1ULL) == 0;
#endif
  }

  /**
   * @brief Clamp requested bit resolution into supported LEDC range [8..12].
   */
  HOT_PATH FORCE_INLINE static constexpr uint8_t normalizeResolution(int resolution) {
    return (resolution < MIN_RESOLUTION)
               ? MIN_RESOLUTION
               : ((resolution > MAX_RESOLUTION) ? MAX_RESOLUTION : static_cast<uint8_t>(resolution));
  }

  /**
   * @brief Clamp requested PWM carrier frequency into safe LEDC range [100..40000] Hz.
   */
  HOT_PATH FORCE_INLINE static constexpr uint16_t normalizeFrequency(int frequency) {
    return (frequency < MIN_FREQUENCY)
               ? MIN_FREQUENCY
               : ((frequency > MAX_FREQUENCY) ? MAX_FREQUENCY : static_cast<uint16_t>(frequency));
  }

  // Configure pin parameters prior to begin()
  void configure(int8_t pin, uint8_t resolution = DEFAULT_RESOLUTION, uint16_t frequency = DEFAULT_FREQUENCY,
                 bool activeHigh = true);

  // Attach LEDC peripheral, cache direct hardware register pointers, and initialize to OFF (0)
  bool begin();

  // Drive output to 0, detach LEDC peripheral, and release channel
  void end();

  // Set exact PWM duty cycle (branchless Xtensa clamp + 3-cycle inline fast-exit when unchanged)
  HOT_PATH FORCE_INLINE void setValue(uint16_t value) {
    const uint16_t clamped = uniuno::xtensa_asm::asm_clamp_u16(static_cast<int32_t>(value), 0, _maxDuty);
    if (UNLIKELY(clamped == _value && _lastHwDuty != HW_DUTY_UNSET)) {
      return;
    }
    _value = clamped;
    if (LIKELY(clamped > 0)) {
      _lastNonZeroValue = clamped;
    }
    updateHardware();
  }

  /**
   * @brief Start a non-blocking hardware LEDC duty ramp to `targetValue` over `durationMs`.
   *        Runs 100% in silicon (zero CPU per step, zero jitter). Any subsequent setValue()/end()
   *        overrides the in-flight ramp immediately because `_lastHwDuty` is invalidated.
   * @return true if the hardware LEDC fade was started; false if unsupported or unattached.
   */
  bool startHardwareFade(uint16_t targetValue, uint32_t durationMs);

  // Digital ON/OFF control: ON restores _lastNonZeroValue (always in [1.._maxDuty]), OFF sets duty to 0
  HOT_PATH FORCE_INLINE void setState(bool on) {
    const uint16_t target = on ? _lastNonZeroValue : static_cast<uint16_t>(0U);
    if (UNLIKELY(target == _value && _lastHwDuty != HW_DUTY_UNSET)) {
      return;
    }
    _value = target;
    updateHardware();
  }

  HOT_PATH FORCE_INLINE void turnOn() { setState(true); }
  HOT_PATH FORCE_INLINE void turnOff() { setState(false); }
  HOT_PATH FORCE_INLINE void toggle() { setState(_value == 0); }

  // 1-cycle cached load (zero runtime bit-shift)
  HOT_PATH FORCE_INLINE uint16_t getMaxDuty() const { return _maxDuty; }

  // 2-cycle branchless Xtensa MAX/MIN clamp
  HOT_PATH FORCE_INLINE uint16_t clampValue(int32_t value) const {
    return uniuno::xtensa_asm::asm_clamp_u16(value, 0, _maxDuty);
  }

  HOT_PATH FORCE_INLINE uint16_t getValue() const { return _value; }
  HOT_PATH FORCE_INLINE uint16_t getLastNonZeroValue() const { return _lastNonZeroValue; }
  HOT_PATH FORCE_INLINE bool getState() const { return _value > 0; }
  HOT_PATH FORCE_INLINE int8_t getPin() const { return _pin; }
  HOT_PATH FORCE_INLINE int8_t getChannel() const { return _channel; }
  HOT_PATH FORCE_INLINE uint8_t getResolution() const { return _resolution; }
  HOT_PATH FORCE_INLINE uint16_t getFrequency() const { return _frequency; }
  HOT_PATH FORCE_INLINE bool isAttached() const { return _attached; }
  HOT_PATH FORCE_INLINE bool isUsingDirectRegisters() const {
#if GPIO_PWM_DIRECT_REG
    return _regDuty != nullptr;
#else
    return false;
#endif
  }

  // Diagnostic / test helper: active LEDC channel mask
  static uint16_t getAllocatedChannelMask();

private:
  enum : uint16_t { HW_DUTY_UNSET = 0xFFFFU };

#if GPIO_PWM_DIRECT_REG
  // Precomputed LEDC hardware register pointers (Space-for-Time optimization on ESP32 Classic & ESP32-S3)
  volatile uint32_t* _regDuty;
  volatile uint32_t* _regConf1;
  volatile uint32_t* _regConf0; // Low-Speed channels (8..15 on Classic; all 0..7 on ESP32-S3)
  uint32_t _conf0UpdateVal;
#endif

  uint16_t _frequency;
  uint16_t _maxDuty;
  uint16_t _value;
  uint16_t _lastNonZeroValue;
  uint16_t _lastHwDuty;
  int8_t _pin;
  int8_t _channel;
  uint8_t _resolution;
  bool _activeHigh : 1;
  bool _attached : 1;

  static uint16_t _channelMask;

  static int8_t allocateChannel();
  static void releaseChannel(int8_t channel);
  HOT_PATH void updateHardware();
};

#endif // GPIO_PWM_H
