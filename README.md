# Achaemenid IoT Node — ESP32 Firmware & Tooling

فریم‌ور ماژولار، رویدادمحور (Event-Driven) و کم‌تأخیر برای نودهای خانه هوشمند مبتنی بر **ESP32** با معماری Zero-Heap در مسیرهای داغ (Hot Paths)، پشتیبانی هم‌زمان از **MQTT**، **WebSocket امن (WSS)**، سرور **WebSocket محلی**، **Captive Portal + mDNS**، موتور قوانین پیشرفته (**Rule Engine v2**) و نودهای کمکی (**Virtual Segments / Aux Nodes**).

---

## معماری و ساختار مخزن

```text
.
├── firmware/src/                 # نقطه ورود (main.cpp)، حلقه بهینه، رویدادها، تنظیمات و پل‌های کامپایل *_impl.cpp
├── lib/                          # کتابخانه‌های دامنه‌ای پروژه
│   ├── AchaemenidBootManager/    # بوت فوری آفلاین از NVS، Captive Portal، DNS/mDNS و اتصال غیرمسدودکننده Wi-Fi
│   ├── AchaemenidConfigProtocol/ # پروتکل فشرده پیکربندی (ESP_CFG_V2) و کدک باینری قوانین
│   ├── AchaemenidMQTT/           # کلاینت MQTT با پارسرهای باینری و مدیریت اتصال مجدد
│   ├── AchaemenidNetwork/        # مدیریت اتصال ناهمگام Wi-Fi
│   ├── AchaemenidRuleEngine/     # موتور قوانین (کلیک، دوبارکلیک، نگه‌داشتن، چندبازه‌ای آنالوگ و شرط‌ها)
│   ├── AchaemenidWebSocket/      # کلاینت WSS ابری و سرور WebSocket محلی
│   ├── AppEvents/                # تعریف رویدادهای سیستم
│   ├── AuxNodeManager/           # مدیریت نودهای کمکی ESP و پین‌های مجازی
│   ├── ConfigApplier/            # اعمال یکپارچه تنظیمات روی PinManager و AuxNodeManager
│   ├── GpioAdc/                  # خوانش غیرمسدودکننده SAR1 ADC1 با LUT و فیلتر
│   ├── GpioPwm/                  # درایور PWM (سازگار با LEDC Core v2 و Core v3)
│   ├── GpioSwitch/               # کنترل کلیدهای دیجیتال (Active-High / Active-Low)
│   └── PinManager/               # رجیستری پین‌ها، اسکن بیتی GPIO، تایمرهای Auto-Off و خروجی State JSON
├── include/                      # لایه‌های پایه و کتابخانه‌های بهینه‌سازی‌شده (Optimization، Events، Timer، AsyncTCP، WiFi، ...)
├── test/                         # تست‌های بومی و شبیه‌سازی پایه‌های ESP32 و ESP32-S3
├── .github/workflows/ci.yml      # پایپ‌لاین CI (فرمت، تست‌های بومی، clang-tidy، بیلد Core v2/v3 و وب)
├── docs/                         # مستندات فنی پروتکل‌ها، داشبورد، حافظه و ابزارهای Clang
├── tools/                        # اسکریپت‌های wrapper برای RTK (r / rtk.sh)، PlatformIO (pio.sh) و Clang (cpp.sh)
└── scripts/                      # اسکریپت‌های PlatformIO برای بیلد، خروجی prebuilt و فلش سریع
```

---

## محیط‌های PlatformIO

| محیط | کاربرد | دستور اجرا (با RTK) |
| :--- | :--- | :--- |
| `esp32dev_flash` | فلش سریع باینری آماده ESP32 Classic بدون کامپایل | `bun run r -- pio run -e esp32dev_flash -t upload` |
| `esp32dev_core3_flash` | فلش سریع باینری آماده Core v3 | `bun run r -- pio run -e esp32dev_core3_flash -t upload` |
| `esp32dev` | بیلد کامل از سورس روی Arduino-ESP32 Core v2 (`espressif32@^6.10.0`) | `bun run r -- pio run -e esp32dev` |
| `esp32dev_core3` | بیلد کامل از سورس روی Arduino-ESP32 Core v3 (`espressif32@8.0.0`) | `bun run r -- pio run -e esp32dev_core3` |
| `esp32s3` | بیلد کامل از سورس روی **ESP32-S3 N16R8** (پیش‌فرض، Core v2، `espressif32@^6.10.0`) | `bun run r -- pio run -e esp32s3` |
| `esp32s3_core3` | بیلد کامل از سورس روی **ESP32-S3 N16R8** (Core v3، `espressif32@8.0.0`) | `bun run r -- pio run -e esp32s3_core3` |
| `esp32s3_flash` | فلش سریع باینری آماده S3 (بدون کامپایل) | `bun run r -- pio run -e esp32s3_flash -t upload` |
| `esp32s3_core3_flash` | فلش سریع باینری آماده S3 (Core v3) | `bun run r -- pio run -e esp32s3_core3_flash -t upload` |
| `native` | اجرای تست‌های واحد روی میزبان (شبیه‌سازی Core v2) | `bun run r -- pio test -e native` |
| `native_core3` | اجرای تست‌های واحد روی میزبان (شبیه‌سازی Core v3) | `bun run r -- pio test -e native_core3` |
| `native_esp32s3` | تست تخصیص پایه‌های N16R8 روی میزبان | `bun run r -- pio test -e native_esp32s3` |

