# معماری نهایی Voice AI: Persian Lombalo فقط در Android

**تاریخ بازبینی:** ۲۰۲۶-۱۲-۲۱  
**وضعیت:** تصمیم محصول و طرح اجرایی تأییدشده؛ پیاده‌سازی در فازهای بعدی انجام می‌شود.  
**اولویت فنی:** کیفیت و پایداری Always-on، سپس استفاده مجدد از همان موتور در Push-to-Talk.

> **تصمیم قطعی:** تنها موتور ASR محصول Persian Lombalo با runtime کتابخانه TinyASR است و فقط در اپ Native Android اجرا می‌شود. Web و iOS هیچ مدل، runtime، WASM، سرویس تشخیص گفتار، UI فرمان صوتی یا fallback تشخیص گفتار ندارند. Vosk و Sherpa-ONNX به‌عنوان موتور ASR و VAD جایگزین حذف می‌شوند. استثنا: runtime موردنیاز Speaker Verification فعلی فقط برای همان قابلیت اختیاری حفظ می‌شود.

> **VAD همیشه فعال:** هر زمان Always-on فعال است، VAD باید در تمام جریان میکروفون، از جمله سکوت‌ها، فعال بماند و state پیوسته خود را حفظ کند. انتخاب پیش‌فرض، VAD یکپارچه Silero در TinyASR است؛ VAD خارجی فقط در صورت اثبات برتری در benchmark و بدون اجرای هم‌زمان دو VAD قابل بررسی است.

> **مجوز استفاده:** کاربر تأیید کرده است که مجوز استفاده از Persian Lombalo را در اختیار پروژه دارد. این مجوز گیت مسدودکننده شروع پیاده‌سازی نیست. شرایط و مدرک مجوز و اعلان‌های upstream باید در سوابق انتشار حفظ شوند.

---

## ۱. تصمیم‌های معماری

| موضوع | تصمیم |
|---|---|
| پلتفرم Voice AI | فقط Android Native |
| موتور اصلی ASR | TinyASR Rust / C API |
| مدل ASR | Persian Lombalo، فایل en-fa.tzf |
| زبان فرمان‌ها | فارسی؛ زبان Session در حالت پیش‌فرض fa |
| ورودی صوت | 16 kHz، Mono، Float32 در بازه -1 تا 1 |
| inference | CPU و SIMD؛ بدون نیاز به GPU |
| VAD در Always-on | همیشه فعال و stateful؛ VAD یکپارچه TinyASR/Silero به‌عنوان انتخاب اول |
| مسیرهای اصلی | Always-on در اولویت؛ Push-to-Talk روی همان runtime |
| Thread، Beam و low_cpu | با benchmark واقعی Always-on تنظیم می‌شوند؛ مقدار ثابت و حدسی نداریم |
| Speaker Verification | حفظ کامل قابلیت فعلی، اختیاری و مستقل |
| Web و iOS | بدون Voice AI، مدل، runtime، WASM، UI، permission و fallback |
| Vosk | حذف کامل از ASR و سرویس‌های Android |
| Sherpa-ONNX ASR/VAD | حذف از ASR و VAD عمومی |
| Sherpa-ONNX Speaker Verification | فقط برای اجرای قابلیت اختیاری Speaker Verification مجاز است |

هدف این مهاجرت صرفاً تعویض فایل مدل نیست. تمام مسیرهای تشخیص صدا باید به یک خط لوله بومی، یک موتور ASR، یک مدل ASR و یک lifecycle مشترک در Android تبدیل شوند. هیچ fallback پنهانی به موتور دیگر مجاز نیست.

## ۲. قرارداد پلتفرم‌ها

### Android

تمام قابلیت‌های Voice AI فقط در اپ Native Android ارائه می‌شوند:

- Always-on با صفحه روشن و خاموش، مطابق محدودیت‌های Android؛
- VAD همیشه فعال در تمام مدت فعال بودن Always-on؛
- تشخیص زنده، streaming و full-context re-decode با Persian Lombalo؛
- wake word قابل تنظیم مانند «هی خانه»؛
- فرمان‌های فارسی رسمی و محاوره‌ای؛
- context biasing محدود برای نام اتاق‌ها، گروه‌ها و segmentهای مجاز؛
- punctuation، واژه‌های نهایی و timestampهای مدل، در صورت ارائه مدل/runtime؛
- تشخیص پایان نوبت با end-of-turn head؛
- guard مکالمه، بررسی دسترسی کاربر و dispatcher فعلی؛
- Speaker Verification اختیاری، با مدل و تنظیمات فعلی.

AudioRecord، تبدیل PCM، VAD، inference و lifecycle مدل در Native قرار می‌گیرند. WebView فقط وضعیت، transcript نهایی، خطا و telemetry کم‌حجم را می‌گیرد.

### Web

Web/PWA فاقد Voice AI است:

- دکمه، پنل، تنظیمات و onboarding فرمان صوتی نمایش داده نمی‌شود.
- SpeechRecognition و webkitSpeechRecognition استفاده نمی‌شوند.
- getUserMedia و AudioWorklet برای Voice AI اجرا نمی‌شوند.
- مدل TZF، VAD، WASM یا chunk تشخیص گفتار دانلود، cache، import یا load نمی‌شود.
- هیچ fallback مرورگر یا سرویس ابری برای تبدیل صدا به متن وجود ندارد.

قابلیت‌های عادی داشبورد و کنترل دستی IoT بدون تغییر می‌مانند.

### iOS

iOS نیز فاقد Voice AI است:

- پلاگین IOSSpeechRecognition و Apple Speech Framework استفاده نمی‌شوند.
- SFSpeechRecognizer و هر fallback تشخیص گفتار سیستم اجرا نمی‌شود.
- مدل، runtime، VAD، WASM یا permission مخصوص Voice AI در iOS وجود ندارد.
- wrapper/helper تشخیص گفتار iOS از مسیر runtime حذف می‌شود.

### اثبات جداسازی

