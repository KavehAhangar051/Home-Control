#ifndef GPIO_SWITCH_H
#define GPIO_SWITCH_H

#include <Arduino.h>
#include <Optimization/CompilerTraits.h>
#include <cstdint>

#if defined(ESP32) && __has_include(<soc/gpio_reg.h>)
#include <soc/gpio_reg.h>
#define GPIO_SWITCH_DIRECT_REG 1
#else
#define GPIO_SWITCH_DIRECT_REG 0
#endif

/**
 * @class GpioSwitch
 * @brief Ultra-fast, zero-heap digital output switch driver (embedded inline in PinEntry).
 *
 * Optimization architecture:
 * - Space-for-Time direct ESP32 GPIO W1TS/W1TC register pointers + pre-shifted bitmask
 *   (costs 0 extra bytes in PinEntry because GpioSwitch shares PinEntry's driver union)
 * - Polarity-swapped register pointers (_regOn / _regOff) eliminate runtime _activeHigh
 *   branching, bank checks (pin < 32), bit shifts, and Arduino digitalWrite()/periman overhead
 * - Inline hot paths (setState / turnOn / turnOff / toggle / getState) eliminate Flash call8
 */
class GpioSwitch {
public:
  // سازنده پیش‌فرض برای استفاده به عنوان Inline Object در ساختارها
  FORCE_INLINE GpioSwitch()
      :
#if GPIO_SWITCH_DIRECT_REG
        _regOn(nullptr),
        _regOff(nullptr),
        _bitMask(0U),
#endif
        _pin(-1),
        _state(false),
        _activeHigh(true) {
  }

  // سازنده: پین فیزیکی و حالت فعال‌بودن پیش‌فرض را دریافت می‌کند
  FORCE_INLINE GpioSwitch(int8_t pin, bool activeHigh = true)
      :
#if GPIO_SWITCH_DIRECT_REG
        _regOn(nullptr),
        _regOff(nullptr),
        _bitMask(0U),
#endif
        _pin(pin),
        _state(false),
        _activeHigh(activeHigh) {
  }

  // تعیین یا تغییر پین
  FORCE_INLINE void setPin(int8_t pin, bool activeHigh = true) {
    _pin = pin;
    _activeHigh = activeHigh;
#if GPIO_SWITCH_DIRECT_REG
    _regOn = nullptr;
    _regOff = nullptr;
    _bitMask = 0U;
#endif
  }

  // راه‌اندازی پین به عنوان خروجی و کش‌کردن رجیستر سخت‌افزاری (مسیر سرد)
  void begin();

  // روشن کردن سوئیچ (~3 CPU cycles via direct W1TS/W1TC store)
  HOT_PATH FORCE_INLINE void turnOn() {
    _state = true;
    writeHardwareState(true);
  }

  // خاموش کردن سوئیچ (~3 CPU cycles via direct W1TC/W1TS store)
  HOT_PATH FORCE_INLINE void turnOff() {
    _state = false;
    writeHardwareState(false);
  }

  // تغییر وضعیت سوئیچ به حالت مخالف
  HOT_PATH FORCE_INLINE void toggle() {
    const bool next = !_state;
    _state = next;
    writeHardwareState(next);
  }

  // قرار دادن وضعیت سوئیچ روی مقدار مشخص
  HOT_PATH FORCE_INLINE void setState(bool state) {
    _state = state;
    writeHardwareState(state);
  }

  // خواندن وضعیت فعلی سوئیچ (1-cycle inline load, zero Flash call8)
  HOT_PATH FORCE_INLINE bool getState() const { return _state; }

  // خواندن شماره پین فیزیکی (1-cycle inline load)
  HOT_PATH FORCE_INLINE int8_t getPin() const { return _pin; }

private:
#if GPIO_SWITCH_DIRECT_REG
  // Polarity-resolved atomic GPIO register pointers (pre-swapped in begin() for active-low)
  volatile uint32_t* _regOn;
  volatile uint32_t* _regOff;
  uint32_t _bitMask;
#endif
  int8_t _pin;
  bool _state : 1;
  bool _activeHigh : 1;

  // اعمال فیزیکی وضعیت به پایه میکروکنترلر بدون شاخه پولاریتی و بدون سربار digitalWrite
  HOT_PATH FORCE_INLINE void writeHardwareState(bool state) const {
#if GPIO_SWITCH_DIRECT_REG
    volatile uint32_t* const reg = state ? _regOn : _regOff;
    if (LIKELY(reg != nullptr)) {
      *reg = _bitMask;
      return;
    }
#endif
    if (LIKELY(_pin >= 0)) {
      digitalWrite(static_cast<uint8_t>(_pin), (state == _activeHigh) ? HIGH : LOW);
    }
  }
};

#endif // GPIO_SWITCH_H
