# طرح معماری نهایی: Persian Lombalo فقط در Android

**تاریخ بازبینی:** ۲۰۲۶-۱۲-۲۱  
**وضعیت:** تصمیم محصول و طرح مهاجرت؛ پیاده‌سازی هنوز انجام نشده است.

> **تصمیم قطعی:** تنها موتور تشخیص گفتار محصول Persian Lombalo با runtime کتابخانه TinyASR است و فقط در اپ Native Android وجود دارد. Web و iOS هیچ مدل، runtime، WASM، سرویس تشخیص گفتار، UI فرمان صوتی، permission یا fallback تشخیص گفتار نخواهند داشت. Vosk، Sherpa-ONNX ASR، Android SpeechRecognizer، Apple Speech و Web Speech API در معماری نهایی استفاده نمی‌شوند.

> **گیت انتشار:** TinyASR و Persian Lombalo با GPL-3.0-or-later منتشر شده‌اند، اما مجوز مخزن پروژه MIT است. پیش از توزیع APK/AAB باید مسیر حقوقی/مجوز تعیین تکلیف شود.

## ۱. تصمیم‌های اصلی

| موضوع | تصمیم |
|---|---|
| پلتفرم Voice AI | فقط Android Native |
| موتور ASR | TinyASR Rust / C API |
| مدل ASR | Persian Lombalo، فایل en-fa.tzf |
| زبان Session | fa؛ بدون چندزبانگی |
| ورودی صوت | 16 kHz، Mono، Float32 در بازه -1 تا 1 |
| پردازنده | CPU و SIMD؛ بدون GPU |
| Thread آغازین | 1 |
| تنظیم کم‌مصرف آغازین | low_cpu=true |
| Beam آغازین | 4؛ مقایسه با 1 در benchmark |
| مسیرهای فعال | Push-to-Talk و Always-on با runtime مشترک |
| Web و iOS | بدون Voice AI، مدل، WASM، permission یا fallback |
| Speaker Verification مستقل | حذف |
| VAD همراه TinyASR | Silero طبق وابستگی فعلی upstream؛ بخش ۴ |
| انتشار | متوقف تا حل مجوز GPL |

هدف فقط تعویض مدل نیست. همه مسیرهای تشخیص صدا باید به یک خط لوله Native و یک lifecycle مشترک در Android تبدیل شوند. PCM و inference در Native می‌مانند؛ WebView فقط وضعیت، خطا، transcript نهایی و telemetry محدود را دریافت می‌کند.

## ۲. قرارداد پلتفرم‌ها

### Android

تمام قابلیت‌های Voice AI فقط در اپ Android ارائه می‌شوند: Push-to-Talk، Always-on، wake word مانند «هی خانه»، گفتار فارسی رسمی/محاوره‌ای، context biasing محدود، normalization، intent matching، guardهای مکالمه، بررسی مجوز و dispatcher.

AudioRecord، بافر صوت، inference و lifecycle مدل در Native قرار می‌گیرند. PTT و Always-on باید از همان Model instance و runtime استفاده کنند و هرگز هم‌زمان دو AudioRecord نسازند.

### Web

Web/PWA فاقد دکمه و تنظیمات Voice AI است. SpeechRecognition، webkitSpeechRecognition، getUserMedia و AudioWorklet برای فرمان صوتی اجرا نمی‌شوند. هیچ مدل TZF، VAD، WASM یا ASR chunk دانلود یا load نمی‌شود. fallback مرورگر یا سرویس ابری هم وجود ندارد.

### iOS

iOS فاقد Voice AI است. پلاگین IOSSpeechRecognition، Apple Speech Framework و SFSpeechRecognizer استفاده نمی‌شوند. wrapper/helper گفتار iOS، مدل، runtime، permission و fallback تشخیص گفتار نباید در خروجی iOS باشد.

### اثبات جداسازی

