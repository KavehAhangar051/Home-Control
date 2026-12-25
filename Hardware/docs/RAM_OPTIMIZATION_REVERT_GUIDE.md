# راهنمای تغییرات کاهش مصرف RAM (و نحوه بازگردانی روی میکروی قوی‌تر)

این سند تمام تغییراتی را که برای آزادسازی حدود **۲۸.۷ کیلوبایت DRAM** روی ESP32 فعلی (جهت جلوگیری از خطاهای `(-16) BIGNUM - Memory allocation failed` و `(-32512) SSL - Memory allocation failed` هنگام TLS Handshake با Cloudflare Worker) اعمال شد، مستند می‌کند.

> [!NOTE]
> **تأثیر روی سرعت و بهینه‌سازی‌های قبلی پروژه:**
> هیچ‌کدام از بهینه‌سازی‌های سرعتی شما (از جمله `LOOP_IRAM_ATTR`، `CCOUNT` throttling، `LoopOptimizer`، `Pin Dispatch LUT`، `FastFunction` SBO، مسیر سریع `single_persistent` در `EventDispatcher` و پارس بدون Heap) **تغییر نکرده‌اند و کند نشده‌اند**.
> تغییرات زیر صرفاً ظرفیت حداکثری جدول رویدادها، اندازه استک دو تسک FreeRTOS و زمان‌بندی تخصیص/آزادسازی آبجکت WebSocket را تعدیل کرده‌اند.

---

## خلاصه میزان صرفه‌جویی در حافظه

- **RAM استاتیک (`.data` + `.bss`) در خروجی `pio run -e esp32dev`:**
  - قبل: `110,100` بایت (`33.6%` از `327,680` بایت)
  - بعد: `95,732` بایت (`29.2%` از `327,680` بایت)
  - صرفه‌جویی استاتیک: **۱۴٬۳۶۸ بایت**
- **Heap پویا (استک تسک‌ها):**
  - کاهش استک `AsyncTCP`: **۸٬۱۹۲ بایت**
  - کاهش استک `loopTask`: **۶٬۱۴۴ بایت**
  - مجموع صرفه‌جویی استک‌ها: **۱۴٬۳۳۶ بایت**
- **جمع کل صرفه‌جویی تضمینی:** حدود **۲۸٬۷۰۴ بایت (~۲۸ کیلوبایت)** + جلوگیری از نگهداری آبجکت بلااستفاده `WebsocketsClient` روی Heap پیش از اتصال و پس از شکست اتصال.

---

## فهرست دقیق تغییرات و روش بازگردانی

### ۱. کاهش ظرفیت `EventDispatcher`
- **فایل‌ها:**
  - `Hardware/include/Events/Impl/EventDispatcherTemplate.h` (خطوط ۷ و ۱۲۷)
  - `Hardware/include/Events/Impl/EventDispatcherInterface.h` (خطوط ۱۰ و ۵۹)
- **مقدار قبلی:** `<32, 8>` (حداکثر ۳۲ نوع رویداد و ۸ شنونده برای هر رویداد)
- **مقدار فعلی:** `<20, 4>` (حداکثر ۲۰ نوع رویداد و ۴ شنونده برای هر رویداد)
- **تأثیر واقعی:** با توجه به اینکه در `EventHandlers.cpp` جمعاً ۱۶ نوع رویداد (هرکدام با ۱ شنونده) ثبت شده است، **هیچ تأثیری روی سرعت یا عملکرد فعلی ندارد**؛ تنها محدودیت این است که اگر در آینده تعداد رویدادهای متمایز از ۲۰ بیشتر شود یا برای یک رویداد بیش از ۴ شنونده ثبت کنید، ثبت جدید رد می‌شود.
- **نحوه بازگردانی روی میکروی قوی‌تر:**
  در هر دو فایل بالا مقادیر `<20, 4>` را به `<32, 8>` (یا بیشتر) برگردانید:
  ```cpp
  // EventDispatcherInterface.h
  template <size_t MaxEvents = 32, size_t MaxListeners = 8>
  ...
  using EventDispatcherCore = EventDispatcherCoreBase<32, 8>;

  // EventDispatcherTemplate.h
  template <size_t MaxEvents = 32, size_t MaxListeners = 8>
  ...
  using EventDispatcher = EventDispatcherBase<32, 8>;
  ```

