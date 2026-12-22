# سند معماری و دستورکار پیاده‌سازی Achaemenid WebSocket Engine (AWE)

**نوع سند:** Architecture / Engineering Handoff برای عامل هوش مصنوعی کدنویس  
**وضعیت:** Proposed — مبنای شروع طراحی تفصیلی و پیاده‌سازی، با فرض‌های صریحی که در این سند مشخص شده‌اند  
**پروژه هدف:** `KavehAhangar051/Home-Control-Hardwar-Codes`  
**شاخه توسعه:** فقط `main`  
**زبان پیاده‌سازی:** C++ سازگار با نسخه‌های واقعی Arduino-ESP32 / ESP-IDF مورد استفاده مخزن  
**اولویت‌های کیفیت:** ۱) کمینه‌سازی مصرف SRAM داخلی، ۲) صحت و امنیت پروتکل، ۳) سرعت و تأخیر کم، ۴) پایداری و توسعه‌پذیری

---

## 0. دستور مستقیم به عامل کدنویس

تو مسئول طراحی تفصیلی و پیاده‌سازی یک موتور WebSocket جدید برای ESP32 هستی. این کار یک Refactor سطحی یا بهینه‌سازی چند خط از `ArduinoWebsockets` نیست؛ هدف، طراحی و ساخت یک پیاده‌سازی مستقل از منطق پروتکل WebSocket است که از ابتدا برای MCU و محدودیت SRAM طراحی شده باشد.

پیش از هر تغییری:

1. ابتدا `AGENTS.md` ریشه مخزن را کامل بخوان.
2. سپس `docs/SI-AGENT-CODER-TOOLS.md` و Skills نصب‌شده و مرتبط را بخوان و ابزارهای مناسب را به کار بگیر. طبق راهنمای مخزن، Graphify برای شناخت مسیرهای کد و وابستگی‌ها، Context7 برای مستندات نسخه واقعی ESP-IDF/Arduino، Exa برای پژوهش وب و Agentic Atlas برای تصمیم‌های معماری غیرساده قابل استفاده‌اند. CodSpeed برای این مخزن فعال فرض نشود مگر ابزار آن فعال‌بودن مخزن را تأیید کند.
3. فایل‌های فعال `ArduinoWebsockets`، نسخه `original/`، Transport فعلی، `NetworkCore`، `NetworkClientSecure`، `Optimization` و مصرف‌کنندگان موجود را بررسی کن. نسخه‌های `original/` فقط مرجع مقایسه‌اند و نباید تغییر کنند.
4. مستند RFC 6455 و مستندات رسمی Espressif را معیار صحت قرار بده. کد فعلی و README آن، استاندارد پروتکل محسوب نمی‌شوند.
5. قبل از طراحی API عمومی، قراردادهای C++، PlatformIO، Core v2/Core v3 و مسیرهای Build واقعی مخزن را بررسی کن. از فرض‌کردن C++20، `std::span` یا APIهایی که Toolchain فعلی پشتیبانی نمی‌کند خودداری کن.
6. ابتدا یک طراحی قابل بررسی شامل State Machine، API، بودجه حافظه، Transport Contract و Test Plan آماده کن؛ سپس پیاده‌سازی را در فازهای کامل و قابل اعتبارسنجی پیش ببر. تصمیم‌های باز این سند را با فرض‌های موقت مشخص‌شده حل کن و آن‌ها را پنهانی به تصمیم قطعی تبدیل نکن.
7. کتابخانه قدیمی را در ابتدای کار حذف یا جایگزین نکن. موتور جدید را مستقل و موازی بساز، تست و مقایسه کن، سپس Wrapper سازگاری و مهاجرت مصرف‌کنندگان را طراحی کن.
8. فقط روی `main` کار کن؛ Branch و Pull Request نساز. `git pull`، force-push و بازنویسی تاریخ ممنوع است. تغییرات مرتبط را در Commitهای معنادار Conventional Commit گروه‌بندی کن.
9. مطابق `AGENTS.md`، فقط Buildهای PlatformIO مرتبط، C/C++ Format و Lint لازم را اجرا کن. تست‌ها و Benchmarkهایی را که واقعاً اجرا نشده‌اند، موفق گزارش نکن.
10. هیچ ادعای «Zero Heap»، «Zero Copy»، «چند برابر سریع‌تر» یا «صرفه‌جویی X درصدی SRAM» بدون اندازه‌گیری تکرارپذیر منتشر نکن.

**خروجی مورد انتظار:** یک WebSocket Engine قابل استفاده به‌عنوان کتابخانه مستقل عمومی برای ESP32، با حافظه محدود و قابل پیش‌بینی، پیاده‌سازی استاندارد و امن، API مبتنی بر Streaming، Client و Server، و مسیر روشن برای افزودن WSS.

---

# 1. زمینه و چشم‌انداز بلندمدت

## 1.1 مسئله‌ای که می‌خواهیم حل کنیم

کتابخانه‌های موجود WebSocket، MQTT، HTTP و HTTPS معمولاً هرکدام بخشی از مدیریت اتصال، بافر، Parser، صف، Callback، زمان‌بندی و حافظه را جداگانه پیاده‌سازی می‌کنند. حتی اگر بعدها یک کتابخانه هماهنگ‌کننده روی آن‌ها قرار بگیرد، ضعف‌های داخلی هر پروتکل همچنان باقی می‌ماند.

هدف کاربر صرفاً ساخت یک Wrapper برای هماهنگ‌کردن چهار کتابخانه موجود نیست. هدف این است که **هر پروتکل ابتدا با معماری درست و متناسب با MCU از پایه پیاده‌سازی شود**؛ سپس پس از حرفه‌ای‌شدن موتورهای مستقل، زیرساخت مشترکی برای هماهنگ‌سازی و استفاده مجدد از منابع ساخته شود.

ترتیب راهبردی پروژه:

1. بازطراحی و پیاده‌سازی مستقل WebSocket به‌عنوان اولین پروتکل.
2. تکمیل و اندازه‌گیری WebSocket روی ESP32.
3. استفاده از درس‌ها و قراردادهای اثبات‌شده برای بازطراحی MQTT.
4. پیاده‌سازی HTTP و HTTPS به‌عنوان یک موتور HTTP با Transport معمولی یا TLS.
5. پس از بالغ‌شدن موتورهای پروتکل، طراحی Communication Core برای اشتراک زمان‌بندی، مدیریت حافظه، Transport، TLS و ابزارهای نظارت.
6. BLE در آینده می‌تواند Adapter مستقل خود را به این اکوسیستم اضافه کند؛ BLE نباید به‌اجبار داخل انتزاع TCP قرار گیرد.

## 1.2 اولویت‌های غیرقابل مذاکره

ترتیب اهمیت کیفیت از دید مالک پروژه:

1. **مصرف کمتر SRAM داخلی:** مهم‌ترین معیار تصمیم‌گیری.
2. **سرعت بیشتر:** پس از مصرف SRAM، اما همچنان بسیار مهم.
3. **صحت کامل پروتکل و امنیت:** کاهش حافظه یا افزایش سرعت نباید با نقض استاندارد یا تضعیف امنیت حاصل شود.
4. پایداری، قابلیت پیش‌بینی رفتار، مدیریت خطا و Backpressure.
5. توسعه‌پذیری و قابلیت استفاده مستقل توسط دیگر توسعه‌دهندگان ESP32.

یک راه‌حل که سریع‌تر است اما SRAM بیشتری مصرف می‌کند، به‌صورت خودکار بهتر نیست. یک راه‌حل که SRAM را کم می‌کند اما باعث Busy Loop، از دست رفتن داده، رفتار غیر استاندارد یا آسیب‌پذیری می‌شود نیز پذیرفته نیست.

## 1.3 چیزی که فعلاً در Scope نیست

- ساخت TCP/IP Stack از صفر.
- ساخت Wi-Fi MAC/PHY یا کنترل مستقیم مدولاسیون و بیت‌های فیزیکی رادیو.
- ساخت رمزنگاری TLS از صفر.
- پیاده‌سازی همه WebSocket Extensions در نسخه اول.
- ساخت Communication Core مشترک چهار پروتکل پیش از اثبات موتور مستقل WebSocket.
- حذف ناگهانی کتابخانه فعلی یا تغییر بی‌دلیل API مصرف‌کنندگان فعلی.

---

# 2. تعریف دقیق «کنترل بیت‌به‌بیت»

مالک پروژه می‌خواهد روی اطلاعات ارسالی و دریافتی نظارت دقیق داشته باشد؛ یعنی هر بیت و بایتی که در منطق پروتکل ساخته، دریافت، تفسیر، اعتبارسنجی یا ارسال می‌شود قابل کنترل و بررسی باشد.

این خواسته در سطح WebSocket باید به‌صورت دقیق اجرا شود:

- بیت FIN و بیت‌های RSV1/RSV2/RSV3 بررسی شوند.
- Opcode و Mask bit صریحاً استخراج و اعتبارسنجی شوند.
- طول Payload با قواعد 7-bit، 16-bit و 64-bit خوانده شود.
- Mask Key چهار بایتی و Offset ماسک در هر قطعه مدیریت شود.
- هر بایت قبل و بعد از Masking در مسیر Debug قابل بررسی باشد.
- Parser State، تعداد بایت خوانده‌شده/ارسال‌شده، طول باقی‌مانده، خطا و انتقال وضعیت قابل Trace باشند.
- لایه Transport باید تعداد بایت‌هایی را که واقعاً خوانده یا نوشته شده‌اند گزارش کند.

اما WebSocket پس از TCP و در WSS پس از TLS قرار دارد. کتابخانه WebSocket نمی‌تواند بیت‌های فیزیکی مدوله‌شده روی آنتن Wi-Fi را مستقیماً کنترل کند. مسیر واقعی چنین است:

`Application Data → WebSocket Frames → (TLS Records در WSS) → TCP → IP → Wi-Fi MAC/PHY → Radio`

بنابراین:

- **قابل کنترل توسط AWE:** بیت‌ها و بایت‌های Header و Payload مربوط به WebSocket، Mask/Unmask، وضعیت Parser و داده قابل مشاهده در مرز Transport.
- **قابل مشاهده با Adapterهای پایین‌تر:** بایت‌های TCP و در صورت استفاده از TLS Adapter، داده Plaintext قبل از رمزنگاری و Ciphertext بعد از آن.
- **خارج از کنترل مستقیم AWE:** بیت‌های فیزیکی Wi-Fi، مدولاسیون، Coding، زمان‌بندی Radio و جزئیات PHY؛ این‌ها متعلق به Wi-Fi Driver/Hardware هستند.

