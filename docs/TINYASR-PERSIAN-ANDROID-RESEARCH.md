# نقشهٔ اجرایی Voice AI اندروید: Persian Lombalo و TinyASR

**تاریخ بازبینی:** ۲۰۲۶-۱۲-۲۱  
**وضعیت:** دستورکار اجرایی مرحله‌بندی‌شده برای ChatGPT 6.3 Astera؛ این سند باید مبنای مستقیم پیاده‌سازی، آزمون و تحویل باشد.  
**اولویت فنی:** Wake Word کم‌مصرف و Always-on، سپس تشخیص فرمان با Persian Lombalo؛ Push-to-Talk از همان runtime استفاده می‌کند.


---

## ۰. دستور مستقیم اجرا برای ChatGPT 6.3 Astera

> **این بخش را به‌عنوان مأموریت اجرایی بخوان؛ فقط سند را خلاصه یا نقد نکن.** هدف این است که قابلیت Voice AI تعریف‌شده در ادامه را در همین repository به‌صورت واقعی، مرحله‌به‌مرحله، قابل‌آزمایش و ایمن پیاده‌سازی کنی. جزئیات فنی، تصمیم‌های پذیرفته‌شده، محدودیت‌ها و شواهد پژوهشی در بخش‌های بعدی همین سند آمده‌اند.

### ۰.۱ نقش، هدف و خروجی نهایی

تو مسئول فنی اجرای مهاجرت Voice AI در repository زیر هستی:

- Repository: `KavehAhangar051/Home-Control-Dashboard`
- شاخهٔ کاری مجاز: `main`
- محصول هدف: اپ Native Android مربوط به Home Control Dashboard
- هدف: ایجاد خط لولهٔ صوتی Android-only با یک مالک میکروفون، KWS فارسی، VAD stateful و TinyASR/Persian Lombalo؛ با اولویت Always-on و سپس PTT روی همان runtime.

خروجی مورد انتظار صرفاً یک طرح، گزارش یا چند فایل نمونه نیست. باید source code، generator/templateهای لازم، تست‌ها، مستندات و در حد دسترسی محیط، build و بررسی دستگاه را کامل کنی. از اولین milestone تعریف‌شده در بخش ۱۹ شروع کن و وابستگی فازها را رعایت کن.

### ۰.۲ قوانین غیرقابل‌مذاکره

1. **قبل از هر تغییر، repository را بشناس.** آخرین وضعیت `main`، فایل‌های تغییرکردهٔ کاربر، ساختار generatorها، قراردادهای معماری، تست‌ها و workflowها را بررسی کن. هیچ تغییر کاربر را reset، overwrite یا discard نکن.
2. **اسناد مرجع را به‌ترتیب بخوان:** `AGENTS.md`، `docs/AI-HARDWARE-ACTION-BOUNDARY.md`، `.ai-architect/architecture-contract.yaml`، `agents/skills/SKILLS-GUIDE.md`، `docs/AGENT-INSTRUCTIONS.md` و مهارت‌های مرتبط Clean Architecture، TDD و Performance Optimization. سپس فقط فایل‌های مرتبط با همان فاز را عمیق بررسی کن.
3. **مستندات و APIهای روز را راستی‌آزمایی کن.** برای Android، TinyASR، Rust/JNI، ONNX و مجوزها از مستندات رسمی و revisionهای دقیق upstream استفاده کن. به شاخهٔ شناور `latest` یا ادعای benchmark بدون منبع تکیه نکن. نسخه، commit، checksum و مجوز هر dependency/model را pin و ثبت کن.
4. **مستقیماً روی `main` کار کن.** branch جدید و Pull Request نساز. هر فاز را پس از عبور از معیار پذیرش خودش، در یک commit معنادار ثبت و به `main` push کن. اگر دسترسی یا حفاظت repository مانع این کار شد، آن را شفاف گزارش کن؛ برای دورزدن محدودیت branch یا PR نساز.
5. **فازها را نیمه‌کاره رها نکن.** صرفاً به‌خاطر رسیدن به یک milestone از کار نایست و برای تأیید مجدد فاز بعد سؤال نکن. به‌ترتیب ادامه بده تا کل برنامه تمام شود. فقط وقتی واقعاً به تصمیم، credential، دسترسی یا سخت‌افزاری نیاز است که نمی‌توان با شواهد موجود حل کرد، همان بخش وابسته را Blocked علامت بزن و بقیهٔ کارهای مستقل را ادامه بده.
6. **TDD را رعایت کن.** برای رفتار جدید ابتدا تستی بنویس که نبود رفتار را نشان دهد، سپس implementation را انجام بده و در پایان تست هدفمند و مجموعهٔ کامل مرتبط را اجرا کن. تست را برای سبزشدن بی‌دلیل تغییر، حذف یا skip نکن.
7. **قابلیت‌های فعلی داشبورد را حفظ کن.** کنترل دستی سخت‌افزار، قراردادهای MQTT/WebSocket/BLE، payloadها، database schema، auth، persistence و رفتارهای غیرصوتی را بدون ضرورت و سازگاری‌سنجی تغییر نده.
8. **هیچ dispatch واقعی سخت‌افزار انجام نده.** در همهٔ نمونه‌ها و تست‌های Voice از `FakeCommandSink` استفاده کن. تا زمانی که تمام writerهای Native و WebView به‌طور end-to-end تحت safety boundary و approval قرار نگرفته‌اند، ارسال فرمان واقعی ممنوع است.
9. **اندازه‌گیری را جایگزین حدس کن.** ادعای بهبود latency، WER، CPU، RAM یا باتری فقط با benchmark قابل‌تکرار و قبل/بعد روی دستگاه واقعی مجاز است.
10. **کد generator را اصلاح کن، نه فقط خروجی تولیدشده را.** هر تغییری که Android را تولید می‌کند باید در template/script مبدأ ثبت شود تا `android:prepare` و `android:sync` آن را از بین نبرند.
11. **گزارش وضعیت دقیق باشد.** میان تست خودکار، build موفق، بررسی دستی دستگاه و بررسی‌ای که به‌دلیل نبود دستگاه انجام نشده تفاوت روشن بگذار. هیچ نتیجه‌ای را حدس نزن یا موفق اعلام نکن.

### ۰.۳ محدودهٔ محصول که باید دقیقاً رعایت شود

- ASR تنها **TinyASR + Persian Lombalo** است؛ هیچ Vosk، Sherpa ASR، Android SpeechRecognizer، Web Speech، Apple Speech یا cloud fallback باقی نمی‌ماند.
- Voice AI فقط در **Native Android** وجود دارد. Web و iOS باید از نظر UI، permission، runtime، plugin، model، WASM، asset، dynamic import و fallback کاملاً عاری از Voice AI باشند.
- اولویت با **Always-on** است. PTT بعداً باید از همان AudioFrameSource، runtime، model، normalization و guardها استفاده کند؛ نه یک موتور یا AudioRecord جدا.
- **Wake Word در تنظیمات به‌صورت پیش‌فرض ON** است و کاربر می‌تواند آن را خاموش کند. شروع ضبط فقط بعد از permission معتبر و اقدام صریح کاربر مجاز است.
- VAD در تمام مدت Always-on، حتی سکوت، فعال و stateful است. در standby از standalone Silero VAD در Rust استفاده می‌شود؛ پس از wake، VAD داخلی Session TinyASR جای آن را می‌گیرد. دو VAD هرگز هم‌زمان روی یک stream inference نمی‌کنند.
- Speaker Verification در این نسخه پیاده‌سازی نمی‌شود؛ تنها placeholder غیرفعال «به‌زودی» در UI Android مجاز است. هیچ مدل، پروفایل، permission یا inference برای آن نساز.
- fast-dpdfnet/DPDFNet فقط یک آزمایش اختیاری Noise Suppression است؛ پیش‌فرض خاموش می‌ماند، مگر اینکه benchmark واقعی روی دستگاه هدف هم کیفیت فرمان و هم هزینهٔ اجرایی را توجیه کند.
- wake phrase به‌صورت حدسی در کد hard-code نشود. تا زمانی که عبارت نهایی مشخص نشده، قرارداد KWS قابل‌تعویض بماند و فازهای مستقل قبلی متوقف نشوند.
- نبود یا خرابی مدل Silero باید fail-closed باشد؛ mathematical VAD، Sherpa VAD یا fallback پنهانی ممنوع است.

### ۰.۴ ترتیب دقیق اجرای فازها

هر ردیف یک بستهٔ کاری مستقل با ورودی، خروجی، آزمون و معیار پذیرش است. جزئیات فنی هر فاز در زیربخش‌های ۱۹.۱ تا ۱۹.۱۰ آمده است؛ این جدول ترتیب اجرا را تعیین می‌کند.

| ترتیب | فاز | کارهایی که باید انجام دهی | شرط عبور |
|---:|---|---|---|
| ۰ | Audit و baseline | مطالعهٔ اسناد مرجع؛ بررسی همهٔ microphone ownerها، سرویس‌ها، permissionها، generatorها، AudioRecordها، PTT و writerهای IoT؛ ثبت وضعیت فعلی تست و build | نقشهٔ وابستگی‌ها و writerها، baseline قابل‌تکرار و فهرست ریسک‌ها ثبت شده باشد |
| ۱ | Android Native Audio Foundation | یک AudioRecord owner؛ AudioFrameSource مشترک برای live و replay؛ PCM استاندارد، تبدیل نمونه، timestamp monotonic، frame counter و pre-roll ring buffer؛ بدون KWS/VAD/ASR/denoiser/dispatcher | live و replay از یک قرارداد عبور کنند؛ ترتیب frame و stop/start/permission handling تست شود؛ فقط یک AudioRecord وجود داشته باشد |
| ۲ | Persian KWS | ارزیابی/آماده‌سازی KWS فارسی روی PCM مشترک؛ عدم ساخت capture دوم؛ اندازه‌گیری Wake Recall، False Wake/hour، latency، CPU و PSS | KWS روی corpus و دستگاه هدف معیارهای توافق‌شده را پاس کند؛ تنظیم Wake Word پیش‌فرض ON باشد |
| ۳ | Standby VAD و handoff | wrapper باریک Rust/JNI برای standalone Silero؛ مدیریت state و chunk؛ handoff بدون gap به VAD داخلی TinyASR و انتقال pre-roll | پیوستگی timeline، عدم frame تکراری، عدم inference هم‌زمان دو VAD و fail-closed بودن تست شود |
| ۴ | TinyASR/Persian Lombalo | pin کردن runtime/model؛ cross-compile ABIهای لازم؛ JNI/C API؛ مدیریت Models و Session؛ حفظ streaming، re-decode، commit و EOU | corpus ثابت offline پردازش شود؛ WER/CER، EOU، timestamp، memory و نبود dispatch از partial ثابت شود |
| ۵ | Orchestrator و Fake Dispatch | state machine کامل Always-on؛ wake-only، wake+command، مکث، EOU، normalization، intent/target validation؛ فقط FakeCommandSink | سناریوهای مثبت و منفی pass شوند و هیچ writer واقعی صدا زده نشود |
| ۶ | DPDFNet اختیاری | فقط پس از baseline خام؛ port یا معادل‌سازی Native/ONNX؛ مقایسهٔ raw، FP32 و INT8 | فقط در صورت بهبود قابل‌اندازه‌گیری و نبود regression پذیرفته شود؛ در غیر این صورت خاموش بماند یا حذف شود |
| ۷ | Push-to-Talk | trigger متفاوت روی همان audio pipeline، Models، Session و guardها | PTT بدون AudioRecord یا runtime موازی و با همان تست کیفیت کار کند |
| ۸ | حذف legacy و جداسازی پلتفرم | پس از cutover و audit همهٔ مصرف‌کننده‌ها، حذف Vosk/JNA و Sherpa مسیر Voice؛ پاک‌سازی Web/iOS از Voice AI | جست‌وجوی repository، dependency tree، build artifact و تست platform-isolation نبود مسیر قدیمی را ثابت کنند |
| ۹ | Safety gate سخت‌افزار | ممیزی و اتصال تمام Native/WebView writers به authorization/approval/cooldown/payload bounds و بررسی ACL/interlock | این gate مستقل باید با تست end-to-end اثبات شود؛ تا آن زمان live dispatch همچنان ممنوع است |
| ۱۰ | Release readiness | اجرای کامل checks، تولید Android، بررسی دستگاه‌ها، مستندات، مجوزها، checksumها و گزارش نهایی | همهٔ معیارهای release پاس شده باشند؛ موارد غیرقابل‌آزمایش صریحاً Blocked بمانند |