---

### ۲. کاهش اندازه استک تسک `AsyncTCP`
- **فایل:** `Hardware/include/AsyncTCP/AsyncTCP.h` (خط ۵۴)
- **مقدار قبلی:**
  ```cpp
  #define CONFIG_ASYNC_TCP_STACK_SIZE 8192 * 2
  ```
  (معادل ۱۶٬۳۸۴ بایت)
- **مقدار فعلی:**
  ```cpp
  #define CONFIG_ASYNC_TCP_STACK_SIZE 8192
  ```
  (معادل ۸٬۱۹۲ بایت)
- **تأثیر واقعی:** سرعت اجرای `AsyncTCP` و MQTT تغییری نمی‌کند؛ فقط فضای استک تسک `async_tcp` از ۱۶KB به ۸KB کم شده است. اگر در آینده در کالبک‌های `AsyncMqttClient` متغیرهای محلی بسیار سنگین روی استک قرار دهید، ممکن است نیاز به افزایش دوباره باشد.
- **نحوه بازگردانی روی میکروی قوی‌تر:**
  خط ۵۴ را دوباره به `8192 * 2` برگردانید.

---

### ۳. کاهش اندازه استک `loopTask` آردوینو
- **فایل:** `Hardware/firmware/src/main.cpp` (خط ۳۴)
- **مقدار قبلی:**
  ```cpp
  size_t getArduinoLoopTaskStackSize(void) {
      return 16384;
  }
  ```
- **مقدار فعلی:**
  ```cpp
  size_t getArduinoLoopTaskStackSize(void) {
      return 10240;
  }
  ```
- **تأثیر واقعی:** هیچ تأثیری روی سرعت `loop()` ندارد (حافظه `ParseResult` قبلاً به Heap منتقل شده بود و پیش‌فرض Arduino-ESP32 نیز `8192` بایت است). تنها برای توابع با عمق فراخوانی زیاد یا بافرهای استک بزرگ‌تر از چند کیلوبایت روی `loopTask`، برگشت به `16384` حاشیه امنیت بیشتری می‌دهد.
- **نحوه بازگردانی روی میکروی قوی‌تر:**
  مقدار بازگشتی `getArduinoLoopTaskStackSize()` را دوباره `16384` قرار دهید.

---

### ۴. تخصیص تنبل و آزادسازی فوری `WebsocketsClient` در `AchaemenidWebSocketClient`
- **فایل:** `Hardware/lib/AchaemenidWebSocket/src/core/WebSocketClient.cpp`
- **تغییر اعمال‌شده:**
  1. در سازنده `AchaemenidWebSocketClient` (خطوط ۵۶–۶۱)، ساخت یک نمونه اولیه `WebsocketsClient` + `InsecureEsp32TcpClient` حذف شد (چون `doConnect()` بلافاصله آن را `delete` می‌کرد و یک نمونه جدید می‌ساخت).
  2. در `doConnect()`، اگر `newClient->connect(...)` شکست بخورد، `newClient` بلافاصله بسته و `delete` می‌شود (به‌جای نگه‌داشتن آبجکت مرده تا تلاش بعدی).
  3. چاپ `Free heap` و `Max alloc` پیش از اتصال اضافه شد.
- **تأثیر واقعی:** این تغییر نه‌تنها به سرعت ضربه نمی‌زند، بلکه یک مصرف بیهوده و نگه‌داری حافظه مرده را برطرف کرده است؛ بنابراین **توصیه می‌شود حتی روی میکروی قوی‌تر هم همین حالت را نگه دارید** (در صورت نیاز فقط لاگ `Serial.printf` مربوط به `Free heap` را حذف کنید).

---