### برد پیش‌فرض: ESP32-S3 N16R8

پروفایل `[esp32s3_n16r8]` در `platformio.ini` مشخصات برد پایهٔ `esp32-s3-devkitc-1` را برای هر دو نسخهٔ Core و محیط‌های فلش سریع تنظیم می‌کند: **16 مگابایت فلش QIO** و **8 مگابایت PSRAM اکتال** (`qio_opi`). جدول `default_16MB.csv` دو پارتیشن OTA با ظرفیت 6٫25 مگابایت برای هر برنامه دارد و محل NVS تغییر نمی‌کند.

**اولین آپلود پس از تغییر جدول پارتیشن:** اگر در SPIFFS داده‌ای دارید، ابتدا از آن نسخهٔ پشتیبان بگیرید؛ محل آن تغییر می‌کند. با اتصال USB دستور `pio run -e esp32s3 -t upload` را اجرا کنید، نه `upload_app_only` یا OTA. برای فلش سریع هم ابتدا باینری همان محیط را از سورس بسازید. در مانیتور سریال با سرعت `115200`، خط `[Health]` ظرفیت فلش و اندازهٔ حافظهٔ قابل استفادهٔ PSRAM را برحسب بایت نشان می‌دهد.

**پایه‌های محلی:** در محدودهٔ فعلی پروتکل، `GPIO0..21` و `GPIO38..39` قابل تخصیص‌اند. روی این مدل `GPIO22..25` وجود ندارند و `GPIO26..37` در اختیار فلش و PSRAM هستند. هنگام استفاده از USB داخلی، `GPIO19..20` را آزاد بگذارید. شماره‌های `40..127` همچنان مجازی‌اند. روی S3، ورودی ADC1 روی `GPIO1..10` و PWM با 8 کانال LEDC پشتیبانی می‌شود.

نصب یا بازسازی محیط PlatformIO در `.agent-state/platformio/`:
```bash
bun run pio:setup
```

---

## ابزارهای Clang و RTK

تمامی دستورات ترمینال از طریق wrapper پروژه (`bun run r -- <cmd>`) روی **RTK (حالت Lite)** اجرا می‌شوند.

```bash
# تولید compile_commands.json سازگار با Xtensa ESP32 (پیش‌فرض: esp32dev | قابل تغییر به esp32dev_core3)
bun run r -- bash ./tools/cpp.sh compiledb esp32dev

# فرمت کدهای C/C++ و بررسی فرمت (بدون دست‌زدن به test/mocks و */original/*)
bun run r -- bash ./tools/cpp.sh format
bun run r -- bash ./tools/cpp.sh format:check

# تایپ‌چک معنایی و بررسی هدرهای اضافه با clangd
bun run r -- bash ./tools/cpp.sh typecheck firmware/src/main.cpp

# تحلیل استاتیک عمیق با clang-tidy (بدون آرگومان = بررسی خودکار تمام TUهای فعال در compile_commands.json)
bun run r -- bash ./tools/cpp.sh tidy
bun run r -- bash ./tools/cpp.sh tidy firmware/src/main.cpp

# تحلیل استاتیک با cppcheck
bun run r -- bash ./tools/cpp.sh lint
```

جزئیات کامل تنظیمات، قوانین فعال و رفع باگ‌های انجام‌شده با Clang در [`docs/CLANG_TOOLING_GUIDE.md`](docs/CLANG_TOOLING_GUIDE.md) مستند شده است.

---

## مصرف حافظه، توکن‌های متمرکز و بهینه‌سازی‌های کلیدی (اندازه‌گیری‌شده روی بیلد فعلی)

| محیط | RAM استاتیک (`.data + .bss`) | Flash / `firmware.bin` | IRAM (`.iram0.text`) |
| :--- | :--- | :--- | :--- |
| **`esp32dev` (Core v2)** | `83,436 B` (`25.5%` از `327,680 B`) | `1,146,553 B` (`58.3%`) / `firmware.bin: 1,153,136 B` | `85,103 B` |
| **`esp32dev_core3` (Core v3)** | `88,988 B` (`27.2%` از `327,680 B`) | `1,288,727 B` (`65.5%`) / `firmware.bin: 1,293,264 B` | `91,931 B` |