**وابستگی مهم:** فازهای ۲ تا ۵ به Audio Foundation پایدار وابسته‌اند؛ DPDFNet به baseline خام TinyASR وابسته است؛ PTT به runtime تثبیت‌شده وابسته است؛ حذف dependencyهای قدیمی فقط پس از اثبات cutover انجام می‌شود. Safety gate شرط مستقل برای هرگونه release دارای live hardware dispatch است.

### ۰.۵ پروتکل اجرای هر فاز

برای هر فاز، دقیقاً این چرخه را اجرا کن:

1. **Inspect:** وضعیت واقعی `main` و فایل‌های مرتبط را دوباره بخوان؛ فرض‌های سند را با source code تطبیق بده.
2. **Design:** مرز ماژول‌ها، data flow، lifecycle، خطاها و ریسک‌های backward compatibility را مشخص کن. قرارداد ساده و قابل‌آزمایش بساز.
3. **Test first:** تست‌های unit/contract/integration لازم را اضافه کن و در صورت امکان ابتدا شکست آن‌ها را مشاهده کن.
4. **Implement:** همهٔ تغییرات لازم را در source و generator/templateهای واقعی انجام بده؛ تغییرات مرتبط را به‌صورت یک مجموعهٔ منسجم پیش ببر.
5. **Verify:** تست هدفمند، typecheck، lint/format مرتبط، تست کامل و build مناسب را اجرا کن. برای Android، `android:prepare`، `android:sync` و Gradle build را طبق scriptهای repository اجرا کن.
6. **Device validation:** روی Redmi Note 11 / Android 13 و حداقل یک دستگاه Android 14+، موارد وابسته به microphone FGS، screen-off، notification، interruption، latency، CPU و memory را بررسی کن. در نبود دستگاه، این بخش را صریحاً انجام‌نشده ثبت کن.
7. **Review:** diff را برای امنیت، permission، dependency ناخواسته، تغییر protocol، asset غیرضروری، resource leak و نشت Voice AI به Web/iOS بازبینی کن.
8. **Gate:** فقط با پاس‌شدن معیار پذیرش همان فاز به مرحلهٔ وابستهٔ بعدی برو. در صورت شکست، ریشه را پیدا و اصلاح کن؛ شکست را پنهان یا با حذف تست رفع نکن.
9. **Commit & push:** پس از تکمیل فاز، یک commit معنادار روی `main` بساز و push کن. commit ریز برای تغییر بی‌اهمیت نساز و چند تغییر مرتبط را در یک بستهٔ قابل‌فهم گروه‌بندی کن.
10. **Continue:** پس از ثبت نتیجهٔ داخلی فاز، اجرای فاز بعد را ادامه بده؛ برای ادامهٔ برنامه تأیید تکراری از کاربر نگیر.

### ۰.۶ تعریف پایان کار و قالب گزارش نهایی

کار فقط زمانی تمام است که:

- تمام فازهای قابل‌اجرا تا Release Readiness تکمیل شده باشند؛
- تست‌ها و buildهای مربوط اجرا شده و نتیجهٔ واقعی آن‌ها ثبت شده باشد؛
- هیچ Vosk/Sherpa/سیستم‌عامل/cloud fallback مربوط به Voice AI باقی نمانده باشد؛
- Web و iOS از هرگونه Voice AI پاک و با تست اثبات شده باشند؛
- Android فقط یک microphone owner و یک pipeline صوتی داشته باشد؛
- KWS پیش‌فرض روشن باشد و محدودیت‌های lifecycle و permission رعایت شوند؛
- partial transcript و wake-only هرگز فرمان صادر نکنند؛
- مسیر dispatch واقعی تا عبور کامل از safety gate غیرفعال باشد؛
- commitهای فازهای تکمیل‌شده روی `main` موجود و push شده باشند؛
- مستندات، checksum، revision، license و attribution لازم نگهداری شده باشند.

در پایان فقط این موارد را روشن و قابل‌راستی‌آزمایی گزارش کن: فازهای تکمیل‌شده، تغییرات مهم، commitهای `main`، نتیجهٔ هر test/build، نتایج واقعی device benchmark، موارد Blocked و علت دقیق آن‌ها. عبارت «کامل شد» را برای موردی که فقط کدنویسی شده ولی build/device verification نشده به‌کار نبر.

### ۰.۷ نقطهٔ شروع

**همین حالا از فاز صفر بخش ۱۹.۱ شروع کن.** ابتدا وضعیت واقعی repository و baseline را بررسی کن؛ سپس بدون اضافه‌کردن KWS، VAD، ASR یا denoiser به اولین milestone یعنی **Android Native Audio Foundation** در بخش ۱۹.۲ برو. تا وقتی این milestone به معیار پذیرش نرسیده، سراغ پیاده‌سازی موتورهای بعدی نرو. در تمام مسیر، قوانین این بخش و محدودیت‌های سخت‌افزاری سند را رعایت کن.

---

> **تصمیم موتور:** تنها موتور ASR محصول Persian Lombalo با runtime کتابخانه TinyASR است و فقط در اپ Native Android اجرا می‌شود. Web و iOS هیچ مدل، runtime، WASM، سرویس تشخیص گفتار، UI فرمان صوتی یا fallback تشخیص گفتار ندارند. Vosk و تمام مسیرهای Sherpa-ONNX مربوط به ASR/VAD/Speaker Verification از خط لولهٔ Voice AI خارج می‌شوند.

> **Wake Word پیش‌فرض روشن:** یک Keyword Spotting سبک و مستقل، به‌صورت پیش‌فرض همیشه فعال است. کاربر می‌تواند آن را در تنظیمات Voice خاموش کند. در حالت روشن، KWS و VAD در حالت انتظار فعال می‌مانند و Session کامل TinyASR فقط پس از تشخیص Wake Word فعال می‌شود؛ در حالت خاموش، TinyASR با VAD یکپارچهٔ خودش به‌صورت پیوسته گوش می‌دهد.

> **VAD همیشه فعال:** در زمان فعال بودن Always-on، VAD باید در تمام زمان‌ها از جمله سکوت فعال و stateful بماند. در حالت انتظار از API مستقل Silero VAD در Rust TinyASR استفاده می‌شود؛ پس از Wake Word، VAD داخلی Session زنده TinyASR مسئولیت را می‌گیرد. دو VAD نباید هم‌زمان روی یک جریان inference انجام دهند.

> **Noise Suppression آزمایشی:** fast-dpdfnet/DPDFNet یک گزینهٔ جدی برای ارزیابی است، نه dependency قطعی. نسخهٔ Python آن مستقیماً داخل Android قابل استفاده نیست؛ برای استفادهٔ Native باید اجرای ONNX و زنجیرهٔ DSP/state آن port یا معادل‌سازی شود. تا زمانی که روی گوشی واقعی، WER، دقت فرمان، latency، CPU و باتری بهتر نشود، پیش‌فرض خاموش می‌ماند.

> **Speaker Verification فعلاً خارج از محدوده است:** هیچ موتور، مدل، پروفایل، permission یا پردازش Speaker Verification در نسخهٔ فعلی پیاده‌سازی نمی‌شود. تنها یک گزینه/کارت غیرفعال در UI اندروید با متن «به‌زودی» نمایش داده می‌شود.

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
| inference | CPU و SIMD؛ بدون فرض نیاز یا برتری GPU |
| Wake Word | KWS مستقل و سبک؛ پیش‌فرض روشن، قابل خاموش‌کردن توسط کاربر |
| VAD در Always-on | Silero VAD؛ در standby از API مستقل Rust و هنگام تشخیص از VAD داخلی TinyASR؛ در هر لحظه فقط یک VAD inference فعال |
| مسیر اصلی | Wake Word + Always-on در اولویت؛ PTT روی همان runtime |
| Thread، Beam و low_cpu | با benchmark واقعی Always-on تنظیم می‌شوند؛ مقدار ثابت و حدسی نداریم |
| Noise Suppression | fast-dpdfnet/DPDFNet گزینهٔ آزمایشی؛ پیش‌فرض خاموش تا قبولی benchmark |
| Speaker Verification | فعلاً فقط placeholder غیرفعال «به‌زودی» در UI اندروید |
| Web و iOS | بدون Voice AI، مدل، runtime، WASM، UI، permission و fallback |
| Vosk | حذف کامل از ASR و سرویس‌های Android |
| Sherpa-ONNX | حذف از خط لولهٔ Voice AI؛ حذف dependency سراسری پس از audit مصرف‌کننده‌های غیرمرتبط |

هدف این مهاجرت صرفاً تعویض فایل مدل نیست. مسیر صوت باید به یک خط لولهٔ Native با یک مالک میکروفون، یک KWS، یک سیاست VAD، یک موتور ASR و lifecycle روشن تبدیل شود. هیچ fallback پنهانی به موتور دیگر مجاز نیست.

## ۲. قرارداد پلتفرم‌ها

### Android

تمام قابلیت‌های Voice AI فقط در اپ Native Android ارائه می‌شوند:

- Always-on با صفحه روشن و خاموش، مطابق محدودیت‌های Android؛
- Wake Word پیش‌فرض روشن، با امکان خاموش‌کردن در تنظیمات؛
- Keyword Spotting سبک و مستقل از ASR؛ مدل Wake Word فارسی باید ارزیابی یا آموزش داده شود؛
- VAD پیوسته و stateful در حالت انتظار و حالت تشخیص؛
- تشخیص زنده، streaming و full-context re-decode با Persian Lombalo؛
- wake word و فرمان در یک جمله یا با مکث بین آن‌ها؛
- فرمان‌های فارسی رسمی و محاوره‌ای؛
- context biasing محدود برای نام اتاق‌ها، گروه‌ها و segmentهای مجاز؛
- punctuation، واژه‌های نهایی و timestampهای مدل، در صورت ارائه مدل/runtime؛
- تشخیص پایان نوبت با end-of-turn head؛
- guard مکالمه، بررسی دسترسی کاربر و dispatcher فعلی؛
- Noise Suppression اختیاری فقط پس از قبولی آزمایش کیفیت/مصرف؛
- کارت Speaker Verification با متن «به‌زودی» و بدون قابلیت عملیاتی.

AudioRecord، تبدیل PCM، ring buffer، KWS، VAD، inference و lifecycle مدل در Native قرار می‌گیرند. WebView فقط وضعیت، transcript نهایی، خطا و telemetry کم‌حجم را می‌گیرد.

#### محدودیت واقعی Android و سیاست شروع Always-on

پیش‌فرض روشن بودن Wake Word به معنی شروع مخفیانهٔ ضبط میکروفون پس از نصب یا روشن‌شدن گوشی نیست. وقتی کاربر قابلیت Always-on را از UI فعال می‌کند، KWS باید به‌صورت پیش‌فرض روشن باشد؛ فعال‌سازی میکروفون فقط پس از اعطای مجوز RECORD_AUDIO و اقدام صریح کاربر انجام می‌شود.

