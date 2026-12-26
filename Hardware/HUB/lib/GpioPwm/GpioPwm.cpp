#include "GpioPwm.h"
#include <Optimization/XtensaPinAsm.h>

#if defined(ESP32) && __has_include(<esp_arduino_version.h>)
#include <esp_arduino_version.h>
#endif

#if defined(ESP32) && __has_include(<driver/ledc.h>) && !defined(UNIUNO_NATIVE_TEST)
#include <driver/ledc.h>
#define GPIO_PWM_HAS_HW_FADE 1
#else
#define GPIO_PWM_HAS_HW_FADE 0
#endif

#if GPIO_PWM_DIRECT_REG_CLASSIC
#include <soc/ledc_struct.h>
#endif

#if (defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)) || defined(UNIUNO_TEST_ESP32_CORE_V3)
#define GPIO_PWM_USE_LEDC_V3 1
#else
#define GPIO_PWM_USE_LEDC_V3 0
#endif

#if defined(ESP32) || defined(UNIUNO_TEST_ESP32_LEDC)
#define GPIO_PWM_HAS_ESP32_LEDC 1
#else
#define GPIO_PWM_HAS_ESP32_LEDC 0
#endif

#ifdef ESP32
#define GPIO_PWM_IRAM IRAM_ATTR
#else
#define GPIO_PWM_IRAM
#endif

namespace {
#if GPIO_PWM_DIRECT_REG
// ESP32 / ESP32-S3 LEDC conf1 constant for immediate non-fading duty latch:
// duty_scale = 0 (bits 0..9), duty_cycle = 1 (bit 10), duty_num = 1 (bit 20),
// duty_inc = 1 (bit 30), duty_start = 1 (bit 31).
constexpr uint32_t LEDC_CONF1_START_NOW = (1UL << 31) | (1UL << 30) | (1UL << 20) | (1UL << 10);
constexpr uint32_t LEDC_CONF1_DUTY_START_MASK = (1UL << 31);
constexpr uint32_t LEDC_CONF0_SIG_OUT_EN_MASK = (1UL << 2);
constexpr uint32_t LEDC_CONF0_LS_UPDATE_MASK = (1UL << 4);
#endif
#if GPIO_PWM_DIRECT_REG_S3
#if defined(LEDC_LSCH0_CONF0_REG) && defined(LEDC_LSCH1_CONF0_REG) && defined(LEDC_LSCH0_DUTY_REG) &&                  \
    defined(LEDC_LSCH0_CONF1_REG) && defined(LEDC_PARA_UP_LSCH0)
constexpr uint32_t LEDC_S3_CONF0_BASE = LEDC_LSCH0_CONF0_REG;
constexpr uint32_t LEDC_S3_STRIDE = LEDC_LSCH1_CONF0_REG - LEDC_LSCH0_CONF0_REG;
constexpr uint32_t LEDC_S3_DUTY_BASE = LEDC_LSCH0_DUTY_REG;
constexpr uint32_t LEDC_S3_CONF1_BASE = LEDC_LSCH0_CONF1_REG;
constexpr uint32_t LEDC_S3_PARA_UP_MASK = LEDC_PARA_UP_LSCH0;
#else
constexpr uint32_t LEDC_S3_CONF0_BASE = LEDC_CH0_CONF0_REG;
constexpr uint32_t LEDC_S3_STRIDE = LEDC_CH1_CONF0_REG - LEDC_CH0_CONF0_REG;
constexpr uint32_t LEDC_S3_DUTY_BASE = LEDC_CH0_DUTY_REG;
constexpr uint32_t LEDC_S3_CONF1_BASE = LEDC_CH0_CONF1_REG;
constexpr uint32_t LEDC_S3_PARA_UP_MASK = LEDC_PARA_UP_CH0;
#endif
#endif
} // namespace

uint16_t GpioPwm::_channelMask = 0;

GpioPwm::GpioPwm()
    :
#if GPIO_PWM_DIRECT_REG
      _regDuty(nullptr),
      _regConf1(nullptr),
      _regConf0(nullptr),
      _conf0UpdateVal(0),
