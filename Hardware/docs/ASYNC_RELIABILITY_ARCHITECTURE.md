# معماری پایداری، حذف پردازش‌های سنکرون و اجرای واقعی آسنکرون (ESP32 Firmware)

این سند تمامی باگ‌های ریشه‌ای شناسایی‌شده در فریم‌ور ESP32 (پوشه `Hardware/`)، **فلسفه مهندسی** راه‌حل‌ها، **فهرست دقیق تغییرات در ۱۸ فایل** و **بودجه مصرف RAM** را به‌گونه‌ای مستند می‌کند که در آینده (روی میکروکنترلر قوی‌تر با RAM/PSRAM بیشتر مانند ESP32-S3) بتوانید با دادن این فایل به یک هوش مصنوعی دیگر، تمام بهینه‌سازی‌ها را به‌صورت کامل و دقیق روی پروژه اعمال کنید.

> [!IMPORTANT]
> **چرا این تغییرات موقتاً روی ESP32 کلاسیک (بدون PSRAM) مصرف RAM را بالا بردند؟**
> پروژه قبلاً برای جا شدن هم‌زمان دو TLS Client سنگین (`espMqttClientSecure` + `WiFiClientSecure` برای Cloudflare WSS) حدود ۲۸.۷ کیلوبایت از DRAM صرفه‌جویی کرده بود (رجوع کنید به `docs/RAM_OPTIMIZATION_REVERT_GUIDE.md`).
> اضافه کردن رینگ‌بافرهای دوطرفه WebSocket (`4KB TX + 8KB RX`)، نگهداشتن دائمی استک تسک `wsIo` (`8KB`) و افزایش ظرفیت تایمرها به `64` اسلات، حدود **۲۰ تا ۲۲ کیلوبایت** به مصرف DRAM/Heap اضافه کرد که روی ESP32 کلاسیک باعث کمبود حافظه هنگام TLS Handshake می‌شود، اما روی بردی با RAM/PSRAM بیشتر (یا ESP32-S3) بدون هیچ مشکلی اجرا می‌شود.

---

## ۱. تشخیص ریشه‌ای مشکلات (Root Cause Analysis)

بررسی کدها نشان داد که ناپایداری، کرش‌ها و تأخیرهای ۴ تا ۵ ثانیه‌ای از **۵ نقص معماری مشخص** ناشی می‌شدند:

### مشکل ۱: Race Condition بین دو هسته روی `appTimer` و کرش `Interrupt wdt timeout on CPU0`
- **منشأ:** در `main.cpp` تابع `appTimer->startHardwareTimer(1000)` صدا زده می‌شد که یک تایمر دوره‌ای `esp_timer` با رزولوشن ۱ میلی‌ثانیه می‌ساخت (`include/Timer/HardwareTimer.h`).
- **واقعیت ESP-IDF:** تسک `esp_timer` روی **Core 0 (PRO_CPU)** با **اولویت بسیار بالای ۲۲** اجرا می‌شود (در حالی که `RuleEngine.h` به‌اشتباه فرض کرده بود `esp_timer` روی Core 1 اجرا می‌شود!). در همین حال `loop()` روی **Core 1 (APP_CPU)** با اولویت ۱ اجرا می‌شود.
- **پیامد فاجعه‌بار:**
  1. کلاس‌های `TimerStorage` (`active_timers_` min-heap، `free_nodes_`، `pool_`)، `PinManager`، `EventBus`، `RuleEngine` و `WebSocketServer` هیچ‌کدام قفل بین‌هسته‌ای ندارند.
  2. زیر بار تغییرات سریع ورودی دیجیتال (مثلاً کلیدزنی سریع روی سگمنت ورودی دارای Rule)، تابع `RuleEngine::handleInput()` روی Core 1 هم‌زمان `cloudSyncTimer`، `holdTimer`، `doubleClickTimer` و `ruleActionTimer` را کنسل و بازسازی می‌کرد، در حالی که هر ۱ میلی‌ثانیه تسک `esp_timer` روی Core 0 همان آرایه‌ها را تغییر می‌داد و Callbackهای تایمر را مستقیم درون Core 0 با اولویت ۲۲ اجرا می‌کرد!
  3. Callbackهای `appTimer` (مثل `RuleEngine.cpp:43` در لاگ کرش شما: `[Input] Synced debounced analog state of Pin 32`) درون تسک اولویت-۲۲ Core 0 اقدام به فراخوانی `Serial.printf`، `EventBus`، `wsClient->syncPinState()` (`WiFiClientSecure::write`) و تغییر `PinManager` می‌کردند که باعث فساد حافظه/اسپین‌لاک (`0xb33f...`) و **کرش `Guru Meditation Error: Core 0 panic'ed (Interrupt wdt timeout on CPU0)`** می‌شد.