مخفی‌کردن UI کافی نیست. تست build و runtime باید ثابت کند Web/iOS هیچ dynamic import، plugin call، chunk، WASM، فایل مدل، native ASR library یا درخواست شبکه مربوط به Voice AI ندارند. build مخصوص Android فقط assetها و bridge لازم Android را بسته‌بندی می‌کند.

## ۳. مشخصات و نتایج Persian Lombalo

Persian Lombalo مدل Zipformer2 / RNN-T با حدود ۶۰ میلیون پارامتر است که از Shenava-Rizeh-v1.5 فاین‌تیون شده و وزن‌های ترکیبی INT4/INT8 دارد. فایل اصلی 34.62 MB است و برای inference محلی CPU با TinyASR طراحی شده. این فایل، مدل ONNX مستقل یا checkpoint استاندارد Transformers نیست.

منابع:
- Model card: https://huggingface.co/lombalo/persian-lombalo
- README فارسی: https://huggingface.co/lombalo/persian-lombalo/blob/main/README.fa.md
- فایل مدل: https://huggingface.co/lombalo/persian-lombalo/blob/main/en-fa.tzf

### Neyshekar v6 — نتایج منتشرشده

آزمون held-out شامل ۲۱۴۹ نمونه و حدود ۳٫۸۷۶ ساعت صوت بوده است:

| مدل | WER (%) | CER (%) | RTF |
|---|---:|---:|---:|
| TinyASR en-fa baseline | 10.963670 | 2.190751 | 0.011156 |
| Shenava-Rizeh-v1.5 | 9.361599 | 1.939809 | 0.011131 |
| **Persian Lombalo** | **4.988268** | **1.266867** | **0.011102** |

WER مدل Lombalo در همان آزمون حدود ۵۴٫۵٪ کمتر از baseline گزارش شده است. RTF منتشرشده معادل حدود 90.07 برابر بلادرنگ است.

**محدودیت شواهد:** نتایج self-reported هستند؛ Neyshekar عمدتاً گفتار خوانده‌شده است؛ CPU آزمون مشخص نشده؛ هر سه مدل با fa، چهار Thread و Silero VAD ارزیابی شده‌اند. RTF زمان پردازش فایل است، نه latency زنده، CPU، RAM یا باتری. بنابراین دقت مکالمه محاوره‌ای، نویز تلویزیون، فاصله زیاد و فرمان واقعی خانه باید جداگانه روی دستگاه ما سنجیده شود.

### فایل و checksum

| دارایی | مقدار |
|---|---|
| en-fa.tzf | 34,619,127 bytes |
| SHA-256 مدل ASR | ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731 |
| silero_vad.onnx | حدود 2.2 MB طبق Model card؛ revision و checksum باید pin شوند |

نام فایل en-fa.tzf به معنی فعال‌کردن انگلیسی نیست. در محصول، Session فقط با fa ساخته می‌شود. زبان واقعی مدل باید از API خوانده شود؛ اگر fa موجود نبود، load fail شود و زبان دیگری حدس زده نشود.

## ۴. محدودیت مهم: Silero VAD

| جزء | نقش | تصمیم |
|---|---|---|
| Persian Lombalo | متن گفتار فارسی | تنها مدل ASR |
| TinyASR | runtime تشخیص گفتار | تنها موتور ASR |
| Silero VAD | تشخیص گفتار/سکوت | وابستگی داخلی فعلی TinyASR |
| Speaker Embedding | شناسایی گوینده | حذف |
| tinylid | تشخیص زبان | خاموش |
| tinypar | قالب‌بندی متن بلند | خاموش |
| Persian LM خارجی | تصحیح/تکمیل | استفاده نمی‌شود |

**با API فعلی upstream TinyASR نمی‌توان فقط فایل Lombalo را load کرد.** پیاده‌سازی Rust در Models::load هر دو فایل ASR و silero_vad.onnx را بارگذاری می‌کند و Vad::from_onnx بخشی از مسیر ساخت Models است. پس تعریف پیش‌فرض «فقط Persian Lombalo» یعنی تنها مدل ASR و تنها موتور تشخیص متن Lombalo/TinyASR است و Silero فقط dependency داخلی VAD است.