مخفی‌کردن UI کافی نیست. تست build و runtime باید ثابت کند Web/iOS هیچ dynamic import، plugin call، chunk، WASM، مدل، native ASR library یا درخواست شبکه مربوط به Voice AI ندارند. build مخصوص Android فقط bridge و دارایی‌های لازم Android را بسته‌بندی می‌کند.

---

## ۳. Persian Lombalo و قابلیت‌هایی که باید حفظ شوند

Persian Lombalo مدل Zipformer2 / RNN-T با حدود ۶۰ میلیون پارامتر است که از Shenava-Rizeh-v1.5 فاین‌تیون شده و وزن‌های ترکیبی INT4/INT8 دارد. فایل ASR حدود 34.62 MB است و برای inference محلی CPU با TinyASR طراحی شده است.

منابع:
- Model card: https://huggingface.co/lombalo/persian-lombalo
- README فارسی: https://huggingface.co/lombalo/persian-lombalo/blob/main/README.fa.md
- فایل مدل: https://huggingface.co/lombalo/persian-lombalo/blob/main/en-fa.tzf

### نتایج Neyshekar v6

مدل‌کارت، آزمون held-out شامل ۲۱۴۹ نمونه و حدود ۳٫۸۷۶ ساعت صوت را گزارش می‌کند:

| مدل | WER (%) | CER (%) | RTF |
|---|---:|---:|---:|
| TinyASR en-fa baseline | 10.963670 | 2.190751 | 0.011156 |
| Shenava-Rizeh-v1.5 | 9.361599 | 1.939809 | 0.011131 |
| **Persian Lombalo** | **4.988268** | **1.266867** | **0.011102** |

WER مدل Lombalo در همان آزمون حدود ۵۴٫۵٪ کمتر از baseline گزارش شده است. RTF منتشرشده معادل حدود 90.07 برابر بلادرنگ است.

**محدودیت شواهد:** این نتایج توسط منتشرکننده گزارش شده‌اند؛ Neyshekar عمدتاً گفتار خوانده‌شده است؛ CPU آزمون مشخص نشده؛ هر سه مدل با fa، چهار Thread و Silero VAD آزمایش شده‌اند. RTF زمان پردازش فایل است، نه latency زنده، CPU، RAM یا باتری. دقت مکالمه محاوره‌ای، نویز تلویزیون، فاصله زیاد و فرمان واقعی خانه باید جداگانه روی گوشی‌های ما سنجیده شود.

### فایل و checksum

| دارایی | مقدار |
|---|---|
| en-fa.tzf | 34,619,127 bytes |
| SHA-256 مدل ASR | ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731 |
| silero_vad.onnx | حدود 2.2 MB طبق Model card؛ revision و checksum باید pin شوند |

نام فایل en-fa.tzf به معنی فعال‌کردن انگلیسی نیست. برای فرمان فارسی، fa حالت پیش‌فرض است. اگر تشخیص گفتار ترکیبی فارسی/انگلیسی موردنیاز شد، حالت fa در برابر en,fa باید روی corpus واقعی مقایسه شود؛ چندزبانه‌کردن می‌تواند هزینه full-context را افزایش دهد.

### قابلیت‌های هسته‌ای که نباید حذف یا غیرفعال شوند

در پیاده‌سازی محصول باید قابلیت‌های هسته‌ای مدل و TinyASR حفظ و قابل استفاده باشند:

1. **Streaming recognition:** متن زنده هنگام صحبت برای نمایش و تشخیص wake word.
2. **Full-context re-decode:** بازپردازش متن باز در مکث‌ها با مدل کامل و beam search.
3. **End-of-turn head:** استفاده از head مدل برای تصمیم پایان نوبت، نه صرفاً timer ثابت.
4. **Integrated VAD:** پردازش گفتار/سکوت با VAD stateful در تمام جریان Always-on.
5. **Word events و timestamps:** حفظ زمان‌بندی و ترتیب واژه‌ها، در صورت ارائه API.
6. **Punctuation و قواعد نوشتاری زبان:** خروجی نهایی مدل بدون حذف قابلیت‌های قالب‌بندی داخلی آن.
7. **Context biasing:** تزریق محدود و کنترل‌شده نام اتاق‌ها، گروه‌ها و segmentهای مجاز.
8. **Final transcription:** دریافت نتیجه نهایی و اصلاح‌شده برای matching فرمان.

این قابلیت‌ها باید در تست integration بررسی شوند؛ صرف load شدن فایل مدل به معنی فعال بودن همه مسیرهای بالا نیست.

### افزونه‌های اختیاری TinyASR

tinylid برای تشخیص خودکار زبان و tinypar برای قالب‌بندی متن طولانی، افزونه‌های جداگانه‌اند و جزء وزن‌های Persian Lombalo نیستند. برای فرمان کوتاه فارسی، زبان می‌تواند fa ثابت باشد و paragraph formatting معمولاً کاربردی ندارد. این دو نباید به‌عنوان قابلیت هسته‌ای Lombalo معرفی شوند یا بی‌دلیل به مسیر Always-on اضافه شوند؛ اگر سناریوی واقعی code-switch یا متن بلند نیازشان را ثابت کرد، جداگانه benchmark می‌شوند.

---

## ۴. VAD: همیشه فعال در Always-on

VAD یک نیاز قطعی محصول است، نه یک گزینه قابل خاموش‌کردن در Always-on.

### انتخاب پیش‌فرض

از VAD یکپارچه Silero در runtime TinyASR استفاده می‌کنیم، چون:

- با Session زنده TinyASR ادغام شده است؛
- state خود را بین chunkهای صوتی حفظ می‌کند؛
- جریان گفتار و سکوت را برای re-decode و end-of-turn فراهم می‌کند؛
- از اجرای یک VAD مستقل موازی و تکرار inference جلوگیری می‌کند؛
- فایل silero_vad.onnx از ابتدا dependency شناخته‌شده runtime است.

در upstream فعلی TinyASR، Models::load هم TZF و هم silero_vad.onnx را بارگذاری می‌کند و Session، VAD را روی chunkهای ۵۱۲ نمونه‌ای اجرا می‌کند. در 16 kHz، هر chunk معادل ۳۲ ms است.