### مشکل ۲: فریز ۴ تا ۱۰ ثانیه‌ای `loop()` هنگام قطع/وصل Wi-Fi و اسکن
- **منشأ:**
  1. `BootManager::loop()` هنگام افت Wi-Fi تابع `beginWifiConnectAttempt()` را صدا می‌زد که درون `executor.poll()` روی **Core 1 (`loop()`)** اجرا می‌شد.
  2. `ESP32WiFiAdapter::run(6000)` (`firmware/src/setup/ESP32WiFiAdapter.h`) تابع سنکرون `wifiMulti.run(6000)` را صدا می‌زد.
  3. داخل `include/WiFi/WiFiMulti.cpp` دو گلوگاه کاملاً مسدودکننده وجود داشت:
     - خط ۱۱۸: `WiFi.scanNetworks(false, scanHidden)` — **اسکن سنکرون مسدودکننده (۲ تا ۴ ثانیه)** روی Core 1!
     - خط ۲۷۵: `while (status != WL_CONNECTED && (millis() - startTime) <= connectTimeout) { delay(10); }` — **حلقه `delay` مسدودکننده تا ۶ ثانیه** روی Core 1!
     - به‌علاوه `ESP32WiFiAdapter.h` برای SSIDهای ۳۲ کاراکتری نیز یک حلقه `while (...) { delay(50); }` داشت.
  4. در حالت Captive Portal نیز `BootManager::handleWifiScan()` (`/scan`) تابع مسدودکننده `WiFi.scanNetworks(false, false)` را درون `loop()` اجرا می‌کرد.
- **پیامد:** هر بار که ESP سعی در اتصال مجدد به Wi-Fi داشت، `loop()` به مدت **۴ تا ۶+ ثانیه** قفل می‌شد و ورودی‌های دیجیتال/آنالوگ و RuleEngine با تأخیر ۴–۵ ثانیه‌ای اجرا می‌شدند.

### مشکل ۳: باگ بحرانی Spinlock + مسدود شدن Core 1 در `WebSocketClient` و `WebSocketServer`
- **منشأ در `WebSocketClient.cpp`:**
  1. خط ۴۴–۴۶: فراخوانی `client_->available()` (که وارد `NetworkClientSecure::connected()` ← `recv(..., MSG_PEEK)` و `mbedtls_ssl_read` و `lwip` می‌شود) **درون `portENTER_CRITICAL(&clientMux_)`** (یعنی با **قطع کامل تمام Interruptها!**). این کار روی ESP32 مستقیماً منجر به **Interrupt WDT timeout** یا قفل شدن CPU می‌شود.
  2. دسترسی به اشاره‌گر `client_` در Core 1 (`loop()` و `sendText()`) بیرون از lock هم‌زمان با ساخت/حذف `client_` در تسک Core 0 (`connectTask`).
  3. نداشتن تایم‌اوت کوتاه روی `WiFiClientSecure` (تایم‌اوت پیش‌فرض `NetworkClientSecure` برابر **۳۰ ثانیه** برای read/write و **۱۲۰ ثانیه** برای handshake بود!)؛ در نتیجه هر کندی یا قطعی نیمه‌باز روی Cloudflare WSS کل `loop()` Core 1 را قفل می‌کرد.
- **منشأ در `WebSocketServer` (`esp32_tcp.hpp` و `websockets_server.cpp`):**
  1. در `Esp32TcpServer::accept()` یک حلقه `while (available())` بود که اگر بین `hasClient()` و `server.accept()` کلاینت قطع می‌شد، می‌توانست به **حلقه بی‌نهایت** در `loop()` بیفتد.
  2. در `recvHandshakeRequest()` خواندن هر خط هدر HTTP تا `_CONNECTION_TIMEOUT` (۱۰۰۰ میلی‌ثانیه به ازای هر خط، بدون سقف تعداد خط) می‌توانست `loop()` را ثانیه‌ها معطل کند و `WiFiClient` پذیرفته‌شده تایم‌اوت سوکت نداشت.