## تفکیک باگ‌های برطرف‌شده (مواردی که نباید برگردانده شوند)

تغییرات زیر برای رفع باگ منطقی اتصال TLS/Socket بودند و **ارتباطی به کاهش RAM ندارند**؛ روی میکروی قوی‌تر هم باید باقی بمانند:
- **`Hardware/lib/AchaemenidWebSocket/src/core/WebSocketClient.cpp`**: تابع `parseWssUrl` و استفاده از `connect(host, port, path)` (برای حفظ `InsecureEsp32TcpClient`؛ البته در نسخه نهایی تولید توصیه می‌شود به‌جای `setInsecure()` از `setCACert()` یا `useBuiltinCACertBundle()` استفاده شود).
- **`Hardware/include/ArduinoWebsockets/tiny_websockets/network/generic_esp/generic_esp_clients.hpp`**: اجرای `client.setNoDelay(true)` فقط در صورت `if (didConnect)` (رفع خطای `errno: 9`).
- **`Hardware/include/NetworkClientSecure/ssl_client.cpp`**: بازنشانی `ssl_client->socket = -1;` پس از `memset` در `stop_ssl_socket`.

---

## فاز ۲: بهینه‌سازی صفر-سیکل Flash، RAM و نقاط داغ (بدون حتی ۱ سیکل سربار CPU)

در این مرحله بدون اضافه کردن حتی یک سیکل به CPU (و با **سریع‌تر شدن** حلقه اصلی `loop()` و مسیر خواندن GPIO)، حافظه‌های RAM استاتیک و Flash در هر دو محیط `esp32dev` و `esp32dev_core3` به‌شکل چشمگیری کاهش یافت:

### خلاصه صرفه‌جویی فاز ۲ (اعداد اندازه‌گیری‌شده از ELF و `firmware.bin`)
- **`esp32dev` (Core v2):**
  - RAM استاتیک (`.data` + `.bss`): از `106,812 B` (`32.6%`) به **`80,752 B` (`24.6%`)** → **`-26,060 B` (`-25.45 KB`)**
  - Flash (مجموع سکشن‌های ایمیج و `firmware.bin`): از `1,237,552 B` به **`1,169,120 B`** → **`-68,432 B` (`-66.83 KB`)**
  - IRAM (`.iram0.text`): از `87,135 B` به **`87,131 B`** (`-4 B`)
- **`esp32dev_core3` (Core v3):**
  - RAM استاتیک (`.data` + `.bss`): از `111,612 B` (`34.1%`) به **`86,324 B` (`26.3%`)** → **`-25,288 B` (`-24.70 KB`)**
  - Flash گزارش PlatformIO: از `1,337,239 B` (`68.0%`) به **`1,302,923 B` (`66.3%`)** → **`-34,316 B` (`-33.51 KB`)**
  - `firmware.bin`: از `1,366,608 B` به **`1,307,712 B`** → **`-58,896 B` (`-57.52 KB`)**
  - IRAM (`.iram0.text`): از `93,999 B` به **`93,727 B`** (`-272 B`)