- برای اپ‌های هدف‌گیرندهٔ Android 12 / API 31 به بعد، شروع Foreground Service از پس‌زمینه محدود است.
- در Android 14 / API 34 به بعد، سرویس میکروفون باید نوع foreground service برابر microphone، مجوز FOREGROUND_SERVICE_MICROPHONE و مجوز runtime مربوط به RECORD_AUDIO را داشته باشد. آغاز سرویس باید در زمان مجاز بودن دسترسی while-in-use انجام شود؛ در حالت عادی، یعنی Activity قابل‌مشاهده و اقدام کاربر.
- سرویس microphone را نمی‌توان از BOOT_COMPLETED receiver به‌صورت عمومی شروع کرد؛ این ممنوعیت برای اپ‌های هدف‌گیرندهٔ API 34 به بعد اعمال می‌شود. پس از reboot، وضعیت ترجیح کاربر می‌تواند ذخیره شود، اما سرویس ضبط باید تا بازشدن اپ و شروع مجدد مجاز توسط کاربر متوقف بماند.
- Foreground Service برای ادامهٔ ضبط مجاز در پس‌زمینه، از جمله هنگام خاموش‌شدن صفحه، طراحی شده است؛ اما توقف سیستم، قطع مجوز، خاموش‌شدن سراسری میکروفون، تماس، force-stop و سیاست‌های باتری سازنده می‌توانند جریان را متوقف کنند. محصول باید وضعیت paused/interrupted و راه بازیابی را نشان دهد و «شنود ۱۰۰٪ تضمین‌شده» وعده ندهد.
- مسیر DSP hotword در Android از APIهای VoiceInteractionService / AlwaysOnHotwordDetector و enrollment مدل صوتی استفاده می‌کند و روی همهٔ دستگاه‌ها یا phraseها در دسترس نیست. روش software hotword مستندشده در AOSP به AudioSource.HOTWORD و CAPTURE_AUDIO_HOTWORD نیاز دارد که برای اپ‌های bundled/system است. بنابراین مبنای نسخهٔ عادی Home Control باید KWS نرم‌افزاری روی AudioRecord مشترک باشد؛ DSP فقط یک امکان پژوهشی جداگانه است.
- مجوز REQUEST_IGNORE_BATTERY_OPTIMIZATIONS یا وجود WAKE_LOCK به‌تنهایی محدودیت‌های FGS، privacy یا سیاست سازنده را دور نمی‌زند. نیاز واقعی هرکدام باید جدا بررسی شود و درخواست غیرفعال‌کردن بهینه‌سازی باتری نباید بی‌دلیل یا اجباری باشد.

**قرارداد UX:** وقتی کاربر Always-on را فعال کرد، Wake Word به‌صورت پیش‌فرض ON باشد؛ اما نصب تازه، reboot یا از دست‌رفتن permission نباید باعث شروع پنهانی AudioRecord شود.

### Web

Web/PWA فاقد Voice AI است:

- دکمه، پنل، تنظیمات و onboarding فرمان صوتی نمایش داده نمی‌شود.
- SpeechRecognition و webkitSpeechRecognition استفاده نمی‌شوند.
- getUserMedia و AudioWorklet برای Voice AI اجرا نمی‌شوند.
- مدل TZF، VAD، KWS، DPDFNet، WASM یا chunk تشخیص گفتار دانلود، cache، import یا load نمی‌شود.
- هیچ fallback مرورگر یا سرویس ابری برای تبدیل صدا به متن وجود ندارد.

قابلیت‌های عادی داشبورد و کنترل دستی IoT بدون تغییر می‌مانند.

### iOS

iOS نیز فاقد Voice AI است:

- پلاگین IOSSpeechRecognition و Apple Speech Framework استفاده نمی‌شوند.
- SFSpeechRecognizer و هر fallback تشخیص گفتار سیستم اجرا نمی‌شود.
- مدل ASR، KWS، VAD، denoiser، runtime، WASM یا permission مخصوص Voice AI در iOS وجود ندارد.
- wrapper/helper تشخیص گفتار iOS از مسیر runtime حذف می‌شود.

### اثبات جداسازی

مخفی‌کردن UI کافی نیست. تست build و runtime باید ثابت کند Web/iOS هیچ dynamic import، plugin call، chunk، WASM، مدل، native ASR library یا درخواست شبکه مربوط به Voice AI ندارند. build مخصوص Android فقط bridge و دارایی‌های لازم Android را بسته‌بندی می‌کند.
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

## ۴. VAD: همیشه فعال، هماهنگ با Wake Word

VAD و Wake Word دو وظیفهٔ متفاوت دارند: VAD احتمال گفتار را از سکوت تخمین می‌زند؛ KWS عبارت بیدارباش مشخص را تشخیص می‌دهد. هیچ‌یک جایگزین دیگری یا جایگزین ASR نیست.

فایل Silero VAD جدا از وزن‌های ASR Persian Lombalo است و TinyASR آن را به‌عنوان بخشی از runtime مصرف می‌کند؛ اصطلاح دقیق «VAD یکپارچهٔ TinyASR» است، نه «VAD داخل وزن‌های Lombalo».

### انتخاب پیش‌فرض و API

در commit مرجع Rust که برای prototype pin شده، ماژول‌های عمومی Vad و VadState وجود دارند:
- Vad::from_onnx و Vad::chunk برای ساخت و پردازش مستقل VAD؛
- VadState برای حفظ context هر جریان؛
- هر chunk برابر ۵۱۲ نمونه در ۱۶ kHz، یعنی ۳۲ ms.

این API در سطح Rust در دسترس است، ولی C API فعلی تابع مستقل VAD را expose نمی‌کند. Native bridge باید wrapper باریک Rust برای standalone VAD فراهم کند. سازگاری wrapper با commit TinyASR و نسخهٔ Silero باید در build/integration test ثابت شود.

### Wake Word روشن (پیش‌فرض)

1. یک AudioRecord Native مالک میکروفون است و PCM پیوسته را به ring buffer می‌فرستد.
2. KWS سبک و standalone Silero VAD در standby از همان PCM تغذیه می‌شوند؛ state مربوط به VAD بین سکوت و گفتار حفظ می‌شود.
3. Session تشخیص کامل TinyASR در standby inference انجام نمی‌دهد؛ مدل‌ها می‌توانند برای شروع سریع‌تر در حافظه resident بمانند.
4. پس از wake، standalone VAD متوقف و VAD داخلی Session زنده TinyASR فعال می‌شود.
5. در هیچ لحظه‌ای دو VAD روی یک جریان هم‌زمان inference نمی‌کنند.
6. pre-roll باید wake phrase و هجای اول فرمان را حفظ کند؛ transition نباید AudioRecord دوم بسازد یا timeline را قطع کند.

TinyASR Models خودش VAD داخلی دارد؛ بنابراین standalone VAD و VAD داخلی الزاماً یک شیء وزن مشترک ندارند. دو گزینه در prototype اندازه‌گیری می‌شوند: adapter برای اشتراک امن وزن‌ها، یا دو instance با اجرای انحصاری و اندازه‌گیری RAM. نباید بدون سنجش فرض کرد حافظهٔ تکراری وجود ندارد.

### Wake Word خاموش

- KWS متوقف و منابعش آزاد می‌شود.
- Session زنده TinyASR و VAD داخلی آن به‌صورت پیوسته فعال می‌مانند.
- transcript نهایی همچنان باید از EOU و guardهای فرمان عبور کند.
- UI به کاربر اطلاع می‌دهد این حالت ممکن است CPU و باتری بیشتری مصرف کند.

### قرارداد سکوت و VAD خارجی

- هیچ frame لازم برای VAD یا Session نباید قبل از پردازش حذف شود.
- pre-roll و silence باید ترتیب و timestamp واقعی خود را حفظ کنند.
- بهینه‌سازی read batch یا اولویت thread مجاز است؛ حذف سکوت از timeline فقط با اثبات حفظ state و endpointing.
- Sherpa VAD یا VAD موازی دیگری وارد محصول نمی‌شود. اگر KWS دارای VAD اختیاری است، تا وقتی Silero فعال است خاموش می‌ماند.
- VAD در تمام دورهٔ فعال بودن Always-on فعال می‌ماند؛ در standby از standalone VAD و در command capture از VAD داخلی TinyASR به‌صورت انحصاری.


## ۵. Speaker Verification — فعلاً فقط «به‌زودی»

Speaker Verification در نسخهٔ فعلی بخشی از runtime یا معماری اجرایی نیست.

| جزء | تصمیم فعلی |
|---|---|
| کارت/گزینه در UI اندروید | نمایش متن «به‌زودی» |
| کنترل فعال/غیرفعال | وجود ندارد؛ آیتم غیرفعال و غیرقابل تعامل است |
| مدل speaker_embedding.onnx | دانلود یا بسته‌بندی نمی‌شود |
| پروفایل‌های گوینده | ایجاد یا نگهداری نمی‌شوند |
| SpeakerEmbeddingExtractor / Manager | اجرا نمی‌شوند |
| Sherpa-ONNX برای Speaker Verification | dependency این قابلیت حذف می‌شود |
| permission یا AudioRecord مستقل | وجود ندارد |
| اجرای inference | هیچ‌گاه در نسخهٔ فعلی انجام نمی‌شود |

متن «به‌زودی» صرفاً اطلاع‌رسانی UI است و نباید مدل، پردازش پس‌زمینه یا تنظیم عملیاتی پنهانی داشته باشد. در آینده می‌توان این قابلیت را به‌عنوان پروژه‌ای جداگانه طراحی کرد؛ این تصمیم نباید مانع مهاجرت فعلی ASR شود.


## ۶. وضعیت فعلی سورس و مسیرهای مهاجرت

| مسیر فعلی | وضعیت فعلی | مقصد |
|---|---|---|
| Web / PTT | Web Speech API | حذف کامل Voice AI |
| Android / PTT | مسیرهای engine/model انتخابی فعلی | Persian Lombalo + TinyASR |
| Android / Always-on | Foreground Service مبتنی بر Vosk | AudioRecord + KWS + VAD + TinyASR |
| iOS / PTT | wrapper/helper برای Apple Speech | حذف کامل Voice AI |
| Sherpa ASR | موتور و Model Store تشخیص گفتار | حذف |
| Sherpa VAD | VAD جداگانه مبتنی بر Sherpa | حذف |
| Speaker Verification | مدل و integration فعلی | خارج از scope؛ UI placeholder فقط |
| Intent Matching و dispatcher | منطق فارسی، مجوز و transport فعلی | حفظ |

### فایل‌های فعلی مهم

- features/iot/hooks/useVoiceCommand.ts — انتخاب runtime بر اساس پلتفرم؛ باید به Android-only تبدیل شود.
- features/iot/hooks/androidVoiceRecognitionHelpers.ts — مسیر دستی فعلی Android؛ با bridge جدید Lombalo جایگزین شود.
- features/iot/hooks/iosVoiceRecognitionHelpers.ts و lib/capacitor/ios-speech-recognition.ts — نباید load شوند.
- features/iot/hooks/voiceRecognitionHelpers.ts — wrapper Web Speech؛ برای Voice AI حذف شود.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts — bridge اندروید به تطبیق و dispatcher؛ حفظ شود.
- scripts/native/always-on-voice-service.mjs — template سرویس Vosk؛ به سرویس مشترک KWS/VAD/TinyASR تبدیل شود.
- scripts/native/kotlin-voice-engine.mjs — DSP، normalization و telemetry؛ بخش‌های مستقل قابل reuse هستند.
- scripts/native/sherpa-asr-engine.mjs — موتور Sherpa ASR و Model Store آن؛ حذف شود.
- scripts/native/silero-vad-gate.mjs — VAD جداگانه مبتنی بر Sherpa؛ حذف شود.
- scripts/native/speaker-verification.mjs و lib/capacitor/speaker-verification.ts — از runtime و plugin فعال خارج و پس از audit حذف/آرشیو شوند؛ در UI فقط placeholder بماند.
- scripts/prepare-android.mjs — تولید و ثبت TinyASR JNI، KWS و در صورت تصویب denoiser؛ هیچ plugin مربوط به Speaker Verification ثبت نشود.
- scripts/prepare-ios.mjs و docs/IOS-VOICE-RECOGNITION.md — با تصمیم Android-only هم‌راستا شوند.
- docs/ANDROID-VOSK-SPEECH-MODELS.md و docs/VOICE-AI-GUIDE.md — پس از cutover بازنویسی یا منسوخ شوند.
- docs/AI-HARDWARE-ACTION-BOUNDARY.md — بدون کاهش یا bypass حفظ شود.

در main فعلی ادغام TinyASR/Persian Lombalo وجود ندارد؛ این سند طرح است، نه ادعای پیاده‌سازی. پیش از حذف dependency سراسری Sherpa، تمام importها و مصرف‌کننده‌های repository audit شوند؛ اگر تنها مصرف آن Voice AI است، package و artifact آن نیز حذف شود.


## ۷. معماری هدف Android-only

