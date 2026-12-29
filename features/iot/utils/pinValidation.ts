import { isVirtualPin } from "./auxNodeUtils";

export interface PinValidationResult {
  isValid: boolean;
  message: string;
  isWarning?: boolean | undefined;
}

const FLAG_FLASH_PSRAM_RESERVED = 1;
const FLAG_UNAVAILABLE = 2;
const FLAG_BOOT_STRAPPING = 4;
const FLAG_USB_NATIVE = 8;
const FLAG_ADC1 = 16;

// Bit-packed lookup table for ESP32-S3 N16R8 local GPIO 0..39 capabilities
const PIN_FLAGS = (() => {
  const table = new Uint8Array(40);

  table[0] = FLAG_BOOT_STRAPPING;
  table[3] = FLAG_BOOT_STRAPPING | FLAG_ADC1;

  for (let p = 1; p <= 10; p++) {
    if (p !== 3) {
      table[p] = FLAG_ADC1;
    }
  }

  table[19] = FLAG_USB_NATIVE;
  table[20] = FLAG_USB_NATIVE;

  // GPIO 22..25 do not exist on ESP32-S3
  for (let p = 22; p <= 25; p++) {
    table[p] = FLAG_UNAVAILABLE;
  }

  // GPIO 26..37 carry internal SPI Flash and Octal PSRAM on ESP32-S3 N16R8
  for (let p = 26; p <= 37; p++) {
    table[p] = FLAG_FLASH_PSRAM_RESERVED;
  }

  return table;
})();

// Pre-allocated monomorphic validation results (identical V8 hidden class: { isValid, message, isWarning })
const RESULT_VALID: PinValidationResult = {
  isValid: true,
  message: "",
  isWarning: undefined,
};

const RESULT_OUT_OF_RANGE: PinValidationResult = {
  isValid: false,
  message:
    "شماره پایه محلی نامعتبر است (باید بین 0 تا 39 باشد؛ بازه 40 تا 127 برای پایه‌های مجازی رزرو شده است).",
  isWarning: undefined,
};

const RESULT_UNAVAILABLE_S3: PinValidationResult = {
  isValid: false,
  message: "پایه‌های 22 تا 25 در میکروکنترلر ESP32-S3 وجود ندارند.",
  isWarning: undefined,
};

const RESULT_FLASH_PSRAM_RESERVED: PinValidationResult = {
  isValid: false,
  message:
    "پایه‌های 26 تا 37 در ESP32-S3 N16R8 برای حافظه فلش داخلی و Octal PSRAM رزرو شده‌اند و استفاده از آن‌ها باعث اختلال دستگاه می‌شود.",
  isWarning: undefined,
};

const RESULT_PWM_BOOT_STRAPPING_WARNING: PinValidationResult = {
  isValid: true,
  message:
    "توجه: GPIO0 پایه انتخاب حالت راه‌اندازی (Boot) و GPIO3 پایه Strapping (JTAG) است؛ اتصال نامناسب یا کشیده‌شدن هنگام ریست می‌تواند روی بوت برد اثر بگذارد. برای PWM، پایه‌های پیشنهادی ایمن‌ترند.",
  isWarning: true,
};

const RESULT_USB_NATIVE_WARNING: PinValidationResult = {
  isValid: true,
  message:
    "توجه: پایه‌های 19 و 20 در ESP32-S3 به درگاه USB داخلی (D-/D+) متصل‌اند؛ در صورت استفاده از پورت USB برد برای سریال یا دیباگ، پایه دیگری انتخاب کن.",
  isWarning: true,
};

const RESULT_ADC1_ONLY_ERROR: PinValidationResult = {
  isValid: false,
  message:
    "برای ورودی آنالوگ (ADC) در ESP32-S3 فقط پایه‌های ADC1 یعنی 1 تا 10 مجاز هستند (پایه‌های ADC2 با WiFi تداخل دارند).",
  isWarning: undefined,
};

function parsePinIndex(pinStr: string): number {
  const len = pinStr.length;

  if (len === 1) {
    const d0 = pinStr.charCodeAt(0) - 48;

    return d0 >= 0 && d0 <= 9 ? d0 : -1;
  }

  if (len === 2) {
    const d0 = pinStr.charCodeAt(0) - 48;
    const d1 = pinStr.charCodeAt(1) - 48;

    if (d0 >= 1 && d0 <= 3 && d1 >= 0 && d1 <= 9) {
      return d0 * 10 + d1;
    }
  }

  return -1;
}

export const validateEsp32Pin = (pinStr: string, type: string): PinValidationResult => {
  const pin = parsePinIndex(pinStr);

  if (pin < 0) {
    return RESULT_OUT_OF_RANGE;
  }

  const flags = PIN_FLAGS[pin];

  if (flags === undefined) {
    return RESULT_OUT_OF_RANGE;
  }

  if ((flags & FLAG_UNAVAILABLE) !== 0) {
    return RESULT_UNAVAILABLE_S3;
  }

  if ((flags & FLAG_FLASH_PSRAM_RESERVED) !== 0) {
    return RESULT_FLASH_PSRAM_RESERVED;
  }

  if (type === "analog_input") {
    return (flags & FLAG_ADC1) !== 0 ? RESULT_VALID : RESULT_ADC1_ONLY_ERROR;
  }

  if ((flags & FLAG_USB_NATIVE) !== 0) {
    return RESULT_USB_NATIVE_WARNING;
  }

  if ((flags & FLAG_BOOT_STRAPPING) !== 0 && (type === "analog_output" || type === "pwm_output")) {
    return RESULT_PWM_BOOT_STRAPPING_WARNING;
  }

  return RESULT_VALID;
};

/**
 * Validates any managed pin in the unified space (`0..39` local ESP32-S3 GPIO or `40..127` virtual pin).
 * Local pins enforce full ESP32-S3 N16R8 hardware rules; virtual pins (`40..127`) pass directly.
 */
export const validateManagedPin = (pinStr: string, type: string): PinValidationResult => {
  const trimmed = pinStr.trim();
  const numeric = trimmed !== "" ? Number(trimmed) : Number.NaN;

  if (isVirtualPin(numeric)) {
    return RESULT_VALID;
  }

  return validateEsp32Pin(trimmed, type);
};