### قرارداد Always-on

وقتی کاربر Always-on را روشن می‌کند:

1. VAD از ابتدای capture تا پایان سرویس فعال می‌ماند.
2. state مربوط به VAD بین chunkها و سکوت‌های متوالی reset نمی‌شود، مگر در پایان/restart واقعی Session.
3. همه نمونه‌های صوتی، شامل silence، باید به timeline صحیح Session برسند.
4. هیچ gate خارجی نباید فریم‌های سکوت را طوری حذف کند که VAD یا end-of-turn اطلاعات زمانی خود را از دست بدهند.
5. pre-roll باید هجای اول را حفظ کند.
6. مرزبندی utterance از VAD و end-of-turn head استفاده کند؛ timeout صرفاً نقش safety fallback دارد.
7. در حالت سکوت، رفتار batching و اولویت Thread می‌تواند کم‌مصرف شود، اما VAD نباید خاموش یا از جریان حذف شود.

**نکته عملکردی:** فعال بودن VAD به معنی خواب کامل ASR نیست. Session زنده TinyASR یک streaming pass نیز روی جریان صوت انجام می‌دهد. VAD به تشخیص گفتار/سکوت و مدیریت re-decode/پایان نوبت کمک می‌کند؛ بنابراین مصرف CPU و باتری Always-on باید با خود جریان واقعی سنجیده شود.

### VAD خارجی

VAD خارجی فقط زمانی بررسی می‌شود که benchmark ثابت کند در دقت far-field، false trigger، latency یا مصرف انرژی برتری واقعی دارد. اجرای هم‌زمان VAD داخلی و خارجی روی یک جریان مجاز نیست، مگر یک آزمایش کنترل‌شده که هدفش مقایسه باشد. در محصول نهایی فقط یک VAD فعال وجود دارد.

VAD مبتنی بر Sherpa که اکنون در پروژه وجود دارد، از مسیر ASR/VAD نهایی حذف می‌شود؛ VAD پیش‌فرض محصول همان VAD یکپارچه TinyASR است.

---

## ۵. Speaker Verification اختیاری — حفظ شود

Speaker Verification فعلی نباید حذف شود. این قابلیت یک مسیر مستقل و اختیاری است و در کنار Persian Lombalo باقی می‌ماند.

| جزء | تصمیم |
|---|---|
| قابلیت Speaker Verification | حفظ |
| مدل speaker_embedding.onnx | حفظ |
| پروفایل‌های گوینده | حفظ |
| تنظیم فعال/غیرفعال و حالت‌های موجود | حفظ |
| اجرای پیش‌فرض | خاموش، مطابق تنظیم فعلی کاربر |
| زمان اجرا | فقط پس از utterance نهایی و فقط اگر کاربر فعالش کرده باشد |
| پردازش هر chunk از میکروفون | ممنوع؛ برای جلوگیری از هزینه دائمی |
| کاربرد Sherpa-ONNX | فقط Speaker Embedding / Verification؛ نه ASR یا VAD |

پیاده‌سازی فعلی Speaker Verification از APIهای Sherpa-ONNX برای SpeakerEmbeddingExtractor و SpeakerEmbeddingManager استفاده می‌کند. چون کاربر حفظ این قابلیت را خواسته، وابستگی حداقلی Sherpa-ONNX که برای همین مسیر لازم است باقی می‌ماند؛ اما هیچ Sherpa OfflineRecognizer، مدل ASR، مدل NeMo، Transducer، CTC یا VAD متعلق به Sherpa در اپ باقی نمی‌ماند.

این استثنا باید در معماری، dependency audit و تست‌ها صریح باشد. اگر در آینده بخواهیم Sherpa را حتی از مسیر Speaker Verification حذف کنیم، باید ابتدا همان قابلیت را بدون افت دقت به runtime مستقل دیگری منتقل کنیم؛ حذف مستقیم آن مجاز نیست.

Speaker Verification نباید:
- باعث بازشدن AudioRecord دوم شود؛
- در هر فریم یا در زمان سکوت اجرا شود؛
- مانع کارکرد ASR در صورت خاموش بودن تنظیم آن شود؛
- جایگزین login، role authorization یا guard سخت‌افزار شود.

برای اجرای آن از صوت نهایی همان utterance و با lifecycle کنترل‌شده استفاده شود. مدل Speaker Verification فقط وقتی فعال/بارگذاری شود که کاربر آن قابلیت را روشن کرده و مدل لازم نصب باشد.

---

## ۶. وضعیت فعلی سورس و مسیرهای مهاجرت

| مسیر فعلی | وضعیت فعلی | مقصد |
|---|---|---|
| Web / PTT | Web Speech API | حذف کامل Voice AI |
| Android / PTT | مسیرهای engine/model انتخابی فعلی | Persian Lombalo + TinyASR |
| Android / Always-on | Foreground Service مبتنی بر Vosk | Persian Lombalo + TinyASR + VAD دائم |
| iOS / PTT | wrapper/helper برای Apple Speech | حذف کامل Voice AI |
| Sherpa ASR | موتور و Model Store تشخیص گفتار | حذف |
| Sherpa VAD | VAD جداگانه مبتنی بر Sherpa | حذف از مسیر ASR؛ استفاده از VAD داخلی TinyASR |
| Speaker Verification | Sherpa-ONNX و speaker_embedding.onnx | حفظ به‌صورت اختیاری |
| Intent Matching و dispatcher | منطق فارسی، مجوز و transport فعلی | حفظ |

### فایل‌های فعلی مهم