برای این نیاز باید یک Trace/Diagnostics Engine کم‌هزینه داشته باشیم؛ نه اینکه در حالت Release همه Payloadها را در حافظه ذخیره یا Log کنیم. Trace تمام داده‌ها فقط باید قابلیت Debug اختیاری، محدود و قابل خاموش‌کردن داشته باشد.

---

# 3. بررسی پیاده‌سازی WebSocket فعلی در مخزن

## 3.1 محدوده بررسی و احتیاط در تفسیر

کتابخانه فعال بررسی‌شده در مسیر زیر قرار دارد:

`HUB/include/ArduinoWebsockets/`

فایل‌ها و بخش‌های مهم بررسی‌شده شامل:

- `tiny_websockets/client.hpp`
- `tiny_websockets/internals/websockets_endpoint.hpp`
- `websockets_endpoint.cpp`
- `websockets_client.cpp`
- `tiny_websockets/message.hpp`
- `tiny_websockets/internals/data_frame.hpp`
- `tiny_websockets/internals/ws_common.hpp`
- `tiny_websockets/network/tcp_client.hpp`
- `tiny_websockets/network/generic_esp/generic_esp_clients.hpp`
- `tiny_websockets/network/esp32/esp32_tcp.hpp`
- `ArduinoWebsocketsAsm.h`
- `tiny_websockets/ws_config_defs.hpp`
- `crypto.cpp`

این بررسی، Static Source Review از مسیرهای بالا است؛ نه Benchmark مستقل و نه ممیزی کامل تمام رفتارهای Client و Server. پیاده‌سازی `websockets_server.cpp`، تمام مسیرهای Original و تمام رفتارهای Runtime باید در مرحله شروع توسعه مجدداً بررسی شوند. هر موردی که در این سند «مشکل مشاهده‌شده» نامیده شده، به کد مسیر بررسی‌شده مربوط است؛ هر موردی که هنوز بررسی نشده باید به‌عنوان سؤال ممیزی ثبت شود.

## 3.2 نقاط مثبت نسخه فعلی که می‌توان از ایده آن‌ها استفاده کرد

کتابخانه فعلی کاملاً بی‌ارزش نیست و برخی اصلاحات آن مفیدند:

- دریافت Frame با State Machine مرحله‌ای `Header → ExtLen → MaskKey → Payload` تا حدی غیرمسدودکننده شده است.
- دریافت ناقص TCP لزوماً به معنای از دست‌رفتن Frame نیست و State دریافت حفظ می‌شود.
- تعداد Frameهای پردازش‌شده در یک `poll()` محدود شده تا Loop بیش از حد اشغال نشود.
- برای Callbackها از `FastFunction` با Small Buffer Optimization استفاده شده است.
- مسیر Masking اسمبلی برای Xtensa اضافه شده است.
- برای SHA-1 Handshake در برخی پیکربندی‌های ESP32 از APIهای رمزنگاری ESP-IDF استفاده شده است.
- برخی تبدیل‌های غیرضروری بین `String` و `std::string` کاهش یافته‌اند.

این ایده‌ها باید به‌صورت مستقل ارزیابی و در صورت اثبات مفیدبودن، با طراحی جدید سازگار شوند. کد یا ادعاهای README نباید بدون تست مبنای معماری جدید قرار گیرند.

## 3.3 مشکلات مشاهده‌شده در مصرف SRAM و مدیریت حافظه

### الف) دریافت، اندازه کامل Payload را از ابتدا رزرو می‌کند

در `websockets_endpoint.cpp`، `stepRxFrame()` در نهایت از الگویی مشابه زیر استفاده می‌کند:

```cpp
_rxState.payload.resize(static_cast<size_t>(_rxState.payload_len));
```

بنابراین Parser با وجود State Machine غیرمسدودکننده، همچنان کل Payload یک Frame را در `WSString` نگهداری می‌کند. حد پیش‌فرض مشاهده‌شده در مسیر بررسی‌شده ۳۲ KiB است، مگر اینکه Macro محدودکننده دیگری تعریف شود.

نتیجه: دریافت تدریجی شبکه به معنای مصرف حافظه مستقل از اندازه پیام نیست. `resize()` می‌تواند Heap را درگیر کند و ظرفیت بزرگ‌شده نیز با `clear()` الزاماً آزاد نمی‌شود؛ در نتیجه حافظه ظرفیت قبلی ممکن است در طول عمر Endpoint باقی بماند.

**راهکار جدید:** دریافت Payload باید واقعاً Streaming باشد؛ اندازه بافر فعال باید مستقل از اندازه کل Frame/Message و محدود به Chunk Pool باشد.

### ب) Fragmentation پیام‌ها در یک String تجمیع می‌شود

در `message.hpp`، `StreamBuilder` قطعات را با عملیات‌هایی مانند زیر به یک `WSString` اضافه می‌کند:

```cpp
this->_content += frame.payload;
```

این کار می‌تواند ظرفیت رشته را چند بار افزایش دهد، داده را جابه‌جا کند و برای یک پیام منطقی بزرگ مصرف SRAM قابل توجهی داشته باشد.

**راهکار جدید:** Streaming، رفتار اصلی باشد. هر Fragment یا Chunk پس از اعتبارسنجی به مصرف‌کننده تحویل شود. تجمیع کامل پیام یک Feature اختیاری با بافر و حداکثر اندازه صریح باشد.

### ج) ارسال کوچک Stack بزرگی رزرو می‌کند و ارسال بزرگ Heap می‌گیرد

در Encoder فعلی:

```cpp
static constexpr size_t kStackFrameLimit = 1536;
uint8_t frame_buf[kStackFrameLimit + 14];
```

برای Payloadهای کوچک، بافر تقریبی ۱۵۵۰ بایتی در Stack رزرو می‌شود. برای Payloadهای بزرگ‌تر، `new[]` و یک کپی کامل از Frame استفاده می‌شود.

این طراحی نه از نظر Stack برای MCU ایده‌آل است و نه در پیام بزرگ SRAM را مستقل از طول پیام نگه می‌دارد. در سیستم چنداتصالی، Stack بزرگ در هر فراخوانی می‌تواند خطرناک باشد.

**راهکار جدید:** Header حداکثر ۱۴ بایت و Payload در قطعات کوچک ارسال شوند؛ هیچ آرایه بزرگ Stack یا Heap متناسب با طول کامل پیام ساخته نشود.

### د) لایه Transport نتیجه واقعی Write را گزارش نمی‌کند

در `TcpClient` فعلی، برخی توابع ارسال `void` هستند. Adapter مربوط به ESP32 مقدار برگشتی `client.write()` را بررسی نمی‌کند.

در TCP ممکن است فقط بخشی از داده پذیرفته شود یا ارسال به علت پرشدن Send Buffer موقتاً متوقف شود. API فعلی برای مدیریت دقیق Partial Write، Would-Block و ادامه ارسال Contract کافی ندارد.

**راهکار جدید:** Transport باید تعداد واقعی بایت‌های منتقل‌شده و وضعیت `Progress / WouldBlock / Closed / Error` را بازگرداند. Encoder باید Offset ارسال را حفظ و بعداً از همان نقطه ادامه دهد.

### هـ) تخصیص‌های پویا در ساختار Client و Headerها

در کد فعلی موارد زیر وجود دارند:

- `std::string` به‌عنوان `WSString`.
- `std::vector<std::pair<WSString, WSString>>` برای Custom Headerها.
- `std::vector<WSString>` برای Headerهای پاسخ Handshake.
- `std::shared_ptr` برای مالکیت Transport.
- `std::make_shared` و `new` در ساخت Client و TLS Client.
- ساخت رشته‌های موقت در URL، Handshake، Header و تبدیل `String`/`std::string`.

این ابزارها ذاتاً همیشه بد نیستند؛ ولی در یک کتابخانه Memory-First باید مصرف و ضرورت تک‌تک آن‌ها روشن باشد. در Hot Path جدید، استفاده از Containerهای پویا و Ownership مبهم پذیرفته نیست.

### و) Copy/Move غیرمعمول و مالکیت مبهم

در بعضی Copy/Move Constructorها، منبع `const` با `const_cast` تغییر داده می‌شود تا Client/Socket عملاً به مقصد منتقل شود. این رفتار با معنای معمول Copy در C++ سازگار نیست و ممکن است خوانایی، پیش‌بینی‌پذیری و ایمنی مالکیت را کاهش دهد.

**راهکار جدید:** Session و Transport باید مالکیت صریح داشته باشند. Move واقعی برای انتقال مالکیت، Copy ممنوع یا کاملاً معنایی و بدون دستکاری شیء `const` باشد.

## 3.4 مشکلات مشاهده‌شده در منطق پروتکل و Transport

### الف) Handshake همگام و مبتنی بر Read Line

در مسیر Client، `connect()` پس از برقراری TCP، درخواست Handshake را ارسال و با `readLine()` پاسخ را دریافت می‌کند. `readLine()` در Adapter فعلی حلقه خواندن دارد و تا Newline/Timeout ادامه پیدا می‌کند. این مدل، اتصال را به عملیات همگام وابسته می‌کند و کنترل دقیق زمان‌بندی و بودجه پردازش را دشوار می‌سازد.

### ب) Parser هدرها محدودیت‌ها و تفسیر کامل HTTP را ندارد

در مسیر بررسی‌شده، پاسخ Handshake در Vector رشته‌ها جمع‌آوری و سپس Parse می‌شود. موارد قابل اصلاح/ممیزی عبارت‌اند از:

- سقف صریح مجموع بایت Headerها، تعداد Headerها و طول هر Line.
- Parse کردن Tokenهای `Connection`؛ این Header می‌تواند چند Token داشته باشد.
- تطبیق Case-Insensitive و Trim صحیح Whitespace در Headerها.
- بررسی کامل Status و Headerهای اجباری Upgrade.
- مدیریت Duplicate Headerها و مقادیر تکراری به‌شکل مشخص.
- مدیریت بایت‌های اضافی دریافت‌شده پس از `\r\n\r\n` که ممکن است ابتدای Frame اول WebSocket باشند.
- Timeoutهای مبتنی بر Deadline و State Machine، نه انتظار حلقه‌ای.
- Parse صحیح URL، پورت، Path، Query و IPv6 در صورت پشتیبانی API.

### ج) اعتبارسنجی Frame باید کامل و نقش‌محور باشد

در مسیر Frame Decoder مشاهده‌شده، استخراج Header انجام شده اما اعتبارسنجی صریح همه قواعد ضروری در همان مسیر دیده نمی‌شود. مواردی که باید در موتور جدید حتماً بررسی شوند:

- RSVها بدون Extension مذاکره‌شده باید صفر باشند.
- Opcode ناشناخته یا رزروشده باید رد شود.
- Mask bit باید مطابق نقش Endpoint بررسی شود.
- Control Frame باید FIN=1 و Payload حداکثر ۱۲۵ بایت داشته باشد.
- Extended Length باید Canonical و از نظر عددی معتبر باشد.
- بیت پرارزش Length 64-bit باید مطابق RFC صفر باشد.
- Continuation فقط در زمان وجود Message Fragmented معتبر است.
- شروع Message داده‌ای جدید در میانه Fragmented Message قبلی غیرمجاز است، مگر Extension مذاکره‌شده اجازه دهد.
- Control Frame می‌تواند بین Fragmentها قرار گیرد و باید همان‌جا پردازش شود.
- UTF-8 پیام Text و Reason مربوط به Close باید اعتبارسنجی شود.
- Close Payload با طول دقیقاً یک بایت نامعتبر است.

### د) Masking و Randomness در پیکربندی فعلی ایراد جدی دارند

در فایل `tiny_websockets/ws_config_defs.hpp` تعریف زیر مشاهده شده است:

```cpp
#define _WS_CONFIG_NO_TRUE_RANDOMNESS
```

و در `crypto.cpp`، در صورت فعال بودن این Macro، `randomBytes()` یک رشته ثابت/تکراری تولید می‌کند. بنابراین کلید Handshake در این پیکربندی تصادفی واقعی نیست.

همچنین در `websockets_endpoint.hpp` کلید پیش‌فرض Mask به‌صورت چهار بایت صفر تعریف شده است. مسیر ارسال فعلی نیز در محاسبه `active_mask`، ماسک‌کردن را به غیرصفر بودن کلید مشروط می‌کند. در نتیجه با کلید صفر، بیت Mask ممکن است در Header فعال بماند ولی Payload عملاً XOR نشود. این رفتار با الزام Masking امن Client-to-Server سازگار نیست.

**راهکار جدید:**

- Mask Key هر Frame خروجی Client باید تازه و غیرقابل پیش‌بینی باشد.
- روی ESP32 از RNG سخت‌افزاری معتبر مطابق شرایط مستند ESP-IDF استفاده شود؛ مسیر تست باید RNG تزریقی و قطعی داشته باشد، ولی در Build Release به RNG ثابت/تکراری سقوط نکند.
- `esp_fill_random()`/`esp_random()` فقط با رعایت پیش‌شرط‌های Entropy نسخه واقعی ESP-IDF استفاده شوند.
- هیچ مسیر پیش‌فرضی برای ارسال Masked Client Frame با Key ثابت یا صفر وجود نداشته باشد.
- عملیات XOR فقط به غیرصفر بودن کلید وابسته نشود؛ Masking تابع Mask bit و Role باشد.
- Client تمام Frameهای خروجی را Mask کند؛ Server هیچ Frame خروجی را Mask نکند.

### هـ) Close Handshake باید State Machine مستقل داشته باشد

در Endpoint فعلی، مسیر `close()` پس از ارسال Close Frame، Transport را می‌بندد. رفتار جدید باید Close handshake استاندارد را مدیریت کند: ارسال Close، دریافت Close طرف مقابل، جلوگیری از ارسال Data Frame جدید پس از Close، Deadline برای انتظار و بستن اتصال پس از تکمیل Handshake یا Timeout سیاست‌گذاری‌شده.

### و) Blocking Read و Busy Loop

در مسیر `readBlocking()` برای پلتفرم‌هایی که Blocking Read ندارند، حلقه انتظار با `continue` اجرا می‌شود. چنین الگویی می‌تواند CPU را اشغال کند و در برنامه بلادرنگ باعث تأخیر سایر کارها شود.

**راهکار جدید:** هیچ حلقه انتظار بی‌نهایت یا Busy Loop در مسیر پروتکل مجاز نیست. `process()` باید در صورت نبود داده سریعاً برگردد و اجرای مجدد به زمان‌بندی بیرونی یا Notification واگذار شود.

## 3.5 برداشت نهایی از نسخه فعلی

نسخه فعلی در برخی Hot Pathها بهبود گرفته، اما هنوز معماری آن بر پایه `String` کامل، تجمیع Payload، بافر بزرگ Send، Handshake همگام و Contract ناقص Transport شکل گرفته است. این اختلاف با هدف مورد نظر کاربر بنیادی است؛ بنابراین بهتر است موتور جدید از صفر طراحی شود و نسخه فعلی فقط به‌عنوان مرجع رفتاری/مقایسه‌ای باقی بماند.

ادعاهای Performance موجود در README (برای مثال ۴ تا ۸ برابر سرعت Masking یا Zero-Heap تا اندازه مشخص) نتیجه Benchmark مستقل و قابل تکرار برای کتابخانه عمومی محسوب نمی‌شوند. اعداد مصرف RAM Firmware کامل نیز معیار مصرف مستقل AWE نیستند.

---

# 4. اصول معماری AWE

## 4.1 اصول اصلی

1. **Streaming-First:** موتور پروتکل هیچ‌وقت برای Parse کردن یک Frame مجبور به نگهداری کل Payload نیست.
2. **Bounded Memory:** تمام بافرها، صف‌ها، تعداد Sessionها و Headerها سقف مشخص دارند.
3. **No Dynamic Allocation in Hot Path:** پس از Initialization، Decoder، Encoder، Masking، Validation و Session Processing نباید Heap allocation انجام دهند.
4. **Explicit Ownership:** عمر داده، مالک بافر، انتقال مالکیت و زمان معتبر بودن Pointer کاملاً روشن باشد.
5. **Byte-Stream Transport:** WebSocket تنها با یک Byte Stream کار کند؛ TCP یا TLS Adapter را نشناسد.
6. **Role-Aware Protocol:** نقش Client و Server در Masking، Handshake و اعتبارسنجی صریح باشد.
7. **Incremental State Machines:** Handshake، Frame Decode، Frame Encode و Close همگی قابل ادامه و غیرمسدودکننده باشند.
8. **Backpressure-Aware:** وقتی مصرف‌کننده یا TCP آماده نیست، سیستم نباید داده را بی‌نهایت Buffer کند.
9. **Correctness Before Assembly:** ابتدا Parser قابل اثبات و قابل تست نوشته شود؛ سپس فقط Hot Pathهای اندازه‌گیری‌شده بهینه‌سازی اسمبلی شوند.
10. **Portable Core:** منطق WebSocket تا جای ممکن از ESP-IDF و Xtensa مستقل باشد؛ Platform Adapterها جدا باشند.
11. **Observable Without Being Expensive:** Diagnostics باید با Counter و Event ثابت قابل استفاده باشد؛ ثبت Payload کامل در Release خاموش باشد.
12. **No Hidden Defaults:** اندازه Buffer، Max Frame، Timeout، تعداد Session و امنیت TLS به‌صورت شفاف و قابل تنظیم باشند.

## 4.2 نقشه لایه‌ها

```text
Public API
  └── Client API / Server API / Streaming API / Event API
        │
        ▼
WebSocket Session Engine
  ├── Session State Machine
  ├── Fragmentation State
  ├── Ping / Pong / Close Management
  ├── Role and Subprotocol State
  └── Flow Control / Backpressure
        │
        ├───────────────┬───────────────────┐
        ▼               ▼                   ▼
Handshake Engine   Frame Decoder       Frame Encoder
        │               │                   │
        └───────────────┴───────────────────┘
                        │
                 Validation Engine
                        │
                 Bounded Buffer Engine
                        │
                 Byte Stream Transport
                   ├── Plain TCP Adapter
                   └── TLS Stream Adapter (WSS)
```

این نمودار لایه‌های منطقی را نشان می‌دهد. لازم نیست برای هر Box یک کلاس بزرگ یا Virtual Interface جدا ساخته شود. مرزها باید واقعی و قابل تست باشند، اما تعداد Abstractionها باید حداقلِ لازم بماند.

## 4.3 نقش Client و Server

پیشنهاد معماری، داشتن یک موتور Frame/Session مشترک با پارامتر Role است:

- `ClientRole`: درخواست Upgrade می‌فرستد، پاسخ 101 را اعتبارسنجی می‌کند، Frameهای خروجی را Mask و Frameهای ورودی را Unmasked انتظار دارد.
- `ServerRole`: درخواست Upgrade را اعتبارسنجی می‌کند، پاسخ 101 می‌سازد، Frameهای ورودی Client را Masked انتظار دارد و Frameهای خروجی را بدون Mask می‌فرستد.

موتور Client و Server نباید دو نسخه جدا از Parser و Encoder داشته باشند. تفاوت‌های Role باید در Policy/Config صریح و تست‌شده باشند.

**فرض اجرایی این سند:** معماری از ابتدا Client و Server را پوشش می‌دهد، اما برای کاهش ریسک می‌توان اولین مسیر End-to-End را با Client کامل کرد و سپس Server را بدون تغییر هسته اضافه کرد. این ترتیب اجرا نباید باعث طراحی Client-only و غیرقابل استفاده مجدد شود.

---

# 5. طراحی Frame Decoder و Validation Engine

## 5.1 State Machine پیشنهادی دریافت

Stateهای منطقی پیشنهادی:

1. `NeedBaseHeader` — دریافت ۲ بایت ابتدایی.
2. `NeedExtendedLength16` — دریافت ۲ بایت طول اضافی، در صورت Length marker برابر 126.
3. `NeedExtendedLength64` — دریافت ۸ بایت طول اضافی، در صورت marker برابر 127.
4. `NeedMaskKey` — دریافت ۴ بایت Mask Key، اگر Mask bit فعال باشد.
5. `ValidateFrameHeader` — بررسی FIN/RSV/Opcode/Role/Length/Fragmentation و Policy.
6. `PayloadStreaming` — دریافت Payload در قطعات محدود.
7. `FrameComplete` — اعلام پایان Frame و Reset کردن State برای Frame بعدی.
8. `ProtocolError` — ثبت خطا، ارسال Close مناسب در صورت امکان و شروع Close handshake.

State واقعی می‌تواند فشرده‌تر یا ترکیبی باشد، اما رفتار آن باید قابل توضیح و قابل تست باشد.

## 5.2 State ثابت هر Session

حداقل داده‌های موردنیاز Parser باید در ساختار ثابت و کم‌حجم نگهداری شوند:

- دو بایت Base Header یا فیلدهای استخراج‌شده.
- حداکثر ۸ بایت Extended Length.
- چهار بایت Mask Key.
- Opcode، FIN، RSV، Mask، Role.
- طول کل Frame در نوع عددی مناسب (برای مثال `uint64_t`).
- تعداد بایت‌های دریافت‌شده و باقی‌مانده.
- Mask offset modulo 4 که بین Chunkها حفظ می‌شود.
- وضعیت Fragmented Message و نوع Message اصلی.
- وضعیت Incremental UTF-8 Validator برای Text/Close reason.
- وضعیت Close handshake و Deadlineها.