### مشکل ۴: قطع و وصل مکرر MQTT و گیر کردن دائمی در حالت قطع
- **منشأ:**
  1. در `MqttConnectionManager::onDisconnect()`، زمان‌بند اتصال مجدد فقط زمانی تنظیم می‌شد که `if (WiFi.status() == WL_CONNECTED)` برقرار باشد! اگر در لحظه قطع MQTT وضعیت Wi-Fi موقتاً قطع بود (مثلاً افت کوتاه‌مدت که ESP-IDF خودش سریع وصل کند بدون این که `BootManager` متوجه شود)، **هیچ تایمر Reconnectی زمان‌بندی نمی‌شد و MQTT برای همیشه قطع می‌ماند**!
  2. `MqttConnectionManager` از `Ticker` (`esp_timer` روی Core 0 با اولویت ۲۲) برای صدا زدن `AchaemenidMQTT::connect()` استفاده می‌کرد که باعث تداخل هم‌زمانی با Core 1 می‌شد.
  3. تسک داخلی `espMqttClientSecure` روی Core 0 با اولویت پایین `1` اجرا می‌شد (`_mqttClient(1, 0)`) و با `wsConnect` (اولویت ۱) رقابت می‌کرد؛ همچنین KeepAlive برابر `15` ثانیه بود که در شبکه‌های دارای نوسان یا TLS روی اینترنت باعث Timeoutهای مکرر و قطع ارتباط می‌شد.
  4. در `AchaemenidMQTT::disconnect(true)` اگر کلاینت هنوز در فاز اتصال (`_connecting == true`) بود، `_connecting` ریست نمی‌شد و ارتباط نیمه‌کاره بسته نمی‌شد.

### مشکل ۵: خفگی بافر سریال زیر بار Ruleهای سریع
- در هر تغییر وضعیت ورودی، چند `INFOF(...)` پشت سر هم صادر می‌شود. بافر پیش‌فرض TX سریال روی ESP32 فقط ۲۵۶ بایت است (در باود ۱۱۵۲۰۰ حدود ۲۲ میلی‌ثانیه برای پر شدن کافی است) و پر شدن آن باعث بلاک شدن `Serial.printf` در `loop()` می‌شود.

---

## ۲. فلسفه معماری راه‌حل (Design Philosophy)

قاعده طلایی اعمال‌شده در این طراحی:

> **Core 1 (`loopTask`) = مغز زمان‌حقیقی، کاملاً تک‌نخی و بدون هیچ عملیات مسدودکننده (Zero-Blocking Real-Time Core)**
> **Core 0 (`PRO_CPU`) = تمام I/Oهای شبکه، Wi-Fi، TLS و سوکت‌های مسدودکننده**

به‌طور مشخص:
1. **تمام منطق سخت‌افزار و اتوماسیون روی Core 1 و تک‌نخی:** `PinManager` (دیجیتال و آنالوگ)، `RuleEngine`، `appTimer`، `Executor`، `EventBus` و `WebSocketServer` همگی منحصراً در `loop()` روی Core 1 اجرا می‌شوند. بنابراین نیاز به Mutex روی `PinEntry` یا `TimerStorage` صفر است و هیچ‌گونه Race Condition یا Re-entrancy بین‌هسته‌ای رخ نمی‌دهد.
2. **ارتباط Core 0 ↔ Core 1 فقط با Lock-Free SPSC Ring Buffer یا متغیرهای اتمیک (`std::atomic`):**
   - هرگز از `portENTER_CRITICAL` دور توابع شبکه/LwIP/mbedTLS استفاده نمی‌شود.
   - هرگز Callbackهای `RuleEngine` / `PinManager` از `esp_timer` یا `Ticker` (Core 0، اولویت ۲۲) صدا زده نمی‌شوند.
3. **هیچ حلقه `delay()` یا اسکن سنکرون Wi-Fi در `loop()` وجود ندارد:** همه مراحل اتصال Wi-Fi به‌صورت ماشین حالت غیرمسدودکننده (Async State Machine) پیاده‌سازی می‌شوند.