- features/iot/hooks/useVoiceCommand.ts — انتخاب runtime بر اساس پلتفرم؛ باید به Android-only تبدیل شود.
- features/iot/hooks/androidVoiceRecognitionHelpers.ts — مسیر دستی فعلی Android؛ با bridge جدید Lombalo جایگزین شود.
- features/iot/hooks/iosVoiceRecognitionHelpers.ts و lib/capacitor/ios-speech-recognition.ts — نباید load شوند.
- features/iot/hooks/voiceRecognitionHelpers.ts — wrapper Web Speech؛ برای Voice AI حذف شود.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts — bridge اندروید به تطبیق و dispatcher؛ حفظ شود.
- scripts/native/always-on-voice-service.mjs — template سرویس Vosk؛ به سرویس پیوسته TinyASR تبدیل شود.
- scripts/native/kotlin-voice-engine.mjs — DSP، normalization و telemetry؛ بخش‌های مستقل قابل reuse هستند.
- scripts/native/sherpa-asr-engine.mjs — موتور Sherpa ASR و Model Store آن؛ حذف شود.
- scripts/native/silero-vad-gate.mjs — VAD جداگانه مبتنی بر Sherpa؛ از مسیر ASR حذف شود.
- scripts/native/speaker-verification.mjs و lib/capacitor/speaker-verification.ts — حفظ؛ تنظیمات و Model Manager اختیاری آن حذف نشود.
- scripts/prepare-android.mjs — تولید و ثبت TinyASR JNI؛ همچنین تولید/ثبت بخش Speaker Verification حفظ شود.
- scripts/prepare-ios.mjs و docs/IOS-VOICE-RECOGNITION.md — با تصمیم Android-only هم‌راستا شوند.
- docs/ANDROID-VOSK-SPEECH-MODELS.md و docs/VOICE-AI-GUIDE.md — پس از cutover بازنویسی یا منسوخ شوند.
- docs/AI-HARDWARE-ACTION-BOUNDARY.md — بدون کاهش یا bypass حفظ شود.

در main فعلی ادغام TinyASR/Persian Lombalo وجود ندارد؛ این سند طرح است، نه ادعای پیاده‌سازی.

---

## ۷. معماری هدف Android-only

~~~mermaid
flowchart TD
    A[Android Capacitor App] --> B[One Android Native Voice Plugin]
    B --> C[Single AudioRecord Owner]
    C --> D[PCM 16 kHz Mono]
    D --> E[Reusable Float32 Buffer]
    E --> F[One TinyASR Models Instance]
    F --> G[Persian Lombalo Streaming ASR]
    F --> H[Silero VAD - Always Active]
    G --> I[Partial / Commit / Full-context Re-decode]
    H --> J[Speech / Silence State]
    I --> K[End-of-turn Head + Final Utterance]
    J --> K
    K --> L[Persian Normalization + Context Matching]
    L --> M[Intent / Negation / Conversation Guards]
    M --> N[Optional Speaker Verification]
    N --> O[Authorization + Hardware Safety Boundary]
    O --> P[Existing Command Dispatcher]
    P --> Q[MQTT / WebSocket / BLE]
    R[Web] --> S[No Voice AI / No Model]
    T[iOS] --> U[No Voice AI / No Model]
~~~

### مرزبندی مسئولیت‌ها

1. Android Native تنها مالک AudioRecord، بافر، VAD و runtime مدل ASR است.
2. Persian Lombalo/TinyASR فقط متن و رویدادهای تشخیص را تولید می‌کند؛ هیچ فرمان IoT اجرا نمی‌کند.
3. Silero VAD در تمام جریان Always-on فعال است و state بین chunkها حفظ می‌شود.
4. normalizer و intent matcher فعلی مقصد و معنی فرمان را تعیین می‌کنند.
5. Speaker Verification فقط در صورت فعال‌بودن توسط کاربر و روی utterance نهایی اجرا می‌شود.
6. authorization و guardهای سخت‌افزاری پیش از dispatcher اجرا می‌شوند.
7. Web و iOS هیچ اتصال runtime به این زنجیره ندارند.

---

## ۸. Native Runtime و lifecycle

یک ماژول مستقل PersianLombaloEngine/TinyAsrVoiceEngine در scripts/native/ ساخته شود:

- Rust C API برای Android ABIها cross-compile و از طریق NDK/CMake به JNI وصل شود.
- Kotlin/Java lifecycle، permission، AudioRecord و event bridge را مدیریت کند.
- عملیات load، inference و release روی executor بومی پس‌زمینه باشد.
- از tinyasr_load_file() استفاده شود تا فایل خام مدل بی‌دلیل کنار وزن‌های packed در RAM نگه داشته نشود.
- یک Models instance برای ASR بین Always-on و PTT reuse شود.
- برای جریان زنده یک Session پایدار استفاده شود؛ Session نباید برای هر frame یا هر partial دوباره ساخته شود.
- state مربوط به VAD در طول سکوت و گفتار حفظ شود.
- PTT هنگام شروع، سرویس Always-on را با handoff امن pause کند و پس از پایان برگرداند؛ هیچ‌وقت دو AudioRecord موازی نسازد.
- PCM و eventهای پرتعداد در Native پردازش شوند؛ فقط eventهای ضروری از JNI/Capacitor عبور کنند.
- load failure، مدل ناسازگار یا checksum اشتباه به fallback موتور دیگر منجر نشود؛ Voice AI خطای روشن بدهد و هیچ فرمانی اجرا نکند.

commit مرجع benchmark مدل Lombalo:
074a32767c4e9a1088355399156372b38ee09354

این commit باید در prototype از نظر C API، tinyasr_version، پشتیبانی TZF3، header و ABIهای Android تأیید شود؛ سپس نسخه دقیق runtime و مدل pin شوند. تغییرات upstream پس از pin باید با تست سازگاری وارد شوند، نه با استفاده خودکار از latest.

### صوت و Session

قرارداد ورودی: 16 kHz، Mono، Float32، بازه [-1,1]. اگر AudioRecord خروجی PCM16 دارد، تبدیل در Native با بافر قابل reuse انجام شود. اگر نرخ ورودی دستگاه متفاوت است، resampling واقعی لازم است؛ تغییر metadata کافی نیست.