#endif
      _frequency(DEFAULT_FREQUENCY),
      _maxDuty(static_cast<uint16_t>((1UL << DEFAULT_RESOLUTION) - 1UL)),
      _value(0),
      _lastNonZeroValue(static_cast<uint16_t>((1UL << DEFAULT_RESOLUTION) - 1UL)),
      _lastHwDuty(HW_DUTY_UNSET),
      _pin(-1),
      _channel(-1),
      _resolution(DEFAULT_RESOLUTION),
      _activeHigh(true),
      _attached(false) {
}

GpioPwm::GpioPwm(int8_t pin, uint8_t resolution, uint16_t frequency, bool activeHigh)
    :
#if GPIO_PWM_DIRECT_REG
      _regDuty(nullptr),
      _regConf1(nullptr),
      _regConf0(nullptr),
      _conf0UpdateVal(0),
#endif
      _frequency(normalizeFrequency(frequency)),
      _maxDuty(0),
      _value(0),
      _lastNonZeroValue(0),
      _lastHwDuty(HW_DUTY_UNSET),
      _pin(pin),
      _channel(-1),
      _resolution(normalizeResolution(resolution)),
      _activeHigh(activeHigh),
      _attached(false) {
  _maxDuty = static_cast<uint16_t>((1UL << _resolution) - 1UL);
  _lastNonZeroValue = _maxDuty;
}

void GpioPwm::configure(int8_t pin, uint8_t resolution, uint16_t frequency, bool activeHigh) {
  if (_attached) {
    end();
  }
  _pin = pin;
  _resolution = normalizeResolution(resolution);
  _frequency = normalizeFrequency(frequency);
  _maxDuty = static_cast<uint16_t>((1UL << _resolution) - 1UL);
  _activeHigh = activeHigh;
  _value = 0;
  _lastNonZeroValue = _maxDuty;
  _lastHwDuty = HW_DUTY_UNSET;
}

uint16_t GpioPwm::getAllocatedChannelMask() {
  return _channelMask;
}

int8_t GpioPwm::allocateChannel() {
  const uint32_t validMask = (1UL << MAX_LEDC_CHANNELS) - 1UL;
  const uint32_t freeMask = static_cast<uint32_t>(~_channelMask) & validMask;
  if (UNLIKELY(freeMask == 0U)) {
    return -1;
  }
  // Hardware Xtensa `nsau` always selects lowest free bit first -> High-Speed channels 0..7 prioritized!
  const uint8_t ch = uniuno::xtensa_asm::asm_ctz32(freeMask);
  _channelMask |= static_cast<uint16_t>(1U << ch);
  return static_cast<int8_t>(ch);
}

void GpioPwm::releaseChannel(int8_t channel) {
  if (channel >= 0 && channel < MAX_LEDC_CHANNELS) {
    _channelMask &= static_cast<uint16_t>(~(1U << channel));
  }
}