~~~mermaid
flowchart TD
    A[Android Capacitor App] --> B[One Native Voice Plugin]
    B --> C[Single AudioRecord Owner]
    C --> D[PCM 16 kHz Mono]
    D --> E[Pre-roll Ring Buffer]
    E --> F{Wake Word enabled?}
    F -->|Yes - default| G[Lightweight KWS + Standalone Silero VAD]
    G -->|Wake detected| H[Optional DPDFNet Enhancement]
    F -->|No| H
    H --> I[TinyASR Models + Live Session]
    I --> J[Persian Lombalo Streaming ASR]
    I --> K[Integrated Silero VAD + End-of-turn]
    J --> L[Partial / Commit / Full-context Re-decode]
    K --> M[Speech / Silence / EOU]
    L --> N[Final Utterance]
    M --> N
    N --> O[Persian Normalization + Context Matching]
    O --> P[Intent / Negation / Conversation Guards]
    P --> Q[Authorization + Hardware Safety Boundary]
    Q --> R[Existing Command Dispatcher]
    R --> S[MQTT / WebSocket / BLE]
    T[Speaker Verification UI] --> U[Coming Soon - No Runtime]
    V[Web] --> W[No Voice AI / No Model]
    X[iOS] --> Y[No Voice AI / No Model]
~~~

### مرزبندی مسئولیت‌ها

1. Android Native تنها مالک AudioRecord، PCM، ring buffer و lifecycle صوت است.
2. KWS فقط wake phrase را تشخیص می‌دهد؛ متن فرمان تولید یا dispatch نمی‌کند.
3. standalone Silero VAD در حالت انتظار و VAD داخلی TinyASR در حالت ASR دو مرحلهٔ انحصاری هستند.
4. Persian Lombalo/TinyASR فقط متن و رویدادهای تشخیص را تولید می‌کند؛ هیچ فرمان IoT اجرا نمی‌کند.
5. DPDFNet در صورت تصویب فقط audio را بهبود می‌دهد و حق تصمیم‌گیری دربارهٔ wake، intent یا مجوز ندارد.
6. normalizer و intent matcher فعلی مقصد و معنی فرمان را تعیین می‌کنند.
7. authorization و guardهای سخت‌افزاری پیش از dispatcher اجرا می‌شوند.
8. Speaker Verification در نسخهٔ فعلی فقط placeholder UI است و runtime ندارد.
9. Web و iOS هیچ اتصال runtime به این زنجیره ندارند.


## ۸. Native Runtime و lifecycle

یک ساختار مستقل با adapterهای قابل تعویض در scripts/native/ ساخته شود:

- Rust C API برای TinyASR روی ABIهای Android cross-compile و از طریق NDK/CMake به JNI وصل شود.
- یک Native AudioRecord مالک میکروفون باشد؛ هیچ کتابخانهٔ KWS یا denoiser نباید capture دوم باز کند.
- Kotlin/Java lifecycle، permission، Foreground Service و event bridge را مدیریت کند.
- KWS از طریق تابع feed/process، PCM را از AudioRecord مشترک دریافت کند؛ APIهای KWS که خودشان AudioRecord باز می‌کنند مستقیم به محصول متصل نشوند.
- standalone Silero VAD با Rust wrapper باریک و VadState مستقل پیاده‌سازی شود.
- یک TinyASR Models instance و Session lifecycle کنترل‌شده استفاده شود؛ Session برای هر frame یا partial دوباره ساخته نشود.
- در حالت Wake Word فعال، Session تشخیص در standby inference نکند و فقط پس از trigger فعال شود.
- هنگام trigger، pre-roll به ترتیب زمانی به DPDFNet اختیاری و سپس Session داده شود تا ابتدای wake/فرمان از دست نرود.
- هنگام transition، standalone VAD متوقف و VAD داخلی Session فعال شود؛ VADهای هم‌زمان اجرا نشوند.
- اگر Noise Suppression فعال شد، state آن در طول یک utterance پیوسته باشد؛ reset کردن مدل برای هر chunk ممنوع است.
- PCM و eventهای پرتعداد در Native پردازش شوند؛ فقط eventهای ضروری از JNI/Capacitor عبور کنند.
- PTT هنگام شروع، سرویس Always-on را با handoff امن pause کند و پس از پایان برگرداند؛ هیچ‌وقت دو AudioRecord موازی نسازد.
- load failure، مدل ناسازگار یا checksum اشتباه به fallback موتور دیگر منجر نشود؛ Voice AI خطای روشن بدهد و هیچ فرمانی اجرا نکند.

### صوت و Session

قرارداد ورودی: 16 kHz، Mono، Float32، بازه [-1,1]. اگر AudioRecord خروجی PCM16 دارد، تبدیل در Native با بافر قابل reuse انجام شود. اگر نرخ ورودی دستگاه متفاوت است، resampling واقعی لازم است؛ تغییر metadata کافی نیست.

TinyASR در Session زنده streaming، partial، commit، full-context re-decode و end-of-turn event تولید می‌کند. partial فقط برای نمایش وضعیت است. **هیچ partial یا متن ناقص نباید فرمان اجرا کند.** Dispatch فقط پس از پایان معتبر utterance، transcript نهایی، normalization، intent/target matching، authorization و guardهای ایمنی ممکن است.


## ۹. تنظیمات کیفیت، سرعت و مصرف انرژی

تنظیم نهایی از benchmark Always-on انتخاب می‌شود؛ هیچ مقدار واحدی نباید بدون اندازه‌گیری به‌عنوان بهترین حالت اعلام شود.

| پارامتر | baseline آزمایش | مقایسه لازم |
|---|---|---|
| Model | Persian Lombalo | ثابت |
| Language | fa | fa در برابر en,fa فقط در صورت نیاز code-switch |
| Wake Word | روشن به‌صورت پیش‌فرض | خاموش و روشن؛ حساسیت/thresholdهای مختلف |
| KWS model | مدل کوچک فارسی | recall، false wake و مصرف در standby |
| Idle VAD | Silero مستقل Rust | حفظ state؛ هزینهٔ standalone و RAM |
| Active VAD | VAD داخلی TinyASR | با standalone هم‌زمان اجرا نشود |
| Threads | 1 | 2 و تعداد مناسب هسته‌های performance |
| Beam | 4 | 1، 4 و مقدار بالاتر در صورت پشتیبانی/فایده |
| low_cpu | false برای reference کیفیت | true برای اندازه‌گیری مصرف/latency |
| Stream | فعال بعد از wake | بدون حذف سکوت از timeline |
| Full-context re-decode | فعال | cadence و هزینه در مکث‌ها اندازه‌گیری شود |
| End-of-turn head | فعال | زمان و false endpoint سنجیده شود |
| Context biasing | فعال با فهرست محدود | بدون bias، bias محدود و سطح‌های مختلف مقایسه شوند |
| Noise Suppression | خاموش در baseline | raw، DPDFNet FP32 و INT8 روی گوشی |
| Word times / punctuation | حفظ | در خروجی نهایی و پردازش بررسی شوند |

نکات tuning:

- streaming pass در TinyASR برای متن زنده greedy است؛ beam روی full-context pass اثر دارد.
- low_cpu=true می‌تواند تعداد/فاصله re-decodeهای میانی و دفعات بررسی end-of-turn را کم کند و latency پایان نوبت را تغییر دهد. بنابراین برای reference کیفیت و responsiveness ابتدا low_cpu=false سنجیده شود؛ سپس low_cpu=true با دقت/باتری مقایسه شود.
- Thread بیشتر ممکن است latency را کاهش دهد، اما انرژی و peak CPU را تغییر می‌دهد. یک Thread، دو Thread و تعداد مناسب coreهای performance روی دستگاه واقعی مقایسه شوند.
- pin کردن Thread به big core فقط در صورت بهبود end-to-end تأیید می‌شود؛ سرعت بیشتر inference به‌تنهایی معیار کافی نیست.
- Context biasing باید فقط نام‌های مرتبط و مجاز همان خانه را بگیرد؛ context زیاد یا bias تهاجمی ممکن است false match ایجاد کند.
- Wake Word باید مستقل از متن ASR ارزیابی شود. KWS می‌تواند false activation را کاهش دهد، اما به‌خودی‌خود WER مدل Lombalo را بهتر نمی‌کند.
- مدل DPDFNet نباید روی idle audio اجرا شود؛ در حالت Wake Word فعال، ارزیابی اولیه فقط پس از wake detection و روی pre-roll/فرمان انجام شود.
- برای denoiser، نسخهٔ Python fast-dpdfnet به‌صورت مستقیم به Android منتقل نمی‌شود. فقط مدل ONNX و زنجیرهٔ DSP/state با adapter Native قابل بررسی است.
- هیچ‌کدام از قابلیت‌های اصلی recognition مانند streaming، full-context، EOU یا VAD برای صرفاً کوچک‌کردن benchmark خاموش نشوند.


## ۱۰. Always-on: مسیر اصلی طراحی و اعتبارسنجی

Always-on معیار اصلی کیفیت محصول است. PTT مسیر ساده‌تر و استفاده مجدد از همان runtime خواهد بود؛ موفقیت PTT به‌تنهایی اثبات موفقیت Always-on نیست.

### حالت A — Wake Word روشن (پیش‌فرض)

1. Foreground Service با یک AudioRecord شروع می‌شود.
2. PCM به ring buffer، KWS و standalone Silero VAD ارسال می‌شود.
3. KWS در تمام مدت Always-on فعال می‌ماند؛ VAD نیز از گفتار و سکوت stateful آگاه است.
4. TinyASR در حالت انتظار روی همهٔ audio inference انجام نمی‌دهد؛ Models می‌تواند resident بماند، ولی Session سنگین فعال نیست.
5. با تشخیص wake phrase، برنامه pre-roll را حفظ می‌کند و وارد command-capture می‌شود.
6. standalone VAD متوقف می‌شود؛ Session زنده TinyASR با VAD داخلی خود فعال می‌شود.
7. در صورت فعال بودن آزمایشی DPDFNet، pre-roll و audio بعدی با state پیوسته بهبود داده می‌شوند؛ KWS همیشه از audio خام استفاده می‌کند تا denoiser باعث از دست‌رفتن wake phrase نشود.
8. TinyASR streaming، full-context re-decode و EOU را اجرا می‌کند.
9. wake phrase از متن نهایی به‌عنوان trigger شناخته می‌شود، نه فرمان؛ فقط بخش فرمان پس از normalization و guardها بررسی می‌شود.
10. پس از پایان window فرمان یا timeout ایمن، Session تشخیص آزاد/متوقف و برنامه به حالت انتظار برمی‌گردد.

### حالت B — Wake Word خاموش

- KWS متوقف و منابعش آزاد می‌شود.
- TinyASR Session و VAD داخلی آن در طول Always-on پیوسته کار می‌کنند.
- تمام گفتارها می‌توانند transcript تولید کنند، اما فقط متن نهایی و فرمانی که از guardها عبور کند مجاز به dispatch است.
- UI باید به کاربر اطلاع دهد که این حالت ممکن است CPU و باتری بیشتری مصرف کند.

### Wake Word و دقت

Wake Word لزوماً دقت ذاتی تشخیص واژه‌ها (WER/CER) را افزایش نمی‌دهد. مزیت اصلی آن محدودکردن پنجرهٔ فعال فرمان، کم‌کردن تفسیر مکالمات محیطی به‌عنوان فرمان و کاهش کار ASR در حالت انتظار است. دقت KWS و دقت ASR باید جداگانه سنجیده شوند.

### رفتار Wake Word

- wake word تنها هرگز dispatcher را فعال نمی‌کند.
- wake word همراه فرمان در یک نفس باید درست کار کند.
- wake word با مکث کوتاه/طولانی و فرمان بعد از آن باید درست کار کند.
- pre-roll باید ابتدای جمله و wake phrase را حفظ کند.
- گفتار تلویزیون، موسیقی، مکالمهٔ پس‌زمینه و واژه‌های مشابه نباید false wake قابل‌توجه بسازند.
- پس از wake ناموفق یا نبود فرمان در بازهٔ معتبر، به standby برگردد.
- threshold، debounce و timeout باید قابل اندازه‌گیری و قابل تنظیم باشند، نه hard-code بر اساس حدس.
- کاربر بتواند Wake Word را خاموش کند و حالت بدون wake به‌صورت شفاف فعال شود.

### انتخاب موتور KWS

TinyASR موتور اختصاصی Wake Word نیست. KWS باید یک مدل/موتور سبک جداگانه باشد که از همان PCM Native تغذیه می‌شود.