TinyASR در Session زنده streaming، partial، commit، full-context re-decode و end-of-turn event تولید می‌کند. partial فقط برای نمایش وضعیت است. **هیچ partial یا متن ناقص نباید فرمان اجرا کند.** Dispatch فقط پس از پایان معتبر utterance، transcript نهایی، normalization، intent/target matching، authorization و guardهای ایمنی ممکن است.

---

## ۹. تنظیمات کیفیت، سرعت و مصرف انرژی

تنظیم نهایی از benchmark Always-on انتخاب می‌شود؛ هیچ مقدار واحدی نباید بدون اندازه‌گیری به‌عنوان بهترین حالت اعلام شود.

| پارامتر | baseline آزمایش | مقایسه لازم |
|---|---|---|
| Model | Persian Lombalo | ثابت |
| Language | fa | fa در برابر en,fa فقط در صورت نیاز code-switch |
| VAD | Silero داخلی TinyASR | باید همیشه فعال باشد؛ external VAD فقط برای آزمایش مقایسه‌ای |
| Threads | 1 | 2 و تعداد مناسب هسته‌های performance |
| Beam | 4 | 1، 4 و مقدار بالاتر در صورت پشتیبانی/فایده |
| low_cpu | false برای reference کیفیت | true برای اندازه‌گیری مصرف/latency |
| Stream | فعال | بدون حذف سکوت از timeline |
| Full-context re-decode | فعال | cadence و هزینه در مکث‌ها اندازه‌گیری شود |
| End-of-turn head | فعال | زمان و false endpoint سنجیده شود |
| Context biasing | فعال با فهرست محدود | بدون bias، bias محدود و سطح‌های مختلف مقایسه شوند |
| Word times / punctuation | حفظ | در خروجی نهایی و پردازش بررسی شوند |

نکات tuning:

- streaming pass در TinyASR برای متن زنده greedy است؛ beam روی full-context pass اثر دارد.
- low_cpu=true می‌تواند تعداد/فاصله re-decodeهای میانی و دفعات بررسی end-of-turn را کم کند و latency پایان نوبت را تغییر دهد. بنابراین برای reference کیفیت و responsiveness ابتدا low_cpu=false سنجیده شود؛ سپس low_cpu=true با دقت/باتری مقایسه شود.
- Thread بیشتر ممکن است latency را کاهش دهد، اما انرژی و peak CPU را تغییر می‌دهد. یک Thread، دو Thread و تعداد مناسب coreهای performance روی دستگاه واقعی مقایسه شوند.
- pin کردن Thread به big core فقط در صورت بهبود end-to-end تأیید می‌شود؛ سرعت بیشترِ inference به‌تنهایی معیار کافی نیست.
- Context biasing باید فقط نام‌های مرتبط و مجاز همان خانه را بگیرد؛ context زیاد یا bias تهاجمی ممکن است false match ایجاد کند.
- هیچ‌کدام از قابلیت‌های اصلی recognition مانند streaming، full-context، EOU یا VAD برای صرفاً کوچک‌کردن benchmark خاموش نشوند. تنظیمات مصرفی باید بعداً و با آزمون A/B انتخاب شوند.

---

## ۱۰. Always-on: مسیر اصلی طراحی و اعتبارسنجی

Always-on معیار اصلی کیفیت محصول است. PTT مسیر ساده‌تر و استفاده مجدد از همان runtime خواهد بود؛ موفقیت PTT به‌تنهایی اثبات موفقیت Always-on نیست.

### رفتار مورد انتظار

- یک Foreground Service و یک AudioRecord مالک جریان باشند.
- TinyASR Models یک بار load شود و Session زنده در مدت فعال بودن سرویس reuse شود.
- VAD هر chunk از جمله silence را دریافت و state خود را حفظ کند.
- streaming ASR برای کشف wake word و transcript زنده از جریان استفاده کند.
- pre-roll ابتدای گفتار و wake word را حفظ کند.
- full-context re-decode و end-of-turn head متن را اصلاح و پایان فرمان را تعیین کنند.
- بعد از EOU، متن نهایی به matching و guardها برسد.
- سرویس بتواند چند فرمان متوالی، مکث طولانی، سکوت طولانی، صفحه خاموش، resume و تغییر lifecycle را بدون ساخت مدل/AudioRecord موازی مدیریت کند.
- وقتی Speaker Verification روشن است، فقط utterance نهایی بررسی شود؛ در حالت خاموش هیچ هزینه inference مربوط به آن وجود نداشته باشد.

### Wake word

TinyASR موتور wake-word اختصاصی نیست. «هی خانه» از خروجی زنده ASR و matching فعلی استخراج می‌شود. باید هر دو حالت یک‌نفس و مکث بین wake word و فرمان آزمایش شوند. Wake word نباید به‌تنهایی dispatcher را فعال کند؛ پس از wake، فرمان کامل باید به‌عنوان utterance معتبر پردازش شود.

### VAD و سکوت

گیت آکوستیک سبک می‌تواند برای تنظیم اندازه read batch و اولویت پردازش استفاده شود، اما نباید silence را از timelineی که VAD و end-of-turn به آن نیاز دارند حذف کند. اگر بهینه‌سازی خاصی برای skip کردن inference اضافه شد، باید به‌صورت آزمایش جدا و با اثبات حفظ state، زمان‌بندی و endpointing انجام شود.

---

## ۱۱. Model Manager و مجوز استفاده

مجوز استفاده از Persian Lombalo بنا بر تأیید کاربر در اختیار پروژه است؛ بنابراین این مورد مانع شروع فنی نیست. شرایط grant و مدرک آن باید در سوابق داخلی انتشار بمانند. اعلان‌های upstream، attribution و شرایطی که در grant یا مجوزهای وابستگی تصریح شده‌اند حفظ شوند.

مدل به‌صورت پیش‌فرض داخل APK/AAB قرار نگیرد تا اندازه APK و چرخه انتشار مدل مستقل بماند. اپ Android می‌تواند مدل را از revision pin‌شده دریافت کند یا از طریق file picker وارد کند؛ پس از نصب موفق، transcription باید کاملاً محلی باشد.