bool GpioPwm::begin() {
  if (UNLIKELY(!isValidPwmPin(_pin))) {
    return false;
  }

  if (_attached) {
    end();
  }

  _maxDuty = static_cast<uint16_t>((1UL << _resolution) - 1UL);
  _value = 0;
  _lastHwDuty = HW_DUTY_UNSET;
  if (_lastNonZeroValue == 0 || _lastNonZeroValue > _maxDuty) {
    _lastNonZeroValue = _maxDuty;
  }

#if GPIO_PWM_DIRECT_REG
  _regDuty = nullptr;
  _regConf1 = nullptr;
  _regConf0 = nullptr;
  _conf0UpdateVal = 0;
#endif

#if GPIO_PWM_HAS_ESP32_LEDC
  const int8_t ch = allocateChannel();
  if (UNLIKELY(ch < 0)) {
    return false;
  }
  _channel = ch;

#if GPIO_PWM_USE_LEDC_V3
  if (UNLIKELY(!ledcAttachChannel(static_cast<uint8_t>(_pin), static_cast<uint32_t>(_frequency), _resolution,
                                  static_cast<uint8_t>(_channel)))) {
    releaseChannel(_channel);
    _channel = -1;
    return false;
  }
  // One-time HAL prime ensures sig_out_en=1, hpoint=0, and driver shadow state are initialized.
  const uint16_t initialHwDuty = uniuno::xtensa_asm::asm_active_low_duty(0, _maxDuty, _activeHigh);
  ledcWrite(static_cast<uint8_t>(_pin), initialHwDuty);
#else
  const double actualFreq = ledcSetup(static_cast<uint8_t>(_channel), _frequency, _resolution);
  if (UNLIKELY(actualFreq <= 0.0)) {
    releaseChannel(_channel);
    _channel = -1;
    return false;
  }
  ledcAttachPin(static_cast<uint8_t>(_pin), static_cast<uint8_t>(_channel));
  const uint16_t initialHwDuty = uniuno::xtensa_asm::asm_active_low_duty(0, _maxDuty, _activeHigh);
  ledcWrite(static_cast<uint8_t>(_channel), initialHwDuty);
#endif

#if GPIO_PWM_DIRECT_REG_CLASSIC
  // Precompute direct hardware register pointers (Space-for-Time optimization).
  // Channels 0..7 are High-Speed (group 0) -> only 2 register stores per duty update!
  // Channels 8..15 are Low-Speed (group 1) -> 3 register stores (adds conf0 ls_update).
  const uint8_t group = static_cast<uint8_t>(_channel >> 3);
  const uint8_t chInGroup = static_cast<uint8_t>(_channel & 0x07);
  auto& hwCh = LEDC.channel_group[group].channel[chInGroup];
  _regDuty = &hwCh.duty.val;
  _regConf1 = &hwCh.conf1.val;
  if (group != 0) {
    _regConf0 = &hwCh.conf0.val;
    _conf0UpdateVal = hwCh.conf0.val | LEDC_CONF0_SIG_OUT_EN_MASK | LEDC_CONF0_LS_UPDATE_MASK;
  }
#elif GPIO_PWM_DIRECT_REG_S3
  // ESP32-S3 single 8-channel Low-Speed LEDC group: direct register writes (~10 cycles)
  // bypass Arduino ledcWrite() Flash/mutex/HAL overhead while latching double-buffered conf0.
  const uint32_t chOffset = static_cast<uint32_t>(_channel) * LEDC_S3_STRIDE;
  _regDuty = reinterpret_cast<volatile uint32_t*>(LEDC_S3_DUTY_BASE + chOffset);
  _regConf1 = reinterpret_cast<volatile uint32_t*>(LEDC_S3_CONF1_BASE + chOffset);
  _regConf0 = reinterpret_cast<volatile uint32_t*>(LEDC_S3_CONF0_BASE + chOffset);
  _conf0UpdateVal = (*_regConf0) | LEDC_CONF0_SIG_OUT_EN_MASK | LEDC_S3_PARA_UP_MASK;
#endif

  _lastHwDuty = initialHwDuty;
#else
  pinMode(_pin, OUTPUT);
  _channel = -1;
#endif

  _attached = true;
#if !GPIO_PWM_HAS_ESP32_LEDC
  updateHardware();
#endif
  return true;
}

void GpioPwm::end() {
  if (!_attached) {
    return;
  }

  _value = 0;
  updateHardware();

#if GPIO_PWM_HAS_ESP32_LEDC
#if GPIO_PWM_USE_LEDC_V3
  ledcDetach(static_cast<uint8_t>(_pin));
#else
  if (_channel >= 0) {
    ledcDetachPin(static_cast<uint8_t>(_pin));
  }
#endif
  if (_channel >= 0) {
    releaseChannel(_channel);
    _channel = -1;
  }
#else
  if (_pin >= 0) {
    digitalWrite(_pin, _activeHigh ? LOW : HIGH);
  }
#endif

#if GPIO_PWM_DIRECT_REG
  _regDuty = nullptr;
  _regConf1 = nullptr;
  _regConf0 = nullptr;
  _conf0UpdateVal = 0;
#endif
  _lastHwDuty = HW_DUTY_UNSET;
  _attached = false;
}