---

## ۳. جدول بودجه RAM تغییرات (برای تصمیم‌گیری سخت‌افزاری)

| مؤلفه تغییریافته | هزینه تقریبی RAM | قابلیت اجرا بدون RAM اضافی؟ |
|---|---|---|
| انتقال `appTimer->tick()` به Core 1 + `LoopOptimizer` | **~۴ بایت** | بله (رایگان و حیاتی) |
| افزایش ظرفیت `TimerBase<64>` از `32` به `64` | **~۲.۲ KB** (DRAM استاتیک) | با `32` هم کار می‌کند مگر هم‌زمان >۳۲ تایمر فعال باشد |
| `Serial.setTxBufferSize(1024)` | **~۷۶۸ بایت** (Heap) | قابل تنظیم به `512` |
| ماشین حالت غیرمسدودکننده Wi-Fi (`ESP32WiFiAdapter` + `/scan`) | **~۰ بایت** (حتی کمتر از `WiFiMulti`) | بله (رایگان و حیاتی) |
| بهبود `MqttConnectionManager` + `AchaemenidMQTT::loop()` | **~۳۲ بایت** | بله (رایگان و حیاتی) |
| اصلاح حلقه بی‌نهایت و تایم‌اوت `WebSocketServer` (`esp32_tcp.hpp`, `websockets_server.cpp`) | **۰ بایت** | بله (رایگان و حیاتی) |
| تفکیک کامل `WebSocketClient` به تسک دائمی Core 0 + رینگ‌های SPSC (`4KB TX + 8KB RX + 8KB Stack`) | **~۲۰.۵ KB** (۱۲KB استاتیک + ۸KB استک تسک دائمی) | **عامل اصلی کمبود RAM روی ESP32 کلاسیک** (روی ESP32-S3 / برد با RAM بیشتر کاملاً راحت جا می‌شود) |

---

## ۴. مستندات کامل تغییرات (۱۸ فایل) — راهنمای بازپیاده‌سازی برای هوش مصنوعی

در ادامه، تمام تغییرات به تفکیک ۵ بخش و ۱۸ فایل شرح داده شده‌اند تا یک هوش مصنوعی بتواند عین همین معماری را دوباره روی پروژه پیاده‌سازی کند.

---

### بخش A: اجرای تک‌هسته‌ای تایمرها روی Core 1 و محافظت سریال

#### ۱. `Hardware/include/Timer/Timer.h`
- ظرفیت پیش‌فرض کلاس `Timer` از `TimerBase<32>` به `TimerBase<64>` تغییر داده شد تا با `MAX_TIMER_MAP_ENTRIES = 64` در `PinTimerManager.h` هم‌خوان باشد و زیر بار Ruleهای هم‌زمان (CloudSync + Hold + DoubleClick + RuleAction + AutoOff) pool تایمر پر نشود:
```cpp
class Timer : public TimerBase<64> {
public:
  using TimerBase<64>::TimerBase;
};
```

#### ۲. `Hardware/firmware/src/core/LoopOptimizer.h`
- یک Fast-Gate سخت‌افزاری بر پایه `CCOUNT` با دوره ۱ میلی‌ثانیه اضافه شد تا `appTimer->tick()` در `loop()` با هزینه ~۳ سیکل در تیک‌های بیکار فراخوانی شود:
  - اضافه شدن `DRAM_ATTR static uint32_t s_lastTimerCycle = 0;`
  - اضافه شدن `static constexpr uint32_t TIMER_TICK_INTERVAL_CYCLES = asm_opt::ms_to_cycles(1);`
  - اضافه شدن تابع `FORCE_INLINE bool isTimerTickDue()`.

#### ۳. `Hardware/firmware/src/main.cpp`
- **در `setup()`:**
  - پیش از `Serial.begin(...)` فراخوانی `Serial.setTxBufferSize(1024);` اضافه شد تا چاپ لاگ‌های پی‌درپی زیر بار کلیدزنی سریع، `loop()` را قفل نکند.
  - فراخوانی `appTimer->startHardwareTimer(ACHAEMENID_HW_TIMER_RESOLUTION_US);` **حذف شد** تا تایمر روی Core 0 (`esp_timer`) اجرا نشود.