اگر شرط محصول حذف حتی Silero و داشتن دقیقاً یک مدل عصبی است، TinyASR upstream بدون تغییر با آن سازگار نیست. باید یک fork کنترل‌شده بسازیم و VAD عصبی را با VAD قطعی مبتنی بر انرژی، ZCR، hysteresis و pre-roll جایگزین کنیم؛ این تغییر نیازمند اصلاح runtime و benchmark حفظ هجای اول، endpointing، far-field و false trigger است. این تصمیم باید پیش از مهاجرت Always-on روشن شود.

## ۵. وضعیت فعلی سورس و مسیرهای مهاجرت

| مسیر فعلی | وضعیت فعلی | مقصد |
|---|---|---|
| Web / PTT | Web Speech API | حذف Voice AI |
| Android / PTT | مسیرهای تشخیص گفتار/مدل انتخابی فعلی | TinyASR + Lombalo |
| Android / Always-on | Foreground Service مبتنی بر Vosk | TinyASR + Lombalo |
| iOS / PTT | wrapper/helper برای Apple Speech | حذف Voice AI |
| Speaker Verification | Sherpa-ONNX و speaker_embedding.onnx | حذف |
| Intent Matching و dispatcher | منطق فارسی، مجوز و transport فعلی | حفظ |

فایل‌های مهم:
- features/iot/hooks/useVoiceCommand.ts — انتخاب runtime بر اساس پلتفرم؛ باید Android-only شود.
- features/iot/hooks/androidVoiceRecognitionHelpers.ts — مسیر PTT فعلی Android؛ با bridge جدید جایگزین شود.
- features/iot/hooks/iosVoiceRecognitionHelpers.ts و lib/capacitor/ios-speech-recognition.ts — نباید load شوند.
- features/iot/hooks/voiceRecognitionHelpers.ts — Web Speech؛ برای Voice AI حذف شود.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts — bridge اندروید به تطبیق و dispatcher؛ حفظ شود.
- scripts/native/always-on-voice-service.mjs — template سرویس Vosk؛ به TinyASR تبدیل شود.
- scripts/native/kotlin-voice-engine.mjs — DSP، normalization و telemetry؛ بخش‌های مستقل قابل reuse هستند.
- scripts/native/sherpa-asr-engine.mjs و scripts/native/speaker-verification.mjs — از معماری نهایی حذف شوند.
- scripts/prepare-android.mjs — تولید و ثبت TinyASR JNI در Android.
- scripts/prepare-ios.mjs و docs/IOS-VOICE-RECOGNITION.md — با تصمیم Android-only هم‌راستا شوند.
- docs/ANDROID-VOSK-SPEECH-MODELS.md و docs/VOICE-AI-GUIDE.md — بعد از cutover بازنویسی یا منسوخ شوند.
- docs/AI-HARDWARE-ACTION-BOUNDARY.md — بدون کاهش یا bypass حفظ شود.

در main فعلی ادغام TinyASR/Persian Lombalo وجود ندارد؛ این سند طرح است، نه ادعای پیاده‌سازی.

## ۶. معماری هدف Android-only

~~~mermaid
flowchart TD
    A[Android Capacitor App] --> B[Android Native Voice Plugin]
    B --> C[Single AudioRecord Owner]
    C --> D[PCM 16 kHz Mono]
    D --> E[Low-cost Acoustic Gate + Pre-roll]
    E --> F[PCM16 to Float32 Reusable Buffer]
    F --> G[One TinyASR Models Instance]
    G --> H[Persian Lombalo TZF + Required VAD]
    G --> I[Partial / Commit / EOU Events]
    I --> J[Final Utterance Boundary]
    J --> K[Persian Normalization + Intent Matching]
    K --> L[Conversation + Authorization Guards]
    L --> M[Existing Command Dispatcher]
    M --> N[MQTT / WebSocket / BLE]
    P[Web] --> Q[No Voice AI / No Model]
    R[iOS] --> S[No Voice AI / No Model]
~~~

### Native Runtime

