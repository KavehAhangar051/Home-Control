export interface Esp32PinMetadata {
  role: string;
  note?: string;
}

const ESP32_PIN_METADATA = {
  0: {
    role: "ADC2_CH1 · پایه راه‌اندازی (Strapping)",
    note: "سطح این پایه هنگام روشن‌شدن برد خوانده می‌شود و اتصال نامناسب می‌تواند بوت را مختل کند.",
  },
  1: {
    role: "UART0 TX · ارسال سریال",
    note: "به‌صورت پیش‌فرض برای ارسال گزارش و ارتباط سریال استفاده می‌شود.",
  },
  2: {
    role: "ADC2_CH2 · RTC_GPIO12 · پایه راه‌اندازی",
    note: "هنگام بوت نقش Strapping دارد؛ همچنین ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  3: {
    role: "UART0 RX · دریافت سریال",
    note: "به‌صورت پیش‌فرض برای دریافت داده و ارتباط سریال استفاده می‌شود.",
  },
  4: {
    role: "ADC2_CH0 · RTC_GPIO10",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  5: {
    role: "پایه راه‌اندازی (Strapping)",
    note: "بار الکتریکی متصل به این پایه می‌تواند روی وضعیت راه‌اندازی برد اثر بگذارد.",
  },
  12: {
    role: "ADC2_CH5 · JTAG · پایه راه‌اندازی",
    note: "برای تنظیمات بوت و دیباگ JTAG کاربرد دارد؛ پیش از اتصال سخت‌افزار جانبی بررسی شود.",
  },
  13: { role: "ADC2_CH4 · JTAG", note: "یکی از پایه‌های رابط دیباگ JTAG است." },
  14: { role: "ADC2_CH6 · JTAG", note: "یکی از پایه‌های رابط دیباگ JTAG است." },
  15: {
    role: "ADC2_CH3 · JTAG · پایه راه‌اندازی",
    note: "هم‌زمان نقش Strapping و JTAG دارد؛ اتصال جانبی ممکن است روی بوت یا دیباگ اثر بگذارد.",
  },
  16: {
    role: "GPIO عمومی · وابسته به ماژول",
    note: "در بعضی ماژول‌های ESP32 برای PSRAM استفاده می‌شود؛ سازگاری را با مدل دقیق ماژول بررسی کنید.",
  },
  17: {
    role: "GPIO عمومی · وابسته به ماژول",
    note: "در بعضی ماژول‌های ESP32 برای PSRAM استفاده می‌شود؛ سازگاری را با مدل دقیق ماژول بررسی کنید.",
  },
  18: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  19: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  21: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  22: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  23: { role: "GPIO عمومی · قابل استفاده برای ورودی/خروجی دیجیتال" },
  25: {
    role: "ADC2_CH8 · RTC_GPIO6",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  26: {
    role: "ADC2_CH9 · RTC_GPIO7",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  27: {
    role: "ADC2_CH7 · RTC_GPIO17",
    note: "ADC2 هنگام فعال بودن Wi-Fi برای ورودی آنالوگ قابل استفاده نیست.",
  },
  32: { role: "ADC1_CH4 · RTC_GPIO9" },
  33: { role: "ADC1_CH5 · RTC_GPIO8" },
  34: {
    role: "ADC1_CH6 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  35: {
    role: "ADC1_CH7 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  36: {
    role: "ADC1_CH0 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
  39: {
    role: "ADC1_CH3 · فقط ورودی (Input-only)",
    note: "خروجی دیجیتال/PWM ندارد و Pull-up/Pull-down داخلی نیز پشتیبانی نمی‌شود.",
  },
} satisfies Readonly<Record<number, Esp32PinMetadata>>;

const ESP32_PIN_METADATA_BY_PIN = new Map<number, Esp32PinMetadata>();

for (const [pin, metadata] of Object.entries(ESP32_PIN_METADATA)) {
  ESP32_PIN_METADATA_BY_PIN.set(Number(pin), metadata);
}

/** Returns classic ESP32 pin functions and hardware cautions for the GPIO inspector. */
export function getEsp32PinMetadata(pin: number): Esp32PinMetadata {
  return ESP32_PIN_METADATA_BY_PIN.get(pin) ?? { role: "GPIO عمومی" };
}
