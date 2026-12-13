#include "GpioSwitch.h"

void GpioSwitch::begin() {
  if (UNLIKELY(_pin < 0)) {
    return;
  }

  pinMode(static_cast<uint8_t>(_pin), OUTPUT);

#if GPIO_SWITCH_DIRECT_REG
  volatile uint32_t* regHigh = nullptr;
  volatile uint32_t* regLow = nullptr;
  uint32_t bitMask = 0U;

  if (_pin < 32) {
#if defined(GPIO_OUT_W1TS_REG) && defined(GPIO_OUT_W1TC_REG)
    regHigh = reinterpret_cast<volatile uint32_t*>(GPIO_OUT_W1TS_REG);
    regLow = reinterpret_cast<volatile uint32_t*>(GPIO_OUT_W1TC_REG);
    bitMask = 1UL << static_cast<uint8_t>(_pin);
#endif
  } else if (_pin < 64) {
#if defined(GPIO_OUT1_W1TS_REG) && defined(GPIO_OUT1_W1TC_REG)
    regHigh = reinterpret_cast<volatile uint32_t*>(GPIO_OUT1_W1TS_REG);
    regLow = reinterpret_cast<volatile uint32_t*>(GPIO_OUT1_W1TC_REG);
    bitMask = 1UL << static_cast<uint8_t>(_pin - 32);
#endif
  }

  // Pre-swap set/clear pointers once here so runtime setState/turnOn/turnOff are polarity-branch-free
  if (_activeHigh) {
    _regOn = regHigh;
    _regOff = regLow;
  } else {
    _regOn = regLow;
    _regOff = regHigh;
  }
  _bitMask = bitMask;
#endif

  writeHardwareState(_state);
}