### موارد قابل بازگردانی در صورت افزایش ظرفیت پروژه روی میکروی قوی‌تر
1. **`ExecutorBase<8>` (`include/Core/Async/Executor.h`):** از `32` تسک به `8` تسک کاهش یافت (`-6,480 B` DRAM؛ هم‌اکنون ۱ تسک استفاده می‌شود). برای بازگردانی، `8` را به `32` برگردانید.
2. **فلگ‌های تایمر (`include/Timer/TimerConfig.h`):** قابلیت‌های استفاده‌نشده `TIMER_ENABLE_IMMEDIATE`، `TIMER_ENABLE_INTERVAL_UNTIL` و `TIMER_ENABLE_GROUPS` غیرفعال شدند (`-4,800 B` DRAM + حذف شاخه اضافه از حلقه داغ `Timer::update`). در صورت نیاز به این APIها مقدارشان را به `1` تغییر دهید.
3. **`PinStateManager::MAX_ANALOG_SLOTS = 8` (`lib/PinManager/src/state/PinStateManager.h`):** از `MAX_PINS` (۶۴) به `8` اسلات ورودی آنالوگ کاهش یافت (`-4,256 B` DRAM؛ مناسب برای ADC1 روی ESP32 که هم‌زمان با Wi-Fi حداکثر ۶ تا ۸ کانال دارد). در صورت استفاده از میکرو با کانال‌های ADC بیشتر، این ثابت را افزایش دهید.
4. **ظرفیت SBO کالبک‌های `FastFunction<..., 16>`:** در `EventCallback` (`include/Events/Base/ListenerEntry.h`)، `AsyncMqttClient` (`Callbacks.hpp` و `AckWithIdPacket.hpp`)، `AsyncTCP.h`، `AchaemenidMQTT.h`، `ArduinoWebsockets/tiny_websockets/client.hpp` و `ErrorHandler.h` از `64` (که به‌خاطر گرد شدن توان ۲ معادل `128 B` می‌شد) به `16` (`32 B` کل، ظرفیت inline برابر ۴ اشاره‌گر، صفر تخصیص Heap) تنظیم شد. همچنین `EventStorage::kBuckets` برای `MaxEvents <= 20` به `64` کاهش یافت و `SmallVector` کالبک‌های `AsyncMqttClient` به ظرفیت inline برابر `1` تغییر کرد. اگر در آینده لامبداهای بزرگ‌تر از ۱۶ بایت کپچر کردید، فقط همان کالبک خاص را به `32` یا `64` افزایش دهید.
5. **`ErrorHandler` (`include/Core/Error/ErrorHandler.h`):** `HISTORY_SIZE` از `10` به `4`، `context_stack_` از `10` به `6` و `throttle_map_`/`dedup_map_` از `16` به `8` کاهش یافت (`-1,848 B` DRAM).
6. **غیرفعال‌سازی Exceptions و RTTI (`platformio.ini` + `scripts/pio_esp32_includes.py` + `scripts/pio_export_prebuilt.py`):** با `-fno-exceptions` و `-fno-rtti` جداول EH و متادیتای RTTI به‌طور کامل حذف شدند. در صورت نیاز به `try/catch` یا `dynamic_cast` در آینده، این فلگ‌ها را بردارید.

> [!TIP]
> **تغییراتی که حتی روی میکروی قوی‌تر هم نباید برگردانده شوند (سود خالص سرعت + حافظه):**
> - **Union شدن درایورهای متقابلاً انحصاری در `PinEntry.h`** (`gpio`/`pwm`/`adc`/`virt`)
> - **تبدیل `static char stateBuf[3072]` به بافر موقت `std::unique_ptr<char[]>` در `onStateSyncRequest` (`firmware/src/events/EventHandlers.cpp`)** (`-3,072 B` DRAM دائمی)
> - **جایگزینی SHA-1 نرم‌افزاری با `mbedtls_sha1` سخت‌افزاری در `include/ArduinoWebsockets/crypto.cpp`** (`-4,407 B` Flash و چند برابر سریع‌تر)
> - **Inline شدن کامل چک‌های `BootManager::isPollDue()`، `isWsPollDue()` و `isWatchdogFeedDue()` در `loop()` داخل IRAM** (حذف `s_loopTable` و `callx8`های غیرمستقیم و حذف Flash cache miss در هر تیک)
> - **تک‌مرحله‌ای شدن خواندن رجیسترهای GPIO (`pollInputsChanged` + `processInputsChanged`) و حذف double-indirection در `PinManager.h`**

---

## فاز ۳: متمرکزسازی توکن‌ها (`include/ProjectConfig.h`) و کاهش مجدد Flash / IRAM / RAM

تمام مقادیر قابل تنظیم فاز ۱ و ۲ (استک‌ها، ظرفیت `EventBus`، `Executor`، `MAX_ANALOG_SLOTS`، `FastFunction` SBO، فلگ‌های `Timer`، `ErrorHandler`، `ESP_NOW` و تنظیمات لاگینگ/شبکه) اکنون در یک فایل واحد یعنی **`include/ProjectConfig.h`** متمرکز شده‌اند؛ بنابراین برای تغییر یا بازگردانی هر مورد، دیگر نیازی به ویرایش چندین فایل نیست.