یک ماژول مستقل PersianLombaloEngine/TinyAsrVoiceEngine در scripts/native/ ساخته شود:

- Rust C API برای Android targetها cross-compile و از طریق NDK/CMake به JNI وصل شود.
- Kotlin/Java فقط lifecycle، permission، AudioRecord و event bridge را کنترل کند.
- عملیات load، inference و release روی executor پس‌زمینه باشد.
- از tinyasr_load_file() برای load فایل‌محور استفاده شود.
- یک Models instance بین PTT و Always-on reuse شود.
- برای هر stream یک Session مستقل ساخته شود.
- PCM و eventهای پرتعداد در Native بمانند؛ JavaScript فقط رویدادهای ضروری را دریافت کند.
- header، binary و مدل باید از revisionهای سازگار باشند؛ نسخه tinyasr_version() و پشتیبانی TZF3 هنگام startup/build بررسی شوند.

commit ثبت‌شده در Model card برای benchmark Lombalo:
074a32767c4e9a1088355399156372b38ee09354

این commit مرجع آزمایش سازنده است. پیش از استفاده باید C API، header، نسخه مدل و ABIهای Android در یک prototype تأیید و pin شوند.

### صوت و Session

قرارداد ورودی: 16 kHz، Mono، Float32، بازه [-1,1]. اگر AudioRecord خروجی PCM16 دارد، تبدیل در Native با بافر reuse انجام شود؛ resampling واقعی لازم است و تغییر metadata نرخ نمونه‌برداری کافی نیست. frame فعلی 512 نمونه‌ای (۳۲ ms) نقطه شروع است، نه مقدار قطعی.

رویدادهای مهم TinyASR:
- partial: متن موقت؛ فقط برای UI.
- commit: واژه قطعی‌شده.
- eou: تشخیص پایان نوبت.
- finish/error: بستن امن جریان و آزادسازی منابع.

**هیچ partial یا متن ناقص نباید فرمان اجرا کند.** dispatch فقط پس از transcript نهایی، مرز utterance معتبر، normalization، intent/target matching، authorization و guardهای ایمنی ممکن است.

PTT باید Always-on را pause کند و پس از پایان برگرداند؛ هرگز دو AudioRecord هم‌زمان ساخته نشود.

## ۷. تنظیمات آغازین و راهبرد باتری

| پارامتر | مقدار آغازین |
|---|---|
| model | Persian Lombalo en-fa.tzf |
| language | fa |
| threads | 1 |
| low_cpu | true |
| beam | 4؛ مقایسه با 1 |
| tinylid / tinypar / Persian LM | خاموش |
| GPU | استفاده نمی‌شود |

low_cpu=true تضمین مصرف مشخص نیست. یک Thread و عدم pin کردن به big core نقطه شروع است؛ افزایش Thread یا pin فقط بر اساس benchmark مجاز است.

کم‌مصرف‌ترین حالت Push-to-Talk با میکروفون خاموش در انتظار است. Always-on هزینه باتری دارد. برای کنترل هزینه:
- گیت آکوستیک عددصحیح قبل از inference؛
- pre-roll برای حفظ هجای اول؛
- batch و buffer قابل reuse؛
- low_cpu؛
- pause در Power Saver، باتری بحرانی و تماس؛
- یک مالک AudioRecord.

VAD داخلی برای endpointing به فریم‌های Session نیاز دارد. حذف کورکورانه فریم سکوت می‌تواند endpointing را خراب کند. start/resume، pre-roll، silence، finish و EOU باید با فایل صوتی واقعی آزمایش شوند. TinyASR wake-word engine اختصاصی نیست؛ «هی خانه» از transcript و matching فعلی استخراج می‌شود. نباید وعده مصرف Always-on نزدیک صفر داد یا برای wake word مدل AI دوم اضافه کرد.

## ۸. Model Manager و امنیت نصب

مدل به‌صورت پیش‌فرض داخل APK/AAB قرار نگیرد. اپ Android می‌تواند آن را از revision pin‌شده دریافت کند یا از طریق file picker وارد کند؛ پس از نصب موفق، transcription کاملاً آفلاین باشد.