قواعد نصب:
1. manifest شامل engine commit، model revision، VAD revision، زبان، اندازه، SHA-256 و اطلاعات مجوز باشد.
2. دریافت/ورود در staging و سپس فعال‌سازی اتمیک انجام شود.
3. path traversal، فایل ناقص، اندازه غیرمجاز و checksum غلط رد شوند.
4. load آزمایشی پیش از فعال‌سازی موفق باشد.
5. فایل‌ها در فضای خصوصی اپ نگهداری شوند.
6. خطای load باعث fallback به موتور دیگر نشود؛ Voice AI غیرفعال و خطای روشن نمایش داده شود.
7. مدل ASR تا زمان استفاده نگه‌داری و در memory pressure طبق lifecycle آزاد شود.
8. Speaker Verification model manager مستقل و اختیاری فعلی حفظ شود.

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
  "speakerVerification": {
    "optional": true,
    "engine": "sherpa-onnx",
    "modelFile": "speaker_embedding.onnx"
  }
}
~~~

حدود ۴۰ تا ۴۶ MB RAM که برای مدل‌های عمومی TinyASR اعلام شده، تضمین مصرف کل process یا مقدار دقیق Lombalo نیست. PSS، Native heap و peak در load، Always-on، سکوت، گفتار، Speaker Verification روشن/خاموش و unload جدا اندازه‌گیری شوند.

---

## ۱۲. ایمنی، فرمان و احراز هویت

ASR فقط متن تولید می‌کند. متن مدل ورودی غیرقابل اعتماد است و مستقیم به سخت‌افزار متصل نمی‌شود.

این موارد حفظ می‌شوند:
- Persian normalizer برای حروف، نیم‌فاصله و اعداد؛
- معادل‌های محاوره‌ای؛
- intent matching و بررسی مقصد؛
- رد نفی، سؤال، شرط، خاطره و خطاب به افراد؛
- بررسی دسترسی کاربر به segment، group و macro؛
- cooldown و جلوگیری از اجرای تکراری؛
- confirmation لازم برای actionهای حساس؛
- مرز سخت‌افزار docs/AI-HARDWARE-ACTION-BOUNDARY.md.

Speaker Verification به‌صورت اختیاری حفظ می‌شود؛ جایگزین login، role authorization یا guard سخت‌افزار نیست. دریافت score مثبت گوینده نیز به‌تنهایی مجوز کنترل هر segment یا اجرای هر macro محسوب نمی‌شود.

---

## ۱۳. Benchmark: Always-on محور اصلی

Benchmark باید ابتدا روی Always-on طراحی و اجرا شود. PTT پس از آن به‌عنوان مسیر ثانویه بررسی می‌شود.

### مجموعه داده

حداقل ۳۰۰ utterance/سناریوی گفتاری با transcript، wake-word state، intent و target مرجع:

- فرمان‌های واقعی روشن/خاموش و کنترل segment؛
- نام اتاق، group، دستگاه و واژه‌های خاص خانه؛
- فارسی رسمی و محاوره‌ای؛
- wake word تنها، wake همراه فرمان و wake با مکث؛
- مکالمه عادی، سؤال، نفی، شرط، نقل خاطره و خطاب به افراد؛
- گفتار نزدیک، far-field، چند زاویه و چند گوینده؛
- لهجه و سرعت گفتار متفاوت؛
- تلویزیون، پنکه، یخچال، صدای پس‌زمینه و نویز متغیر؛
- سکوت کوتاه و طولانی و چند فرمان پشت سر هم.

فایل‌ها باید متن مرجع و برچسب intent/target داشته باشند. نمونه‌های benchmark در context biasing یا fine-tuning استفاده نشوند.

### سناریوهای طولانی Always-on

- حداقل ۳۰ دقیقه سکوت/صدای محیط با VAD فعال؛
- فرمان پس از سکوت طولانی بدون قطع هجای اول؛
- چند wake/command در یک Session؛
- مکالمه تلویزیون بدون dispatch؛
- صفحه خاموش و روشن؛
- ورود/خروج اپ از foreground؛
- تماس تلفنی، Power Saver و battery guard؛
- Speaker Verification روشن و خاموش؛
- توقف/شروع سرویس و memory pressure؛
- خطا یا نبود مدل بدون fallback به ASR دیگر.

### شاخص‌ها

| شاخص | روش |
|---|---|
| WER / CER | متن مدل در برابر مرجع با normalization ثابت |
| Command Exact Accuracy | تطابق action و target |
| Wake Recall | درصد wake wordهای معتبر کشف‌شده |
| False Wake / False Dispatch | wake ناخواسته و فرمان ناخواسته؛ جداگانه |
| VAD Recall / False Alarm | تشخیص گفتار ضعیف و فعال‌شدن روی نویز/سکوت |
| Endpoint Accuracy | پایان درست جمله، نه قطع هجای آخر یا انتظار بیش‌ازحد |
| Latency | پایان واقعی فرمان تا transcript/dispatch مجاز؛ p50 و p95 |
| CPU | CPU time در سکوت، wake، گفتار، re-decode و EOU |
| RAM | PSS، Native heap، peak و حافظه پس از unload |
| Battery | مصرف ۳۰/۶۰ دقیقه Always-on با screen-on/off |
| Thermal | دمای دستگاه و افت performance در اجرای طولانی |
| Stability | crash، native leak، Session تکراری و از دست‌رفتن state |
| Offline | نبود شبکه لازم برای transcription پس از نصب مدل |

### دستگاه‌ها و روش

- Redmi Note 11 به‌عنوان دستگاه مرجع میان‌رده؛
- حداقل یک Android ARM64 جدیدتر؛
- همه ABIهای واقعی ماتریس انتشار؛
- screen-on و screen-off؛
- Always-on و سپس PTT.

روشنایی، وضعیت شبکه، دمای آغازین، مدت، منبع صوت و تعداد تکرار ثابت باشند. درصد باتری به‌تنهایی اندازه‌گیری دقیق انرژی نیست؛ در صورت امکان از Android PowerStats/Battery Historian یا ابزار خارجی استفاده شود.