- **منبع واحد تنظیمات (`include/ProjectConfig.h`):** تمام فلگ‌ها و توکن‌های پرتکرار پروژه (آدرس WSS/MQTT، پورتال Captive، تایمرها، سطح لاگ، اندازه استک‌ها، نگاشت هسته‌های CPU، اندازه بافر SPSC و Object Pool) در این یک فایل با صفر سربار Compile-Time متمرکز شده‌اند و با `-D ACHAEMENID_...=...` نیز قابل override هستند.
- **معماری دوهسته‌ای بدون قفل (`FramedSpscRing` + Core 0 / Core 1):** تسک‌های شبکه و پروتکل (`Wi-Fi`، `LwIP`، `AsyncTCP`/MQTT و `wsConnect` TLS) روی **Core 0 (PRO_CPU)** و حلقه بلادرنگ `loop()` (GPIO/ADC/Timers/RuleEngine) روی **Core 1 (APP_CPU)** اجرا می‌شوند؛ تحویل فرمان‌های MQTT بین دو هسته از طریق حلقه Lock-Free `FramedSpscRing<2048>` با چک ~2 سیکلی داخل IRAM انجام می‌شود.
- **Object Pooling و Zero-Copy در مسیرهای داغ:** تخصیص‌های تکراری `SegmentUpdateRuleRequestEvent` (~736 B) با `StaticObjectPool` (O(1) با `__builtin_ctz`) حذف شد، کپی‌های 724 بایتی `RuleConfig` در `PinManager::getRuleByPin()` به `const RuleConfig&` تبدیل شد، و ارسال/پارس MQTT و WebSocket (کلاینت و سرور) به `const char*` و `publishState()` بدون تخصیص `String` روی Heap بازنویسی شدند.
- **مسیرهای داغ صفر-سربار (IRAM Hot Path) & Zero-Heap SBO:** تمام چک‌های دوره‌ای `loop()` مستقیماً در IRAM اینلاین شده‌اند؛ کالبک‌های `FastFunction<..., 16>` (`32 B` کل)، `-fno-exceptions`/`-fno-rtti` و شتاب‌دهنده سخت‌افزاری `mbedtls_sha1` فعال هستند.

---

## مستندات فنی (`docs/`)

- [`include/ProjectConfig.h`](include/ProjectConfig.h) — فایل متمرکز فلگ‌ها و توکن‌های Compile-Time کل پروژه (Single Source of Truth)
- [`docs/CLANG_TOOLING_GUIDE.md`](docs/CLANG_TOOLING_GUIDE.md) — راهنمای ابزارهای `clang-format`، `clang-tidy`، `clangd` و `compile_commands.json`
- [`docs/MODERN-FORMATTING.md`](docs/MODERN-FORMATTING.md) — استفاده از کتابخانهٔ `{fmt}` (fmtlib/fmt 9.1.0) برای قالب‌بندی ایمن و مدرن در فریم‌ور
- [`docs/RAM_OPTIMIZATION_REVERT_GUIDE.md`](docs/RAM_OPTIMIZATION_REVERT_GUIDE.md) — مستندات بهینه‌سازی RAM، Flash، IRAM و نقاط داغ و روش بازگردانی از طریق `ProjectConfig.h`
- [`docs/ANALOG_INPUT_SPEC.md`](docs/ANALOG_INPUT_SPEC.md) — مشخصات ورودی آنالوگ (ADC1، هیسترزیس و کالیبراسیون)
- [`docs/ANALOG_OUTPUT_SPEC.md`](docs/ANALOG_OUTPUT_SPEC.md) — مشخصات خروجی آنالوگ (PWM / LEDC)
- [`docs/RULE_ENGINE_V2_DASHBOARD_SPEC.md`](docs/RULE_ENGINE_V2_DASHBOARD_SPEC.md) — مشخصات موتور قوانین v2 (چندبازه‌ای، دوبارکلیک و شرط‌ها)
- [`docs/VIRTUAL_SEGMENTS_DASHBOARD_SPEC.md`](docs/VIRTUAL_SEGMENTS_DASHBOARD_SPEC.md) — مشخصات سگمنت‌های مجازی و نودهای کمکی
- [`docs/SEGMENT_ID_SYNC_DASHBOARD_SPEC.md`](docs/SEGMENT_ID_SYNC_DASHBOARD_SPEC.md) — همگام‌سازی شناسه سگمنت‌ها
- [`docs/WIFI_MQTT_DASHBOARD_SPEC.md`](docs/WIFI_MQTT_DASHBOARD_SPEC.md) — مشخصات پیکربندی Wi-Fi، SoftAP، mDNS و MQTT
- [`docs/COMMAND_ACK_UI_DASHBOARD_SPEC.md`](docs/COMMAND_ACK_UI_DASHBOARD_SPEC.md) — مشخصات تأیید فرمان‌ها (ACK) در داشبورد
- [`AGENTS.md`](AGENTS.md) — دستورالعمل‌های استاندارد توسعه و اجرای دستورات