- **در `loop()`:**
  - بلافاصله پس از `mqttClient.processQueue()`، تابع `mqttClient.loop();` فراخوانی شد (برای Self-Healing اتصال مجدد MQTT روی Core 1).
  - پس از `executor.poll()`، تایمرهای نرم‌افزاری روی Core 1 اجرا شدند:
    ```cpp
    if (appTimer != nullptr && UNLIKELY(uniuno::isTimerTickDue())) {
      appTimer->tick();
    }
    ```

#### ۴. `Hardware/lib/AchaemenidRuleEngine/src/RuleEngine.h`
- کامنت مستندات `Threading model` اصلاح شد تا صراحتاً قید کند `handleInput()` و `appTimer->tick()` هر دو باید روی Core 1 در `loop()` اجرا شوند (نه `esp_timer`).

---

### بخش B: اتصال و اسکن ۱۰۰٪ غیرمسدودکننده Wi-Fi

#### ۵. `Hardware/firmware/src/setup/ESP32WiFiAdapter.h`
- وابستگی به `WiFiMulti.h` و متد مسدودکننده `wifiMulti.run(connectTimeoutMs)` به همراه حلقه `while (...) delay(50)` **به طور کامل حذف شدند**.
- یک ماشین حالت آسنکرون ۳ مرحله‌ای (`ConnectState::Idle`، `ConnectState::Scanning`، `ConnectState::Connecting`) جایگزین شد:
  1. **`Idle`:** اگر `WiFi.status() == WL_CONNECTED` باشد `failedMask_` را صفر کرده و `WL_CONNECTED` برمی‌گرداند. در غیر این صورت اسکن **غیرمسدودکننده** را با `WiFi.scanNetworks(true, false)` شروع می‌کند (`async = true`) و وارد حالت `Scanning` می‌شود (اگر شروع اسکن خطا داد، از طریق `beginNextDirectCredential()` مستقیماً `WiFi.begin` غیرمسدودکننده را امتحان می‌کند).
  2. **`Scanning`:** با `WiFi.scanComplete()` وضعیت اسکن را بدون توقف چک می‌کند (`WIFI_SCAN_RUNNING` ← بازگشت فوری `WL_DISCONNECTED`؛ تایم‌اوت ۸ ثانیه‌ای ایمنی دارد). پس از پایان اسکن، در `selectAndBeginBestFromScan()` بهترین شبکه ذخیره‌شده مطابق `credentials` (شامل SSIDهای ۳۲ بایتی به‌صورت یکسان) با بالاترین RSSI و بدون فلگ خطا در `failedMask_` را انتخاب کرده، `WiFi.begin(ssid, pass, channel, bssid)` را صدا می‌زند، `WiFi.scanDelete()` را اجرا می‌کند و وارد `Connecting` می‌شود. اگر هیچ شبکه آشنایی که خطا نداده باشد نبود و شبکه‌های آشنا خطا خورده بودند، `failedMask_` ریست می‌شود.
  3. **`Connecting`:** وضعیت `WiFi.status()` را غیرمسدودکننده بررسی می‌کند (`WL_CONNECTED` ← موفقیت؛ `WL_CONNECT_FAILED` / `WL_NO_SSID_AVAIL` / گذشتن `connectTimeoutMs` ← علامت‌گذاری در `failedMask_` و بازگشت به `Idle` برای تلاش بعدی).
- در `disconnect()`: وضعیت ماشین حالت به `Idle` ریست و `WiFi.scanDelete()` صدا زده می‌شود.

#### ۶. `Hardware/lib/AchaemenidBootManager/src/BootManager.cpp`
- **در `handleWifiScan()` (`/scan` در Captive Portal):**
  - به جای `WiFi.scanNetworks(false, false)` (مسدودکننده)، از `WiFi.scanComplete()` و `WiFi.scanNetworks(true, false)` استفاده شد.
  - اگر اسکن هنوز در حال اجرا باشد، فوراً پاسخ JSON سبک `{"scanning":true,"networks":[]}` برمی‌گرداند و وقتی کامل شد `{"scanning":false,"networks":[...]}` برمی‌گرداند و `WiFi.scanDelete()` را صدا می‌زند.