برای Parse Header از Overlay کردن Structهای Bit-Field روی دو بایت شبکه‌ای استفاده نکن؛ چیدمان Bit-Field در C++ به Compiler/ABI وابسته است. بیت‌ها را با Mask و Shift صریح استخراج کن.

## 5.3 Streaming Payload

Decoder باید هر بار فقط بخشی از داده را از Transport بخواند:

- اندازه Chunk یک پارامتر Compile-Time یا Config ثابت باشد.
- مقدار اولیه برای آزمایش می‌تواند ۶۴، ۱۲۸، ۲۵۶ و ۵۱۲ بایت باشد؛ مقدار نهایی فقط با Benchmark انتخاب شود.
- داده دریافت‌شده در Buffer Pool محدود قرار گیرد.
- اگر Mask فعال است، همان Chunk با Offset صحیح Unmask شود؛ Offset باید با طول Chunk قبلی به‌روزرسانی شود.
- UTF-8 Validator باید وضعیت ناقص کاراکتر چندبایتی را بین Chunkها نگه دارد.
- Chunk پس از Callback آزاد/بازگردانده شود؛ Callback نباید Pointer را بعد از پایان فراخوانی نگه دارد، مگر اینکه API Lease مالکیت صریح ارائه کرده باشد.
- در صورت کندی Consumer، Parser باید Pause/Backpressure را اعمال کند؛ نه اینکه بی‌نهایت داده جمع کند.

## 5.4 اعتبارسنجی الزامی Frame

پیش از تحویل Payload، موارد زیر بررسی شوند:

- RSV1/2/3 بدون Extension مذاکره‌شده برابر صفر باشند.
- Opcode فقط یکی از Continuation، Text، Binary، Close، Ping، Pong باشد؛ Opcode رزروشده/ناشناخته رد شود.
- طول 64-bit با MSB نامعتبر رد شود و هر تبدیل طول با Overflow/`SIZE_MAX` کنترل شود.
- طول Extended باید Canonical باشد؛ اگر طول را می‌توان با قالب کوتاه‌تر بیان کرد، قالب غیرCanonical رد شود.
- Client ورودی باید Frameهای Server بدون Mask دریافت کند.
- Server ورودی باید Frameهای Client با Mask دریافت کند.
- Control Frameها باید FIN=1 داشته باشند و طول آن‌ها حداکثر ۱۲۵ باشد.
- Control Frameها Fragment نمی‌شوند.
- Continuation فقط وقتی معتبر است که یک Message Fragmented باز وجود داشته باشد.
- در یک Message Fragmented، Frame داده‌ای جدید با Opcode غیرContinuation قبل از آخرین Fragment مجاز نیست.
- Control Frameها می‌توانند میان Fragmentها بیایند و باید بدون خراب‌کردن وضعیت Message اصلی پردازش شوند.
- Fragmentهای یک Message به ترتیب و بدون Interleave با Message دیگر پردازش شوند، مگر Extension مجاز شده باشد.
- UTF-8 پیام Text در طول کل پیام بررسی شود؛ UTF-8 نامعتبر باید خطای مناسب ایجاد کند.
- Close Frame با Payload تک‌بایتی رد شود؛ Status Code و UTF-8 Reason معتبرسنجی شوند.
- Frame/Message بزرگ‌تر از Policy محلی پیش از مصرف حافظه بیشتر رد شود.

## 5.5 Fragmentation

پشتیبانی از هر دو پیام Fragmented و Unfragmented الزامی است.

رفتار پیشنهادی:

- با دریافت Text/Binary با FIN=0، Message جدید باز شود.
- Frameهای Continuation تا FIN=1 به همان Message تعلق داشته باشند.
- Control Frame می‌تواند در این فاصله پردازش شود.
- Streaming API هر قطعه را به همراه اطلاعات `message type`, `first/continuation/last`, `frame boundary` و `message boundary` به Consumer ارائه کند.
- Aggregate Mode اختیاری باید از سقف مشخص پیروی کند و بافر آن توسط مالک API تأمین یا از Pool محدود دریافت شود.
- بدون Aggregate، حجم Message منطقی می‌تواند از ظرفیت Chunk Buffer بزرگ‌تر باشد؛ محدودیت سیاستی Message همچنان قابل تعریف است.

---

# 6. طراحی Frame Encoder

## 6.1 ارسال قطعه‌ای

Encoder نباید یک Frame کامل را در حافظه بسازد. مسیر پیشنهادی:

1. Header دو تا ده بایتی را در Buffer کوچک بساز.
2. در Client، Mask Key تازه و امن تولید کن و در Header قرار بده.
3. Header و Mask Key را با Partial Write مدیریت‌شده ارسال کن.
4. Payload را با Chunkهای محدود از منبع داده بخوان.
5. در Client، هر Chunk را در محل Buffer موقت Mask کن و با Offset پیوسته ارسال کن.
6. در صورت Partial Write یا WouldBlock، Offset همان Chunk و Frame حفظ شود.
7. پس از ارسال کامل Payload، Frame تمام شود و State برای Frame بعدی آماده گردد.

## 6.2 قرارداد منبع داده خروجی

سه روش API را بررسی کن:

- **Borrowed Buffer:** کاربر Pointer و Length می‌دهد؛ حافظه باید تا اعلام Completion معتبر و بدون تغییر بماند.
- **Streaming Producer:** کتابخانه هنگام آماده بودن Transport از Callback/Source داده قطعه‌ای می‌گیرد.
- **Bounded Copy API:** برای پیام‌های کوچک، کتابخانه داده را در Pool محدود کپی می‌کند و تا سقف مشخص Queue می‌کند.

API باید تفاوت این روش‌ها را واضح کند. تابعی که ارسال Async انجام می‌دهد نباید به‌ظاهر داده را کپی کرده باشد درحالی‌که فقط Pointer کاربر را برای بعد نگه می‌دارد.

## 6.3 قوانین Masking

- هر Client Frame خروجی، شامل Continuation و Control، باید Mask شود.
- هر Server Frame خروجی نباید Mask شود.
- Mask Key در هر Frame Client تازه و غیرقابل پیش‌بینی باشد.
- Mask Key صفر یا ثابت، Default یا Fallback مجاز نیست.
- حتی اگر مقدار تصادفی خاصی صفر از آب درآمد، منطق Masking نباید بر اساس `key != 0` تصمیم بگیرد؛ معیار، Role و Mask bit است.
- Mask کردن فقط روی Payload انجام شود؛ Header و خود Mask Key مشمول XOR نیستند.
- پیاده‌سازی سریع باید برای Alignmentهای ۰ تا ۳ بایت، طول‌های ۰ تا ۳ بایت، Tail و ادامه Mask offset در چند Chunk تست شود.

## 6.4 Control Frameها

Ping/Pong/Close باید مسیر کوتاه و کم‌هزینه داشته باشند. برای Ping/Pong حداکثر ۱۲۵ بایت Payload مجاز است. Ping دریافتی باید در زمان مناسب با Pong دارای همان Payload پاسخ داده شود. صف و Buffer مربوط به Control نباید توسط Data Message بزرگ اشغال و قفل شود.

---

# 7. Handshake Engine

Handshake در WebSocket بر پایه HTTP/1.1 Upgrade است. این قسمت باید یک Parser محدود، غیرمسدودکننده و دارای State Machine باشد؛ نه مجموعه‌ای از `readLine()`های بلوکه‌کننده و رشته‌های پویا.

## 7.1 Client Handshake

- URL/Host/Port/Path به‌درستی Parse شوند.
- درخواست GET و Headerهای اجباری Upgrade ساخته شوند.
- `Sec-WebSocket-Key` از ۱۶ بایت تصادفی واقعی تولید و Base64 شود.
- `Sec-WebSocket-Version: 13` ارسال شود.
- پاسخ Status باید 101 باشد.
- `Upgrade` باید Token مناسب WebSocket را به‌صورت Case-Insensitive داشته باشد.
Token `Upgrade` را در لیست Tokenهایش داشته باشد؛ مقایسه با رشته دقیق کافی نیست.
- `Sec-WebSocket-Accept` باید با مقدار محاسبه‌شده از Key + GUID طبق RFC برابر باشد.
- Subprotocol انتخاب‌شده باید یکی از گزینه‌های ارسالی Client باشد.
- تعداد Headerها، طول هر Header، مجموع بایت‌ها و زمان Handshake سقف داشته باشند.
- Parser باید `\r\n\r\n` را تشخیص دهد و بایت‌های اضافه بعد از آن را از دست ندهد؛ ممکن است شروع Frame اول WebSocket در همان Read دریافت شده باشد.
- خطاهای HTTP باید به Result/Error قابل فهم تبدیل شوند.

## 7.2 Server Handshake

- Request Method، HTTP Version و Headerهای Upgrade بررسی شوند.
- WebSocket Version پشتیبانی‌شده بررسی شود.
- Key از نظر Base64 و تعداد بایت Decoded مطابق RFC بررسی شود.
- Accept با SHA-1 از Key + GUID و سپس Base64 ساخته شود.
- Subprotocol فقط از میان گزینه‌های اعلام‌شده از سمت Client انتخاب شود.
- Headerهای نامعتبر، بیش‌ازحد بزرگ یا مبهم با سیاست مشخص رد شوند.

## 7.3 محدودیت حافظه Handshake

از Header Vector و Stringهای نامحدود استفاده نکن. Parser می‌تواند Headerهای ضروری را به‌شکل State/Flag ذخیره کند. اگر API نیازمند Custom Headerهای کاربر است، تعداد و مجموع بایت آن‌ها باید محدود باشد و حافظه آن‌ها در Config/Builder از قبل مشخص شود.

Timeout باید Deadline مطلق یا زمان سپری‌شده قابل پیش‌بینی داشته باشد؛ حلقه‌ای که تا Newline منتظر می‌ماند، نباید Thread/Loop را بی‌دلیل اشغال کند.

---

# 8. Transport Contract و WSS

## 8.1 WebSocket نباید به نوع سوکت خاصی وابسته باشد

Transport باید یک Byte Stream باشد. منطق WebSocket نباید `WiFiClient`، `WiFiClientSecure`، AsyncTCP یا BSD Socket را مستقیماً بشناسد.

قرارداد حداقلی پیشنهادی:

```cpp
enum class IoStatus : uint8_t {
    Progress,
    WouldBlock,
    Closed,
    Error
};

struct IoResult {
    IoStatus status;
    size_t bytesTransferred;
    int errorCode;
};

// API مفهومی است؛ نام و نوع نهایی را با استاندارد C++ مخزن تطبیق بده.
IoResult readSome(uint8_t* destination, size_t capacity);
IoResult writeSome(const uint8_t* source, size_t length);
void close();
```

قواعد Contract:

- `bytesTransferred` همیشه تعداد واقعی بایت‌های منتقل‌شده باشد.
- `WouldBlock` به معنی توقف موقت و بدون Busy Loop است.
- `Closed` از `Error` تفکیک شود.
- Partial Read و Partial Write رفتار عادی محسوب شوند.
- هیچ Writeای صرفاً با پذیرفته‌شدن درخواست، «ارسال کامل» اعلام نشود.
- Transport مسئول TCP، TLS، اتصال و I/O باشد؛ Frame و Opcode را نشناسد.
- هر Socket در یک Execution Owner مشخص مدیریت شود. چند Reader هم‌زمان روی یک Socket ممنوع باشد.

## 8.2 انتخاب Adapter برای ESP32

گزینه پایه پیشنهادی برای Adapter قابل‌حمل، BSD Sockets رسمی ESP-IDF با Non-blocking I/O است. Adapter مبتنی بر `WiFiClient` یا AsyncTCP اختصاصی می‌تواند بعداً اضافه شود، به شرطی که همان Contract را رعایت کند.

در ESP-IDF، BSD Sockets مسیر پشتیبانی‌شده است. Netconn با وجود برخی مزیت‌های مصرف حافظه، رسماً برای Applicationهای ESP-IDF پشتیبانی/آزمایش نمی‌شود؛ Raw API نیز پشتیبانی‌شده نیست. بنابراین صرفاً برای ادعای حافظه کمتر، Netconn/Raw API را پایه محصول عمومی نکن.

ESP-IDF روی Thread Safety سوکت‌ها محدودیت دارد؛ مخصوصاً چند Read هم‌زمان یا چند Write هم‌زمان از Threadهای مختلف روی یک Socket نباید بدون Synchronization انجام شوند. طراحی پیشنهادی، مالکیت واحد Session و I/O است.

## 8.3 WSS و TLS

WSS یعنی همان WebSocket روی Transport امن TLS. Frame Parser و Encoder نباید از وجود TLS خبر داشته باشند.

- TLS Context برای هر اتصال فعال مستقل است.
- Trust Store/Certificate Configuration و تنظیمات مشترک می‌توانند در لایه TLS مدیریت شوند؛ اما TLS Context زنده چند اتصال را با هم یکی نکن.
- اعتبارسنجی Certificate و Hostname در حالت عادی باید فعال باشد.
- حالت Insecure نباید Default باشد و فقط برای آزمایش صریح و واضح در API مجاز است.
- خطای TLS، خطای TCP و خطای WebSocket باید از هم قابل تشخیص باشند.
- مصرف Heap و Stack مربوط به TLS را جدا از AWE Core اندازه بگیر.
- Session Resumption/Session Tickets در مرحله بعد و فقط با بررسی نیاز حافظه، امنیت و پشتیبانی Core/IDF بررسی شوند.

---

# 9. Memory-First Design

## 9.1 تعریف دقیق هدف حافظه

هدف، «صفر بودن کل Heap سیستم» نیست؛ چون Wi-Fi، lwIP، TLS و بعضی اجزای ESP-IDF ممکن است خارج از کنترل AWE حافظه تخصیص دهند.

هدف قابل سنجش AWE:

- بعد از Initialize شدن Engine/Pool/Session، در مسیرهای Frame Decode، Encode، Mask، Validation، Callback Dispatch و `process()` هیچ Allocation پویا توسط AWE انجام نشود.
- مصرف SRAM موتور با تعداد Sessionها و اندازه Poolها قابل محاسبه باشد.
- با دریافت یک Frame بزرگ، حافظه متناسب با Payload بزرگ نشود.
- با Close شدن اتصال، ظرفیت بزرگ غیرمنتظره در Heap باقی نماند.
- کمینه SRAM آزاد و بزرگ‌ترین بلوک آزاد در سناریوهای یکسان اندازه‌گیری شوند.

## 9.2 حافظه ثابت در برابر Pool مشترک

ترکیب پیشنهادی:

- State کوچک و ثابت برای هر Session.
- Bufferهای کوچک و مشترک برای RX/TX در سطح Engine یا Transport Runtime.
- Pool با تعداد و اندازه Block ثابت، از پیش قابل تنظیم.
- هیچ Buffer بزرگ Per-Connection رزرو نشود مگر Benchmark ثابت کند لازم است.
- برای Control Frameها مسیر کوچک/رزرو شده وجود داشته باشد تا صف Data جلوی Ping/Pong/Close را نگیرد.
- اگر چند Session هم‌زمان هستند، سهم/Quota مشخص داشته باشند تا یک Session تمام Pool را تصاحب نکند.

Pool را بی‌دلیل پیچیده نکن. اگر برای یک Client تنها، یک Buffer ثابت داخل Object از نظر مجموع SRAM بهتر و ساده‌تر است، همان گزینه را انتخاب کن. Shared Pool زمانی ارزش دارد که تعداد Session و استفاده هم‌زمان واقعاً آن را توجیه کند.

## 9.3 اندازه‌های اولیه برای آزمایش، نه تصمیم نهایی

برای RX/TX Chunk این اندازه‌ها را Benchmark کن:

- ۶۴ بایت
- ۱۲۸ بایت
- ۲۵۶ بایت
- ۵۱۲ بایت

هدف این است که بهترین Trade-off بین SRAM، تعداد فراخوانی‌های Transport، Throughput و CPU مشخص شود. هیچ اندازه‌ای را صرفاً به‌خاطر عدد رُند انتخاب نکن.

پیکربندی‌ها باید سقف‌های مشخصی مانند موارد زیر داشته باشند:

- `MAX_SESSIONS`
- `RX_BLOCK_SIZE` و `RX_BLOCK_COUNT`
- `TX_BLOCK_SIZE` و `TX_BLOCK_COUNT`
- `MAX_HANDSHAKE_BYTES`
- `MAX_HEADER_COUNT`
- `MAX_HEADER_LINE_BYTES`
- `MAX_FRAME_PAYLOAD`
- `MAX_AGGREGATED_MESSAGE`
- `PROCESS_BYTE_BUDGET`
- `PROCESS_FRAME_BUDGET`
- Timeoutهای Handshake/Close/Idle

نام دقیق Macroها در طراحی تفصیلی انتخاب شود. مقدار Default باید بر اساس برد هدف و Benchmark تعیین شود، نه حدس.

## 9.4 فرمول بودجه حافظه

در مستندات پروژه یک جدول صریح منتشر کن که حداقل این موارد را جدا کند:

`Static Engine + (Session Size × Max Sessions) + (RX Block Size × RX Block Count) + (TX Block Size × TX Block Count) + Trace Storage + Task Stack Added by Library`

در طراحی پیشنهادی، AWE برای هر اتصال Task جدا نسازد؛ بنابراین مقدار Stack اضافه‌شده توسط خود کتابخانه باید صفر یا فقط مربوط به یک Runtime مشترک اختیاری باشد.

این محاسبه باید با اندازه واقعی `sizeof`، Map File و اندازه‌گیری روی برد تأیید شود؛ صرف فرمول روی کاغذ کافی نیست.

## 9.5 SRAM و PSRAM

هدف اصلی، کاهش Internal SRAM است. اگر برد دارای PSRAM باشد، استفاده اختیاری از آن برای Bufferهای بزرگ یا Cache می‌تواند بررسی شود؛ ولی:

- Core نباید به وجود PSRAM وابسته باشد.
- قابلیت استفاده روی ESP32های بدون PSRAM حفظ شود.
- Bufferهای کوچک و Hot Path ترجیحاً در Internal RAM مناسب باقی بمانند.
- استفاده از PSRAM نباید بدون اندازه‌گیری، به‌عنوان افزایش سرعت معرفی شود.

---

# 10. Runtime، زمان‌بندی و Backpressure

## 10.1 بدون Task برای هر Connection

کتابخانه نباید برای هر Client/Server Connection یک FreeRTOS Task جدید ایجاد کند. معماری پیشنهادی Cooperative/Non-blocking است:

```text
application loop / shared scheduler
          │
          ▼
      session.process(budget)
          │
          ├── consume bytes available
          ├── advance handshake/frame state
          ├── perform bounded writes
          ├── dispatch bounded events
          └── return immediately on WouldBlock/budget exhausted
```

API می‌تواند `poll()` یا `process()` داشته باشد؛ نام مهم نیست، Contract مهم است:

- پردازش هر بار بودجه مشخص Byte/Frame/Time داشته باشد.
- با نبود داده سریع برگردد.
- Busy Loop نداشته باشد.
- کنترل fairness بین Sessionها ممکن باشد.
- Callback طولانی یا Blocking باید به‌عنوان خطای استفاده/محدودیت API مستند شود.

## 10.2 Backpressure

- اگر TX Transport آماده نیست، Encoder وضعیت ارسال را نگه دارد.
- اگر RX Consumer داده را نپذیرفت یا Buffer آزاد نبود، Parser باید Pause/Throttle کند.
- Queueها سقف ثابت داشته باشند.
- API باید بین `Accepted`, `WouldBlock`, `QueueFull`, `Closed`, `Error` تفاوت بگذارد.
- از Drop کردن خاموش داده جلوگیری شود؛ اگر سیاست Drop برای بعضی Eventها لازم است، شمارنده و رفتار صریح داشته باشد.
- Control Frameها امکان پیشرفت در حین Fragmented Data را حفظ کنند.

---

# 11. API عمومی پیشنهادی

API نهایی را پس از بررسی C++ Standard و قرارداد کتابخانه‌های مخزن طراحی کن. نام‌ها در این سند نمونه‌اند و الزام به همین Naming نیستند.

## 11.1 Client/Server

API باید مفاهیم زیر را پوشش دهد:

- ساخت/Initialize Client یا Server Session.
- اتصال یا Accept کردن Transport.
- شروع Handshake به‌شکل Async و ادامه آن با `process()`.
- ثبت Callback اتصال، خطا، پیام، Ping/Pong و Close.
- ارسال Text/Binary با Length صریح.
- ارسال Streaming با Producer یا Begin/Write/End.
- دریافت قطعه‌ای Data.
- ارسال Ping و مدیریت Pong.
- درخواست Close و پیگیری کامل Close handshake.
- Query وضعیت، Error Code، Counters و Memory Stats.

## 11.2 Streaming باید رفتار اصلی باشد

