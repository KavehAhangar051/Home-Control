#include <Arduino.h>
#include <unity.h>
#include <HwModuleManager.h>
#include <PinManager.h>

void setUp() {
  mockHw().reset();
}

void tearDown() {}

void test_board_gpio_bindings() {
  PinManager pins;
  TEST_ASSERT_TRUE(pins.addSegment("local", SegmentType::Output, 21));
  TEST_ASSERT_FALSE(pins.addSegment("invalid", SegmentType::Output, 40));
  TEST_ASSERT_TRUE(pins.addVirtualSegment("remote", SegmentType::Output, 40, 1, 35));

#if defined(CONFIG_IDF_TARGET_ESP32S3)
  TEST_ASSERT_TRUE(pins.addSegment("input", SegmentType::Input, 38));
  TEST_ASSERT_TRUE(pins.addSegment("pwm", SegmentType::AnalogOutput, 39));
  TEST_ASSERT_TRUE(pins.addSegment("adc", SegmentType::AnalogInput, 6));
  TEST_ASSERT_EQUAL_UINT8(8, GpioPwm::MAX_LEDC_CHANNELS);

  HwModuleManager modules;
  HwModuleConfig module;
  module.moduleId = 1;
  module.kind = HW_MODULE_74HC595;
  module.channelCount = 8;
  module.param0 = 1;
  module.pins[0] = 12;
  module.pins[1] = 13;
  module.pins[2] = 14;
  TEST_ASSERT_TRUE(modules.upsertModule(module));
  for (int pin = 22; pin <= 37; ++pin) {
    TEST_ASSERT_FALSE(pins.addSegment("invalid", SegmentType::Input, pin));
    TEST_ASSERT_FALSE(pins.upsertSegment("local", SegmentType::Output, pin));
    TEST_ASSERT_TRUE(pins.hasPin(21));
    TEST_ASSERT_FALSE(GpioPwm::isValidPwmPin(pin));
    module.pins[2] = pin;
    TEST_ASSERT_FALSE(modules.upsertModule(module));
    TEST_ASSERT_EQUAL_UINT8(0, mockHw().pinModes[pin]);
  }
#else
  TEST_ASSERT_TRUE(pins.addSegment("output", SegmentType::Output, 22));
  TEST_ASSERT_TRUE(pins.addSegment("pwm", SegmentType::AnalogOutput, 26));
  TEST_ASSERT_TRUE(pins.addSegment("adc", SegmentType::AnalogInput, 35));
  TEST_ASSERT_EQUAL_UINT8(16, GpioPwm::MAX_LEDC_CHANNELS);
#endif
  pins.clearAllSegments();
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_board_gpio_bindings);
  return UNITY_END();
}