- **در جاوااسکریپت صفحه پورتال (`handlePortalRoot()`):**
  - در تابع `scanWifi()` بررسی `if(d.scanning){setTimeout(scanWifi,600);return;}` اضافه شد تا مرورگر تا آماده شدن نتیجه اسکن بدون فریز کردن ESP32 دوباره `/scan` را بپرسد.
- **در `stopProvisioningPortal()`:**
  - `WiFi.scanDelete();` اضافه شد تا بافر اسکن هنگام خروج از حالت AP پاک شود.

---

### بخش C: پایدارسازی MQTT، حذف `Ticker` و جلوگیری از قطع دائمی

#### ۷. `Hardware/lib/AchaemenidMQTT/src/core/MqttConnectionManager.h` و `MqttConnectionManager.cpp`
- کلاس `Ticker` (که بر پایه `esp_timer` روی Core 0 اجرا می‌شد و `AchaemenidMQTT::connect()` را از کانتکست اشتباه صدا می‌زد) **حذف شد**.
- وضعیت زمان‌بندی اتصال مجدد با فیلدهای اتمیک نگهداری می‌شود:
  - `std::atomic<uint32_t> _nextRetryMs{0};`
  - `std::atomic<uint8_t> _reconnectRetries{0};`
  - `std::atomic<bool> _retryPending{false};`
- **`onDisconnect()`:** شرط `if (WiFi.status() == WL_CONNECTED)` برداشته شد! از این پس **همیشه** زمان‌بندی Backoff را ثبت می‌کند تا اگر هنگام قطع MQTT وضعیت Wi-Fi لحظه‌ای ناپایدار بود، اتصال مجدد هرگز فراموش نشود.
- **اضافه شدن `poll(uint32_t nowMs)` و `isRetryScheduled()`:**
  - روی Core 1 توسط `AchaemenidMQTT::loop()` فراخوانی می‌شود.
  - اگر زمان سررسید شده باشد ولی `WiFi.status() != WL_CONNECTED` باشد، `_nextRetryMs` را ۱۰۰۰ میلی‌ثانیه به جلو می‌برد (و `_retryPending` را `true` نگه می‌دارد) تا به محض بازگشت Wi-Fi فوراً وصل شود.
  - در غیر این صورت `_retryPending` را پاک کرده و `_mqttClient->connect()` را صدا می‌زند.

#### ۸. `Hardware/lib/AchaemenidMQTT/src/core/AchaemenidMQTT.h` و `AchaemenidMQTT.cpp`
- **اولویت تسک Core 0:** سازنده `_mqttClient(2, 0)` (به‌جای `(1, 0)`) تنظیم شد تا در Core 0 نسبت به تسک‌های TLS WebSocket اولویت بالاتری داشته باشد و KeepAlive آن گرسنه نماند.
- **تایم‌اوت KeepAlive:** در `begin()` مقدار `_mqttClient.setKeepAlive(30)` (به‌جای `15` ثانیه) تنظیم شد تا در نوسان‌های عادی اینترنت و TLS روی پورت ۸۸۸۳ ارتباط به‌اشتباه قطع نشود.
- **ایمن‌سازی فلگ‌های بین‌هسته‌ای:** `_reconnectAfterDisconnect`، `_subscribed` و `_connecting` به `std::atomic<bool>` تبدیل شدند و `_connectStartMs` و `_lastLoopGateCycle` اضافه شدند.
- **اضافه شدن `HOT_PATH void loop()`:**
  - با CCOUNT به بازه `50ms` محدود (throttle) شده و در صورت متصل بودن در ۱ شرط خارج می‌شود.
  - اگر `_connecting` بیش از `20000ms` طول کشید و `_mqttClient.disconnected()` بود، `_connecting` را ریست می‌کند تا گیر نکند.
  - `_connManager.poll(nowMs)` را اجرا می‌کند.
  - **Self-Healing Guard:** اگر `_configured` برقرار است، `WiFi.status() == WL_CONNECTED` است، اتصال برقرار نیست، در حال اتصال نیست و هیچ Retry زمان‌بندی نشده، خودکار ظرف ۱ ثانیه Reconnect را زمان‌بندی می‌کند.