قواعد:
1. manifest شامل engine commit، model revision، VAD revision، زبان، اندازه، SHA-256 و مجوز باشد.
2. دریافت/ورود در staging و سپس فعال‌سازی اتمیک انجام شود.
3. path traversal، فایل ناقص، اندازه غیرمجاز و checksum غلط رد شوند.
4. load آزمایشی پیش از فعال‌سازی موفق باشد.
5. فایل‌ها در فضای خصوصی اپ باشند.
6. خطای load باعث fallback به موتور دیگر نشود؛ Voice AI غیرفعال و خطای روشن نمایش داده شود.
7. حذف مدل پس از توقف Sessionها و آزادسازی Native Models انجام شود.

حدود ۴۰ تا ۴۶ MB RAM اعلام‌شده برای مدل‌های عمومی TinyASR تضمین مصرف کل process یا مقدار دقیق Lombalo روی گوشی نیست. PSS، Native heap و peak هنگام import/load/Session/unload جدا اندازه‌گیری شوند.

نمونه manifest:

~~~json
{
  "engine": "tinyasr",
  "engineCommit": "PINNED_TINYASR_COMMIT",
  "modelId": "persian-lombalo",
  "modelRevision": "PINNED_HUGGINGFACE_REVISION",
  "modelFile": "en-fa.tzf",
  "modelSha256": "ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731",
  "language": "fa",
  "vadFile": "silero_vad.onnx",
  "vadRevision": "PINNED_VAD_REVISION",
  "vadSha256": "RECORDED_VAD_SHA256",
  "license": "GPL-3.0-or-later"
}
~~~

placeholderها پیش از انتشار باید با revision و checksum واقعی جایگزین شوند.

## ۹. ایمنی و احراز هویت

ASR فقط متن تولید می‌کند. Persian normalizer، intent matching، رد نفی/پرسش/شرط/خاطره، بررسی مقصد مبهم، مجوز segment/group/macro، cooldown و dispatcher فعلی حفظ می‌شوند. مرز سخت‌افزار docs/AI-HARDWARE-ACTION-BOUNDARY.md نباید bypass شود.

مدل speaker_embedding.onnx و Speaker Verification مدل‌محور حذف می‌شوند. اگر احراز هویت لازم است، login، مجوز نقش و در صورت نیاز API احراز هویت بومی Android حفظ شوند؛ تشخیص هویت با صدا به‌عنوان AI دوم باقی نمی‌ماند.

## ۱۰. Benchmark و پذیرش

حداقل ۲۰۰ تا ۳۰۰ فرمان فارسی با متن مرجع و intent/target بسازیم: نام اتاق/segment واقعی، رسمی و محاوره‌ای، لهجه، چند گوینده، گفتار نزدیک و far-field، تلویزیون/پنکه/یخچال و جمله‌های غیرامری، سؤال، نفی، شرط و خاطره.

Vosk فقط baseline آزمایشگاهی مهاجرت است؛ محصول نهایی نباید آن را نگه دارد. فایل صوتی، gain، sample rate و شرایط محیط برای مقایسه یکسان باشند. PTT و Always-on جدا سنجیده شوند.

| شاخص | معیار |
|---|---|
| WER / CER | متن در برابر مرجع با normalization ثابت |
| Command Exact Accuracy | تطابق دقیق action و target |
| False Dispatch | هدف آزمون صفر |
| Latency | پایان گفتار تا transcript نهایی؛ p50 و p95 |
| CPU | CPU time در سکوت، گفتار و finalize |
| RAM | PSS، Native heap، peak و پس از unload |
| Battery | سناریوهای ثابت PTT و Always-on |
| Offline | نبود درخواست شبکه پس از نصب مدل |
| Stability | crash، leak، داغ‌شدن و Sessionهای تکراری |