### بهینه‌سازی‌های اضافه‌شده در فاز ۳ (صفر یا منفی سیکل CPU)
1. **یکپارچه‌سازی ماکروهای لاگ (`include/Utilities/logging.h`):** جایگزینی ۴ تا ۵ فراخوانی `Serial.print/printf/println` در ۲۲۰ نقطه لاگ با دو تابع `noinline, cold` مشترک (`emitMsg` / `emitFmt`) با فقط ۱ قفل UART در هر خط لاگ + کنترل `ACHAEMENID_LOG_INCLUDE_FILE_LINE`.
2. **گیت کردن `ESP_NOW` استفاده‌نشده (`ACHAEMENID_ENABLE_ESP_NOW = 0`):** حذف کامل آبجکت سراسری `ESP_NOW` و توابع IRAM درایور آن تا زمان نیاز واقعی.
3. **حذف تایمر مرده ۶۰ ثانیه‌ای در `SystemSetup.cpp`**، **ارسال `const RuleConfig&` به‌جای کپی ارزشی در `PinManager`**، **حذف نوشتن‌های تکراری پیش از `reset()` در `NvsSegmentStorage.cpp`** و **حذف اینلاین ۵برابری `applyState` + اشتراک لامبدای تایمر در `ActionStrategies.cpp`**.

### نتیجه نهایی پس از فاز ۳ (اندازه‌گیری‌شده از ELF و `firmware.bin`)
- **`esp32dev` (Core v2):**
  - RAM استاتیک: **`80,484 B`** (`24.6%`, `-268 B` نسبت به فاز ۲)
  - IRAM (`.iram0.text`): **`85,099 B`** (`-2,032 B` نسبت به فاز ۲)
  - Flash گزارش PlatformIO: **`1,146,565 B`** (`58.3%`, **`-16,240 B`** نسبت به فاز ۲) | `firmware.bin`: **`1,153,136 B`** (`-15,984 B`)
- **`esp32dev_core3` (Core v3):**
  - RAM استاتیک: **`86,052 B`** (`26.3%`, `-272 B` نسبت به فاز ۲)
  - IRAM (`.iram0.text`): **`91,939 B`** (`-1,788 B` نسبت به فاز ۲)
  - Flash گزارش PlatformIO: **`1,288,063 B`** (`65.5%`, **`-14,860 B`** نسبت به فاز ۲) | `firmware.bin`: **`1,292,848 B`** (`-14,864 B`)

---

## فاز ۴: Object Pooling، پردازش موازی دوهسته‌ای (Core 0 / Core 1) و حذف کپی داده‌های بزرگ

در این فاز سه اصل مهندسی کارایی بدون افزودن تسک اضافی FreeRTOS (صفر بایت استک اضافه) پیاده‌سازی شد:

1. **Object Pooling (`include/Optimization/ObjectPool.h`):**
   - پیاده‌سازی `uniuno::StaticObjectPool<T, Capacity>` با بیت‌مسک O(1) (`__builtin_ctz`) و اشاره‌گر RAII (`PooledPtr`) همراه با fallback امن `acquireOrHeap()`.
   - جایگزینی `new`/`delete` مکرر `SegmentUpdateRuleRequestEvent` (~736 B) در `RuleParsers.cpp` و `WsClientParser.cpp` با `uniuno::ruleEventPool()` (قابل تنظیم با `ACHAEMENID_RULE_EVENT_POOL_SLOTS` در `ProjectConfig.h`).