- **بهبود `connect()` و `disconnect(bool force)`:**
  - اگر `_mqttClient.connect()` در همان لحظه `false` برگرداند، بلافاصله `_connecting` پاک و Retry با تاخیر ۲ ثانیه زمان‌بندی می‌شود.
  - در `disconnect(true)` حتی اگر اتصال هنوز در مرحله Handshake باشد (`!connected() && !disconnected()`), `_connecting` پاک و `_mqttClient.disconnect(true)` صدا زده می‌شود.

---

### بخش D: جداسازی کامل `AchaemenidWebSocketClient` به Core 0 با SPSC Ring Buffer

#### ۹. `Hardware/include/Optimization/FramedSpscRing.h`
- متد `pushPrefixed(uint8_t prefix, const uint8_t* data, size_t len)` (و `writePrefixedRecord`) اضافه شد تا فریم‌های WebSocket روی Core 0 با ۱ بایت پیشوند نوع پیام (`0x01` باینری / `0x00` متنی) بدون نیاز به بافر کمکی یا تخصیص Heap مستقیماً در رینگ‌بافر RX نوشته شوند.

#### ۱۰. `Hardware/lib/AchaemenidWebSocket/src/parsers/WsClientParser.h` و `WsClientParser.cpp`
- متد `HOT_PATH void parseRaw(const char* data, size_t len, bool isBinary);` اضافه شد و `parseMessage()` به آن واگذار شد تا Core 1 بتواند فریم‌های خارج‌شده از `rxRing_` را **بدون ساخت شیء `WebsocketsMessage` و بدون هیچ کپی/Heap** پارس کند.

#### ۱۱. `Hardware/lib/AchaemenidWebSocket/src/core/WebSocketConfig.h`
- `WS_CONNECT_TASK_STACK` از `6144` به `8192` افزایش یافت (مناسب برای تسک دائمی Core 0 شامل TLS + poll + send).
- ثابت‌های رینگ‌بافر اضافه شدند:
  - `WS_TX_RING_BYTES = 4096`
  - `WS_RX_RING_BYTES = 8192`

#### ۱۲. `Hardware/lib/AchaemenidWebSocket/src/core/WebSocketClient.h` و `WebSocketClient.cpp`
- **حذف کامل `portMUX_TYPE` (`clientMux_`، `flagsMux_`، `firstConnMux_`)** و جایگزینی با `std::atomic` (`flags_`, `firstConnection_`, `pendingOpenSync_`, `pendingSyncIsFirst_`, `connected_`, `stopRequested_`).
- **حذف باگ `portENTER_CRITICAL` دور `client_->available()`!**
- **مالکیت انحصاری `client_` در تسک دائمی Core 0 (`workerTask` / `runWorkerLoop()`):**
  - در `InsecureEsp32TcpClient` تایم‌اوت‌های ایمن تنظیم شدند:
    - `client.setHandshakeTimeout(10);` (۱۰ ثانیه حداکثر برای TLS Handshake)
    - `client.setTimeout(2000);` (۲ ثانیه حداکثر برای read/write سوکت — جلوگیری از قفل ۳۰ ثانیه‌ای)
  - تسک `wsIo` روی Core 0 (اولویت ۱) در `begin()` ایجاد می‌شود و تا زمان `stop()` زنده می‌ماند:
    - اگر متصل است: تمام پیام‌های صف `txRing_` را از Core 1 تخلیه و ارسال می‌کند، `client_->poll()` را اجرا می‌کند (که پیام‌های دریافتی را با `rxRing_.pushPrefixed(...)` به Core 1 می‌فرستد)، هر ۴۵ ثانیه `ping()` می‌زند و با `ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(15))` می‌خوابد (مصرف CPU در بیکاری ~۰٪؛ با ارسال فوری از Core 1 بلافاصله توسط `xTaskNotifyGive` بیدار می‌شود).
    - اگر قطع است و `FLAGS_CAN_POLL` برقرار است: پس از سررسید تاخیر و اطمینان از آزاد بودن `!externalTlsBusy_()`، `txRing_.clear()` را انجام داده و `doConnect()` را اجرا می‌کند. پس از موفقیت در `doConnect()` به‌ترتیب `client_ = newClient;` ← `connected_ = true;` ← `pendingOpenSync_ = true;` را ست می‌کند تا هم‌زمانی باز شدن اتصال با `stateProvider_()` بدون Race باشد.