**فرض پایه این Handoff:** API دریافت، Streaming-First است. پیام کامل فقط یک Helper/Mode اختیاری باشد.

Callback قطعه‌ای بهتر است Metadata کافی داشته باشد:

- نوع Message: Text/Binary.
- نقش Chunk: First/Continuation/Last یا Flagهای معادل.
- آیا Frame تمام شده است؟
- آیا Message منطقی تمام شده است؟
- طول Chunk.
- نمای داده Read-Only.

قانون عمر داده باید دقیقاً مستند شود: در ساده‌ترین مدل، Pointer فقط تا پایان همان Callback معتبر است. برای نگهداری داده پس از Callback، برنامه باید Copy کند یا API Lease/Retain با Pool محدود و Release صریح به‌کار ببرد.

## 11.3 تجمیع اختیاری پیام

برای برنامه‌هایی که API پیام کامل می‌خواهند، یک Aggregator جداگانه طراحی شود:

- سقف `MAX_AGGREGATED_MESSAGE` مشخص.
- بافر متعلق به کاربر یا Pool محدود.
- رد پیام بزرگ‌تر از سقف.
- بدون رشد نامحدود `std::string`.
- Aggregator نباید به Decoder اصلی تحمیل شود.

## 11.4 Callbackها

- Callbackها نباید الزاماً `std::function`/Heap داشته باشند.
- از Function Pointer + Context، Template Callback یا SBO کنترل‌شده استفاده کن؛ گزینه‌ای را انتخاب کن که با Toolchain و اندازه Object سازگار است.
- اندازه SBO باید با `sizeof` و Captureهای واقعی ارزیابی شود.
- Callback بزرگ نباید بی‌سروصدا باعث Allocation غیرمنتظره شود.
- Reentrancy و اجازه فراخوانی API از داخل Callback مشخص شود.

---

# 12. امنیت و الزامات RFC 6455

RFC 6455 مرجع اصلی پروتکل است: https://www.rfc-editor.org/rfc/rfc6455

موارد زیر برای Release عمومی الزامی‌اند:

1. Handshake و `Sec-WebSocket-Accept` صحیح.
2. Masking نقش‌محور و Key غیرقابل پیش‌بینی برای Client-to-Server.
3. عدم Mask کردن Server-to-Client.
4. رد RSV غیرمجاز و Opcode ناشناخته.
5. اعتبارسنجی Length و Extended Length و Overflow.
6. رعایت FIN/Fragmentation/Continuation.
7. کنترل کامل Control Frameها و سقف ۱۲۵ بایت.
8. پردازش Ping/Pong در حین Fragmentation.
9. اعتبارسنجی UTF-8 برای Text و Close reason.
10. Close handshake صحیح و جلوگیری از ارسال Data پس از Close.
11. محدودیت اندازه Header، Frame، Message، تعداد اتصال و Timeout برای کاهش DoS.
12. TLS با Certificate/Hostname Verification فعال در WSS.
13. جلوگیری از Logging اطلاعات محرمانه یا Payload حساس در Release.
14. هیچ Insecure TLS، RNG ثابت یا Mask Key ثابت به‌عنوان Default وجود نداشته باشد.

Compression/`permessage-deflate` و سایر Extensions در نسخه اول غیرفعال باشند؛ زیرا نیازمند Negotiation، حالت اضافی، پیچیدگی امنیتی و Memory Budget مجزا هستند. اگر بعداً اضافه شدند، باید در سطح Extension مستقل با تست‌های کامل باشند.

---

# 13. استراتژی بهینه‌سازی سرعت

سرعت مهم است، اما ابتدا باید الگوریتم صحیح، قابل اندازه‌گیری و کم‌حافظه داشته باشیم.

ترتیب پیشنهادی:

1. حذف Allocation و Copy کامل پیام از Hot Path.
2. کم‌کردن تعداد Copyها و انتقال داده با View/Chunk محدود.
3. کاهش Branch و Parseهای تکراری پس از اندازه‌گیری.
4. انتخاب Chunk Size بر اساس Throughput/CPU/SRAM.
5. بهینه‌سازی Masking با عملیات Word/Assembly فقط پس از صحت تست تمام Alignmentها و Tailها.
6. بهینه‌سازی SHA-1 Handshake از طریق API معتبر Crypto موجود؛ SHA-1 در این کاربرد برای محاسبه Accept طبق RFC استفاده می‌شود و نباید به‌عنوان امضای امنیتی عمومی معرفی شود.
7. بررسی `TCP_NODELAY`، Socket Buffer و Keepalive بر اساس Latency/Throughput واقعی؛ روشن‌کردن همه گزینه‌ها بدون Benchmark ممنوع.

**ممنوع:** شروع پروژه با Assembly پیچیده یا ادعای SIMD/چندبرابرشدن سرعت قبل از پروفایل‌گیری. ابتدا نسخه ساده، قابل اثبات و کم‌حافظه؛ سپس بهینه‌سازی نقطه‌ای.

---

# 14. ساختار پیشنهادی سورس

نام و مسیر نهایی را با ساختار مخزن تطبیق بده. چون در حال حاضر `HUB/lib/AchaemenidWebSocket` برای Wrapper/Integration پروژه وجود دارد، از ایجاد دو مفهوم با نام مبهم یا تداخل‌دار خودداری کن. نام موقت پیشنهادی برای موتور مستقل می‌تواند `AchaemenidWebSocketEngine` یا `AchaemenidWSCore` باشد.

ساختار مفهومی:

```text
HUB/include/<AWE_PUBLIC_NAME>/
  <PublicHeader>.h
  config/
    Config.h
  core/
    Session.h
    SessionState.h
    Role.h
    Result.h
    Error.h
  protocol/
    HandshakeParser.h
    HandshakeBuilder.h
    FrameDecoder.h
    FrameEncoder.h
    FrameValidation.h
    Utf8Validator.h
    CloseState.h
  memory/
    FixedBuffer.h
    BufferPool.h
    BufferLease.h
  transport/
    ByteStream.h
    TcpSocketAdapter.h
    TlsStreamAdapter.h
  diagnostics/
    Stats.h
    Trace.h
  platform/
    esp32/
      Esp32Random.h
      Esp32SocketAdapter.h

HUB/test/ یا مسیر Test مطابق قرارداد مخزن/
  websocket_parser/
  websocket_encoder/
  websocket_handshake/
  websocket_session/
  websocket_memory/
  websocket_transport/

HUB/docs/
  AWE-ARCHITECTURE.md
  AWE-MEMORY-BUDGET.md
  AWE-TEST-MATRIX.md
  AWE-BENCHMARKS.md
```

این ساختار الزام به ایجاد یک فایل برای هر کلاس نیست. اگر تعداد فایل‌ها بیش از حد شد، ماژول‌های مرتبط را ادغام کن؛ اما مرزهای منطقی Decoder، Encoder، Handshake، Transport و Memory باید روشن بمانند.

از Utilityهای موجود مخزن مانند `StaticArray`، `SmallVector`، `ObjectPool`، `FastFunction` و Ringهای موجود فقط پس از بررسی واقعی Implementation، `sizeof`، رفتار Allocation و قرارداد Thread Safety استفاده کن. «وجود داشتن» یک Utility به معنی مناسب‌بودن آن برای AWE نیست. وابستگی غیرضروری اضافه نکن.

---

# 15. برنامه فازبندی پیاده‌سازی

فازها باید کامل و معنی‌دار باشند. هر فاز خروجی قابل تست داشته باشد. لازم نیست پس از هر فایل Commit شود؛ Commit در پایان یک مجموعه تغییر مرتبط انجام شود.

## فاز 0 — ممیزی و طراحی اجرایی

- بازخوانی AGENTS و راهنمای ابزارها.
- بررسی دقیق تمام سورس فعال و Original WebSocket.
- بررسی مصرف‌کنندگان فعلی در `HUB/lib/AchaemenidWebSocket` و نحوه اتصال آن به `ArduinoWebsockets`.
- بررسی API و نسخه واقعی Core/IDF و C++.
- استخراج دقیق RFC 6455 Requirements به Checklist.
- تعریف Transport Contract، State Machine، Memory Budget و API اولیه.
- ثبت محدودیت‌ها و License Provenance کتابخانه‌های موجود.

**خروجی:** Design Note، Diagram، API Draft، State Transition Table و Test Plan. هنوز کتابخانه قدیمی حذف نشود.

## فاز 1 — هسته Parser و Validation روی Host

- پیاده‌سازی Frame Header Decoder با Parse بیتی صریح.
- State Machine دریافت Extended Length و Mask Key.
- Validation تمام قوانین ضروری Header/Role/Length.
- UTF-8 Validator افزایشی.
- تست ورودی با قطعه‌بندی تصادفی و هر مرز ممکن.
- بدون وابستگی به Wi-Fi یا ESP32؛ با Fake Byte Stream قابل اجرا باشد.

**معیار پذیرش:** Parser برای Header ناقص، داده ناقص، Frame معتبر و تمام کلاس‌های خطای استاندارد رفتار قطعی داشته باشد.

## فاز 2 — Streaming RX و Fragmentation

- Buffer محدود و ثابت.
- Unmask تدریجی با Offset درست.
- تحویل Chunk به Consumer.
- مدیریت Fragmentation و Control Frameهای بین Fragmentها.
- Aggregator اختیاری و محدود.
- آزمون عدم افزایش حافظه با افزایش طول Message.

**معیار پذیرش:** با ثابت ماندن Chunk Pool، دریافت پیام منطقی بزرگ‌تر باعث رشد Buffer متناسب با طول پیام نشود.

## فاز 3 — Encoder و Streaming TX

- Header Builder بدون String.
- Mask Key امن و Role-aware.
- ارسال Chunk به Chunk.
- Partial Write / WouldBlock / ادامه Offset.
- Producer API و Borrowed Buffer Contract.
- Control Frame و Close Frame.

**معیار پذیرش:** داده خروجی از نظر بایت با انتظار RFC منطبق باشد؛ ارسال ناقص TCP باعث از دست‌رفتن یا تکرار داده نشود.

## فاز 4 — Handshake Client و Server

- Client Request Builder/Response Parser.
- Server Request Parser/Response Builder.
- سقف حافظه و Timeout.
- Token Parsing صحیح و Case-Insensitive.
- حفظ بایت‌های بعد از پایان Header.
- Subprotocol Negotiation.

**معیار پذیرش:** Handshakeهای معتبر و نامعتبر در Fake Transport قابل تست باشند و هیچ Header نامحدودی حافظه نامحدود مصرف نکند.

## فاز 5 — Session Engine و TCP Adapter

