# کنترل صوتی آفلاین (Android / Capacitor)

تاریخ تحقیق: 2026-12-29

## 1. محدوده‌ی نسخه‌ی اول (نه بیشتر)

- کاربر فایل `shenava-rizeh-v1.6.tzf` را وارد اپ می‌کند.
- با یک کلید «کنترل صوتی» گوش دادن روشن یا خاموش می‌شود (در پس‌زمینه).
- عبارت بیدارباش: «هی خانه».
- کاربر برای هر فرمان چند عبارت و یک عمل (روشن/خاموش کردن یک سگمنت دیجیتال خروجی) تعریف می‌کند.
- اگر سگمنت از قبل در حالت خواسته‌شده بود، چیزی ارسال نمی‌شود و این پیام می‌آید:
  «المان مربوطه در حالتی که می‌خواستید بود و تغییری ایجاد نشد»
- بدون LLM، بدون اینترنت برای تشخیص، بدون مکالمه.

## 2. مدل

- Zipformer2 transducer، حدود 60M پارامتر، وزن 4 بیتی، حدود 34MB، روی CPU ([کارت مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6))
- در tinyasr معمولی مستقیم کار می‌کند و کد زبان `fa` است ([کارت مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6))
- `silero_vad.onnx` (Silero v5) **الزامی** است ([کارت مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6))
  - تصمیم: داخل APK قرار بگیرد (لایسنس MIT) تا کاربر فقط `.tzf` را وارد کند.