### معیار پذیرش

- VAD در تمام مدت Always-on فعال و stateful باشد.
- هیچ فریم silence لازم برای VAD/EOU بی‌دلیل حذف نشود.
- wake recall و command accuracy در corpus واقعی پذیرفته شوند.
- false dispatch هدف آزمون صفر داشته باشد.
- هجای اول و آخر فرمان قطع نشود.
- p95 latency و endpointing در سناریوهای واقعی پذیرفته باشد.
- CPU، RAM، باتری و thermal در آزمایش طولانی پایدار باشند.
- Speaker Verification روشن/خاموش بودنش رفتار مورد انتظار داشته باشد.
- هیچ fallback ASR رخ ندهد.
- Web/iOS هیچ artifact یا قابلیت Voice AI نداشته باشند.

---

## ۱۴. فازبندی اجرایی — Always-on اولویت اول

| فاز | هدف و خروجی | شرط اتمام |
|---|---|---|
| ۰ — تثبیت مجوز و artifact | ثبت شرایط مجوز تأییدشده؛ pin کردن TinyASR، Lombalo و Silero؛ ثبت checksumها | نسخه/مجوز/مدل/VAD قابل بازتولید باشند؛ این فاز مانع شروع فنی نیست |
| ۱ — جداسازی پلتفرم | حذف Voice AI از Web و iOS در UI، import، runtime و build | تست build/runtime نبود مدل، chunk، permission و درخواست را ثابت کند |
| ۲ — موتور Native و VAD دائم | ساخت Rust/NDK/JNI، load/unload و Session زنده؛ VAD همیشه فعال و silence-preserving | تست پیوسته صوت و سکوت، API، ABI و lifecycle پاس شود |
| ۳ — Always-on prototype | اتصال مستقیم AudioRecord به TinyASR؛ wake word، streaming، re-decode، EOU و dispatch امن | فرمان‌های واقعی و wake در screen-on/off درست کار کنند |
| ۴ — بهینه‌سازی Always-on | مقایسه Thread/Beam/low_cpu، chunk، gate، pre-roll و context biasing | گزارش دقت، p95، CPU، RAM، باتری و thermal برای دستگاه‌های هدف |
| ۵ — Model Manager | نصب/دریافت، manifest، checksum، staging، cache و memory pressure برای Lombalo و VAD | نصب امن، load معتبر و کارکرد offline |
| ۶ — Speaker Verification | حفظ و اتصال مدل فعلی به‌صورت اختیاری پس از EOU | حالت خاموش هیچ inference اضافه نداشته باشد؛ حالت روشن درست کار کند |
| ۷ — Push-to-Talk | استفاده مجدد از همان Models instance و همان runtime/normalizer/guards | PTT بدون موتور یا مدل ASR دوم کار کند |
| ۸ — حذف موتورهای قدیمی | حذف Vosk، Sherpa ASR، Sherpa VAD، system fallback و تنظیمات انتخاب موتور؛ حفظ Sherpa موردنیاز Speaker Verification | تنها TinyASR/Lombalo به‌عنوان ASR و یک VAD فعال در Android باقی بماند |
| ۹ — سخت‌سازی و انتشار | تست ABI، lifecycle، امنیت، offline، false dispatch، battery و مجوز | تمام معیارهای پذیرش پاس شوند |

هر فاز پس از تکمیل معیار پذیرش خودش یک مجموعه تغییر معنادار است. موفقیت PTT جایگزین قبولی فازهای Always-on نیست.

---

## ۱۵. تست‌های قراردادی لازم

1. voice-ai-android-only — در Web/iOS هیچ UI، listener، dynamic import یا plugin call تشخیص گفتار اجرا نشود.
2. voice-ai-no-model-assets-web-ios — خروجی Web/iOS فاقد TZF، VAD، WASM و native ASR binary باشد.
3. voice-ai-single-asr — Android فقط TinyASR/Lombalo را به‌عنوان ASR داشته باشد؛ هیچ Vosk/Sherpa/system fallback رخ ندهد.
4. voice-vad-always-on — در Always-on، VAD در سکوت و گفتار پیوسته فعال و stateful باشد.
5. voice-vad-no-silence-drop — هیچ مسیر gating، سکوت لازم VAD/EOU را از timeline حذف نکند.
6. voice-sherpa-speaker-only — Sherpa فقط از مسیر Speaker Verification فراخوانی شود و هیچ ASR/VAD آن در runtime وجود نداشته باشد.
7. voice-speaker-verification-optional — وقتی خاموش است inference و بارگذاری غیرضروری مدل انجام نشود؛ وقتی روشن است فقط روی utterance نهایی اجرا شود.
8. lombalo-model-integrity — SHA-256، اندازه، manifest، نسخه فرمت و زبان fa بررسی شوند.
9. tinyasr-native-lifecycle — load، Session، finish، cancel، unload و memory pressure بدون leak/crash باشند.
10. voice-partial-never-dispatches — partial هیچ‌وقت dispatcher را صدا نزند.
11. voice-one-microphone-owner — PTT و Always-on هم‌زمان دو AudioRecord نسازند.
12. voice-final-transcript-guard — نفی، سؤال، شرط، خاطره، مقصد مبهم و کاربر غیرمجاز dispatch نداشته باشند.
13. voice-model-offline — پس از نصب مدل، transcription بدون شبکه باشد.
14. voice-native-abi-matrix — همه ABIهای انتشار نصب و اجرا شوند.
15. always-on-soak-test — اجرای طولانی برای leak، thermal، drift، battery و حفظ Session.

تست‌های فعلی Vosk مانند always-on-vosk-contract باید با قرارداد جدید جایگزین شوند. تست‌های Speaker Verification حفظ و به قرارداد اختیاری بودن آن مجهز شوند. mock جای benchmark واقعی گوشی نیست.

---

## ۱۶. پاک‌سازی و محدوده تغییرات

### حذف از Android