- State Machine کامل Connection.
- Client End-to-End.
- Server و چند Session محدود با Pool ثابت.
- Ping/Pong و Close handshake.
- Cooperative `process(budget)` و Fairness.
- Adapter مبتنی بر Transport رسمی انتخاب‌شده.

**معیار پذیرش:** عدم Busy Loop، عدم Task به‌ازای هر Connection، تحمل Partial I/O و Disconnect در هر State.

## فاز 6 — TLS / WSS

- TLS Adapter مستقل.
- Certificate و Hostname Verification فعال.
- Error Mapping.
- سنجش Memory و Stack TLS جدا از Core.
- تست Certificate نامعتبر، Expired و Hostname mismatch.

**معیار پذیرش:** WSS بدون تغییر منطق Frame Engine کار کند و حالت Insecure Default وجود نداشته باشد.

## فاز 7 — Integration، سازگاری و مهاجرت

- Wrapper برای سازگاری با API مصرف‌کنندگان فعلی، در صورت نیاز.
- مهاجرت مرحله‌ای `HUB/lib/AchaemenidWebSocket` به AWE.
- نگه‌داشتن امکان Build و مقایسه نسخه قدیمی در دوره انتقال.
- مستندسازی Migration Guide و مثال‌های مستقل Public API.
- حذف کد قدیمی فقط پس از Parity و تأیید تست‌ها؛ Original هرگز ویرایش نشود.

## فاز 8 — Benchmark، سخت‌سازی و انتشار

- اجرای Autobahn Testsuite برای Client/Server.
- تست Host و Fuzz Parser در صورت فراهم‌بودن ابزار.
- Benchmark روی ESP32 Classic و ESP32-S3 و Coreهای پشتیبانی‌شده.
- اندازه‌گیری SRAM/Heap/Stack/Throughput/Latency.
- Stress، Soak، Wi-Fi قطع و وصل، Peer کند و چند اتصال.
- تکمیل README، API Reference، Memory Budget، Security Notes و License.

**معیار پذیرش Release:** تمام پروتکل تست‌ها و Benchmarkهای اجباری اجرا و نتایج واقعی ثبت شده باشند؛ هیچ ادعای عملکردی بدون داده منتشر نشود.

---

# 16. Test Plan دقیق

## 16.1 Unit Testهای Frame Decoder

حداقل این دسته‌ها:

- Payload Length از ۰ تا ۱۲۵.
- Marker برابر ۱۲۶ با طول‌های مرزی.
- Marker برابر ۱۲۷ با طول‌های مرزی و MSB نامعتبر.
- Header split در هر مرز بایت.
- Extended Length split در هر مرز بایت.
- Mask Key split در هر مرز بایت.
- Payload split در Chunkهای ۱، ۲، ۳، ۷، ۶۴ و اندازه‌های Pool.
- Masked/Unmasked متناسب با Role.
- Alignmentهای مختلف Pointer.
- Payloadهای خالی و Tailهای ۱، ۲ و ۳ بایتی.
- RSV غیرصفر.
- Opcode رزروشده.
- Mask اشتباه برای Client/Server.
- Control Frame Fragmented یا بزرگ‌تر از ۱۲۵.
- Extended Length غیرCanonical.
- Frame بزرگ‌تر از Policy.
- Continuation خارج از Fragmented Message.
- Data Frame جدید پیش از پایان Fragmented Message.
- Ping/Pong در وسط Fragmented Message.
- Close با Payload یک‌بایتی.
- Close Status نامعتبر و UTF-8 نامعتبر.
- Text UTF-8 نامعتبر، از جمله تقسیم یک کاراکتر چندبایتی بین Chunkها.

## 16.2 Unit Testهای Encoder

- تطبیق Byte-by-Byte Header برای تمام طول‌های مرزی.
- Client Masked و Server Unmasked.
- Key تازه و تصادفی برای هر Client Frame در محیط سخت‌افزار.
- Mask offset در چند Chunk پیوسته.
- Payloadهای خالی و Control Frameها.
- Partial Writeهای ۱ تا N بایت.
- WouldBlock قبل/میانه/بعد از Header و Payload.
- QueueFull و Memory Pool exhaustion.
- Close مانع Data Frame بعدی شود.

## 16.3 Handshake Testها

- پاسخ/درخواست معتبر.
- Status غیر 101.
- Upgrade Header با Case متفاوت.
- Connection با چند Token.
- Headerهای تکراری و نامعتبر.
- Sec-WebSocket-Accept نادرست.
- Key نامعتبر یا طول Decoded نامعتبر.
- Header خیلی بزرگ، Line خیلی طولانی یا تعداد بیش‌ازحد Header.
- قطع اتصال بین هر دو بایت Header.
- دریافت Frame اول در همان Packet پایان Handshake.
- Timeout و WouldBlock.

## 16.4 Transport و Session Testها

- TCP قطع‌شدن در هر State.
- Peer کند و Backpressure.
- Consumer کند یا موقتاً غیرقابل‌دسترس.
- اتصال مجدد.
- Ping timeout.
- Close دوطرفه و Timeout.
- چند Session هم‌زمان و Fairness.
- Exhaustion Pool و بازیابی صحیح منابع.
- تست عدم Reentrancy ناخواسته Callbackها.

## 16.5 تست سازگاری

- Client با Server مرجع.
- Server با Client مرجع.
- Autobahn Testsuite برای هر دو نقش.
- WSS با Certificate معتبر و نامعتبر.
- Core v2 و Core v3.
- ESP32 Classic و ESP32-S3 در صورت هدف‌بودن هر دو.

---

# 17. Benchmark و معیارهای قبولی

## 17.1 معیارهای حافظه

در هر سناریو حداقل این داده‌ها ثبت شوند:

- اندازه Static RAM موتور (`.data + .bss`).
- `sizeof(Session)` و اندازه Engine/Pool.
- Free Internal Heap پیش از اتصال و پس از اتصال.
- Minimum Free Heap / Low Watermark.
- Largest Free Block.
- تعداد Allocationهای انجام‌شده توسط AWE در مسیرهای Hot Path.
- Heap Fragmentation قبل/بعد از بار و پس از Disconnect.
- Stack High Water Mark تسک‌های مرتبط.
- مصرف TLS و lwIP جداگانه تا حد امکان.

در ESP-IDF برای Heap از APIهایی مانند `heap_caps_get_free_size()`، `heap_caps_get_largest_free_block()` و `heap_caps_get_minimum_free_size()` استفاده کن. تفاوت Total Free Heap و Largest Free Block را ثبت کن؛ فقط Free Heap گزارش کافی نیست.

## 17.2 معیارهای سرعت

- Throughput (Bytes/sec یا KiB/sec).
- زمان ارسال یک پیام با طول‌های مختلف.
- Latency برای پیام‌های کوچک.
- p50/p95/p99 در صورت وجود ابزار اندازه‌گیری مناسب.
- زمان Parser به ازای KiB.
- CPU Time/Cycles به ازای بایت، در صورت دسترسی قابل اتکا.
- تأخیر Ping/Pong در حین Data Transfer بزرگ.
- زمان Handshake TCP و WSS به‌صورت جداگانه.

## 17.3 سناریوهای Benchmark

- بدون اتصال: هزینه Initialization.
- TCP متصل و Idle.
- WSS متصل و Idle.
- پیام‌های ۱۰۰ بایت، ۱ KiB، ۸ KiB و ۳۲ KiB.
- پیام بزرگ به‌صورت Streaming، نه Aggregate.
- پیام Fragmented با تعداد زیادی Frame کوچک.
- Chunk Size برابر ۶۴/۱۲۸/۲۵۶/۵۱۲.
- یک Session و چند Session هم‌زمان.
- ارسال یک‌طرفه و دوطرفه.
- Peer کند و Backpressure.
- Ping/Pong در میانه ارسال/دریافت.
- TLS Handshake سرد و در صورت پشتیبانی، Session Resumption.

## 17.4 مقایسه عادلانه با نسخه فعلی

- همان برد، همان نسخه Core/IDF، همان Wi-Fi AP، همان Peer، همان اندازه پیام و همان TLS Policy.
- Baseline کتابخانه فعلی با Harness مستقل اندازه‌گیری شود؛ اعداد Static RAM کل Firmware به‌عنوان مصرف مستقل WebSocket استفاده نشوند.
- تعداد Connectionها و بار دقیقاً یکسان باشد.
- نسخه قدیمی و جدید در Buildهای مجزا اندازه‌گیری شوند.
- نتیجه شامل Raw Data، روش اندازه‌گیری و Commit SHA باشد.

## 17.5 معیار اصلی موفقیت

موفقیت فقط «بالاتر بودن Throughput» نیست. هدف اصلی این است که حافظه فعال AWE با افزایش طول پیام رشد خطی نکند و Allocation در Hot Path صفر باشد؛ سپس در همان Memory Budget، Throughput و Latency بهتر یا حداقل قابل قبول باشد.

---

# 18. Diagnostics و Trace کم‌هزینه

یک Diagnostics Layer اختیاری طراحی کن:

- شمارنده Rx/Tx Bytes و Frames.
- شمارنده Protocol Error به تفکیک نوع.
- تعداد Partial Read/Write و WouldBlock.
- High Watermark استفاده از Buffer Pool.
- تعداد Pool Exhaustion.
- تعداد Callback و حداکثر زمان اجرای آن‌ها در Build تشخیصی.
- State فعلی Session و زمان ماندن در State.
- Trace اختیاری Header/Mask/Parser Transition.

Trace باید Fixed-Size Ring یا Event Slots محدود داشته باشد. اگر پر شد، سیاست Drop/Overwrite مشخص و Counter مربوطه افزایش یابد. Payload کامل به‌صورت پیش‌فرض Log نشود؛ چون هم RAM/CPU مصرف می‌کند و هم ممکن است اطلاعات محرمانه را افشا کند.

---

# 19. سازگاری، وابستگی و License

## 19.1 سازگاری ESP32

مخزن فعلی محیط‌های Core v2 و Core v3 دارد و باید APIهای وابسته به نسخه در Adapterهای Platform جدا شوند. Core پروتکل نباید از Macroهای پراکنده ESP-IDF/Arduino پر شود.

تمام Buildهای لازم را بر اساس `AGENTS.md` و PlatformIO واقعی انتخاب کن؛ حداقل ESP32 Classic Core v2/Core v3 و در صورت فعال بودن هدف محصول، ESP32-S3 نیز بررسی شود.

## 19.2 استفاده از کتابخانه‌های موجود

مالک پروژه گفته است از کتابخانه‌ها و زیرساخت‌های موجود می‌توان برای فهم رفتار، تست و استفاده از اجزای سالم کمک گرفت؛ اما منطق و زیرساخت ضعیف نباید دوباره وارد موتور جدید شود.