- اندازه‌ی فایل: 34,619,127 بایت
  SHA-256: `df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1`
  (از [یک مخزن آینه](https://github.com/rezakhosro/Shenava) است؛ با فایل خودت تطبیق بده)
- بنچمارک‌های ناشر روی گفتار عمومی و شعر است، **نه فرمان خانگی**. دقت فرمان را باید خودمان بسنجیم.

### مدل زبانی (LM) و hotword

- ناشر LMهای 43MB و 66MB برای موبایل دارد که امتیاز بنچمارک را بهتر می‌کنند ([کارت مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6))
- استفاده از آن‌ها نیاز به پچ `engine/tinyasr-lm-fusion-hotwords.patch` دارد. تنظیم ناشر: alpha=0.2، beta=1.5، beam=16.
- تصمیم فاز 1: **بدون LM**. این LMها از ویکی و شعر ساخته شده‌اند، نه فرمان خانه.
- فاز بعد، فقط اگر دقت کم بود: hotword از کلمات فرمان‌ها. سازگاری پچ با نسخه‌ی فعلی موتور باید تست شود.

## 3. موتور TinyASR

- Rust، بدون وابستگی، با C API و کرنل‌های ARM (NEON، dotprod، i8mm) ([README](https://github.com/dkaraush/tinyasr))
- ساخت: `cargo build --release --features c-api` ([README](https://github.com/dkaraush/tinyasr))
- برای اندروید target `aarch64-linux-android`. یک توسعه‌دهنده‌ی دیگر `.so` حدود 955KB با صفحه‌ی 16KB ساخته است ([گزارش](https://github.com/verseles/codewalk/issues/640)):
  `cargo rustc --release --lib --features c-api --crate-type cdylib`
- نمونه‌ی آماده‌ی اندروید با JNI برای الگو گرفتن: [ampl0/tinyasr](https://github.com/ampl0/tinyasr) (GPL)
- commit موتور pin شود. نسخه‌ی header و فایل مدل باید سازگار باشند.

### API ([tinyasr.h](https://github.com/dkaraush/tinyasr/blob/main/include/tinyasr.h))

- `tinyasr_load_file(asr, vad, err, len)`: فایل خراب باعث کرش نمی‌شود؛ NULL و دلیل خطا برمی‌گردد.
- `tinyasr_session_new(m, "fa", clock, beam, low_cpu, err, len)`
- `tinyasr_session_push(s, pcm, n)` و `tinyasr_session_finish(s)`: آرایه‌ی JSON از رویدادها
- صدا: float، 16kHz، مونو، بازه‌ی [-1, 1]
- هر شیء thread-safe نیست.
- `beam`: پیش‌فرض 4، مقدار 1 سریع‌ترین. متن زنده همیشه greedy است.
- یک تابع context biasing هم در header هست. نام و اثرش روی فارسی بررسی شود.

### رویدادها

| رویداد | معنی |
| --- | --- |
| `partial` | متن موقت (`open` و `tail`)، جایگزین قبلی |
| `commit` | متن نهایی |
| `eou` | احتمال پایان نوبت (بالای 0.5 یعنی تمام شد) |
| `replace` | فقط با tinypar؛ لازم نداریم |

**مهم:** اگر مدل end-of-turn head نداشته باشد، جمله بعد از **1.6 ثانیه سکوت** بسته می‌شود ([header](https://github.com/dkaraush/tinyasr/blob/main/include/tinyasr.h)). معلوم نیست Shenava این head را دارد یا نه. **اولین تست پروژه همین است** (آیا `eou` می‌آید؟).

## 4. معماری

```
[React UI] <-> [Capacitor Plugin: VoiceControl]
                     |
        [Foreground Service (Kotlin)]
          AudioRecord -> صف محدود -> Engine Thread
                                      |  JNI
                                   libtinyasr
                                      |
                        Wake + Matcher (Kotlin)
                                      |
                        CommandExecutor (interface)
                           -> سگمنت (MQTT / WebSocket)
```

قواعد:

- صدا **هرگز** از پل JS رد نشود. فقط رویداد و متن به UI برود.
- مدل یک بار load شود و در حافظه بماند.
- تمام فراخوانی‌های tinyasr روی یک thread ثابت.
- ضبط روی thread جدا با صف محدود.
- thread موتور به هسته‌های بزرگ pin شود و بعد `tinyasr_set_threads` (شروع با 2). header همین را توصیه می‌کند.
- build موتور حتماً release.
- فقط arm64-v8a. دستگاه هدف (مثلاً تبلت دیواری قدیمی) بررسی شود.

### وارد کردن مدل

1. انتخاب فایل با file picker سیستم.
2. کپی native و استریمی به `filesDir` (نه base64 از JS).
3. بررسی اندازه و SHA؛ اگر نسخه‌ی دیگری بود هشدار بده.
4. load آزمایشی. اگر موفق بود جایگزین فایل قبلی شود.

### سرویس پس‌زمینه (هنگام پیاده‌سازی با مستندات Android تطبیق شود)

- `foregroundServiceType="microphone"`
- مجوزها: `RECORD_AUDIO`، `FOREGROUND_SERVICE`، `FOREGROUND_SERVICE_MICROPHONE`، `POST_NOTIFICATIONS`
- سرویس میکروفون باید وقتی اپ دیده می‌شود start شود؛ شروع خودکار بعد از boot محدودیت دارد.
- اعلان دائمی با دکمه‌ی توقف.
- wake lock جزئی، و راهنمای خاموش کردن battery optimization (به‌خصوص شیائومی و مشابه).
- `AudioSource.VOICE_RECOGNITION`
- قطع میکروفون (تماس یا اپ دیگر) مدیریت شود.

## 5. سرعت

تأخیر = طول chunk + تشخیص پایان جمله + پردازش + ارسال به ESP32

مرجع‌ها (هیچ‌کدام اندازه‌گیری Shenava روی گوشی ما نیست):

- README موتور: حدود 48 برابر realtime روی Galaxy Z Fold7 در حالت فایل ([README](https://github.com/dkaraush/tinyasr))
- حالت زنده جمله‌ی باز را مکرر دوباره decode می‌کند و در یک تست روی Mac حدود 17 برابر پرهزینه‌تر از حالت فایل بود. chunk اکثر بسته‌ها 320ms است ([تست مستقل](https://www.alekseialeinikov.com/en/blog/topics/ai/tinyasr-vs-whisper-cpp-speed-accuracy-memory-test))

مقدار chunk مدل ما را با `tinyasr_chunk_ms` بخوان.

### استراتژی اجرا (مهم‌ترین بخش)

منتظر `commit` پیش‌فرض نمان:

1. **مسیر سریع:** `partial` بعد از «هی خانه» دقیقاً (بعد از نرمال‌سازی) برابر یک فرمان باشد، در دو آپدیت پشت سر هم ثابت بماند و حدود 250 تا 300ms سکوت باشد ← اجرا.
2. **مسیر عادی:** سکوت حدود 500ms یا `eou` ← `finish()` ← match روی متن نهایی ← session جدید.
3. **پشتیبان:** `commit` خود موتور.

نکات:

- کلمه‌ی آخرِ partial اغلب غلط است و بعداً اصلاح می‌شود ([تست](https://www.alekseialeinikov.com/en/blog/topics/ai/tinyasr-vs-whisper-cpp-speed-accuracy-memory-test)). پس در مسیر سریع **fuzzy ممنوع**.
- `commit` می‌تواند بدون `eou` هم بیاید ([بررسی کد](https://github.com/laplace-live/chatterbox/pull/133)).
- هر فرمان فقط **یک بار** اجرا شود (شناسه‌ی utterance).
- session در سکوت‌ها دوره‌ای تازه شود. بعضی wrapperها سقف 5 دقیقه دارند ([نمونه](https://github.com/yshalsager/tinyasr-python)).
- تشخیص سکوت: انرژی تطبیقی + ثابت ماندن متن. آستانه‌ها قابل تنظیم باشند.

### هدف‌ها (باید اندازه‌گیری شوند، تضمین نیستند)

| معیار (p95) | هدف |
| --- | --- |
| پایان گفتار تا تصمیم، مسیر سریع | زیر 500ms |
| پایان گفتار تا تصمیم، مسیر عادی | زیر 900ms |
| هر chunk پردازش | خیلی کمتر از طول chunk |

لاگ زمان: پایان صدا، partial، تصمیم، publish، ack.

## 6. بیدارباش «هی خانه»

- فاز 1: تشخیص روی **متن خروجی ASR**، بدون مدل جدا.
- گونه‌ها: «هی خانه»، «هی خونه»، «های خانه»، «ای خانه» + آنچه در تست واقعی دیده شد.
- هر دو حالت پشتیبانی شود:
  - یک‌نفس: «هی خانه لامپ آشپزخانه روشن بشه»
  - با مکث: «هی خانه» ← بوق ← تا 5 ثانیه منتظر فرمان
- متن بدون بیدارباش دور ریخته شود و ذخیره نشود.
- هزینه: ASR روی هر گفتاری اجرا می‌شود و باتری مصرف می‌کند. اگر زیاد بود، فاز بعد یک wake-word اختصاصی (نیاز به آموزش برای این عبارت).

## 7. تعریف فرمان

```ts
interface VoiceCommand {
  id: string;
  enabled: boolean;
  phrases: string[];                 // چند گونه‌ی گفتاری
  segmentId: string;
  action: "turn_on" | "turn_off";    // toggle نه
}
```

ویرایشگر:

- کاربر هر عبارت را **2 تا 3 بار بگوید** و متنی که مدل شنیده ذخیره شود (مدل با صدای خودش).
- تایپ و ویرایش دستی هم ممکن باشد.
- عبارت تکراری یا خیلی شبیه بین دو فرمان با عمل متفاوت رد شود.
- دکمه‌ی «تست» بدون ارسال به سخت‌افزار.

## 8. تطبیق متن

نرمال‌سازی (روی فرمان ذخیره‌شده و متن شنیده‌شده، یکسان):

- `ي→ی`، `ك→ک`، حذف اعراب و علائم نگارشی
- نیم‌فاصله و فاصله («آشپز خانه» = «آشپزخانه»)
- یکسان‌سازی عدد («۱»، «1»، «یک»)
- محاوره: «بشه→بشود»، «خونه→خانه»

ترتیب:

1. تطبیق دقیق
2. شباهت کاراکتری (Levenshtein) فقط روی متن نهایی، شروع با آستانه‌ی 0.85
3. فاصله‌ی نفر اول و دوم حداقل 0.1، وگرنه اجرا نکن
4. کلمات حساس باید دقیق باشند: روشن/خاموش، عددها، نام مکان
5. نفی («نشه»، «نکن») ← رد، مگر در خود عبارت تعریف‌شده باشد

اصل: **اجرا نکردن بهتر از اجرای اشتباه است.**

## 9. اجرای عمل

1. وضعیت فعلی سگمنت خوانده شود.
2. دستگاه آفلاین یا وضعیت نامعلوم ← «وضعیت دستگاه مشخص نیست».
3. اگر در حالت خواسته‌شده است ← پیام «تغییری ایجاد نشد».
4. وگرنه ارسال فرمان و انتظار ack با timeout.
5. «انجام شد» فقط بعد از تأیید. README پروژه هم می‌گوید publish موفق، تغییر فیزیکی را تضمین نمی‌کند ([README](https://github.com/KavehAhangar051/Home-Control-Dashboard)).

وسایل حساس (در، گاز، آبگرمکن) در فاز 1 با صدا کنترل نشوند.

### پس‌زمینه و JS

پروژه Next.js و Zustand با MQTT/WebSocket است ([README](https://github.com/KavehAhangar051/Home-Control-Dashboard)).
اجرای JS داخل WebView در پس‌زمینه قابل اتکا نیست. پس:

- `CommandExecutor` از روز اول interface باشد.
- گام اول: اجرا از مسیر JS موجود (اپ باز).
- گام دوم (شرط تحویل پس‌زمینه): executor نیتیو با همان topic و payload، به‌همراه cache وضعیت.
- فقط یک executor در هر لحظه فعال باشد (جلوگیری از دوبار ارسال).

## 10. اتصال به پروژه (با کد تطبیق شود)

- فایل‌هایی که در [یک PR](https://github.com/KavehAhangar051/Home-Control-Dashboard/pull/41) دیده شده‌اند: `messageParser.ts`، `segmentPublishers.ts`، `macroEngine.ts`. همین مسیر انتشار فرمان استفاده شود، نه مسیر موازی.
- `ARCHITECTURE.md`، `AGENTS.md` و `DESIGN.md` قبل از شروع خوانده شوند.
- کد نیتیو OTA نمی‌شود و release نیتیو جدا لازم دارد ([release notes](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/tag/dashboard-v1.69.8)).
- UI باید در وب/PWA بدون خطا غیرفعال باشد.

## 11. لایسنس (قبل از انتشار تصمیم بگیر)

- مدل و tinyasr هر دو **GPL-3.0-or-later** هستند ([کارت مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6))
- لینک کردن موتور داخل APK و پخش آن، تعهد GPL می‌آورد. README ریپو می‌گوید هنوز لایسنسی اعلام نشده است ([README](https://github.com/KavehAhangar051/Home-Control-Dashboard)).
- جایگزین: خروجی [sherpa-onnx همین مدل](https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6-sherpa-onnx). ولی `.tzf` را نمی‌خواند، وزن‌ها همچنان GPL‌اند و نسخه‌ی streaming آن در بنچمارک ضعیف‌تر از offline است.
- این مشاوره‌ی حقوقی نیست.

## 12. خطاهایی که نباید تکرار شوند

(حدس‌های رایج برای کندی و دقت کم؛ کد قبلی بررسی نشده. git history را نگاه کن.)

- انتظار برای 1.6 ثانیه سکوت
- load مجدد مدل برای هر فرمان
- عبور صدا از WebView
- build دیباگ Rust
- sample rate یا مقیاس اشتباه صدا
- اجرای موتور روی هسته‌های کوچک
- دور ریختن ابتدای صدا

## 13. مراحل و معیار قبولی

1. **نمونه‌ی خام:** JNI + فایل WAV. خروجی درست، زمان پردازش، وجود `eou`.
2. **میکروفون زنده:** partial/commit و اندازه‌گیری تأخیر.
3. **Matcher** با unit test (شامل جمله‌های منفی).
4. **بیدارباش + اجرا** با اپ باز.
5. **سرویس پس‌زمینه + executor نیتیو.**
6. **UI** وارد کردن مدل و ویرایشگر فرمان.

تست واقعی: حداقل 3 گوینده؛ فاصله‌ی 1 و 3 متر؛ سکوت، تلویزیون، کولر.
هر فرمان 20 بار.

| معیار | هدف |
| --- | --- |
| اجرای درست فرمان | حداقل 95% در سکوت |
| اجرای اشتباه | صفر در مجموعه‌ی تست |
| بیدار شدن اشتباه | کمتر از 1 در ساعت با تلویزیون روشن |
| باتری و دما | تست 8 ساعته |

هنگام پخش صدای بازخورد خود اپ، تطبیق متوقف شود.