GPIO_PWM_IRAM bool GpioPwm::startHardwareFade(uint16_t targetValue, uint32_t durationMs) {
#if GPIO_PWM_HAS_HW_FADE
  if (UNLIKELY(!_attached || _channel < 0 || durationMs == 0UL)) {
    return false;
  }

  static bool s_fadeFuncInstalled = false;
  if (UNLIKELY(!s_fadeFuncInstalled)) {
    const esp_err_t installErr = ledc_fade_func_install(0);
    if (installErr != ESP_OK && installErr != ESP_ERR_INVALID_STATE) {
      return false;
    }
    s_fadeFuncInstalled = true;
  }

  const uint16_t clamped = uniuno::xtensa_asm::asm_clamp_u16(static_cast<int32_t>(targetValue), 0, _maxDuty);
  const uint16_t hwDuty = uniuno::xtensa_asm::asm_active_low_duty(clamped, _maxDuty, _activeHigh);
#if defined(SOC_LEDC_SUPPORT_HS_MODE) && SOC_LEDC_SUPPORT_HS_MODE
  const ledc_mode_t mode = (_channel < 8) ? LEDC_HIGH_SPEED_MODE : LEDC_LOW_SPEED_MODE;
  const ledc_channel_t ch = static_cast<ledc_channel_t>(_channel & 0x07);
#else
  const ledc_mode_t mode = LEDC_LOW_SPEED_MODE;
  const ledc_channel_t ch = static_cast<ledc_channel_t>(_channel);
#endif
  const int maxTimeMs = (durationMs > 0x7FFFFFFFUL) ? 0x7FFFFFFF : static_cast<int>(durationMs);
  if (ledc_set_fade_with_time(mode, ch, static_cast<uint32_t>(hwDuty), maxTimeMs) != ESP_OK) {
    return false;
  }
  if (ledc_fade_start(mode, ch, LEDC_FADE_NO_WAIT) != ESP_OK) {
    return false;
  }

  _value = clamped;
  if (clamped > 0U) {
    _lastNonZeroValue = clamped;
  }
  // Invalidate cached register duty so any manual setValue()/end() immediately overrides the silicon ramp.
  _lastHwDuty = HW_DUTY_UNSET;
  return true;
#else
  (void)targetValue;
  (void)durationMs;
  return false;
#endif
}

HOT_PATH GPIO_PWM_IRAM void GpioPwm::updateHardware() {
  if (UNLIKELY(!_attached || _pin < 0)) {
    return;
  }

  // Branchless active-high / active-low polarity transform (2 cycles, zero pipeline flush)
  const uint16_t hwDuty = uniuno::xtensa_asm::asm_active_low_duty(_value, _maxDuty, _activeHigh);

  // Hardware deduplication: skip APB peripheral bus write if duty is already latched (2 cycles)
  if (UNLIKELY(_lastHwDuty == hwDuty)) {
    return;
  }
  _lastHwDuty = hwDuty;

#if GPIO_PWM_DIRECT_REG
  if (LIKELY(_regDuty != nullptr)) {
    // Branchless ESP32 21.4 fixed-point duty with full-ON (maxDuty -> maxDuty + 1) rule (4 cycles)
    const uint32_t dutyFixed = uniuno::xtensa_asm::asm_ledc_duty_fixed(hwDuty, _maxDuty);

    // Respect ESP32 silicon erratum: wait if previous duty_start latch is still active (bounded guard)
    uint32_t guard = 256;
    while (UNLIKELY((*_regConf1 & LEDC_CONF1_DUTY_START_MASK) != 0UL) && --guard) {
    }

    *_regDuty = dutyFixed;
    *_regConf1 = LEDC_CONF1_START_NOW;
    if (UNLIKELY(_regConf0 != nullptr)) {
      *_regConf0 = _conf0UpdateVal;
    }
    return;
  }
#endif

#if GPIO_PWM_HAS_ESP32_LEDC
#if GPIO_PWM_USE_LEDC_V3
  ledcWrite(static_cast<uint8_t>(_pin), hwDuty);
#else
  if (LIKELY(_channel >= 0)) {
    ledcWrite(static_cast<uint8_t>(_channel), hwDuty);
  }
#endif
#else
  // Scale to 8-bit for generic Arduino fallback
  const uint8_t scaled =
      (_resolution > 8) ? static_cast<uint8_t>(hwDuty >> (_resolution - 8)) : static_cast<uint8_t>(hwDuty);
  analogWrite(_pin, scaled);
#endif
}