بنابراین:

- RFC 6455 منبع حقیقت پروتکل است.
- سورس ArduinoWebsockets مرجع مقایسه و کشف رفتار/Edge Case است، نه معماری مرجع.
- Utilityهای Optimization مخزن فقط پس از Audit قابل استفاده‌اند.
- TLS و SHA-1 باید از کتابخانه‌های معتبر سیستم استفاده کنند، نه رمزنگاری دست‌ساز.
- پیش از Copy کردن حتی یک فایل/قطعه از پروژه‌های ثالث، Provenance و License همان Source دقیق بررسی شود.
- README فعلی کتابخانه‌های Vendored و Repository اصلی ممکن است Licenseهای متفاوتی نشان دهند؛ License را از روی نام کتابخانه یا README محلی حدس نزن.
- تا تعیین تکلیف مجوزها، بهترین مسیر پیاده‌سازی مستقل بر اساس RFC و APIهای استاندارد است؛ از کپی‌کردن کد دارای محدودیت ناشناخته خودداری کن.

---

# 20. ارتباط با چهار پروتکل آینده

AWE باید مستقل بماند؛ اما مرزهای آن نباید طوری طراحی شوند که در آینده اشتراک‌گذاری زیرساخت دشوار شود.

قابلیت‌های مشترکی که در آینده ارزش اشتراک دارند:

- Byte Stream Transport Contract.
- Buffer Pool/Memory Policy.
- Fixed-capacity Queue و Event Runtime.
- Timer/Deadline Service.
- Error/Result/Diagnostics Model.
- TLS Adapter و Trust Configuration.
- Statistics و Heap/Stack Measurement.

اما پروتکل‌ها نباید یک Parser واحد یا Session مشترک مصنوعی داشته باشند. HTTP، MQTT و WebSocket قواعد پیام، State و Framing متفاوت دارند.

تصمیم‌های درست برای آینده:

- HTTP و HTTPS یک HTTP Engine واحد دارند؛ تفاوت فقط Transport معمولی در برابر TLS است.
- WebSocket و WSS یک WebSocket Engine دارند؛ تفاوت فقط Transport معمولی در برابر TLS است.
- MQTT می‌تواند روی TCP یا در آینده Transportهای دیگر اجرا شود، اما Parser و MQTT Session مستقل خود را دارد.
- BLE یک Adapter مستقل در سطح Transport/Link است، نه یک TCP Socket.
- Communication Core در مرحله بعد مدیریت Resource و Runtime مشترک را انجام می‌دهد؛ نباید رفتار داخلی هر پروتکل را به یک منطق عمومی غیرقابل‌فهم تبدیل کند.

---

# 21. تصمیم‌ها، فرض‌ها و موارد باز

## 21.1 تصمیم‌های اصلی این جلسه که مبنای کار هستند

- هدف، بازنویسی واقعی پروتکل‌ها از پایه است؛ نه Wrapper کردن کتابخانه‌های موجود.
- اولین پروتکل، WebSocket است.
- کمینه‌سازی SRAM مهم‌ترین اولویت عملکردی است؛ سرعت اولویت دوم است.
- پیاده‌سازی باید برای MCU و محدودیت‌های ESP32 طراحی شود.
- WebSocket باید از منطق/زیرساخت ضعیف نسخه فعلی مستقل باشد.
- Streaming واقعی، پردازش قطعه‌ای و بافر محدود محور طراحی جدید هستند.
- Client و Server باید از موتور Frame/Validation مشترک استفاده کنند.
- WSS از همان WebSocket Engine روی TLS Transport استفاده می‌کند.
- TCP/IP، Wi-Fi و TLS از صفر نوشته نمی‌شوند.
- پس از بالغ‌شدن موتورهای مستقل، هماهنگ‌کننده/زیرساخت مشترک پروتکل‌ها طراحی می‌شود.
- امکان Trace و نظارت دقیق روی بیت‌ها/بایت‌های سطح پروتکل باید وجود داشته باشد.

## 21.2 فرض‌های پیش‌فرض برای شروع، چون در جلسه به انتخاب نهایی جداگانه تبدیل نشدند

1. **Streaming یا Complete Message:** پیشنهاد پیش‌فرض، Streaming به‌عنوان رفتار اصلی است؛ تحویل پیام کامل یک قابلیت اختیاری باشد.
2. **Client یا Client+Server:** پیشنهاد پیش‌فرض، طراحی مشترک Client و Server از روز اول است؛ برای کاهش ریسک می‌توان ابتدا Client را End-to-End راه انداخت و سپس Server را تکمیل کرد.
3. **نام و مسیر کتابخانه:** `AchaemenidWebSocketEngine` یا `AchaemenidWSCore` فقط نام موقت است. قبل از ایجاد مسیر، تعارض با `HUB/lib/AchaemenidWebSocket` بررسی شود.
4. **Transport اولیه:** BSD Socket رسمی ESP-IDF گزینه پایه پیشنهادی است؛ اگر Adapter موجود/AsyncTCP اختصاصی با Contract مناسب و مصرف کمتر اثبات شد، مقایسه و انتخاب شود.
5. **Chunk Size و Pool:** هیچ مقدار نهایی تصویب نشده؛ ۶۴/۱۲۸/۲۵۶/۵۱۲ بایت باید اندازه‌گیری شوند.
6. **حداکثر Frame و Message:** محدودیت نهایی باید بر اساس SRAM و نیاز محصول تعیین شود؛ Streaming اجازه می‌دهد اندازه منطقی پیام بزرگ باشد بدون اینکه کل آن در RAM نگهداری شود، اما Policy DoS همچنان ضروری است.

عامل کدنویس نباید این فرض‌ها را به‌عنوان نقل‌قول یا تصمیم قطعی کاربر گزارش کند. آن‌ها مبنای پیش‌فرض برای ادامه طراحی‌اند و باید در Design Note نهایی قابل اصلاح باشند.

---

# 22. منابع فنی مرجع

1. **RFC 6455 — The WebSocket Protocol**  
   https://www.rfc-editor.org/rfc/rfc6455  
   مرجع الزامات Handshake، Frame Header، Masking، Fragmentation، Control Frames، Close و داده Text.

2. **ESP-IDF 6.1.1 — lwIP**  
   https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-guides/lwip.html  
   مرجع APIهای پشتیبانی‌شده، BSD Sockets، محدودیت Thread Safety، Non-blocking I/O و وضعیت Netconn/Raw API.

3. **ESP-IDF — Heap Memory Debugging**  
   https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/system/heap_debug.html  
   مرجع Heap Info، Largest Free Block، Minimum Free Size و Heap Tracing.

4. **ESP-IDF — Random Number Generation**  
   https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/system/random.html  
   مرجع `esp_random()` و `esp_fill_random()` و پیش‌شرط Entropy واقعی.

5. **Autobahn Testsuite**  
   https://github.com/crossbario/autobahn-testsuite  
   ابزار تست سازگاری و رفتار Client/Server WebSocket.

6. **مخزن Hardware پروژه**  
   https://github.com/KavehAhangar051/Home-Control-Hardwar-Codes  
   منبع بررسی کد فعلی، AGENTS، PlatformIO، Utilityهای موجود و مصرف‌کنندگان WebSocket.

7. **کتابخانه فعلی ArduinoWebsockets در مخزن**  
   https://github.com/KavehAhangar051/Home-Control-Hardwar-Codes/tree/main/HUB/include/ArduinoWebsockets  
   مرجع مقایسه و مهاجرت؛ نه مرجع نهایی معماری.

---

# 23. تعریف Done برای AWE

AWE زمانی «آماده» محسوب می‌شود که همه موارد زیر برقرار باشند:

- [ ] Frame Decoder و Encoder مستقل از Wi-Fi/TLS باشند.
- [ ] Client و Server از منطق مشترک Frame/Validation استفاده کنند.
- [ ] Handshake هر دو نقش محدود، غیرمسدودکننده و دارای Timeout باشد.
- [ ] RX و TX به‌صورت Streaming واقعی کار کنند.
- [ ] حافظه موردنیاز با طول کل Payload رشد نکند.
- [ ] Aggregate Message اختیاری، محدود و مستقل باشد.
- [ ] هیچ Allocation پویا در Hot Path خود AWE پس از Initialization رخ ندهد.
- [ ] Partial Read/Write و WouldBlock صحیح مدیریت شوند.
- [ ] Backpressure و Pool Exhaustion قابل مدیریت و قابل مشاهده باشند.
- [ ] Masking و RNG با RFC و الزامات امنیتی منطبق باشند.
- [ ] UTF-8، Fragmentation، Control Frames و Close کامل تست شوند.
- [ ] WSS با Certificate Verification معتبر کار کند.
- [ ] هیچ Busy Loop یا Task به‌ازای هر Connection در معماری اصلی وجود نداشته باشد.
- [ ] Memory Budget و Benchmark واقعی روی برد موجود باشد.
- [ ] Autobahn و تست‌های داخلی اجرا و نتایج ثبت شده باشند.
- [ ] Coreهای هدف مخزن Build موفق داشته باشند.
- [ ] README، API Guide، مثال Client/Server، Memory Guide و Migration Guide آماده باشند.
- [ ] License تمام کدها و وابستگی‌ها روشن باشد.
- [ ] ادعاهای Performance با اعداد قابل تکرار و شرایط آزمایش همراه باشند.

---

## دستور پایانی برای عامل کدنویس

این پروژه را با طرز فکر «یک کتابخانه شبکه عمومی و قابل اتکا برای MCU» توسعه بده، نه یک راه‌حل موقت برای یک Firmware خاص.

در تمام تصمیم‌ها ابتدا بپرس: این بخش حداقل چه مقدار SRAM لازم دارد؟ آیا می‌توان داده را به‌جای ذخیره کامل، تدریجی پردازش کرد؟ مالک Buffer کیست؟ اگر TCP فقط بخشی از داده را منتقل کرد چه می‌شود؟ اگر Consumer کند شد چه می‌شود؟ اگر داده نامعتبر یا مخرب بود چه می‌شود؟ آیا این رفتار با RFC سازگار است؟ آیا روی Core v2 و Core v3 کار می‌کند؟ آیا Benchmark آن را ثابت می‌کند؟

**اصل طلایی:** هیچ پیام بزرگی نباید فقط به‌خاطر بزرگ‌بودن، موتور WebSocket را مجبور به رزرو همان مقدار SRAM کند. حافظه باید محدود، قابل پیش‌بینی و مستقل از طول کلی پیام باشد؛ در عین حال، صحت پروتکل و امنیت هرگز قربانی کاهش حافظه یا افزایش سرعت نشوند.