- Vosk ASR runtime، مدل‌منیجر، Recognizer، Model، LibVosk، JNA و وابستگی‌های مخصوص Vosk، پس از audit وابستگی‌های مشترک؛
- Sherpa OfflineRecognizer، NeMo CTC/Transducer، Sherpa ASR Model Store و مسیر انتخاب موتور ASR؛
- Sherpa VAD عمومی و Silero gate جداگانه‌ای که برای ASR قدیمی استفاده می‌شد؛
- Android SpeechRecognizer به‌عنوان fallback؛
- هرگونه fallback خودکار به ASR سیستم یا سرویس ابری؛
- selectorهای Vosk/Sherpa و تنظیمات/راهنماهای مخصوص آن‌ها.

### حفظ در Android

- TinyASR Rust runtime و مدل Persian Lombalo؛
- VAD یکپارچه Silero در TinyASR، همیشه فعال در Always-on؛
- Speaker Verification فعلی، مدل speaker_embedding.onnx، پروفایل‌ها، UI، تنظیم اختیاری و حداقل Sherpa-ONNX runtime لازم برای آن؛
- نرمال‌سازی فارسی، intent matching، wake word، guardهای مکالمه و dispatcher؛
- یک AudioRecord owner و یک Foreground Service.

### فایل‌های مهم

- scripts/native/always-on-voice-service.mjs — تبدیل سرویس Vosk به TinyASR.
- scripts/native/kotlin-voice-engine.mjs — reuse بخش‌های DSP، normalization و telemetry.
- scripts/native/sherpa-asr-engine.mjs — حذف.
- scripts/native/silero-vad-gate.mjs — حذف از مسیر عمومی ASR/VAD.
- scripts/native/speaker-verification.mjs و lib/capacitor/speaker-verification.ts — حفظ.
- scripts/prepare-android.mjs — ثبت TinyASR JNI و حفظ plugin Speaker Verification.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts — حفظ اتصال transcript نهایی به matching/dispatcher.
- Web/iOS voice helpers — حذف از runtime و build، بدون حذف قابلیت‌های عادی داشبورد.
- docs/ANDROID-VOSK-SPEECH-MODELS.md و docs/VOICE-AI-GUIDE.md — بازنویسی به Lombalo و Android-only.

فایل‌های تولیدی Android باید از templateهای scripts/native/ ساخته شوند؛ خروجی generated دستی ویرایش نشود. وابستگی Sherpa-ONNX فقط پس از بررسی مصرف واقعی Speaker Verification باقی بماند؛ ماژول‌های ASR/VAD آن نباید وارد مسیر فعال شوند.

---

## ۱۷. ریسک‌ها و کنترل‌ها

| ریسک | کنترل |
|---|---|
| مصرف CPU/باتری در Always-on | benchmark طولانی و تنظیم Thread/Beam/low_cpu؛ نه حدس |
| VAD و پایان نوبت نادرست | فیدکردن silence، حفظ state و تست EOU |
| حذف هجای اول | pre-roll، onset و تست far-field |
| false wake یا false dispatch | corpus تلویزیون/مکالمه و guardهای فعلی |
| افت کیفیت با low_cpu | مقایسه با reference کیفیت و انتخاب براساس دقت/latency/energy |
| فشار RAM | load_file، reuse مدل و آزادسازی در memory pressure |
| ناسازگاری model/runtime | pin commit، header، TZF version و checksum |
| تداخل PTT/Always-on | یک AudioRecord owner و handoff صریح |
| حذف اشتباهی Speaker Verification | تست speaker-only و حفظ model manager آن |
| باقی‌ماندن ASR قدیمی | dependency audit، تست artifact و تست runtime |
| Web/iOS leakage | بررسی build، bundle و network requestها |

---

## ۱۸. منابع فنی

### Persian Lombalo

- Model card و benchmark: https://huggingface.co/lombalo/persian-lombalo
- README فارسی: https://huggingface.co/lombalo/persian-lombalo/blob/main/README.fa.md
- فایل en-fa.tzf: https://huggingface.co/lombalo/persian-lombalo/blob/main/en-fa.tzf
- فایل‌های مدل و VAD: https://huggingface.co/lombalo/persian-lombalo/tree/main

### TinyASR

- مخزن TinyASR: https://github.com/dkaraush/tinyasr
- C API: https://github.com/dkaraush/tinyasr/blob/main/include/tinyasr.h
- Rust loader و Models: https://github.com/dkaraush/tinyasr/blob/main/src/lib.rs
- Session و VAD: https://github.com/dkaraush/tinyasr/blob/main/src/session.rs
- VAD implementation: https://github.com/dkaraush/tinyasr/blob/main/src/vad.rs
- commit مرجع benchmark Lombalo: https://github.com/dkaraush/tinyasr/commit/074a32767c4e9a1088355399156372b38ee09354

### مراجع پروژه

- مرز ایمنی کنترل سخت‌افزار: ./AI-HARDWARE-ACTION-BOUNDARY.md
- ممیزی خط لوله Voice: ../VOICE_PIPELINE_AUDIT.md
- معماری پروژه: ../ARCHITECTURE.md
- مدل‌های Vosk قدیمی، فقط برای audit حذف: ./ANDROID-VOSK-SPEECH-MODELS.md

---

## جمع‌بندی تصمیم

**Persian Lombalo تنها موتور ASR و تنها مدل تشخیص متن فرمان در Android است. VAD در Always-on همیشه فعال است. Speaker Verification فعلی حفظ می‌شود و همچنان اختیاری است.** Web و iOS هیچ قابلیت، مدل، runtime یا fallback مربوط به Voice AI ندارند.

Vosk و Sherpa ASR/VAD از Android حذف می‌شوند؛ تنها استثنا، حداقل runtime موردنیاز Sherpa-ONNX برای Speaker Verification اختیاری فعلی است. اولویت پیاده‌سازی و benchmark، Always-on واقعی در سکوت و گفتار، صفحه خاموش، نویز و اجرای طولانی است؛ Push-to-Talk بعداً همان runtime را reuse می‌کند.