OpenWakeWord و یک port اندرویدی Kotlin از آن، گزینهٔ پژوهشی هستند، نه انتخاب قطعی. port موجود چند مدل آمادهٔ انگلیسی مثل Hey Jarvis/Alexa/Hey Mycroft دارد و مدل سفارشی ONNX را می‌پذیرد؛ بنابراین برای عبارت فارسی باید مدل مناسب فارسی آموزش/ارزیابی شود. همچنین port اندرویدی فعلی خودش AudioRecord باز می‌کند؛ اتصال مستقیم آن با قانون یک AudioRecord مالک سازگار نیست و باید adapter آن به ورودی PCM خارجی تبدیل شود یا پیاده‌سازی دیگری انتخاب شود. مجوز کد و مجوز weightهای آماده نیز جداگانه بررسی شوند؛ مدل‌های آمادهٔ ذکرشده در README آن port مجوز CC BY-NC-SA دارند.

### VAD و سکوت

گیت آکوستیک سبک می‌تواند برای تنظیم read batch و اولویت پردازش استفاده شود، اما نباید silence را از timeline موردنیاز VAD/EOU حذف کند. در حالت Wake Word روشن، standalone VAD در standby و VAD داخلی TinyASR در command-capture مسئولیت را به‌صورت انحصاری برعهده دارند.


## ۱۱. Model Manager و مجوز استفاده

مجوز استفاده از Persian Lombalo بنا بر تأیید کاربر در اختیار پروژه است؛ بنابراین این مورد مانع شروع فنی نیست. شرایط grant و مدرک آن باید در سوابق داخلی انتشار بمانند. اعلان‌های upstream، attribution و شرایطی که در grant یا مجوزهای وابستگی تصریح شده‌اند حفظ شوند.

مدل ASR به‌صورت پیش‌فرض داخل APK/AAB قرار نگیرد تا اندازهٔ APK و چرخهٔ انتشار مدل مستقل بماند. اپ Android می‌تواند مدل را از revision pin‌شده دریافت کند یا از طریق file picker وارد کند؛ پس از نصب موفق، transcription باید کاملاً محلی باشد.

قواعد نصب و lifecycle:

1. manifest شامل engine commit، model revision، زبان، اندازه، SHA-256، نسخهٔ فایل و اطلاعات مجوز باشد.
2. KWS model باید phrase/language، engine version، threshold baseline، revision و SHA-256 داشته باشد.
3. VAD revision و SHA-256 ثبت شوند؛ مدل VAD باید با TinyASR pin‌شده سازگار باشد.
4. اگر DPDFNet پس از benchmark انتخاب شد، model variant، quantization، runtime version، DSP format و checksum در manifest اضافه شود.
5. دریافت/ورود در staging و سپس فعال‌سازی اتمیک انجام شود.
6. path traversal، فایل ناقص، اندازهٔ غیرمجاز و checksum غلط رد شوند.
7. load آزمایشی پیش از فعال‌سازی موفق باشد.
8. فایل‌ها در فضای خصوصی اپ نگهداری شوند.
9. خطای load باعث fallback به موتور دیگر نشود؛ Voice AI غیرفعال و خطای روشن نمایش داده شود.
10. مدل ASR در memory pressure طبق lifecycle آزاد یا reload شود؛ اما latency آغاز فرمان پس از wake اندازه‌گیری شود.
11. Speaker Verification model manager در این نسخه وجود ندارد.

نمونه manifest:

~~~json
{
  "engine": "tinyasr",
  "engineCommit": "074a32767c4e9a1088355399156372b38ee09354",
  "modelId": "persian-lombalo",
  "modelRevision": "PINNED_HUGGINGFACE_REVISION",
  "modelFile": "en-fa.tzf",
  "modelSha256": "ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731",
  "language": "fa",
  "vadFile": "silero_vad.onnx",
  "vadRevision": "PINNED_VAD_REVISION",
  "vadSha256": "RECORDED_VAD_SHA256",
  "wakeWord": {
    "enabledByDefault": true,
    "engine": "PINNED_KWS_ENGINE",
    "phrase": "PERSIAN_WAKE_PHRASE",
    "modelRevision": "PINNED_KWS_MODEL_REVISION",
    "modelSha256": "RECORDED_KWS_SHA256"
  },
  "noiseSuppression": {
    "enabledByDefault": false,
    "status": "experimental",
    "engine": "fast-dpdfnet",
    "modelVariant": "PINNED_DPDFNET_VARIANT",
    "modelSha256": "RECORDED_DPDFNET_SHA256"
  }
}
~~~

حدود ۴۰ تا ۴۶ MB RAM که برای مدل‌های عمومی TinyASR اعلام شده، تضمین مصرف کل process یا مقدار دقیق Lombalo نیست. PSS، Native heap و peak در standby، wake، گفتار، load، unload و حالت denoiser روشن/خاموش جدا اندازه‌گیری شوند. هزینهٔ RAM مربوط به standalone VAD و VAD داخلی Models نیز جدا ثبت شود.


## ۱۲. ایمنی، فرمان و احراز هویت

ASR فقط متن تولید می‌کند. متن مدل و رویداد Wake Word ورودی غیرقابل اعتماد هستند و مستقیم به سخت‌افزار متصل نمی‌شوند.

این موارد حفظ می‌شوند:

- Persian normalizer برای حروف، نیم‌فاصله و اعداد؛
- معادل‌های محاوره‌ای؛
- intent matching و بررسی مقصد؛
- رد نفی، سؤال، شرط، خاطره و خطاب به افراد؛
- بررسی دسترسی کاربر به segment، group و macro؛
- cooldown و جلوگیری از اجرای تکراری؛
- confirmation لازم برای actionهای حساس؛
- مرز سخت‌افزار docs/AI-HARDWARE-ACTION-BOUNDARY.md.

Wake Word فقط trigger شروع شنیدن فرمان است و نه احراز هویت، نه مجوز کاربر و نه مدرک رضایت برای اجرای action. تشخیص Wake Word به‌تنهایی هیچ فرمانی را اجرا نمی‌کند. فقط transcript نهایی پس از normalizer، intent/target matching، مجوز کاربر و guardهای سخت‌افزاری می‌تواند به dispatcher برسد.

Speaker Verification در این نسخه پیاده‌سازی نمی‌شود؛ کنترل دسترسی و حفاظت سخت‌افزار نباید به placeholder «به‌زودی» وابسته شوند.


## ۱۳. Benchmark: Always-on محور اصلی

Benchmark باید ابتدا روی Always-on طراحی و اجرا شود. KWS، VAD و ASR شاخص‌های مستقل دارند؛ PTT پس از آن به‌عنوان مسیر ثانویه بررسی می‌شود.

### مجموعه داده

حداقل ۳۰۰ utterance/سناریوی گفتاری با transcript، wake-word state، intent و target مرجع:

- فرمان‌های واقعی روشن/خاموش و کنترل segment؛
- نام اتاق، group، دستگاه و واژه‌های خاص خانه؛
- فارسی رسمی و محاوره‌ای؛
- wake word تنها، wake همراه فرمان و wake با مکث؛
- wake phrase با لهجه، سرعت و فاصله‌های متفاوت؛
- مکالمه عادی، سؤال، نفی، شرط، نقل خاطره و خطاب به افراد؛
- گفتار نزدیک، far-field، چند زاویه و چند گوینده؛
- تلویزیون، پنکه، یخچال، صدای پس‌زمینه و نویز متغیر؛
- سکوت کوتاه و طولانی و چند فرمان پشت سر هم.

برای DPDFNet، یک corpus زوجی از فایل صوت خام و مرجع تمیز/متن مرجع ایجاد شود. همان utteranceها بدون enhancement و با DPDFNet FP32/INT8 ارزیابی شوند. نمونه‌های benchmark در context biasing یا fine-tuning استفاده نشوند.

### سناریوهای طولانی Always-on

- حداقل ۳۰ دقیقه standby با Wake Word روشن، VAD فعال و سکوت/صدای محیط؛
- wake phrase واقعی پس از standby طولانی بدون قطع هجای اول؛
- wake phrase اشتباه/مشابه و گفتار تلویزیون برای اندازه‌گیری false wake؛
- فرمان پس از wake با مکث‌های مختلف؛
- چند wake/command متوالی؛
- مکالمه تلویزیون بدون dispatch؛
- صفحه خاموش و روشن؛
- ورود/خروج اپ از foreground؛
- تماس تلفنی، Power Saver و battery guard؛
- حالت Wake Word خاموش با TinyASR پیوسته؛
- DPDFNet خاموش، FP32 و INT8 در صحنه‌های نویزی؛
- توقف/شروع سرویس و memory pressure؛
- خطا یا نبود مدل بدون fallback به ASR دیگر.

### شاخص‌ها

| شاخص | روش |
|---|---|
| WER / CER | متن مدل در برابر مرجع با normalization ثابت |
| Command Exact Accuracy | تطابق action و target |
| Wake Recall | درصد wake wordهای معتبر کشف‌شده |
| False Wake Rate | فعال‌شدن ناخواستهٔ KWS در ساعت standby |
| False Dispatch | فرمان سخت‌افزاری ناخواسته؛ هدف آزمون صفر |
| VAD Recall / False Alarm | تشخیص گفتار ضعیف و فعال‌شدن روی نویز/سکوت |
| Endpoint Accuracy | پایان درست جمله، نه قطع هجای آخر یا انتظار بیش‌ازحد |
| Latency | شروع wake تا آماده‌شدن ASR، پایان فرمان تا transcript/dispatch؛ p50 و p95 |
| CPU | CPU time در standby، wake، گفتار، re-decode و EOU |
| RAM | PSS، Native heap، peak و حافظه پس از unload |
| Battery | مصرف ۳۰/۶۰ دقیقه standby و command capture با screen-on/off |
| Thermal | دمای دستگاه و افت performance در اجرای طولانی |
| Noise quality | STOI، PESQ/WB-PESQ و SI-SNR در صورت وجود مرجع معتبر |
| ASR after denoise | WER/CER و Command Exact Accuracy روی خروجی raw در برابر denoised |
| Stability | crash، native leak، Session تکراری و از دست‌رفتن state |
| Offline | نبود شبکه لازم برای KWS/ASR پس از نصب مدل |

### دستگاه‌ها و روش

- Redmi Note 11 به‌عنوان دستگاه مرجع میان‌رده؛
- حداقل یک Android ARM64 جدیدتر؛
- همه ABIهای واقعی ماتریس انتشار؛
- screen-on و screen-off؛
- standby با KWS و VAD، capture با TinyASR و حالت denoiser؛
- baseline خام بدون denoiser در برابر مدل‌های آزمایشی.

روشنایی، وضعیت شبکه، دمای آغازین، مدت، منبع صوت و تعداد تکرار ثابت باشند. درصد باتری به‌تنهایی اندازه‌گیری دقیق انرژی نیست؛ در صورت امکان از Android PowerStats/Battery Historian یا ابزار خارجی استفاده شود. بنچمارک fast-dpdfnet روی AMD EPYC یا CPU دسکتاپ، جای benchmark گوشی Android را نمی‌گیرد.

### معیار پذیرش

- Wake Word به‌صورت پیش‌فرض روشن و قابل خاموش‌کردن باشد.
- در حالت Wake Word روشن، standby فقط KWS و VAD سبک را اجرا کند؛ ASR سنگین تا trigger فعال نشود.
- VAD در تمام مدت Always-on فعال و stateful باشد.
- VAD مستقل و VAD داخلی TinyASR هم‌زمان inference نکنند.
- هیچ frame silence لازم برای VAD/EOU بی‌دلیل حذف نشود.
- wake recall و false wake در corpus واقعی پذیرفته شوند.
- false dispatch هدف آزمون صفر داشته باشد.
- هجای اول و آخر فرمان قطع نشود.
- p95 latency و endpointing در سناریوهای واقعی پذیرفته باشد.
- DPDFNet فقط اگر ASR accuracy را حفظ/بهبود دهد و latency، CPU، RAM و باتری را از budget خارج نکند، فعال شود.
- CPU، RAM، باتری و thermal در آزمایش طولانی پایدار باشند.
- هیچ fallback ASR رخ ندهد.
- Web/iOS هیچ artifact یا قابلیت Voice AI نداشته باشند.
- Speaker Verification فقط placeholder UI باشد و هیچ مدل یا inference فعال نداشته باشد.


## ۱۴. فازبندی اجرایی — Always-on اولویت اول