دستگاه‌ها: Redmi Note 11 و یک Android ARM64 جدیدتر؛ screen-on/off، Power Saver، PTT و Always-on. روشنایی، شبکه، دمای اولیه، زمان و تعداد تکرار ثابت باشند. درصد باتری به‌تنهایی اندازه‌گیری دقیق انرژی نیست؛ در صورت امکان از PowerStats/Battery Historian یا ابزار خارجی استفاده شود.

شرط عبور: دقت فرمان/target پذیرفته، false dispatch صفر در corpus، p95 بدتر از baseline نباشد، RAM پایدار، CPU و انرژی واقعی اندازه‌گیری، JNI و همه ABIهای انتشار تأیید، offline پس از نصب، و Web/iOS کاملاً فاقد artifactهای Voice AI باشند.

## ۱۱. فازبندی اجرایی

| فاز | خروجی | شرط اتمام |
|---|---|---|
| ۰ — مجوز و قرارداد | حل GPL در برابر MIT؛ تعیین تکلیف Silero یا VAD قطعی | تصمیم مکتوب و قابل انتشار |
| ۱ — Android-only | حذف UI/import/permission تشخیص گفتار از Web و iOS | تست build/runtime نبود مدل، chunk و درخواست Voice AI را ثابت کند |
| ۲ — تثبیت artifact | pin TinyASR، Lombalo، VAD، checksum و ABI | load/unload روی APK آزمایشی ARM64 |
| ۳ — benchmark | corpus ثابت، WER، command exact، p95، RAM و CPU | گزارش قابل تکرار |
| ۴ — PTT Native | AudioRecord، JNI، Session، transcript و dispatch امن | PTT واقعی بدون fallback |
| ۵ — Model Manager | دریافت/ورود، manifest، checksum، staging، cache و حذف | فایل ناقص هرگز active نشود |
| ۶ — Always-on | runtime مشترک، gate، pre-roll، EOU، wake word و battery guard | screen-off و باتری پاس شوند |
| ۷ — پاک‌سازی | حذف Vosk، Sherpa ASR، system fallback، Speaker Verification، Web/iOS speech | تنها TinyASR/Lombalo در Android باقی بماند |
| ۸ — انتشار | تست امنیت، ABI، lifecycle، offline، false dispatch و مجوز | تمام معیارهای پذیرش پاس شوند |

هر فاز پس از تکمیل معیارهای خودش یک مجموعه تغییر معنادار است. تا پایان فاز ۸، انتشار نباید ادعا کند که Lombalo تنها موتور فعال و آماده محصول است.

## ۱۲. تست‌های قراردادی لازم

- voice-ai-android-only: در Web/iOS هیچ UI، listener، dynamic import یا plugin call تشخیص گفتار اجرا نشود.
- voice-ai-no-model-assets-web-ios: خروجی Web/iOS فاقد TZF، VAD، WASM و native ASR binary باشد.
- voice-ai-single-engine: Android فقط TinyASR را اجرا کند؛ هیچ fallback به Vosk، Sherpa یا سیستم‌عامل نباشد.
- lombalo-model-integrity: SHA-256، اندازه، manifest، نسخه فرمت و زبان fa بررسی شوند.
- tinyasr-native-lifecycle: load، Session، finish، cancel، unload و memory pressure بدون leak/crash باشند.
- voice-partial-never-dispatches: partial هیچ‌وقت dispatcher را صدا نزند.
- voice-one-microphone-owner: PTT و Always-on دو AudioRecord هم‌زمان نسازند.
- voice-final-transcript-guard: نفی، سؤال، شرط، خاطره، مقصد مبهم و کاربر غیرمجاز dispatch نداشته باشند.
- voice-model-offline: پس از نصب مدل، transcription بدون شبکه باشد.
- voice-native-abi-matrix: تمام ABIهای انتشار نصب و اجرا شوند.

تست‌های فعلی always-on-vosk-contract و voice-battery-accuracy باید با قرارداد TinyASR بازنویسی شوند؛ mock جای benchmark گوشی نیست.

## ۱۳. ریسک‌ها و تصمیم‌های باز