2. **پردازش موازی واقعی روی دو هسته ESP32 (`include/Optimization/FramedSpscRing.h` + `ProjectConfig.h`):**
   - انتقال `CONFIG_ASYNC_TCP_RUNNING_CORE` از هسته `1` به **هسته `0` (`PRO_CPU`)** هم‌تراز با `Wi-Fi`، `LwIP` و `wsConnect` TLS (`ACHAEMENID_ASYNC_TCP_CORE = 0`, `ACHAEMENID_WS_CONNECT_CORE = 0`) تا **هسته `1` (`APP_CPU`)** به‌طور انحصاری در اختیار `loop()` (GPIO/ADC/Timers/RuleEngine) باشد.
   - افزودن حلقه Lock-Free و Wait-Free به نام `FramedSpscRing<2048>` (تراز ۴ بایتی، خاتمه خودکار `\0` برای مصرف بدون کپی و جداسازی Cache-Line روی `head_`/`tail_`) برای تحویل بدون Race Condition پیام‌های MQTT از Core 0 به Core 1؛ گیت بررسی داخل `LOOP_IRAM_ATTR void loop()` تنها ~۲ سیکل CPU مصرف می‌کند.
   - تمام تنظیمات از طریق بخش ۷ فایل `include/ProjectConfig.h` (`ACHAEMENID_MQTT_DUAL_CORE_QUEUE`، `ACHAEMENID_MQTT_RX_RING_BYTES`، `ACHAEMENID_ASYNC_TCP_CORE`) قابل تغییر یا بازگردانی هستند.
3. **پرهیز از کپی داده‌های بزرگ و حذف `String` از مسیرهای داغ:**
   - تغییر خروجی `PinManager::getRuleByPin()` و `PinStateManager::getRuleByPin()` از کپی ارزشی `RuleConfig` (~724 B) به `const RuleConfig&`، `getPendingHoldAction()` به `const RuleAction&` و سازنده `RuleEngine(const RuleContext&)`.
   - کش کردن `stateTopic` یک‌بار در `AchaemenidMQTT::begin()` و افزودن `publishState(const char*, size_t)` برای حذف ۳ تا ۴ تخصیص Heap `String` در هر تغییر وضعیت پین (`EventHandlers.cpp` و `WebSocketClient::syncPinState()`).
   - بازنویسی کامل `WsClientParser` و `WsServerParser` روی `const char*` (ارسال `msg.c_str()` بدون کپی `msg.data()`).

### نتیجه نهایی پس از فاز ۴ (اندازه‌گیری‌شده از ELF و `firmware.bin`)
- **`esp32dev` (Core v2):**
  - RAM استاتیک (`.data + .bss`): **`83,436 B`** (`25.5%` — شامل `+2,952 B` حافظه استاتیک قطعی و بدون Fragmentation برای `FramedSpscRing<2048>`، `ruleEventPool` و `stateTopic` کش‌شده)
  - IRAM (`.iram0.text`): **`85,103 B`** (تنها `+4 B` برای گیت Lock-Free دوهسته‌ای داخل `loop()`)
  - Flash گزارش PlatformIO: **`1,146,553 B`** (`58.3%`, **`-12 B`** کمتر از فاز ۳) | `firmware.bin`: **`1,153,136 B`** (`0 B` تغییر)
- **`esp32dev_core3` (Core v3):**
  - RAM استاتیک (`.data + .bss`): **`88,988 B`** (`27.2%`, `+2,936 B` حافظه استاتیک قطعی برای صف Lock-Free و Pool)
  - IRAM (`.iram0.text`): **`91,931 B`** (**`-8 B`** کمتر از فاز ۳)
  - Flash: **`1,288,727 B`** (`65.5%`) | `firmware.bin`: **`1,293,264 B`** (`+416 B` همراه با تغییرات جدید لاگ SoftAP و WebSocket محلی STA)

---

## نکته مهم هنگام بازگردانی تغییرات

پس از تغییر هر توکن در `include/ProjectConfig.h`، با یکی از محیط‌های کامپایل کامل بیلد بگیرید تا باینری‌های `firmware/prebuilt/` هم به‌روزرسانی شوند:
```bash
bun run r -- pio run -e esp32dev
# یا برای Core v3:
bun run r -- pio run -e esp32dev_core3
```