| فاز | هدف و خروجی | شرط اتمام |
|---|---|---|
| ۰ — تثبیت artifact و محدودیت پلتفرم | pin کردن TinyASR، Lombalo، Silero و KWS candidate؛ ثبت checksumها، target SDK، permission/FGS matrix و محدودیت‌های DSP/BOOT_COMPLETED | نسخه‌ها و مجوز قابل بازتولید باشند و روش قانونی شروع/ادامهٔ microphone service روی APIهای هدف تأیید شود |
| ۱ — جداسازی پلتفرم | حذف Voice AI از Web و iOS در UI، import، runtime و build؛ placeholder «به‌زودی» برای Speaker Verification فقط در Android | تست build/runtime نبود مدل، chunk، permission و درخواست Voice AI در Web/iOS را ثابت کند |
| ۲ — Native Audio و VAD | یک AudioRecord owner، ring buffer، standalone Silero VAD Rust wrapper و transition صحیح به VAD داخلی TinyASR | تست ۵۱۲ نمونه، state، سکوت، pre-roll و عدم اجرای هم‌زمان VAD پاس شود |
| ۳ — Wake Word | انتخاب/آموزش مدل KWS فارسی، Android adapter و تنظیم روشن پیش‌فرض/خاموش‌کردن در UI | wake recall، false wake، screen-off، مصرف standby و یک AudioRecord پاس شود |
| ۴ — TinyASR Native | Rust/NDK/JNI، load/unload، Models و Session زنده با Lombalo | تست C API، ABI، lifecycle، streaming، re-decode و EOU پاس شود |
| ۵ — Always-on prototype | اتصال KWS → TinyASR، pre-roll، فرمان نهایی و state machine؛ ابتدا فقط FakeCommandSink | wake، transcript نهایی، EOU و شبیه‌سازی فرمان در سناریوهای واقعی درست کار کنند؛ هیچ فرمان سخت‌افزاری واقعی ارسال نشود |
| ۶ — Noise Suppression تحقیقاتی | پورت/آزمایش DPDFNet ONNX و DSP Native، raw در برابر FP32/INT8 | گزارش WER/CER، command accuracy، latency، CPU، RAM و باتری؛ در صورت عدم سود revert/disable |
| ۷ — Model Manager | نصب/دریافت، manifest، checksum، staging، cache و memory pressure برای Lombalo، VAD و KWS | نصب امن، load معتبر و کارکرد offline |
| ۸ — Push-to-Talk | استفاده مجدد از همان Models instance، engine، normalizer و guards | PTT بدون موتور یا مدل ASR دوم و بدون AudioRecord موازی کار کند |
| ۹ — حذف موتورهای قدیمی | حذف Vosk، Sherpa ASR/VAD/Speaker، system fallback، مدل‌ها، selectorها و تنظیمات قدیمی پس از dependency audit | تنها TinyASR/Lombalo به‌عنوان ASR، KWS منتخب و یک VAD فعال در هر لحظه باقی بمانند |
| ۱۰ — سخت‌سازی، اتصال ایمن و انتشار | تست ABI، lifecycle، امنیت، offline، wake false positives، false dispatch، battery؛ اتصال dispatch فقط پس از تکمیل مجوز یک‌بارمصرف و پوشش writerهای Native/WebView | همهٔ معیارهای پذیرش و تست‌های مستقل transport safety پاس شوند؛ وگرنه Voice AI فقط در حالت شبیه‌سازی بماند |

هر فاز پس از تکمیل معیار پذیرش خودش یک مجموعه تغییر معنادار است. موفقیت PTT جایگزین قبولی فازهای Always-on نیست.


## ۱۵. تست‌های قراردادی لازم

1. voice-ai-android-only — در Web/iOS هیچ UI، listener، dynamic import یا plugin call تشخیص گفتار اجرا نشود.
2. voice-ai-no-model-assets-web-ios — خروجی Web/iOS فاقد TZF، VAD، KWS، denoiser، WASM و native ASR binary باشد.
3. voice-ai-single-asr — Android فقط TinyASR/Lombalo را به‌عنوان ASR داشته باشد؛ هیچ Vosk/Sherpa/system fallback رخ ندهد.
4. voice-wakeword-default-on — نصب تازه و تنظیمات پیش‌فرض، Wake Word را روشن کنند.
5. voice-wakeword-user-disable — خاموش‌کردن Wake Word، KWS را آزاد و حالت TinyASR پیوسته را فعال کند.
6. voice-wakeword-no-command-dispatch — خود Wake Word به‌تنهایی هیچ فرمانی اجرا نکند.
7. voice-wakeword-pre-roll — فرمان پیوسته یا دارای مکث، هجای اول را از دست ندهد.
8. voice-wakeword-false-positive — صدای تلویزیون، موسیقی و واژه‌های مشابه dispatch نسازند.
9. voice-vad-always-on — در standby و command capture، VAD در سکوت و گفتار پیوسته فعال و stateful باشد.
10. voice-single-vad-inference — standalone VAD و VAD داخلی TinyASR هم‌زمان روی جریان inference نکنند.
11. voice-vad-no-silence-drop — هیچ مسیر gating، سکوت لازم VAD/EOU را از timeline حذف نکند.
12. voice-no-speaker-runtime — Speaker Verification فقط placeholder UI داشته باشد و هیچ مدل، dependency، permission یا inference فعال وجود نداشته باشد.
13. lombalo-model-integrity — SHA-256، اندازه، manifest، نسخه فرمت و زبان fa بررسی شوند.
14. tinyasr-native-lifecycle — load، Session، finish، cancel، unload و memory pressure بدون leak/crash باشند.
15. voice-partial-never-dispatches — partial هیچ‌وقت dispatcher را صدا نزند.
16. voice-one-microphone-owner — KWS، Always-on و PTT هم‌زمان دو AudioRecord نسازند.
17. voice-final-transcript-guard — نفی، سؤال، شرط، خاطره، مقصد مبهم و کاربر غیرمجاز dispatch نداشته باشند.
18. voice-model-offline — پس از نصب مدل، KWS و transcription بدون شبکه باشند.
19. voice-native-abi-matrix — همه ABIهای انتشار نصب و اجرا شوند.
20. noise-suppression-no-regression — DPDFNet در برابر raw audio، command accuracy/latency/battery را بدتر نکند؛ در غیر این صورت پیش‌فرض خاموش بماند.
21. always-on-soak-test — اجرای طولانی برای leak، thermal، drift، battery و حفظ state.

تست‌های فعلی Vosk مانند always-on-vosk-contract باید با قرارداد جدید جایگزین شوند. تست placeholder مربوط به Speaker Verification باید ثابت کند هیچ runtime یا model load از UI فعال نمی‌شود. mock جای benchmark واقعی گوشی نیست.

تست‌های اضافهٔ شروع توسعه:
22. voice-microphone-fgs-start-visible — شروع microphone foreground service فقط از مسیر مجاز و در وضعیت permission معتبر انجام شود.
23. voice-microphone-no-boot-autostart — BOOT_COMPLETED به‌تنهایی سرویس microphone را شروع نکند.
24. voice-wakeword-shared-pcm-source — KWS هیچ AudioRecord مستقلی نسازد و فقط PCM همان AudioRecord مرکزی را دریافت کند.
25. voice-audio-replay-live-equivalence — ورودی فایل ضبط‌شده و میکروفون از یک قرارداد frame/timestamp و یک pipeline مشترک عبور کنند.
26. voice-silero-missing-fails-closed — نبود/خرابی Silero به mathematical VAD یا موتور دوم fallback نکند؛ وضعیت خطا و توقف امن نمایش داده شود.
27. voice-no-live-dispatch-before-safety-gate — تا پیش از تکمیل transport authorization، FakeCommandSink تنها مقصد فرمان Voice باشد.
28. voice-pre-roll-timeline-continuity — replay کردن pre-roll به Session نه frame تکراری بسازد و نه ابتدای wake/command را حذف کند.


## ۱۶. پاک‌سازی و محدوده تغییرات

### حذف از Android

- Vosk ASR runtime، مدل‌منیجر، Recognizer، Model، LibVosk، JNA و وابستگی‌های مخصوص Vosk، پس از audit وابستگی‌های مشترک؛
- Sherpa OfflineRecognizer، NeMo CTC/Transducer، Sherpa ASR Model Store و مسیر انتخاب موتور ASR؛
- Sherpa VAD عمومی و Silero gate جداگانه‌ای که برای ASR قدیمی استفاده می‌شد؛
- Android SpeechRecognizer به‌عنوان fallback؛
- Speaker Verification plugin، مدل speaker_embedding.onnx، SpeakerEmbeddingExtractor/Manager، پروفایل‌ها و Model Manager آن؛
- هرگونه fallback خودکار به ASR سیستم یا سرویس ابری؛
- selectorهای Vosk/Sherpa و تنظیمات/راهنماهای مخصوص آن‌ها.

### حفظ در Android

- TinyASR Rust runtime و مدل Persian Lombalo؛
- Silero VAD یکپارچه در TinyASR و wrapper مستقل Rust برای standby؛
- KWS engine منتخب و مدل wake phrase فارسی؛
- ring buffer و یک AudioRecord owner؛
- Persian normalization، intent matching، guardهای مکالمه و dispatcher؛
- DPDFNet فقط در صورت قبولی benchmark، با امکان خاموش‌کردن و bypass کامل؛
- کارت UI غیرفعال Speaker Verification با متن «به‌زودی» و بدون backend.

### فایل‌های مهم

- scripts/native/always-on-voice-service.mjs — تبدیل سرویس Vosk به سرویس مبتنی بر KWS/VAD/TinyASR.
- scripts/native/kotlin-voice-engine.mjs — reuse بخش‌های DSP، normalization و telemetry.
- scripts/native/sherpa-asr-engine.mjs — حذف.
- scripts/native/silero-vad-gate.mjs — حذف؛ VAD از TinyASR/Rust adapter تأمین شود.
- scripts/native/speaker-verification.mjs و lib/capacitor/speaker-verification.ts — حذف از مسیر فعال و plugin registration؛ فقط placeholder UI باقی بماند.
- scripts/prepare-android.mjs — ثبت Native TinyASR، KWS و denoiser فقط در صورت تصویب.
- features/iot/hooks/useAlwaysOnVoiceBridge.ts — حفظ اتصال transcript نهایی به matching/dispatcher.
- Web/iOS voice helpers — حذف از runtime و build، بدون حذف قابلیت‌های عادی داشبورد.
- docs/ANDROID-VOSK-SPEECH-MODELS.md و docs/VOICE-AI-GUIDE.md — بازنویسی به Lombalo، KWS و Android-only.

فایل‌های تولیدی Android باید از templateهای scripts/native/ ساخته شوند؛ خروجی generated دستی ویرایش نشود. پیش از حذف dependency سراسری Sherpa، جست‌وجوی repository-wide برای import و مصرف‌کنندهٔ غیر Voice AI انجام شود؛ اگر مصرف‌کننده‌ای وجود ندارد package و native binary آن نیز حذف شود.


## ۱۷. ریسک‌ها و کنترل‌ها

| ریسک | کنترل |
|---|---|
| CPU/باتری در standby | اندازه‌گیری KWS + VAD در ۳۰/۶۰ دقیقه؛ مدل ASR در standby inference نکند |
| False wake | corpus فارسی، تلویزیون/موسیقی، threshold و debounce؛ محاسبه false wake در ساعت |
| نبود مدل KWS فارسی | انتخاب/آموزش مدل اختصاصی؛ مدل‌های انگلیسی آماده قابل اتکا برای phrase فارسی نیستند |
| تداخل AudioRecord | KWS فقط PCM را از AudioRecord مشترک بگیرد؛ هیچ capture داخلی دوم |
| VAD state در transition | pre-roll، frame alignment و تست standalone-to-session؛ یک VAD فعال در هر زمان |
| حذف هجای اول | ring buffer، pre-roll و تست far-field |
| DPDFNet تأخیر یا افت واژه | پیش‌فرض خاموش، پردازش فقط پس از wake، benchmark WER و command accuracy |
| ناسازگاری DPDFNet Android | تست ONNX operators/runtime/ABI روی ARM64؛ port DSP/state از Python |
| افت کیفیت با low_cpu | مقایسه با reference کیفیت و انتخاب براساس دقت/latency/energy |
| فشار RAM | اندازه‌گیری ASR، standalone VAD، KWS و denoiser جداگانه؛ reuse و unload کنترل‌شده |
| ناسازگاری model/runtime | pin commit، header، TZF version و checksum |
| تداخل PTT/Always-on | یک AudioRecord owner و handoff صریح |
| باقی‌ماندن ASR قدیمی | dependency audit، تست artifact و تست runtime |
| Web/iOS leakage | بررسی build، bundle و network requestها |