| ریسک | راهکار |
|---|---|
| GPL در برابر MIT | گیت حقوقی پیش از انتشار |
| Silero اجباری در API | انتخاب صریح بین VAD داخلی و fork با VAD قطعی |
| گفتار محاوره‌ای/نویز | corpus واقعی فرمان‌های خانه |
| باتری Always-on | gate، low_cpu و benchmark screen-off |
| wake word بدون مدل اختصاصی | transcript matching و تست false trigger |
| ناسازگاری مدل/runtime | pin commit، header، version و TZF |
| RAM و ABI | load_file، reuse، profiling و تست هر ABI |
| حذف fallback | توقف امن و خطای روشن |

مدل زبانی خارجی، LID، Speaker Verification یا موتور ASR دوم اضافه نمی‌شود. اگر مدل نصب یا load نشد، Voice AI غیرفعال می‌شود و فرمان سخت‌افزاری اجرا نمی‌شود. اگر Always-on باتری نامناسب داشت، ابتدا gate و lifecycle بهینه می‌شود؛ افزودن AI دوم مجاز نیست.

## ۱۴. فایل‌های برنامه‌ریزی‌شده برای تغییر

- scripts/native/: TinyASR JNI، Model Manager و runtime واحد؛ تبدیل template سرویس Always-on.
- scripts/prepare-android.mjs: تولید و ثبت plugin و native library فقط برای Android.
- تنظیمات NDK/CMake/Rust: cross-compile برای ABIهای واقعی انتشار.
- lib/capacitor/: facade تایپ‌دار Android.
- features/iot/hooks/useVoiceCommand.ts: فقط مسیر Android.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts: حفظ bridge Android و dispatcher.
- voiceIntentMatching و guardها: reuse و تست با متن Lombalo.
- Web/iOS: حذف واقعی قابلیت Voice AI، نه فقط مخفی‌کردن سطحی.
- پاک‌سازی نهایی: Vosk، Sherpa ASR، Android SpeechRecognizer fallback، Apple Speech، Web Speech، speaker embedding و اسناد منسوخ آن‌ها.

فایل‌های تولیدی Android باید از templateهای scripts/native/ ساخته شوند؛ خروجی generated دستی ویرایش نشود.

## ۱۵. منابع

- Persian Lombalo: https://huggingface.co/lombalo/persian-lombalo
- README فارسی: https://huggingface.co/lombalo/persian-lombalo/blob/main/README.fa.md
- فایل en-fa.tzf: https://huggingface.co/lombalo/persian-lombalo/blob/main/en-fa.tzf
- TinyASR: https://github.com/dkaraush/tinyasr
- C API: https://github.com/dkaraush/tinyasr/blob/main/include/tinyasr.h
- Rust loader: https://github.com/dkaraush/tinyasr/blob/main/src/lib.rs
- Session/VAD: https://github.com/dkaraush/tinyasr/blob/main/src/session.rs
- benchmark commit: https://github.com/dkaraush/tinyasr/commit/074a32767c4e9a1088355399156372b38ee09354
- مرز ایمنی: ./AI-HARDWARE-ACTION-BOUNDARY.md
- ممیزی خط لوله Voice: ../VOICE_PIPELINE_AUDIT.md
- معماری پروژه: ../ARCHITECTURE.md

---

## جمع‌بندی تصمیم

**Persian Lombalo تنها موتور تشخیص گفتار و تنها مدل ASR فرمان‌های فارسی در Android خواهد بود.** تمام قابلیت‌های Voice AI فقط در Android ارائه می‌شوند. Web و iOS هیچ runtime، مدل، WASM، UI یا fallback تشخیص گفتار نخواهند داشت.

دو گیت باید حل شوند: مجوز GPL پیش از انتشار و وابستگی upstream TinyASR به Silero VAD. پس از تعیین این دو مورد، مهاجرت طبق فازهای بالا انجام می‌شود و فقط بعد از benchmark واقعی RAM، CPU، latency، battery و دقت فرمان، موتور قدیمی از خروجی نهایی حذف می‌شود.