- **اجرای پاک Core 1 در `sendText()` و `loop()`:**
  - `sendText()` تنها در کمتر از ۱ میکروثانیه پیام را در `txRing_` قرار می‌دهد و `xTaskNotifyGive` می‌زند (صفر مسدودشدن روی Core 1 حتی اگر اینترنت قطع یا Cloudflare کند باشد!).
  - `loop()` روی Core 1 پرچم `pendingOpenSync_` را چک کرده و `stateProvider_()` را امن روی Core 1 می‌سازد و در `txRing_` می‌گذارد، سپس `rxRing_.drain(...)` را مستقیماً به `parser_.parseRaw(...)` تحویل می‌دهد.

---

### بخش E: ایمن‌سازی `WebSocketServer` محلی برابر حلقه‌های مسدودکننده

#### ۱۳. `Hardware/include/ArduinoWebsockets/tiny_websockets/network/esp32/esp32_tcp.hpp`
- در `Esp32TcpServer::accept()`:
  - حلقه خطرناک `while (available())` به `if (available())` تغییر یافت (جلوگیری از حلقه بی‌نهایت در صورت قطع شدن کلاینت بین `hasClient()` و `accept()`).
  - روی `WiFiClient` پذیرفته‌شده `client.setNoDelay(true);` و `client.setTimeout(150);` تنظیم شد تا کلاینت محلی مُرده نتواند `loop()` را قفل کند.

#### ۱۴. `Hardware/include/ArduinoWebsockets/websockets_server.cpp`
- در `recvHandshakeRequest()`:
  - در صورت خالی بودن خط اول (`result.head.empty()`) بلافاصله بازگشت انجام می‌شود.
  - حلقه خواندن هدرهای HTTP به حداکثر `32` خط و سقف زمانی کل `250ms` محدود شد تا کلاینت کند یا نیمه‌باز نتواند `loop()` را چند ثانیه نگه دارد.

---

## ۵. نکات و راهنمای استفاده برای پیاده‌سازی مجدد روی میکروی قوی‌تر

1. **انتخاب سخت‌افزار پیشنهادی:**
   - **ESP32-S3 (با 512KB SRAM + 8MB PSRAM)** تمام این تغییرات را با حاشیه امن بسیار زیاد اجرا می‌کند؛ به‌علاوه برای بافرهای `WS_TX_RING_BYTES` / `WS_RX_RING_BYTES` یا بافرهای mbedTLS فضای کافی خواهید داشت.
2. **چیدمان هسته‌ها روی برد جدید:**
   - اگر روی ESP32-S3 دو هسته‌ای اجرا می‌کنید، حتماً تنظیمات `ACHAEMENID_ASYNC_TCP_CORE = 0` و `ACHAEMENID_WS_CONNECT_CORE = 0` را در `ProjectConfig.h` حفظ کنید تا Core 1 کاملاً در اختیار `loop()` بماند.
3. **اگر زمانی خواستید نسخه سبک‌تر را روی ESP32 معمولی نگه دارید:**
   - بخش‌های **A** (به‌جز `TimerBase<32>` به جای `64`), **B**, **C** و **E** جمعاً کمتر از **۱ کیلوبایت RAM** مصرف می‌کنند و همان‌ها به‌تنهایی جلوی کرش `appTimer` بین دو هسته، فریز ۴–۵ ثانیه‌ای Wi-Fi، قطع دائمی MQTT و قفل `WebSocketServer` را می‌گیرند.
   - تنها بخش **D** (`WebSocketClient` با تسک دائمی Core 0 + `12KB` رینگ‌بافر) است که ~۲۰.۵ کیلوبایت RAM نیاز دارد و برای ESP32 کلاسیک سنگین بود. روی ESP32 معمولی می‌توانید فقط باگ `portENTER_CRITICAL` دور `client_->available()` را حذف کنید و `setHandshakeTimeout(10)` + `setTimeout(300)` بگذارید، ولی معماری کامل بخش **D** را برای برد قوی‌تر نگه دارید.
4. **دستور بررسی کامپایل پس از پیاده‌سازی:**
   - در پوشه `Hardware/` از `pio run -e esp32dev` (Core v2) و `pio run -e esp32dev_core3` (Core v3) استفاده کنید و خروجی درصد `RAM` و `Flash` را چک کنید.

