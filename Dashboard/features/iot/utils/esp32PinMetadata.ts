export interface Esp32PinMetadata {
  role: string;
  note?: string;
}

const ESP32_S3_PIN_METADATA = {
  0: {
    role: "پایه راه‌اندازی (Boot Strapping)",
    note: "هنگام روشن‌شدن برد (دکمه BOOT) خوانده می‌شود و کشیده‌شدن به LOW در زمان ریست برد را وارد حالت Download می‌کند.",
  },
  1: { role: "ADC1_CH0 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  2: { role: "ADC1_CH1 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  3: {
    role: "ADC1_CH2 · پایه راه‌اندازی (Strapping)",
    note: "هنگام بوت برای انتخاب منبع JTAG خوانده می‌شود؛ از کشیدن سخت با مقاومت خارجی هنگام ریست خودداری کنید.",
  },
  4: { role: "ADC1_CH3 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  5: { role: "ADC1_CH4 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  6: { role: "ADC1_CH5 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  7: { role: "ADC1_CH6 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  8: { role: "ADC1_CH7 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  9: { role: "ADC1_CH8 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  10: { role: "ADC1_CH9 · GPIO عمومی", note: "ایمن برای ورودی آنالوگ، دیجیتال و PWM." },
  11: {
    role: "ADC2_CH0 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  12: {
    role: "ADC2_CH1 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  13: {
    role: "ADC2_CH2 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  14: {
    role: "ADC2_CH3 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  15: {
    role: "ADC2_CH4 · XTAL_32K_P",
    note: "در صورت نصب‌نبودن کریستال 32kHz برای دیجیتال و PWM آزاد است؛ ADC2 با Wi-Fi تداخل دارد.",
  },
  16: {
    role: "ADC2_CH5 · XTAL_32K_N",
    note: "در صورت نصب‌نبودن کریستال 32kHz برای دیجیتال و PWM آزاد است؛ ADC2 با Wi-Fi تداخل دارد.",
  },
  17: {
    role: "ADC2_CH6 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  18: {
    role: "ADC2_CH7 · GPIO عمومی",
    note: "برای ورودی/خروجی دیجیتال و PWM آزاد است؛ ADC2 هنگام فعال بودن Wi-Fi قابل استفاده نیست.",
  },
  19: {
    role: "ADC2_CH8 · USB D-",
    note: "متصل به درگاه USB داخلی (CDC/JTAG)؛ در صورت استفاده از پورت USB برد استفاده نشود.",
  },
  20: {
    role: "ADC2_CH9 · USB D+",
    note: "متصل به درگاه USB داخلی (CDC/JTAG)؛ در صورت استفاده از پورت USB برد استفاده نشود.",
  },
  21: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال و PWM" },
  22: { role: "غیرموجود در ESP32-S3", note: "این پایه در تراشه ESP32-S3 وجود ندارد." },
  23: { role: "غیرموجود در ESP32-S3", note: "این پایه در تراشه ESP32-S3 وجود ندارد." },
  24: { role: "غیرموجود در ESP32-S3", note: "این پایه در تراشه ESP32-S3 وجود ندارد." },
  25: { role: "غیرموجود در ESP32-S3", note: "این پایه در تراشه ESP32-S3 وجود ندارد." },
  26: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  27: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  28: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  29: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  30: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  31: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  32: { role: "رزروشده · حافظه Flash داخلی", note: "استفاده از این پایه باعث اختلال برد می‌شود." },
  33: {
    role: "رزروشده · Octal PSRAM (N16R8)",
    note: "در ماژول N16R8 به Octal PSRAM داخلی متصل است و قابل استفاده نیست.",
  },
  34: {
    role: "رزروشده · Octal PSRAM (N16R8)",
    note: "در ماژول N16R8 به Octal PSRAM داخلی متصل است و قابل استفاده نیست.",
  },
  35: {
    role: "رزروشده · Octal PSRAM (N16R8)",
    note: "در ماژول N16R8 به Octal PSRAM داخلی متصل است و قابل استفاده نیست.",
  },
  36: {
    role: "رزروشده · Octal PSRAM (N16R8)",
    note: "در ماژول N16R8 به Octal PSRAM داخلی متصل است و قابل استفاده نیست.",
  },
  37: {
    role: "رزروشده · Octal PSRAM (N16R8)",
    note: "در ماژول N16R8 به Octal PSRAM داخلی متصل است و قابل استفاده نیست.",
  },
  38: {
    role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال و PWM",
    note: "در برخی بردهای DevKitC-1 به LED RGB داخلی (WS2812) متصل است.",
  },
  39: {
    role: "MTCK (JTAG) · GPIO عمومی",
    note: "در صورت عدم استفاده از دیباگر سخت‌افزاری JTAG، برای ورودی/خروجی دیجیتال و PWM آزاد است.",
  },
} satisfies Readonly<Record<number, Esp32PinMetadata>>;

const ESP32_PIN_METADATA_BY_PIN = new Map<number, Esp32PinMetadata>();

for (const [pin, metadata] of Object.entries(ESP32_S3_PIN_METADATA)) {
  ESP32_PIN_METADATA_BY_PIN.set(Number(pin), metadata);
}

/** Returns ESP32-S3 N16R8 pin functions and hardware cautions for the GPIO inspector. */
export function getEsp32PinMetadata(pin: number): Esp32PinMetadata {
  return ESP32_PIN_METADATA_BY_PIN.get(pin) ?? { role: "GPIO عمومی" };
}