## ۱۸. منابع فنی

### Persian Lombalo

- Model card و benchmark: https://huggingface.co/lombalo/persian-lombalo
- README فارسی: https://huggingface.co/lombalo/persian-lombalo/blob/main/README.fa.md
- فایل en-fa.tzf: https://huggingface.co/lombalo/persian-lombalo/blob/main/en-fa.tzf
- فایل‌های مدل و VAD: https://huggingface.co/lombalo/persian-lombalo/tree/main

### TinyASR

- مخزن TinyASR: https://github.com/dkaraush/tinyasr
- C API: https://github.com/dkaraush/tinyasr/blob/074a32767c4e9a1088355399156372b38ee09354/include/tinyasr.h
- Rust loader و Models: https://github.com/dkaraush/tinyasr/blob/074a32767c4e9a1088355399156372b38ee09354/src/lib.rs
- Session و VAD: https://github.com/dkaraush/tinyasr/blob/074a32767c4e9a1088355399156372b38ee09354/src/session.rs
- Rust VAD module: https://github.com/dkaraush/tinyasr/blob/074a32767c4e9a1088355399156372b38ee09354/src/vad.rs
- commit مرجع benchmark Lombalo: https://github.com/dkaraush/tinyasr/commit/074a32767c4e9a1088355399156372b38ee09354

### Wake Word / KWS

- OpenWakeWord: https://github.com/dscripka/openWakeWord
- Android Kotlin port مورد بررسی: https://github.com/msnilsen/openwakeword-android
- OpenWakeWord training notebook: https://colab.research.google.com/drive/1q1oe2zOyZp7UsB3jJiQ1IFn8z5YfjwEb

این پروژه‌ها گزینهٔ پژوهشی هستند، نه dependency تأییدشده. مدل فارسی و ورودی PCM خارجی، سازگاری license، false wake و مصرف روی Android باید پیش از انتخاب ثابت شوند.

### Noise Suppression / DPDFNet

- fast-dpdfnet: https://github.com/suyash-singh101/fast-dpdfnet
- نسخهٔ بررسی‌شدهٔ fast-dpdfnet: https://github.com/suyash-singh101/fast-dpdfnet/commit/87b4d587038bf1c64cc5473da5c1af39cd970329
- Runtime streaming و DSP: https://github.com/suyash-singh101/fast-dpdfnet/tree/main/src/fast_dpdfnet
- Notice و upstream attribution: https://github.com/suyash-singh101/fast-dpdfnet/blob/main/MODIFICATIONS.md
- DPDFNet upstream: https://github.com/ceva-ip/DPDFNet
- مستندات DPDFNet در sherpa-onnx (فقط مرجع مدل؛ این پروژه برای اجرای DPDFNet به Sherpa وابسته نخواهد شد): https://k2-fsa.github.io/sherpa/onnx/speech-enhancement/dpdfnet.html

نکات ارزیابی fast-dpdfnet:

- runtime آمادهٔ Python به NumPy و ONNX Runtime وابسته است؛ کد Python را در Android بسته‌بندی نمی‌کنیم.
- زنجیرهٔ streaming شامل preprocessing، STFT، normalization، recurrent state، ONNX inference و overlap-add است؛ port کردن صرف فایل ONNX کافی نیست.
- پروژه کاهش CPU تک‌جریان را تا ۶۸٪ و سناریوهای batch بزرگ‌تر را تا ارقام بالاتر گزارش می‌کند؛ این benchها روی CPU دسکتاپ/سرور x86 هستند و تضمین Snapdragon/Android نیستند.
- مدل INT8 کوچک‌تر است، اما quantization ممکن است کیفیت واژه‌های کم‌حجم یا صامت‌های فارسی را تغییر دهد؛ WER و command accuracy باید معیار تصمیم باشند.
- مجوز کد fast-dpdfnet Apache-2.0 است؛ مجوز/اعلان مدل‌های pretrained و attribution upstream نیز جداگانه در بستهٔ انتشار بررسی شوند.

### Android Platform / Always-on

- محدودیت شروع Foreground Service از پس‌زمینه و while-in-use microphone: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
- نوع و permission سرویس microphone در Android 14+: https://developer.android.com/about/versions/14/changes/fgs-types-required
- محدودیت شروع سرویس microphone از BOOT_COMPLETED در Android 14+: https://developer.android.com/develop/background-work/services/fgs/service-types
- راهنمای AOSP برای VoiceInteractionService و DSP/software hotword، شامل محدودیت دسترسی APIهای hotword: https://source.android.com/docs/automotive/voice/voice_interaction_guide/app_development

### مراجع پروژه

- مرز ایمنی کنترل سخت‌افزار: ./AI-HARDWARE-ACTION-BOUNDARY.md
- معماری پروژه: ../ARCHITECTURE.md
- مدل‌های Vosk قدیمی، فقط برای audit حذف: ./ANDROID-VOSK-SPEECH-MODELS.md

---

## ۱۹. نقشهٔ شروع توسعه — از کجا و با چه ترتیبی شروع کنیم؟

### تصمیم شروع

**اول زیرساخت Native Audio و ابزار تست بازپخش صوت را می‌سازیم؛ نه اتصال Lombalo، نه DPDFNet و نه UI نهایی.** تا وقتی یک منبع صوتی پایدار، قابل‌کنترل و قابل‌اندازه‌گیری نداشته باشیم، هر benchmark برای KWS، VAD یا ASR قابل اعتماد نیست.

ترتیب زیر مبنای اجرای توسعه است. هر مرحله باید معیار خروج خودش را پاس کند؛ مرحلهٔ بعد روی خروجی واقعی قبلی ساخته می‌شود، نه روی mockهای دائمی.

### ۱۹.۱ — فاز صفر: ممیزی read-only و ثبت baseline

پیش از تغییر کد، وضعیت واقعی Native و safety را ثبت می‌کنیم:

1. قراردادهای AGENTS.md، agents/skills/SKILLS-GUIDE.md، Clean Architecture، Performance Optimization و docs/AI-HARDWARE-ACTION-BOUNDARY.md خوانده و به‌عنوان قیود کار اعمال شوند.
2. scripts/prepare-android.mjs، templateهای scripts/native/، plugin registration، AndroidManifest تولیدشده و Gradle dependencyها بررسی شوند. تغییر فقط در template/source generator انجام می‌شود؛ فایل generated داخل android/ منبع حقیقت نیست.
3. وضعیت فعلی دقیقاً ثبت شود:
   - prepare-android.mjs در حال حاضر AlwaysOnVoiceService، KotlinVoicePlugin، Sherpa ASR و Sherpa-backed Silero VAD را تولید/ثبت می‌کند.
   - همان script dependencyهای Sherpa-ONNX، Vosk/JNA و Java-WebSocket را به Gradle اضافه می‌کند.
   - always-on-voice-service.mjs سرویس Vosk را با AudioRecord، pre-roll و منطق VAD فعلی تولید می‌کند؛ این template باید مهاجرت کند، نه اینکه یک سرویس موازی دوم ایجاد شود.
   - silero-vad-gate.mjs فعلی wrapper مبتنی بر Sherpa است و prepareSileroAsset در نبود مدل پیام فعال‌سازی mathematical VAD fallback می‌دهد. این fallback با قرارداد نهایی سازگار نیست؛ در معماری جدید نبود/خرابی مدل Silero باید fail-closed باشد.
   - closed-voice-dispatch.mjs مسیر Native مستقیمی برای ارسال WebSocket command تولید می‌کند. آن مسیر در حال حاضر از confirmation queue و safety boundary سمت WebView عبور نمی‌کند.
4. همهٔ نقاط شروع/توقف میکروفون، AudioRecordها، مجوزها، اعلان FGS، wake lock، receiverها، PTT handoff و هر writer مربوط به MQTT/WebSocket/BLE با جست‌وجوی repository-wide فهرست شوند.
5. baseline تست و build ثبت شود؛ هیچ تستی به دستگاه یا credential تولیدی وصل نشود.

**خروجی فاز صفر:** نقشهٔ dependency و writerها، جدول API/permission دستگاه‌های هدف، baseline دقیق تست/build و فهرست بدهی‌های Native. در این فاز هنوز مدل یا الگوریتم جدیدی پیاده نمی‌شود.

### ۱۹.۲ — اولین milestone کدنویسی: Android Native Audio Foundation

این اولین تغییر واقعی کد خواهد بود. پیاده‌سازی باید از templateهای فعلی در scripts/native/ و generator در scripts/prepare-android.mjs عبور کند.

اجزای لازم:

- یک مالک واحد AudioRecord در یک Foreground Service نوع microphone؛ start/stop فقط از مسیر lifecycle و permission معتبر.
- یک قرارداد Native مستقل از engine برای دریافت PCM؛ مثلاً ورودی زنده و ورودی فایل ضبط‌شده هر دو از یک AudioFrameSource عبور کنند.
- ورودی منطقی هدف: 16 kHz، Mono، Float32 در بازه [-1, 1]. اگر capture با PCM16 انجام شد، تبدیل در Native و با buffer قابل reuse باشد؛ اگر نرخ واقعی متفاوت بود، resampling واقعی انجام شود.
- timestamp monotonic، ترتیب frame، شمارندهٔ frameهای ازدست‌رفته، وضعیت buffer و telemetry سبک داشته باشیم.
- ring buffer برای pre-roll ساخته شود. مقدار فعلی ۳۸۴ ms در سرویس قدیمی فقط baseline آزمایش است؛ مقدار نهایی پس از تست قطع‌نشدن هجای اول تنظیم می‌شود.
- یک replay harness برای WAV/PCM داشته باشیم تا بدون روشن‌بودن میکروفون، همان داده به همان pipeline تزریق شود.
- KWS، VAD، ASR، Noise Suppression و Hardware Dispatcher در این milestone هنوز اجرا نشوند.

**معیار خروج:** فقط یک AudioRecord در کل فرایند وجود داشته باشد؛ frameها به ترتیب و بدون drop ناشناخته دریافت شوند؛ stop/restart و permission revoke مدیریت شوند؛ screen-off پس از شروع قانونی FGS بررسی شود؛ replay فایل و live capture قرارداد مشترک داشته باشند؛ build و تست‌های Native پاس شوند.

**دستگاه شروع:** Redmi Note 11 با Android 13 برای baseline، به‌علاوه حداقل یک دستگاه/API 34 یا بالاتر برای اثبات محدودیت‌های جدید FGS. ماتریس نهایی باید با targetSdk واقعی پروژه و APIهای پشتیبانی‌شدهٔ انتشار تثبیت شود.

### ۱۹.۳ — KWS / Wake Word فارسی

پس از پایدارشدن Audio Foundation، KWS را جداگانه روی replay harness می‌آوریم و بعد به microphone وصل می‌کنیم:

1. عبارت Wake Word فارسی باید به‌عنوان تصمیم محصول مشخص شود؛ تا پیش از تعیین عبارت، API و مدل باید قابل‌تعویض بمانند و phrase در کد hard-code نشود.
2. OpenWakeWord و Android port آن فقط candidate پژوهشی‌اند. مدل‌های آمادهٔ انگلیسی برای عبارت فارسی مناسب تلقی نمی‌شوند.
3. port اندرویدی بررسی‌شده خودش AudioRecord باز می‌کند؛ فقط preprocessing/inference آن را می‌توان با adapter به PCM مشترک وصل کرد. هیچ KWS نباید mic capture دوم بسازد.
4. دادهٔ مثبت و منفی با گویندگان، فاصله، سرعت، لهجه و محیط‌های متنوع جمع شود؛ train/validation/test باید بر اساس گوینده یا session ضبط جدا شوند تا leakage رخ ندهد.
5. معیارهای مستقل: Wake Recall، False Wake در ساعت، تأخیر detection، CPU/PSS و باتری در standby.

**معیار خروج:** KWS فارسی روی replay corpus پذیرفته شود، false wake و latency قابل‌قبول باشد و روی standby واقعی فقط از AudioFrameSource مرکزی استفاده کند. تنظیم Wake Word در UI پیش‌فرض ON است، اما Always-on تنها پس از اقدام صریح کاربر و مجوز microphone اجرا می‌شود.

### ۱۹.۴ — VAD مستقل Rust و تحویل state به Session

بعد از اثبات ورودی مشترک، standalone Silero را برای حالت standby اضافه می‌کنیم:

- از Vad::from_onnx و Vad::chunk و VadState عمومی در Rust TinyASR نسخهٔ pin‌شده استفاده شود.
- chunk مستقل VAD برابر ۵۱۲ نمونه در ۱۶ kHz، یعنی ۳۲ ms است؛ AudioFrameSource می‌تواند frameهای خودش را داشته باشد و adapter آن‌ها را دقیقاً به chunk موردنیاز VAD جمع کند.
- چون C API فعلی تابع standalone VAD را expose نمی‌کند، یک wrapper باریک Rust/JNI لازم است؛ امضای ABI و lifecycle آن تست شود.
- هنگام standby، standalone VAD روی سکوت و گفتار state خود را حفظ می‌کند.
- پس از wake، standalone VAD متوقف می‌شود و VAD داخلی Session TinyASR مسئولیت را می‌گیرد؛ pre-roll به Session replay می‌شود تا ابتدای timeline از دست نرود.
- این دو VAD هرگز هم‌زمان inference نمی‌کنند. چون TinyASR::Models VAD داخلی را خودش نگه می‌دارد، احتمال duplicate weights/RAM باید اندازه‌گیری شود؛ اشتراک وزن فقط با adapter/API صریح و thread-safe قابل قبول است.

**معیار خروج:** آزمون پیوستگی state، ۵۱۲ نمونه، silence، pre-roll و handoff بدون gap یا frame تکراری پاس شود؛ RAM و CPU standalone و integrated به‌صورت جدا اندازه‌گیری شوند. نبود/خرابی Silero نباید به mathematical VAD، Sherpa VAD یا fallback پنهانی منجر شود.

### ۱۹.۵ — اتصال Native TinyASR و Persian Lombalo

حالا engine واقعی روی مسیر صوتی ثابت قرار می‌گیرد:

1. commit مرجع TinyASR و checksum دقیق مدل Lombalo pin بماند؛ به latest شناور تکیه نشود.
2. Rust برای ABIهای واقعی Android cross-compile شود و wrapper JNI/C API در template Native تولید شود.
3. مدل با tinyasr_load_file یا loader مسیرمحور سازگار load شود؛ Session زنده با tinyasr_session_new/push/finish/free مدیریت شود.
4. یک Models instance مشترک باشد؛ Session در حالت command capture برای طول همان utterance حفظ شود، نه برای هر chunk ساخته شود.
5. streaming، full-context re-decode، commit و EOU حفظ شوند. partial فقط برای نمایش و telemetry است؛ هیچ partial وارد matcher/dispatcher نمی‌شود.
6. baseline کیفیت با Threads=1، Beam=4 و low_cpu=false ثبت شود؛ تغییر آن‌ها فقط پس از benchmark روی گوشی انجام شود.

**معیار خروج:** corpus صوتی ثابت بدون شبکه پردازش شود؛ متن نهایی، EOU، timestamp و WER/CER ثبت شوند؛ هیچ command path به ASR partial متصل نباشد؛ load/unload و memory pressure بدون crash/leak کار کنند.

### ۱۹.۶ — State Machine یکپارچه و شبیه‌سازی فرمان

پس از موفقیت KWS، VAD و ASR، یک orchestrator روشن برای جریان Always-on ساخته شود:

~~~mermaid
stateDiagram-v2
    [*] --> Stopped
    Stopped --> Starting: user starts Always-on
    Starting --> Standby: AudioRecord + KWS + standby VAD ready
    Starting --> Error: permission/model/service failure
    Standby --> Capturing: wake phrase detected
    Capturing --> Finalizing: end-of-turn
    Finalizing --> Validating: final transcript only
    Validating --> SimulatedDispatch: fake sink accepts
    SimulatedDispatch --> Standby
    Standby --> Paused: OS interruption / user pause
    Capturing --> Paused: OS interruption / user pause
    Paused --> Standby: user resumes
    Error --> Stopped: user stops
    Standby --> Stopped: user stops
~~~

قواعد:

- Wake Word تنها فرمان نیست و هرگز dispatch نمی‌کند.
- wake+command در یک نفس و wake با مکث باید هر دو کار کنند.
- پس از EOU فقط transcript نهایی وارد Persian normalizer، intent/target matching و guard می‌شود.
- مقصد فرمان در این milestone فقط FakeCommandSink است؛ نتیجهٔ simulation به‌عنوان actuation واقعی گزارش نمی‌شود.
- حالت Wake Word خاموش، KWS را آزاد می‌کند و مسیر TinyASR/VAD پیوسته را فعال می‌کند؛ این حالت باید مصرف بیشتری را هم اندازه بگیرد.

**معیار خروج:** سناریوهای command، wake-only، مکالمهٔ TV، false wake، negation، سوال، مقصد مبهم، چند فرمان پشت سر هم، screen-off و stop/resume روی replay و دستگاه واقعی پاس شوند؛ هیچ write واقعی به MQTT/WebSocket/BLE رخ ندهد.

### ۱۹.۷ — Noise Suppression فقط بعد از baseline خام

تا وقتی WER، Command Exact Accuracy، latency، CPU و باتری خط خام Lombalo روی گوشی ثبت نشده، DPDFNet وارد pipeline نشود. سپس raw audio با FP32 و INT8 مقایسه شود:

- مدل و runtime ONNX برای ARM64 بررسی شوند.
- preprocessing، STFT، normalization، recurrent state و overlap-add fast-dpdfnet باید به‌صورت Native port یا با پیاده‌سازی هم‌ارز اجرا شوند؛ بسته‌بندی Python/NumPy در اپ هدف نیست.
- KWS در benchmark اولیه همچنان از PCM خام تغذیه شود تا تغییرات denoiser باعث regression در wake detection پنهان نشود.
- state denoiser در تمام utterance حفظ شود.
- پیش‌فرض feature خاموش بماند مگر همهٔ معیارهای کیفیت و مصرف پذیرفته شوند.

### ۱۹.۸ — Push-to-Talk و حذف مسیرهای قدیمی

PTT بعد از Always-on از همان Models، runtime، normalization، intent guards و lifecycle صوت استفاده می‌کند؛ فقط trigger و طول capture متفاوت است. PTT نباید مدل ASR یا AudioRecord دوم داشته باشد.

پس از cutover و تست ماتریس دستگاه:

- Vosk، JNA، model store و dependency آن حذف شوند.
- Sherpa ASR/VAD و wrapper قدیمی حذف شوند؛ Sherpa برای Speaker Verification هم در این نسخه نگه داشته نمی‌شود.
- fallback به Android SpeechRecognizer، Web Speech یا Apple Speech حذف شود.
- Web و iOS همهٔ UI/import/runtime/assetهای Voice AI را نداشته باشند؛ قابلیت‌های عادی داشبورد دست‌نخورده بمانند.
- کد Native از template generator پاک شود؛ فقط حذف فایل‌های generated کافی نیست.

### ۱۹.۹ — مانع ایمنی پیش از فرمان واقعی سخت‌افزاری

این مانع مستقل از کیفیت ASR است و **شرط لازم برای release با فرمان واقعی** محسوب می‌شود:

- docs/AI-HARDWARE-ACTION-BOUNDARY.md صراحتاً می‌گوید primitiveهای فعلی هنوز writerهای production را enforce نمی‌کنند.
- docs/iot-safety-contracts.md می‌گوید هیچ production transport برای MQTT/WebSocket/BLE و مسیر Native background voice به confirmation queue متصل نشده است.
- closed-voice-dispatch.mjs فعلی از WebView safety boundary عبور می‌کند؛ نباید همین مسیر را به‌عنوان dispatch امن reuse کنیم.
- پیش از live dispatch، origin فرمان، target، payload bounds، cooldown و approval یک‌بارمصرف باید تا آخرین writer در مسیر Native و WebView حمل و enforce شوند؛ همهٔ مسیرهای direct/queue/batch/fallback ممیزی شوند.
- guard نرم‌افزاری جای interlock فیزیکی ESP32 و ACL سمت broker را نمی‌گیرد.
- تا تکمیل و تست مستقل این کار، خروجی voice فقط به FakeCommandSink می‌رود و هیچ تستی با دستگاه/credential تولیدی اجرا نمی‌شود.

### ۱۹.۱۰ — اولین بستهٔ کاری و شیوهٔ تحویل

اولین بستهٔ اجرایی که باید واقعاً شروع شود:

**Android Native Audio Foundation**
1. ممیزی read-only و ثبت test/build baseline.
2. استخراج AudioRecord owner فعلی از Vosk service بدون تغییر پروتکل‌های IoT.
3. ساخت قرارداد PCM مشترک، reusable buffer، timestamp و pre-roll ring buffer.
4. ساخت RecordedAudioSource برای replay همان frameها بدون میکروفون.
5. افزودن unit/contract tests برای ترتیب frame، sample conversion، sample rate، stop/start، permission failure و single microphone owner.
6. build APK و بررسی دستی screen-off، notification و interruption روی دستگاه واقعی.
7. در این بسته هیچ ASR، KWS، DPDFNet، Speaker Verification یا hardware dispatch جدیدی فعال نمی‌شود.

**تست‌های پایهٔ repository:** bun run typecheck، bun run test و bun run docs:check. برای تولید/همگام‌سازی Android از bun run android:prepare و bun run android:sync استفاده شود؛ سپس Gradle debug build مطابق scriptهای repository اجرا شود. برای تغییرات Native، نتیجهٔ واقعی build و تست Android باید جدا گزارش شود.

**قانون تحویل:** هر فاز وقتی معیارش پاس شد، در یک commit معنادار روی main ثبت و push می‌شود؛ branch و PR ساخته نمی‌شود. تست‌ها قبل از implementation نوشته می‌شوند، و هیچ بهبود CPU/باتری تا زمان benchmark واقعی ادعا نمی‌شود.

### تعریف موفقیت اولین milestone

- یک AudioRecord در کل سرویس؛
- PCM 16 kHz mono با timeline پایدار؛
- replay و live یک مسیر مشترک داشته باشند؛
- pre-roll قابل‌اندازه‌گیری باشد؛
- سرویس start/stop و interruption را درست مدیریت کند؛
- microphone FGS فقط از lifecycle مجاز شروع شود؛
- هیچ مدل ASR/KWS/VAD/denoiser و هیچ dispatch سخت‌افزاری در این milestone اجرا نشود؛
- build و تست روی Redmi Note 11 Android 13 و حداقل یک Android 14+ پاس شود.

---

## جمع‌بندی تصمیم

**Persian Lombalo تنها موتور ASR Android است. Wake Word به‌صورت پیش‌فرض روشن و قابل خاموش‌کردن است. Silero VAD در تمام زمان Always-on فعال می‌ماند؛ در حالت انتظار از Rust standalone VAD و پس از wake از VAD داخلی Session استفاده می‌شود، نه دو VAD هم‌زمان.**

fast-dpdfnet/DPDFNet گزینهٔ آزمایشی Noise Suppression است و فقط پس از اثبات بهبود واقعی روی گوشی وارد runtime می‌شود. Speaker Verification فعلاً فقط placeholder «به‌زودی» در UI است و هیچ runtime/model/dependency فعالی ندارد. Web و iOS هیچ قابلیت، مدل، runtime یا fallback مربوط به Voice AI ندارند.

Vosk و مسیرهای Sherpa ASR/VAD/Speaker از Voice AI حذف می‌شوند؛ dependency سراسری Sherpa نیز پس از audit مصرف‌کننده‌های غیرمرتبط حذف خواهد شد. اولویت پیاده‌سازی و benchmark، standby کم‌مصرف با KWS، حفظ VAD، شروع صحیح فرمان پس از wake، کیفیت Persian Lombalo، نویز واقعی خانه و اجرای طولانی است؛ Push-to-Talk بعداً همان runtime را reuse می‌کند.
