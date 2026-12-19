# گزارش بازرسی ایستای سرتاسری خط لولهٔ فرمان صوتی

**تاریخ:** ۲۰۲۶-۱۲-۱۹  
**شاخه:** `arena/e0744cc2-home-control-dashboard`  
**commit مبنا:** `78e6941ab548929d88cc24fb6a016d9cf6e1ce11` (هم‌تراز با `origin/main` هنگام شروع این گزارش)  
**دامنه:** مسیرهای وب، Android (فشار برای صحبت و گوش‌دادن همیشگی)، iOS، تطبیق و dispatch، مجوز/ایمنی، ذخیره‌سازی، مدل‌ها و شواهد عملکردی. فقط مستندات Markdown مجاز تغییر کرده‌اند؛ کد برنامه تغییری نکرده است.

## خلاصهٔ اجرایی

- کامل‌ترین مسیر محلی در سورس، **Android always-on با سرویس foreground و Vosk** است. تشخیص دستی Android مسیر جداگانه‌ای دارد: بسته به موتور انتخابی از Sherpa-ONNX، Vosk یا سرویس `SpeechRecognizer` سیستم استفاده می‌کند. Silero فقط VAD اختیاری است، نه موتور تبدیل گفتار به متن.
- **وب** فقط تشخیص دستی با Web Speech API را نشان می‌دهد؛ Web Audio Worklet یک مانیتور سطح/فعالیت صوت برای رابط کاربری است، نه ASR. آنلاین‌بودن و حریم خصوصی Web Speech را این مخزن کنترل یا تضمین نمی‌کند.
- **iOS** در TypeScript یک قرارداد `IOSSpeechRecognition` و در مستندات ادعای پیاده‌سازی بومی دارد، اما در فایل‌های رهگیری‌شدهٔ مخزن نه پیاده‌سازی Swift/Objective-C و نه وابستگی/ثبت پلاگین گفتار پیدا شد. بنابراین کارکرد iOS از شواهد فعلی سورس قابل تأیید نیست؛ این گزارش شکست runtime را اثبات نمی‌کند.
- گیت‌های مفیدی برای مجوز نقش، پین‌های مجاز، تطبیق مبهم، نفی/پرسش، محدودکردن مسیر پس‌زمینه به خروجی دیجیتال و انقضای نشست وجود دارد. بااین‌حال مستند مرز ایمنی پروژه صریحاً می‌گوید صف تأیید یک‌بارمصرف و guard آزمایشی هنوز به transportهای actuator تولیدی وصل نشده‌اند؛ تله‌متری هم interlock یا اجرای فیزیکی موفق را اثبات نمی‌کند.
- چند قرارداد زمان‌بندی و DSP در سورس وجود دارد، اما **هیچ دادهٔ دستگاه/میدانی برای برد ۵–۱۰ متر، latency انتهابه‌انتها، دقت واقعی یا مصرف باتری در این audit وجود ندارد**. نام تست‌های far-field/battery یا assertهای سورس جای اندازه‌گیری نیستند.

## روش و مرز شواهد

این بررسی خواندن ایستای generatorها، hookها، bridgeهای Capacitor، مستندات و تست‌های قراردادی مرتبط بود. پوشه‌های native `android/` و `ios/` و فایل مدل رهگیری‌شدهٔ `.onnx`/`.tflite` یافت نشدند؛ مدل‌های گفتار Android طبق مسیرهای UI توسط کاربر وارد می‌شوند. فایل‌های MP3 فهرست پخش صوتی‌اند، نه مدل ASR/VAD. این نتیجه دربارهٔ فایل‌های رهگیری‌شده است و جای بازرسی یک APK/IPA ساخته‌شده را نمی‌گیرد.

هیچ تست، build، type-check، lint یا format اجرا نشد. تست‌های نام‌برده‌شده در این گزارش فقط از روی سورس خوانده شدند. هیچ میکروفون، گوشی، شبکهٔ IoT، فاصله، باتری، latency یا عملگر فیزیکی آزمایش نشد. هر عدد زیر که از کد آمده **ثابت/قرارداد پیاده‌سازی** است، نه نتیجهٔ اندازه‌گیری‌شده.

## نمای انتهابه‌انتها

```text
وب: دکمهٔ نگه‌داشتنی → SpeechRecognition مرورگر (fa-IR) → نامزدهای متن → تطبیق مشترک → کنترل دسترسی/فرمان IoT
                         ↘ getUserMedia + AudioWorklet فقط برای نوار سطح/فعالیت صدا

Android، دستی: دکمه → مجوز میکروفون → Sherpa-ONNX یا Vosk یا SpeechRecognizer سیستم
               → نتیجهٔ پل Capacitor → تطبیق مشترک → کنترل دسترسی/فرمان IoT

Android، always-on: سرویس foreground + AudioRecord → گیت آکوستیک و VAD اختیاری Silero
                    → Vosk (wake/فرمان) → guard مکالمه + بررسی گویندهٔ اختیاری
                    → [WebView حاضر: listener جاوااسکریپت] یا
                      [task حذف‌شده و ادامه مجاز: ClosedVoiceDispatch بومی و محدود]

iOS، دستی: دکمه → wrapper جاوااسکریپت IOSSpeechRecognition → [پلاگین بومی ادعاشده اما در سورس رهگیری‌شده ناموجود]
            → تطبیق مشترک → کنترل دسترسی/فرمان IoT
```

## مسیرها به تفکیک پلتفرم

| مسیر | دریافت و تشخیص | آفلاین/شبکه | wake/پیوستگی |
|---|---|---|---|
| وب | `SpeechRecognition` یا `webkitSpeechRecognition` با `fa-IR`، نتیجهٔ میانی و پیوسته؛ Worklet جداگانه برای meter رابط | API مرورگر می‌تواند به سرویس سیستم/مرورگر وابسته باشد؛ کد گزینهٔ تضمین آفلاین یا سیاست نگهداری صدا را تعیین نمی‌کند. Worklet تنها سطح/پرچم speaking را به UI می‌دهد. | فقط push-to-talk؛ always-on/wake listener در این مسیر دیده نشد. |
| Android دستی | ابتدا Sherpa در صورت انتخاب و موجودبودن مدل؛ وگرنه Vosk محلی در صورت فعال‌بودن؛ در نبود مدل محلی، `SpeechRecognizer` سیستم. API 31+ مسیر on-device را ترجیح می‌دهد، ولی در صورت نبود/خطای ساخت، به recognizer عادی برمی‌گردد. | Sherpa/Vosk محلی‌اند؛ مسیر سیستم تضمین آفلاین ندارد. `EXTRA_PREFER_OFFLINE` یک ترجیح است، نه اثبات پردازش محلی. | push-to-talk؛ سرویس always-on هنگام ضبط دستی مکث می‌کند. ضبط دستی Sherpa در سورس سقف ۱۳ ثانیه دارد. |
| Android always-on | سرویس foreground نوع microphone، `AudioRecord` تک‌کانالهٔ 16 kHz، Vosk پیوسته؛ Silero اختیاری برای VAD و fallback آکوستیک ریاضی | ASR این مسیر با مدل محلی Vosk است. فرمان پس از تشخیص همچنان به transport دستگاه نیاز دارد؛ «ASR آفلاین» به معنی کنترل دستگاه بدون شبکه نیست. مسیر بسته فقط WebSocket محلی است. | wake word پیش‌فرض «هی خانه»؛ پنجرهٔ فرمان پس از wake؛ ادامهٔ پس از حذف task از recents گزینهٔ جداگانه است. |
| iOS دستی | wrapper و helperهای JS برای مجوز جداگانهٔ microphone/speech و `fa-IR` وجود دارند؛ پیاده‌سازی بومی در سورس قابل یافتن نیست. | مستند iOS می‌گوید اگر پردازش on-device پشتیبانی نشود ممکن است صدا به Apple ارسال شود؛ این رفتار از پیاده‌سازی بومی ناموجود در این checkout قابل تأیید نیست. | helper فقط مسیر دستی را پوشش می‌دهد؛ `useAlwaysOnVoiceBridge` Android-only است. |

### وب: PTT و مانیتور صدا دو زیرمسیرند

`useVoiceCommand` بر اساس پلتفرم، session وب/Android/iOS را جدا می‌سازد. در وب session با `continuous=true`، `interimResults=true` و زبان `fa-IR` شروع می‌شود؛ هنگام جلسه، `startWebVoiceAudioMonitor()` نیز `getUserMedia()` باز می‌کند، Worklet می‌سازد و فقط level/speaking را برای overlay منتشر می‌کند. این Worklet متن ASR نمی‌سازد و در منطق تطبیق نقش ندارد. در نتیجه در وب دو API ضبط/تشخیص فعال می‌شوند؛ سورس برای جلوگیری از درگیری میکروفون صریحاً Worklet را در WebView بومی غیرفعال می‌کند، اما رفتار هم‌زمان دو مسیر وب روی همهٔ مرورگرها اندازه‌گیری نشده است.

### Android: تفاوت مسیر دستی و همیشه‌روشن

- **دستی:** پلاگین مجوز `RECORD_AUDIO` را درخواست می‌کند. در صورت انتخاب Sherpa، PCM از `AudioRecord` به مدل NeMo RNNT/CTC آفلاین می‌رود؛ transducer از `modified_beam_search` و CTC از `greedy_search` استفاده می‌کند. مسیر دستی Vosk از `SpeechService` استفاده می‌کند و recognizer تا پنج فرضیهٔ متنی می‌سازد. در نبود مدل بومی، recognizer سیستم استفاده می‌شود؛ روی API 31+ مسیر on-device در صورت دسترس بودن ترجیح دارد، اما در استثنا به سرویس عادی برمی‌گردد.
- **always-on:** generator سرویس فقط `WorkerEngines.useVosk()` را برای تشخیص پیوسته به کار می‌گیرد؛ وجود Sherpa در قابلیت تشخیص دستی به معنی پشتیبانی Sherpa در always-on نیست. انتخاب VAD Silero اختیاری است و با حذف آن گیت آکوستیک جایگزین می‌شود. مسیر wake/dispatch، مسیر تشخیص گفتار دستی نیست.
- شروع سرویس به مجوز میکروفون و مدل محلی وابسته است. سرویس foreground با اعلان و wake-lock کار می‌کند؛ در Power Saver یا در وضعیت باتری تعریف‌شده مکث می‌کند. تماس تلفنی و PTT هم از عوامل مکث‌اند.

### iOS: مرز ثبت‌شدهٔ JS با بخش بومی

`ios-speech-recognition.ts` متدهای `checkVoicePermissions`, `requestVoicePermissions`, `isSpeechRecognitionAvailable`, `start/stop/cancelSpeechRecognition` را روی نام پلاگین `IOSSpeechRecognition` تعریف می‌کند و helper آن‌ها را صدا می‌زند. اما در `package.json` وابستگی speech recognition دیده نمی‌شود، `capacitor.config.json` آن را در `includePlugins` ثبت نمی‌کند، `scripts/prepare-ios.mjs` فقط کلیدهای مجوز را در `Info.plist` می‌نویسد و `git ls-files` فایل Swift/Objective-C یا پوشهٔ iOS رهگیری‌شده‌ای برنگرداند. workflow موجود iOS دستی است و ساخت Simulator می‌کند؛ این به‌تنهایی وجود/ثبت متدهای پلاگین یا کارکرد میکروفون روی iPhone را اثبات نمی‌کند.

## تطبیق، احراز دسترسی و dispatch

### تطبیق متن

لایهٔ مشترک، نویسه‌های فارسی/عربی و ارقام را نرمال می‌کند، شکل‌های محاوره‌ای و فاصله‌گذاری چسبیده را می‌سنجد، فرضیه‌های N-best را یکتا می‌کند و در حالت عدم قطعیت یا تعارض از dispatch خودداری می‌کند. مسیر always-on در bridge نامزدها را با wake word می‌سنجد، رویداد قدیمی‌تر از ۸ ثانیه را رد می‌کند و برای جلوگیری از تکرار همان عمل cooldown حدود ۲٫۵ ثانیه دارد.

محدودهٔ guard یکسان نیست: always-on، با تنظیم محافظ مکالمه روشن، مسیر conversational را اجرا می‌کند و پرسش/گزارش گذشته/شرط/نفی را پیش از تطبیق رد می‌کند؛ human-addressed speech نیز بدون wake صریح رد می‌شود. handler دکمهٔ دستی `executeVoiceCommandFromCandidates` را بدون `mode: "conversational"` صدا می‌زند؛ بنابراین همان veto سراسری روایت/پرسش/نفی برای PTT تضمین نشده است، هرچند parser و polarity checkهای خاص همچنان وجود دارند. این تفاوت را نباید به شکل «همهٔ مسیرها تمام گفتار غیرامری را رد می‌کنند» خلاصه کرد.

### کنترل دسترسی و مسیر بسته

- PTT پیش از شروع، `canBridgeUserUseVoice` را می‌سنجد و بعد از دریافت متن دوباره کاربر، پین‌های قابل‌کنترل/قابل‌مشاهده و macroهای مجاز را می‌گیرد. writer پین نیز دسترسی کنترل پین را بررسی می‌کند.
- در always-on، `buildCurrentAlwaysOnConfig()` فقط routeهای مجاز را به پل می‌دهد. وقتی WebView حاضر است، تطبیق جاوااسکریپت و dispatch عادی اجرا می‌شود. پس از حذف task از recents، و فقط با گزینهٔ ادامه، `ClosedVoiceDispatch` از snapshot نشست استفاده می‌کند: نشانی IPv4 خصوصی، شبکهٔ جاری و انقضای نشست را بررسی می‌کند، به WebSocket محلی وصل می‌شود، `state_sync` و وجود state پین‌ها را می‌خواهد و routeهای مبهم/متعارض را ارسال نمی‌کند.
- route بسته از خروجی دیجیتال مجاز ساخته می‌شود؛ placeholder، ورودی read-only و خروجی آنالوگ کنار گذاشته می‌شوند. macroهای HTTP/شرطی/تغییر مقدار/analog و actionهای غیرروشن‌خاموش وارد آن نمی‌شوند؛ composite نیمه‌مجاز هم جزئاً اجرا نمی‌شود. این محدودیت مخصوص مسیر بسته است و معادل یک قاعدهٔ ایمنی برای همهٔ transportهای تولیدی نیست.
- دریافت `state_sync` فقط نشان می‌دهد state کلید پین موجود است؛ ACK آن، تله‌متری کلاینت یا پیام «ارسال شد» اثبات نمی‌کند عملگر واقعاً فرمان را اجرا کرده یا interlock فیزیکی سالم است.

## یافته‌های اولویت‌دار

### H-1 — Guardrail ایمنی actuator به مسیر تولیدی متصل نیست

**اثر:** زیاد · **اطمینان سورسی:** زیاد

سیاست `docs/AI-HARDWARE-ACTION-BOUNDARY.md` صریحاً می‌گوید approval/queue یک‌بارمصرف هنوز production actuator transport را enforce نمی‌کند و سلامت/interlock فیزیکی از پروتکل فعلی تأیید نمی‌شود. مسیرهای صوتی authorization و فیلترهای معنایی دارند، اما این‌ها جای تأیید صریح یک‌بارمصرف برای کنترل‌های حساس، payload interlock دستگاه یا تأیید نتیجهٔ فیزیکی نیستند. بنابراین اجرای صوتی را برای قفل، گرمایش/سرمایش یا عملگر خطرناک «ایمن/تأییدشده» معرفی نکنید و رفتار آن را با safety-rated بودن اشتباه نگیرید.

**گام راستی‌آزمایی بعدی:** پیش از هر ادعای ایمنی، مسیر واقعی voice → gateway → MQTT/BLE/WebSocket را با سیاست approval و interlock مستقل بررسی و در محیط آزمایشگاهی/شبیه‌ساز آزمون کنید؛ این audit هیچ endpoint تولیدی یا عملگر فیزیکی را لمس نکرده است.

### H-2 — تنظیم پیش‌فرض می‌تواند سرویس میکروفون را خودکار فعال کند

**اثر:** زیاد برای انتظار حریم خصوصی · **اطمینان سورسی:** زیاد

در PreferencesStore مقدار `alwaysOnVoiceEnabled` پیش‌فرض `true` است و migration نسخه‌های قبل از ۱۶ نیز آن را دوباره `true` می‌گذارد؛ `alwaysOnContinueWhenAppClosed` جداگانه `false` است. `useAlwaysOnVoiceBridge.restore()` هنگام بازبودن صفحه، اگر این preference روشن، نشست دارای حق voice، مجوز میکروفون و `state.hasActiveModel` موجود باشد، سرویس را خودکار start می‌کند. بنابراین گزینهٔ «ادامه پس از بستن برنامه» که خاموش است، به‌تنهایی به معنی «میکروفون فقط هنگام نگه‌داشتن دکمه» نیست؛ حذف task از recents را کنترل می‌کند، نه لزوماً minimize/قفل‌شدن صفحه. با توجه به پیش‌فرض و migration، پس از مهیاشدن مدل/مجوز امکان فعال‌شدن بدون یک opt-in تازه در همان نقطه وجود دارد.

**گام راستی‌آزمایی بعدی:** در محصول، default و متن رضایت را صریحاً بازبینی کنید؛ ماتریس fresh install، ارتقا از نسخهٔ قبل از ۱۶، مجوز قبلی PTT، افزودن مدل، برگشت به foreground، قفل صفحه و حذف از recents را با وضعیت واقعی اعلان/میکروفون بسنجید. در این audit اجرای دستگاهی انجام نشد.

### H-3 — مسیر بومی iOS در مخزن قابل اثبات نیست

**اثر:** زیاد برای قابلیت iOS · **اطمینان به شکاف سورس:** زیاد؛ **نتیجهٔ runtime:** نامعلوم

Wrapper/helper جاوااسکریپت قرارداد پلاگین را تعریف کرده‌اند، اما پیاده‌سازی native و ثبت آن در فایل‌های رهگیری‌شده دیده نشد؛ اسکریپت آماده‌سازی فقط توضیحات مجوز را می‌نویسد و workflow دستی iOS فقط Simulator را build می‌کند. Capacitor می‌تواند کد JS را بدون پیاده‌سازی متد native کامپایل کند؛ در نتیجه موفقیت ساخت به‌تنهایی کافی نیست. ادعای docs دربارهٔ `SFSpeechRecognizer`/`AVAudioEngine`، پشتیبانی `fa-IR` و on-device/cloud را نمی‌توان از این checkout مستقل تأیید کرد.

**گام راستی‌آزمایی بعدی:** منبع واقعی Swift/plugin و نحوهٔ ثبت/بسته‌بندی آن را به مخزن یا dependency قابل‌ردیابی وصل کنید؛ سپس روی Simulator و iPhone مجوزها، locale فارسی، stop/cancel، foreground/background و مسیر on-device در برابر fallback سرویس Apple را جداگانه بررسی کنید.

### M-1 — شرط مدل always-on با پشتیبانی واقعی موتور ناهم‌خوان است

**اثر:** متوسط · **اطمینان سورسی:** زیاد؛ **شکست روی دستگاه:** در این audit اجرا نشده

`hasActiveModel()` در پلاگین Android وجود Sherpa فعال **یا** Vosk را کافی می‌داند و `startAlwaysOnVoiceServiceInternal()` نیز اگر Sherpa directory باشد شروع را رد نمی‌کند. در مقابل سرویس always-on فقط مسیر Vosk را باز می‌کند و در نبود Vosk با `No active local Vosk speech model` خطا می‌دهد. از طرف دیگر UI کارت always-on را با وجود Vosk فعال کنترل می‌کند، اما auto-restore از `state.hasActiveModel` بومی استفاده می‌کند. در وضعیت **فقط Sherpa فعال + Vosk غایب** این سه گیت هم‌معنا نیستند؛ auto-restore ممکن است سرویس را به مسیری بفرستد که ASR آن را پشتیبانی نمی‌کند.

**گام راستی‌آزمایی بعدی:** شرط always-on را دقیقاً به وجود Vosk فعال محدود کنید یا پیاده‌سازی Sherpa always-on اضافه کنید؛ سناریوهای فقط-Sherpa، Vosk-only، هر دو نصب‌شده با engine فعال Sherpa، و هیچ‌کدام باید جدا آزموده شوند. این گزارش کد را تغییر نداده است.

### M-2 — Speaker Verification در وضعیت ناقص fail-open است

**اثر:** متوسط اگر به‌عنوان قفل هویت تلقی شود · **اطمینان سورسی:** زیاد

`SpeakerVerification.verifyUtterance()` وقتی گزینه خاموش است، مدل/engine بارگذاری نمی‌شود یا هیچ پروفایل enrol نشده است، `verified=true` برمی‌گرداند. سرویس always-on فقط `decision.getVerified()` را بررسی می‌کند. بنابراین فعال‌کردن preference بدون مدل معتبر و نمونهٔ آماده، احراز هویت را enforce نمی‌کند؛ حتی حالت آماده نیز یک embedding matcher محلی است، نه عامل امنیتی مستقل. UI نصب مدل و تعداد پروفایل را نشان می‌دهد، ولی صرفاً روشن‌بودن سوییچ نباید به معنی «فرمان فقط از صدای صاحب حساب پذیرفته می‌شود» تلقی شود.

پروفایل‌ها شامل نام و بردارهای embedding/centroid در `profiles.json` داخل فضای خصوصی اپ هستند؛ در مسیر خوانده‌شده اثری از ذخیرهٔ صوت خام enrollment دیده نشد. encryption مستقل فایل در سورس بررسی‌شده احراز نشد؛ بنابراین این داده را همچنان دادهٔ زیست‌سنجی حساس محلی فرض کنید.

## داده، ذخیره‌سازی و خروج از دستگاه

| داده | محل/چرخه‌ای که سورس نشان می‌دهد | نکتهٔ audit |
|---|---|---|
| preferenceهای صوتی (wake، حساسیت، always-on، guardها) | PreferencesStore محلی؛ mirror همگام در `localStorage` و KV محلی. `setVoicePreference` مسیر نوشتن فوری دارد. | در مدل config مشترک ESP32/Cloudflare به‌عنوان preference صوتی serialize نمی‌شوند؛ backup bundle هم در فهرست preferenceهای قابل‌حمل، این کلیدهای صوتی را ندارد. انتقال به دستگاه دیگر را فرض نکنید. |
| فرمان‌های سفارشی صوتی | journal محلی در `localStorage` با scope کاربر و endpoint/Worker؛ pending edit و tombstone دارد و در خطا کپی volatile نگه می‌دارد. `voiceCommands` هم در mapperهای Cloudflare و `EspConfig` حضور دارد. | بر خلاف preferenceهای always-on، تعریف phrase/action می‌تواند با config حساب/Worker همگام و در backup شامل `espConfig` قرار بگیرد. این را با آپلود صدای خام اشتباه نگیرید. |
| PCM، transcript و alternativeها | sessionهای PTT در حافظه و eventهای bridge؛ always-on transcript به listener زنده یا ClosedVoiceDispatch داده می‌شود. کلید pending transcript در شروع/حذف task پاک می‌شود و `drainPendingAlwaysOnTranscripts` هم آن را حذف می‌کند. | در مسیرهای بررسی‌شده ذخیرهٔ پایدار صوت خام/ترنسکریپت مشاهده نشد؛ این نتیجه دربارهٔ پلاگین iOS ناموجود و سرویس‌های سیستم‌عامل/مرورگر قابل تعمیم نیست. |
| مدل‌های ASR/VAD | مدل Vosk و Sherpa را کاربر از فایل/پوشه وارد می‌کند و پلاگین آن‌ها را در فضای داخلی اپ می‌گذارد. Silero optional است؛ generator فقط مدل‌های pin‌شده را به‌عنوان asset می‌پذیرد. | مدل ASR رهگیری‌شده در repo پیدا نشد. import ساختار/محدودیت فایل دارد، اما برای Vosk/Sherpa تأیید hash منبع upstream در مسیر import بررسی‌شده احراز نشد؛ انتخاب فایل با کاربر است. |
| مدل و پروفایل speaker | فایل مدل در `filesDir/speaker_verification` و embeddingها/centroidها در `profiles.json`. | محلی‌بودن مسیر، نبود ریسک privacy را ثابت نمی‌کند؛ دادهٔ embedding نام‌دار حساس است. |

## اعداد سورس در برابر نتیجهٔ واقعی

| مورد در پیاده‌سازی Android always-on | مقدار کد | چه چیزی را ثابت نمی‌کند |
|---|---:|---|
| نرخ نمونه‌برداری / frame | 16 kHz / 512 نمونه = 32 ms | نرخ خطای ASR یا latency واقعی |
| خواندن idle / pre-roll | چهار frame = 128 ms / دوازده frame = 384 ms | برد ۵–۱۰ متر یا نداشتن clipping در هر گوشی/اتاق |
| onset | دو frame ضعیف = 64 ms؛ یک frame قوی = 32 ms | زمان واکنش end-to-end |
| probe و wake window | 64 ms / 5,500 ms | نرخ wake false-positive/false-negative |
| endpoint سکوت | 200، 160، 620، 720 و 120 ms در شاخه‌های مختلف | زمان گفتار تا actuation؛ ASR، صف JS، اتصال شبکه و دستگاه هم دخیل‌اند |
| جملهٔ ناشناخته/حداکثر utterance | abort حدود 2,800 ms / سقف 8,500 ms | کیفیت تشخیص واقعی گفتار طولانی/تلویزیون |
| باتری | مکث در Power Saver؛ در حالت غیرشارژ pause در ≤15٪ و resume از 18٪؛ هنگام شارژ شرط درصد اعمال نمی‌شود | مصرف mAh، ساعت دوام، رفتار OEM یا اثر واقعی دمای دستگاه |

برای ASR دستی Sherpa نیز سقف ضبط ۱۳ ثانیه در سورس دیده می‌شود. VAD Silero با پنجرهٔ 512 نمونه در 16 kHz و thresholdهای 0.34/0.42/0.56 برای quiet/balanced/noisy پیکربندی شده؛ fallback آکوستیک دارد. همهٔ این موارد پیکربندی‌اند.

کد metricهایی برای مدت تشخیص، صف dispatch و ارسال مسیر بسته دارد و bridge وب‌ویو هم بازهٔ `native-result-to-action-dispatch`/handler را log می‌کند. وجود counter یا log instrumentation، مقدار نمونه، percentile، دقت یا بهبود عملکرد ایجاد نمی‌کند. مستندات خود پروژه نیز latency و اثر wake prewarm بر باتری را اندازه‌گیری‌نشده می‌دانند. هیچ ادعای ۵–۱۰ متر، latency کم، دقت درصدی یا savings باتری در این audit تأیید نشده است.

## تست‌ها و شواهد قراردادی موجود (اجرا نشده)

- `tests/always-on-voice-range.test.mjs`، `tests/voice-far-field-pipeline.test.mjs` و بخش‌های generator در `tests/prepare-android-generators.test.mjs` ثابت‌های source/generated code، pre-roll، onset و pre-gain را assert می‌کنند؛ این‌ها آزمون میکروفون یا فاصله نیستند.
- `tests/voice-battery-accuracy.test.mjs` قراردادهای batching، endpointing، metric hook و معماری DSP را assert می‌کند؛ این audit هیچ پروفایل انرژی انجام نداد.
- `tests/always-on-vosk-contract.test.mjs` می‌گوید always-on از Vosk استفاده می‌کند، نه Sherpa، و وجود hookهای metric را assert می‌کند؛ این با ناهم‌خوانی شرط مدل در M-1 اهمیت دارد.
- `tests/voice-durability.test.mjs` journal، tombstone، scope حساب و migration preference را با storage شبیه‌سازی‌شده پوشش می‌دهد؛ در این نوبت اجرا نشد.
- `tests/voice-fallback-recovery.test.mjs`, `tests/voice-worklet-and-matching.test.mjs` و `tests/voice-battery-accuracy.test.mjs` نمونه‌های تطبیق، worklet یا timer جعلی دارند؛ جایگزین ASR روی مدل/میکروفون واقعی نیستند.
- `tests/speaker-verification.test.mjs` قرارداد تولید کلاس، hookهای verifier و تابع threshold JS را دارد؛ آزمون بیومتریک، نرخ پذیرش اشتباه یا FAR/FRR دستگاهی نیست.
- workflow iOS موجود دستی/Simulator است؛ در این turn نه workflow اجرا شد، نه ساخت native انجام شد.

## کارهای راستی‌آزمایی پیشنهادی بعدی

1. منبع/بسته‌بندی پلاگین iOS را پیدا و قابل‌ردیابی کنید؛ سپس متدهای واقعی، locale `fa-IR`، مجوزها و on-device در برابر fallback شبکه را روی iPhone تأیید کنید.
2. تصمیم محصول دربارهٔ opt-in و مقدار پیش‌فرض `alwaysOnVoiceEnabled` را بگیرید؛ چرخهٔ مجوز، افزودن مدل، بازگشت foreground، صفحهٔ خاموش و حذف task را روی Android بررسی کنید.
3. شرط موتور always-on را با مدل‌های Vosk/Sherpa یکسان کنید و ماتریس M-1 را با گزارش وضعیت واقعی سرویس اجرا کنید.
4. در محیط آزمایشگاهی غیرتولیدی، مرز voice → کنترل دسترسی → approval → transport → ACK/interlock را مستقل بررسی کنید؛ هیچ ادعای safety-rated تا آن زمان مطرح نشود.
5. عملکرد را روی چند Android نماینده با مدل/نسخه، میکروفون، فاصله‌های معلوم (از جمله ۵ و ۱۰ متر)، نویز، wake/no-wake و وضعیت شارژ/صفحه اندازه بگیرید. latency را از آغاز صوت تا ACK واقعی دستگاه جدا از latency ASR گزارش کنید و مصرف باتری را با دورهٔ کنترل مقایسه کنید.

## پیوست فنی: گردش کار تفصیلی، قراردادها و مرزهای هر مرحله

این پیوست جزئیات قابل‌ردیابی در سورس را از خلاصهٔ اجرایی جدا می‌کند. هر جا از «گیت»، «زمان» یا «آفلاین» حرف می‌زنیم، منظور رفتار/ثابت پیاده‌سازی است؛ نه تضمین دقت، امنیت actuator یا تجربهٔ واقعی دستگاه.

### ۱) راهنمای خواندن شواهد

| برچسب | معنی در این گزارش | نمونه |
|---|---|---|
| **واقعیت سورس** | branch/شرط/ثابت یا ترتیب فراخوانی‌ای که در فایل رهگیری‌شده دیده می‌شود. | `FRAME_SAMPLES = 512`، `SpeechRecognizer.EXTRA_MAX_RESULTS = 1`، یا `canBridgeUserControlPin(...)`. |
| **قرارداد تست** | تست assert می‌کند template/تابع/دادهٔ آزمایشی مشخصی این شکل را دارد؛ اجرای آن در این turn انجام نشده است. | تست تولید `AlwaysOnVoiceService.java` و جست‌وجوی `useVosk()`. |
| **اندازه‌گیری runtime** | گزارش عددی از build نصب‌شده و گوشی/نسخه/شرایط واقعی، با روش تکرارپذیر. | در این audit **هیچ نمونه‌ای نداریم**. |

تست قراردادی، نام تستی که `far-field` یا `battery` دارد، پیش‌گرم‌سازی، شمارندهٔ latency و متن UI به‌تنهایی شاهد دستهٔ سوم نیستند. «مدل محلی» نیز تنها محل inference را برای همان مسیر توضیح می‌دهد؛ مجوز سیستم‌عامل، transport فرمان، ذخیره/ارسال دیگر اجزای اپ و رفتار سرویس‌های Apple/Google/OEM را خودبه‌خود آفلاین نمی‌کند.

### ۲) Native Android از کجا می‌آید و چه چیزی در checkout موجود است؟

- سورس‌های Java/Kotlin اصلی خط Android در این checkout عمدتاً generator هستند: `scripts/native/android-runtime-permissions.mjs`، `always-on-voice-service.mjs`، `kotlin-voice-engine.mjs`، `sherpa-asr-engine.mjs`، `silero-vad-gate.mjs` و `speaker-verification.mjs`. این‌ها متن `.java`/`.kt` تولیدی را با `String.raw` می‌سازند؛ با نبودن `android/` تولیدشده نباید نتیجه گرفت که منطق بومی Android در repo وجود ندارد.
- `scripts/prepare-android.mjs` از generatorهای بالا خروجی می‌گیرد، `AndroidRuntimePermissionsPlugin` و `KotlinVoicePlugin` را در `MainActivity` ثبت می‌کند و Manifest تولیدی را با مجوزها و سرویس foreground تکمیل می‌کند. تنظیمات Manifest اعلام‌شده شامل `RECORD_AUDIO`، `FOREGROUND_SERVICE`، `FOREGROUND_SERVICE_MICROPHONE`، `WAKE_LOCK`، اعلان و `AlwaysOnVoiceService` با `exported=false`، `stopWithTask=false` و نوع `microphone` است.
- نتیجهٔ قابل بیان: **template و مسیر تولید** در source موجود است. APK نصب‌شده، Manifest ادغام‌شده، نسخهٔ dependencyهای Native، ABI واقعی، ثبت runtime و رفتار سرویس روی گوشی را این خواندن ایستا بررسی نکرده است.
- `scripts/prepare-ios.mjs`، بر خلاف Android، پروژهٔ Capacitor iOS را روی macOS/Xcode ایجاد/sync می‌کند و کلیدهای permission را به `Info.plist` می‌افزاید؛ آن اسکریپت خودش پیاده‌سازی `IOSSpeechRecognition` را تولید نمی‌کند.

### ۳) چرخهٔ دکمهٔ Push-to-Talk (PTT)

#### ۳٫۱ دکمه و کنترل دسترسی در JS

`components/MasterHeader/VoiceCommandButton/useVoiceCommandHandler.ts` هر دو ورودی pointer و keyboard را به یک PTT می‌فرستد: دکمه باید با pointer اصلی/کلیک چپ شروع شود؛ رهاکردن pointer یا کلید Space/Enter ضبط را stop می‌کند و pointer-cancel/Escape آن را cancel می‌کند. شروع، قبل از ASR، `canBridgeUserUseVoice` را بررسی می‌کند و در صورت نداشتن مجوز، event audit و toast می‌دهد. اگر کاربر مجاز باشد، تجهیزات قابل‌مشاهده و قابل‌کنترل برای همان نشست جدا می‌شوند؛ بعد از دریافت متن هم snapshot کاربر و مجوزها دوباره خوانده می‌شوند.

هم‌زمان دو نوع متن زمینه برای session ساخته می‌شود: عبارت‌های contextual از نام فرمان/سگمنت/گروه (حداکثر ۱۰۰ مورد) و گرامر Vosk، اگر preference آن روشن باشد. grammar در `buildVoskGrammarHints` نام‌های مجاز، phraseهای فرمان، شکل‌های محاوره‌ای و واژه‌های پایه را می‌سازد؛ مقدار پیش‌فرض helper حداکثر ۲۶۰ ورودی است. helper Android گرامر ارسالی را تا ۲۴۰ phrase محدود می‌کند؛ Kotlin-side `buildGrammarJson` سقف ۳۲۰ آیتم را اعمال و `[unk]` را خودش در انتها اضافه می‌کند. این «bias/grammar» دستورهای مجاز را به مدل پیشنهاد می‌کند، اما خودِ authorization نیست؛ مجوز جداگانه دوباره کنترل می‌شود.

#### ۳٫۲ وب

1. `useVoiceCommand` با توجه به runtime، session وب را انتخاب می‌کند. سازندهٔ `SpeechRecognition` یا `webkitSpeechRecognition` اختیاری است؛ نبود آن به معنی نبود ASR مرورگر است.
2. session تنظیمات `lang = "fa-IR"`، `continuous = true` و `interimResults = true` می‌گذارد. متن میانی برای UI است؛ callback فرمان روی پایان موفق و وجود متن نهایی اجرا می‌شود. stop از Web Speech API می‌خواهد پایان دهد؛ cancel با `abort()` نشست را بی‌نتیجه قطع می‌کند.
3. `buildSpeechRecognitionAlternatives` از resultهای نهایی متن فرضیهٔ اول را با resultهای دوم ترکیب می‌کند و برای واژه‌های چسبیده، یک split مصنوعی می‌سازد. این معادل top-5 دارای confidence عددی نیست.
4. `startWebVoiceAudioMonitor()` جداگانه `getUserMedia()`، `AudioContext`، `AudioWorklet` و gain بی‌صدا را می‌سازد تا level/speaking را به overlay بدهد. خطاهای این monitor بلعیده می‌شوند و لزوماً ASR را متوقف نمی‌کنند. این مسیر Worklet متن تشخیص نمی‌دهد. خاموش‌کردن trackهای monitor هنگام teardown دیده می‌شود، ولی رفتار هم‌زمان آن با capture داخلی مرورگر و ownership دقیق میکروفون روی همهٔ مرورگرها اندازه‌گیری نشده است.
5. Web Speech API توسط مرورگر/سیستم‌عامل پیاده می‌شود؛ کد وب انتخاب سرویس، انتقال به cloud، retention و حالت آفلاین آن را تضمین نمی‌کند. پیام خطا دربارهٔ HTTPS/شبکه نیز policy سرویس تشخیص را به کنترل اپ تبدیل نمی‌کند.

#### ۳٫۳ Android دستی

1. `androidVoiceRecognitionHelpers.ts` قبل از شروع listenerهای JS را ثبت می‌کند، `sessionId` را با event تطبیق می‌دهد تا پاسخ نشست قدیمی را نپذیرد، و مدل Vosk را برای warmup درخواست می‌کند. این session به هنگام stop/cancel listenerها را پاک می‌کند.
2. `AndroidRuntimePermissionsPlugin.startSpeechRecognition` ابتدا موجودبودن یک مسیر recognition را بررسی می‌کند؛ اگر مجوز `RECORD_AUDIO` داده نشده باشد آن را درخواست می‌کند. پس از اجازه، PTT سرویس always-on را با `setPausedForPushToTalk(true)` مکث می‌دهد و نشست قبلی را cancel می‌کند.
3. اولویت انتخاب: اگر Sherpa انتخاب شده باشد، `SherpaPushToTalk` PCM می‌گیرد و از Sherpa آفلاین استفاده می‌کند؛ اگر Sherpa usable نباشد/انتخاب نشده باشد و مدل Vosk فعال باشد، `SpeechService`/Vosk به کار می‌رود؛ در غیر این صورت `SpeechRecognizer` سیستم.
4. نکتهٔ سقف Sherpa: `capture()` مهلت دیواری ۱۳ ثانیه دارد، اما `ManualPcm` آرایهٔ حداکثر ۱۲ ثانیه‌ای دارد و پس از سکوت کافی نیز می‌تواند زودتر تمام شود. این‌ها محدودیت کد capture هستند، نه تضمین ۱۲/۱۳ ثانیه گفتار مفید.
5. مسیر Android SpeechRecognizer در API 31+ فقط اگر سرویس on-device موجود باشد `createOnDeviceSpeechRecognizer()` را ترجیح می‌دهد؛ در exception به `createSpeechRecognizer()` سیستم برمی‌گردد. intent زبان `fa-IR`، partial result، `EXTRA_PREFER_OFFLINE` و حداکثر یک result دارد. phrase bias به `EXTRA_BIASING_STRINGS` فقط از API 33 به بالا افزوده می‌شود. `EXTRA_PREFER_OFFLINE` و نام تابع، تضمین offline نیستند؛ خود متن خطاهای پلاگین برای بعضی errorها اتصال شبکه را مطرح می‌کند.
6. Vosk دستی `setMaxAlternatives(5)` دارد؛ Sherpa و مسیر سیستم در helper عملاً یک متن نهایی/یک alternative می‌دهند. eventها با session ID به JS می‌رسند و پس از stop callback تطبیق مشترک اجرا می‌شود. stop به معنی دریافت «ACK سخت‌افزار» نیست.

#### ۳٫۴ iOS دستی

`iosVoiceRecognitionHelpers.ts` سه listener session-scoped می‌سازد، قبل از شروع `isSpeechRecognitionAvailable({language:"fa-IR"})` را می‌پرسد، `contextualPhrases` را تا ۱۰۰ مورد می‌فرستد و stop/cancel را serialize می‌کند. interface پلاگین در `lib/capacitor/ios-speech-recognition.ts` فقط transcript/result و session ID را تعریف می‌کند، نه alternatives. اما پیاده‌سازی native/ثبت plugin مورد نیاز در checkout یافت نشده؛ پس هیچ مرحله از lifecycle بالا به عنوان کارکرد واقعی iPhone تأیید نمی‌شود.

### ۴) چرخهٔ Always-on در Android، از درخواست تا توقف

1. `useAlwaysOnVoiceBridge.restore()` فقط در Android فعال است. هنگام visible بودن document، state بومی و permission را می‌خواند؛ نشست auth معتبر با `canBridgeUserUseVoice`، preference `alwaysOnVoiceEnabled`، مجوز قبلی میکروفون و `state.hasActiveModel` لازم‌اند. restore خودکار، permission prompt نشان نمی‌دهد؛ اگر مجوز نباشد، hint می‌دهد و برمی‌گردد. start خودکار همچنین `automatic:true` می‌فرستد تا `PREF_USER_STOP` یا permission نامعتبر را رد کند.
2. تنظیم «ادامه پس از بستن» فقط یک شرط مستقل برای snapshot routeهای native و ادامه بعد از `onTaskRemoved` است؛ در نبود آن، برنامه می‌تواند تا وقتی foreground service فعال است در پس‌زمینه/صفحه‌خاموش گوش دهد. مخفی‌شدن WebView به خودی‌خود مساوی `stopAlwaysOnVoice()` نیست.
3. `startAlwaysOnVoice` ابتدا `hasActiveModel()` را می‌سنجد؛ در سورس، این تابع **Sherpa فعال یا Vosk فعال** را می‌پذیرد. سپس microphone permission، پیکربندی، وضعیت Activity و start foreground service را بررسی می‌کند. API به‌سرعت `{running:true,status:"starting"}` برمی‌گرداند؛ worker هنوز ممکن است در حال شروع باشد یا بعداً خطا بدهد. UI کارت برای `starting` پس از ۳ ثانیه state را دوباره می‌خواند.
4. `AlwaysOnVoiceService.onStartCommand` اعلان foreground می‌سازد، wake lock را برحسب وضعیت می‌گیرد و worker thread را ایجاد می‌کند. `START_STICKY` فقط وقتی `PREF_CONTINUE=true` و `PREF_USER_STOP=false` است؛ در حالت دیگر `START_NOT_STICKY`. foreground failure، worker exception و خطای مدل مسیرهای error/stopped جدا دارند.
5. worker فقط `WorkerEngines.useVosk()` را فراخوانی می‌کند. بدون مسیر Vosk معتبر، `IOException("No active local Vosk speech model")` رخ می‌دهد. این منشأ دقیق ناهم‌خوانی M-1 است: state/start plugin Sherpa را می‌پذیرند ولی خود ASR always-on Sherpa ندارد.
6. microphone capture از `AudioRecord` تک‌کاناله، PCM 16-bit و 16 kHz است. `createAudioRecord` ابتدا `UNPROCESSED` را فقط اگر Android/API و property دستگاه آن را پشتیبانی کنند امتحان می‌کند؛ سپس `VOICE_RECOGNITION` و `MIC` را fallback می‌کند. موفقیت ساخت/تخصیص recorder روی یک گوشی، در این audit مشاهده نشده است.
7. با `onTaskRemoved`، service فلگ `taskRemoved` را می‌زند و کلیدهای pending transcript را پاک می‌کند. اگر `PREF_CONTINUE` خاموش باشد سرویس را stop می‌کند؛ اگر روشن باشد، listener JS ممکن است از بین رفته باشد و مسیر محدود `ClosedVoiceDispatch` قابل استفاده می‌شود. notification action «توقف» `userStop=true` می‌فرستد؛ stop معمولی UI نیز preference اصلی desired را خاموش می‌کند.
8. `onDestroy` و `stopAlwaysOnInternal` منابع را آزاد می‌کنند: AudioRecord، wake feedback، SpeakerVerification، worker و wake lock. `ACTION_RELOAD_CONFIG` هنگام running بودن flag reload می‌دهد؛ تغییر engine/wake label باعث بستن decoder و ساخت مجدد آن می‌شود. تغییر بعضی preferenceهای دیگر داخل worker خوانده می‌شود، نه لزوماً با restart کامل service.

### ۵) Front-end آکوستیک و زمان‌بندی ASR در Always-on

#### ۵٫۱ ورودی/پیش‌پردازش

| قرارداد کد | محاسبه/شاخه | محدودیت استنباط |
|---|---|---|
| نرخ نمونه/فرمت | `16,000 Hz`, mono, PCM16؛ `FRAME_SAMPLES=512` یعنی ۳۲ ms | هیچ داده‌ای دربارهٔ mic response، driver latency یا clipping روی دستگاه مشخص نیست. |
| idle batching | `IDLE_BATCH_FRAMES=4` یعنی blocking read حداکثر ۱۲۸ ms؛ هنگام speech، onset تأییدشده یا wake-window، read یک frame می‌شود. | سقف اندازهٔ read، latency کل wake نیست. |
| fast silence gate | اگر کل batch کم‌انرژی باشد، mean-square/peak را یک‌بار می‌سنجد، noise floor را تغییر می‌دهد و از DC block، pre-gain و Silero عبور نمی‌کند؛ دو frame آخر را برای lead-in نگه می‌دارد. | کامنت `~80%+ idle CPU savings` یک claim داخل سورس است؛ benchmark مصرف CPU/باتری در اختیار نیست. |
| pre-roll | ۱۲ frame پیشین = ۳۸۴ ms، تا onset، به Vosk بازپخش می‌شوند. | بافر سربراوردن را در همهٔ micها/کلام‌ها تضمین نمی‌کند. |
| تشخیص onset | sensitivity thresholds (ریشهٔ توان) quiet=55، balanced=120، noisy=240؛ floor multiplier به‌ترتیب 1.45/1.75/2.4. برای fallback ریاضی raw RMS باید دست‌کم ۱۴ و بالاتر از noise floor هم باشد. onset معمولاً دو frame؛ frame قوی یا wake-armed می‌تواند یک frame کافی باشد. | اعداد tuning source‌اند، نه آستانهٔ استاندارد صوت/نویز. |
| speech-like filter | ZCR بین 0.010–0.52 و HF ratio بین 0.020–1.65. این‌ها featureهای پیاده‌سازی‌اند. | نه classifier عمومی گفتارند، نه FAR/FRR یا دقت سنجیده‌شده. |
| pre-gain | DSP ابتدا DC-block می‌کند؛ preGain هدف RMS تقریبی 3000 و سقف gain=6 دارد؛ اگر hardware AGC واقعاً enabled باشد target=2400 و سقف 3.2. NoiseSuppressor/AGC/AEC سخت‌افزاری فقط در صورت وجود API/device فعال می‌شوند. | سازندگان ممکن است effect را متفاوت اعمال/گزارش کنند؛ «در دسترس بودن API» کارایی آن را ثابت نمی‌کند. |

`SileroVadGate` یک پنجرهٔ ۵۱۲ نمونه‌ای در 16 kHz می‌سازد؛ threshold سورسی quiet=0.34، balanced=0.42 و noisy=0.56 است. فقط در صورت asset/model معتبر و ساخت موفق detector اجرا می‌شود؛ exception باعث close و برگشت به fallback ریاضی می‌شود. threshold بالا/پایین عدد accuracy نیست. batch gate اول می‌تواند اجرای Silero را در سکوت idle skip کند. در سیستم دو بافر با کاربرد متفاوت وجود دارد: `preRoll[12]` برای onset و `PcmRingBuffer(6 * SAMPLE_RATE)` (شش ثانیه) برای replay کردن صدا به recognizer فرمان بعد از تشخیص wake؛ یکی را نباید با دیگری اشتباه گرفت.

#### ۵٫۲ Vosk، endpoint و wake

- recognizer فرمان با گرامر runtime یا مدل آزاد ساخته می‌شود و `setWords(false)`, `setPartialWords(false)`, `setMaxAlternatives(5)` دارد. recognizer wake جدا با گرامر گونه‌های عبارت wake و حداکثر سه alternative ساخته می‌شود. grammar bias فقط واژگان را bias می‌کند؛ در صورت disabled بودن `activeGrammar` خالی و مدل آزاد ساخته می‌شود.
- در حالت wake فعال، فریم‌ها ابتدا به wake recognizer می‌روند و ring شش‌ثانیه‌ای نگه داشته می‌شود. با wake match، frameهای ذخیره‌شده به recognizer فرمان replay می‌شوند تا یک‌نفس گفتن wake+دستور هم قابل‌پردازش باشد. wake-only می‌تواند پنجرهٔ ۵٫۵ ثانیه‌ای برای دستور بعد باز کند. partial wake-only برای trigger به دو probe یکسان نیاز دارد؛ فرمانی که همان partial را هم شامل شود مسیر جدا دارد.
- probeهای partial در سورس هر ۶۴ ms درخواست می‌شوند؛ این مقدار periodِ polling داخلی است، نه تضمین ارسال event در ۶۴ ms.
- endpoint/silence target شاخه‌ای است: endpoint آکوستیک Vosk=120 ms؛ یک partial کامل=200 ms؛ دو partial کامل یکسان=160 ms؛ سکوت معمول=620 ms؛ شاخهٔ wake/دستور=720 ms. `EARLY_UNK_ABORT_MS=2800` و `MAX_UTTERANCE_MS=8500` هم وجود دارد.
- نکتهٔ دقت دربارهٔ max duration: loop مقدار `speechStartMs` را روی onset مقداردهی و پس از بعضی endpointها دوباره می‌گذارد؛ پس `8500 ms` را نباید بی‌قیدوشرط «حداکثر wall-clock طول همهٔ جملات مرکب» تفسیر کرد. این سقف، شرط روی مدت segment فعلی decoder است؛ `verifyBuf` هم اندازهٔ محدود خودش را دارد.
- frameها پس از recognized result با `getResult()`/`getFinalResult()` و JSON Vosk خوانده می‌شوند. parser transcriptها را normalize/پاک‌سازی می‌کند و alternativeهای متنی یکتا را نگه می‌دارد؛ confidence عددی از Vosk به تطبیق JavaScript فرستاده نمی‌شود.

#### ۵٫۳ اعلان، DND، تماس، wake lock و باتری

- مکث به‌خاطر PTT، وضعیت تماس (`IN_CALL`, `IN_COMMUNICATION`, `RINGTONE`) یا گارد باتری، recorder/effectها را آزاد و status را `paused` یا `battery_paused` می‌کند. بررسی تماس/حالت پخش و تغییر AEC در دورهٔ ۲ ثانیه‌ای انجام می‌شود.
- wake lock از نوع partial، timeout ده دقیقه و renew پنج دقیقه دارد؛ در صفحهٔ روشن/idle آزاد می‌شود و در screen-off/نیاز worker گرفته می‌شود. کد تلاش و timeout را نشان می‌دهد، نه اینکه OEM اجازهٔ اجرای بی‌وقفه در خواب را در عمل می‌دهد.
- گارد باتری پیش‌فرض روشن است: Power Saver فعال، مستقل از درصد، مکث می‌دهد؛ هنگام شارژ شرط درصد اعمال نمی‌شود؛ در حالت باتری مکث در `<=15%` و تا وقتی درصد `<18%` است ادامه می‌یابد، بنابراین ۱۸٪ نقطهٔ resume سورسی است. با غیرفعال‌کردن guard این شرط‌ها اعمال نمی‌شوند.
- بازخورد wake اختیاری است. اگر silent/DND، تماس فعال یا صدای ringer مانع شود، ممکن است لرزش/نغمه اجرا نشود. چایم offline از دو tone ساخته می‌شود و `ignoreMicUntilMs` یک guard اسمی ۱۸۰+۱۴۰ ms می‌گذارد؛ کامنت سرویس می‌گوید فریم‌های speech/wake-armed برای جلوگیری از بریدن فرمان یک‌نفس mute نمی‌شوند. این رفتار نیازمند تست echo روی دستگاه است.
- معافیت Android battery optimization و تنظیمات OEM در UI پیشنهاد می‌شوند؛ پذیرش آن‌ها یا موفقیت صفحهٔ تنظیمات در همهٔ سازندگان تضمین نشده و معیار اندازه‌گیری دوام باتری نیست.

### ۶) محافظ مکالمه، wake-word و منطق تطبیق

#### ۶٫۱ محافظ‌ها rule-based هستند، نه مدل فهم زبان

`voiceIntentMatching.ts` رشته‌ها را از Arabic/Persian ی/ک، ارقام، ZWNJ/فاصله، آواهای هم‌صدا و صورت‌هایی چون `خانه/خونه` normalize می‌کند؛ `splitGluedPersianTokens` بعضی فعل/حالت‌های چسبیده را جدا می‌کند. `extractVoiceStateIntent` polarityهای روشن/خاموش را بیرون می‌کشد؛ phraseهای معنایی می‌توانند fillerها را حذف و tokenها را برای score مرتب کنند؛ phraseهای exact مسیر strict خود را دارند. واژه‌نامهٔ فیلتر شامل لیست صریح human-address، narrative، negation و question است، نه parser نحوی/مدل زبانی.

`shouldIgnoreConversationalSpeech` در mode conversational و strict guard روشن، tokenهای مشخص گذشته/شرط/نفی/عدم‌قطعیت را رد می‌کند و status-question را با ترکیب marker پرسش + stative state تشخیص می‌دهد. Human-address بدون wake صریح هم رد می‌شود. محدودیت‌ها:

- جمله‌ای که واژهٔ نفی/گذشته‌اش در لیست نیست یا ASR آن را نادرست transcript کرده، ممکن است guard را دور بزند؛ عبارت‌های کوتاه داخل لیست ممکن است false positive بدهند.
- خاموش‌کردن `alwaysOnConversationGuardEnabled`، فیلتر narrative/negation/question را در مسیرهای conversational غیرفعال می‌کند؛ human-address هنوز در JS بدون `wakeTriggered` می‌تواند رد شود.
- PTT دکمه `executeVoiceCommandFromCandidates` را بدون `mode:"conversational"` صدا می‌زند. بنابراین guard سخت conversational و veto گستردهٔ روایت/نفی را نباید برای همهٔ PTTها فرض کرد. دو لایهٔ خاص‌تر (مثل استخراج polarity و مجوز مقصد) همچنان هست.
- Native always-on هم قبل از event JS، `shouldDropInNativeGuard` را اجرا می‌کند؛ human-address در فهرست native حتی قبل از wake extraction حذف می‌شود. این با امکان استثنای wake در JS یکی نیست و به معنی NLP یکپارچه بین دو runtime نیست.

#### ۶٫۲ fuzzy matching با confidence آکوستیک یکی نیست

`components/MasterHeader/VoiceCommandButton/utils.ts` indexهای ازپیش‌آمادهٔ phraseها/segments را cache می‌کند، تطبیق exact phonetic/compact را زود انجام می‌دهد و سپس similarity/fallback/coverage را بررسی می‌کند. ثابت‌های سورس شامل similarity عمومی 0.80، اسم کوتاه 0.72، fallback حدود 0.76 در مسیر غیرمحاوره‌ای و 0.82 در conversational، ambiguity margin=0.08، N-best fast accept=0.94 و promotion margin=0.06 است. برای ambiguity نزدیک، پوشش واژه‌ها با حداقل coverage=0.5 و اختلاف=0.33 می‌تواند tie را حل کند؛ tie واقعی دست از dispatch می‌کشد.

`executeVoiceCommandFromCandidates` فرضیه‌های تکراری را حذف و برخی نسخه‌های split‌شده را اضافه می‌کند. این scoreها **امتیاز مشابهت phrase-to-command/segment** هستند. در ورودی function نه posterior probability، نه acoustic confidence و نه confidence مدل وجود دارد؛ بنابراین عبارت‌هایی مثل «بهترین confidence Vosk» یا «دقت ۹۴٪» از این constants نتیجه نمی‌شوند. `0.94` حد قبول سریع score matcher است، نه احتمال درست‌بودن transcript.

Wake matching هم دو بخش دارد: native wake recognizer در سرویس، و `matchWakeWord`/استخراج remainder در JS bridge. normalizer شکل‌های `خونه/خانه`، چسبیدن کلمات و برخی تغییرات صوتی را می‌سنجد. threshold داخلی native و JS برای برخی طول‌ها 0.78/0.80 یا مقادیر الگوریتمی دیگر دارد؛ no ground-truth test، false accept/reject یا threshold calibration در دادهٔ واقعی دیده نشد.

#### ۶٫۳ custom voice phrase و action plan

ترتیب plan در `resolveVoiceCommandPlan`: custom voice command → خروجی/segment با state intent → گروه امن. phrase ممکن است `matchingMode:"exact"` یا semantic باشد؛ exact در conversational mode هم equality سخت پس از normalization است. ambiguous custom/segment/group plan قبل از side-effect متوقف می‌شود. فرمان read-only یا pin نامعتبر رد می‌شود. N-best planها را پیش از dispatch محاسبه می‌کند و در آخر تنها یک plan را اجرا می‌کند؛ پس اگر چند candidate به چند فرمان متعارض برسند، نتیجه به score/threshold و tie handling وابسته است، نه confidence ASR.

یک تفاوت اجرایی قابل بررسی: `collectCustomCommandActions` هنگام بازکردن targetMacro، فقط pin و `actionOn` را به batch تبدیل می‌کند؛ plan کامل `MacroAction` (شرط، شرط چندگانه، HTTP، `targetValue`, `analogMode`, `powerToggle` و غیره) را به `handleExecuteMacro` نمی‌فرستد. مسیر بسته، در عوض macro را فقط اگر همهٔ actionها ساده/دیجیتال/بدون شرط باشند route می‌کند. بنابراین معنی یک phrase که به macro پیچیده اشاره کند، می‌تواند میان PTT JS و closed-app dispatch یکسان نباشد؛ لازم است قرارداد موردانتظار product/test شفاف شود.

### ۷) مجوز و routeهای کنترل

#### ۷٫۱ کنترل در مسیر JS فعال

- `canBridgeUserUseVoice` در شروع PTT و پس از callback دوباره بررسی می‌شود؛ برای کاربر role/status/permissionهای snapshot را می‌سنجد. Segments با `isSegmentVisibleForBridgeUser` و `canBridgeUserControlPin` پالایش می‌شوند؛ macroها با `canBridgeUserExecuteMacro` پالایش می‌شوند.
- writer نیز مستقل از parser دسترسی را دوباره کنترل می‌کند. `executeSinglePinUpdate` در pin access denied dispatch نمی‌کند؛ `executeBatchPinUpdate` pinهای ممنوع را جدا می‌کند و ممکن است بقیهٔ actionهای مجاز را اجرا کند. گروه در `dispatchResolvedVoicePlan` پیش از batch، invalid/read-only/placeholder عضو را بررسی می‌کند و از آن گروه batch نمی‌فرستد.
- route دکمهٔ دستی می‌تواند به مسیر عادی single/batch برسد؛ `VoiceCommandButton/utils.ts` action پین معتبر را می‌سنجد، اما semantic voice layer یک approval چالشیِ یک‌بارمصرف برای actuator اعمال نمی‌کند.

#### ۷٫۲ مسیر ادامه پس از حذف task

`buildCurrentAlwaysOnConfig()` route snapshot را فقط برای local closed mode و user دارای voice permission می‌سازد. Host از URL اتصال Local WebSocket (port 81) استخراج می‌شود؛ expiry از نشست auth می‌آید؛ اگر مقدار معتبر نباشد plan با expiry صفر عملاً نامعتبر است. segments/macroها پیش از ساخت route فیلتر می‌شوند.

`buildNativeVoiceRoutes()` فقط خروجی دیجیتال ESP32 با pin در بازهٔ ۰..۱۲۷ را می‌پذیرد؛ placeholder، read-only، analog output و pin نامعتبر حذف می‌شوند. route روشن/خاموش برای segment/group از phraseهای متعدد ساخته می‌شود. ماکرو فقط در صورت ساده‌بودن تمام actionها (pin دیجیتال، state صریح، بدون HTTP، شرط، `powerToggle` و analog/target value) وارد می‌شود؛ یک عضو نامعتبر، کل macro route را رد می‌کند. phrase فرمان سفارشی نیز اگر action نامعتبر/غیرقابل flatten باشد، به route تبدیل نمی‌شود؛ actionهای تکراری pin در یک route رد می‌شوند. negation/status-question خاص هم در `add()` رد می‌شوند.

این compile-time allow-list، حد مسیر بسته را تنگ‌تر از manual dispatch می‌کند؛ اما proof فیزیکی، permission model مستقل از JS، یا approval کاربر در لحظهٔ هر تغییر نیست. Snapshot در حافظهٔ static `ClosedVoiceDispatch` است، نه دفتر ذخیرهٔ durable. comment سازنده صریح است که process death capability snapshot را revoke می‌کند؛ بعد از restart فرایند، فرض «ادامهٔ native route بدون بارگذاری مجدد config» نکنید.

### ۸) از transcript تا برد: چه چیزی واقعاً «موفق» است؟

#### ۸٫۱ مسیر JS و transport عادی

`dispatchResolvedVoicePlan` برای یک segment `handleSetPinState` و برای group/custom معمولاً `handleBatchPinState` را با origin=`"voice"` فراخوانی می‌کند. `executeBatchPinUpdate` مجوز را per-pin بررسی، duplicateها را به map می‌برد، digital/analog را از هم جدا می‌کند و final state محلی را فقط در صورت موفقیت sync (و سالم‌بودن token/state snapshot) اعمال می‌کند.

`LiveDeviceSyncAdapter` ترتیب انتخاب transport را BLE → Local WebSocket → MQTT می‌سنجد؛ اگر WebSocket unavailable باشد MQTT را انتخاب می‌کند، اما اگر `send()` روی transport انتخاب‌شده throw کند، قرارداد کد از retry روی transport دیگر خودداری می‌کند. Cloudflare persistence در مسیرهایی که باید انجام شود جدا و عمدتاً asynchronous است. `IDeviceSyncPort` صریح می‌گوید `true` یعنی transport send پذیرفته شده، نه PUBACK/اجرای فیزیکی.

برای batch ترکیبی analog/digital، `executeBatchPinUpdate` dispatchهای analog و digital را موازی می‌کند و نتیجه را بعداً `every(Boolean)` می‌گیرد؛ اگر یکی false شود، تغییرهای transportی که قبلاً پذیرفته شده‌اند rollback/compensate نمی‌شوند. بنابراین «یک عبارت منطقی»، «یک dispatch batch» و «تغییر اتمیک همهٔ خروجی‌های فیزیکی» یک مفهوم نیستند. `handleBatchPinState` هم برای بعضی permission denialها می‌تواند زیرمجموعهٔ مجاز را بفرستد. این موضوع با claim بستهٔ native که composite نامعتبر را پیش از send رد می‌کند فرق دارد.

#### ۸٫۲ route بستهٔ native

`ClosedVoiceDispatch` فقط IPv4 RFC1918 (10/8، 172.16/12، 192.168/16) را می‌پذیرد، Network شیء ثبت‌شده را با شبکهٔ جاری تطبیق می‌دهد و expiration را با clock سیستم می‌سنجد. socket ثابت `ws://host:81` روی همان `Network` ساخته می‌شود؛ prewarm فقط handshake/اتصال را گرم می‌کند و payload ارسال نمی‌کند.

هنگام dispatch: phrase exact/فول‌شده بررسی می‌شود؛ fallback محدود 0.78 با token-count برابر و فاصلهٔ ambiguity=0.08 دارد؛ اگر candidateها payloadهای متفاوت بسازند، ارسال را لغو می‌کند. بعد از اتصال `client_hello` و سپس `get_state` می‌فرستد؛ برای هر pin، وجود کلید در `state_sync.states` را می‌سنجد؛ در صورت وجود، payload واحد `set_state` یا `batch_state` را می‌فرستد. تکرار همان payload تا ۲٫۵ ثانیه drop، wait dispatch حدود ۳٫۵ ثانیه timeout و prewarm بدون payload حداکثر حدود ۴٫۵ ثانیه نگه داشته می‌شود.

وجود state key، پاسخ `state_sync` یا پایان `WebSocket.send()` به معنی ACK فرمان، مقدار واقعی خروجی، سالم‌بودن relay، بسته‌شدن قفل یا وضعیت interlock نیست. در کد closed route ارسال انجام می‌شود و notification می‌گوید «فرمان به اتصال محلی ارسال شد»؛ protocol ACK فیزیکی در این مسیر نشان داده نشده است.

#### ۸٫۳ مرز ایمنی مشترک

`docs/AI-HARDWARE-ACTION-BOUNDARY.md` می‌گوید production transportها هنوز به approval queue یک‌بارمصرف/guard آزمایشی وصل نشده‌اند، origin انتهابه‌انتها حفظ نمی‌شود و health/interlock فیزیکی در protocol حاضر اثبات نمی‌شود. origin=`voice` در بعضی application callها وجود دارد، ولی Local WebSocket payload موجود origin را encode نمی‌کند. پس هیچ‌یک از conversation guard، speaker matcher، GPIO validation، state sync یا Cloudflare persistence را با interlock فیزیکی/تأیید ایمن فرمان برابر نگیرید.

### ۹) ذخیره، نگهداری و پاک‌سازی داده

| داده | محل/چرخهٔ قابل‌مشاهده در سورس | حد استنتاج |
|---|---|---|
| تنظیمات محلی صوتی | `usePreferencesStore` با `idlePreferenceStorage` و mirror/KV، به‌علاوهٔ mirror تنظیمات لازم در Android `SharedPreferences`. `alwaysOnVoiceEnabled` default=true؛ `alwaysOnContinueWhenAppClosed` default=false. | نبودن آن‌ها در shared personalization/backup مشخص، به‌تنهایی سیاست retention کل سیستم‌عامل را تعریف نمی‌کند. |
| فرمان‌های تعریف‌شده | `voiceCommandJournal.ts`: localStorage scopeشده به Worker/endpoint و user، pending edits/tombstones، در خطای storage نسخهٔ volatile؛ `voiceCommands` در Cloudflare mapper و dashboard backup `espConfig` حاضر است. | phrase/action config با متن صوتی ضبط‌شده یکی نیست؛ backup فرمان‌ها را می‌تواند حمل کند. |
| transcript دستی | session buffer/helper و eventهای native؛ React store `voiceTranscript` موقت است. در `partialize` تنظیمات صوتی این state transcript به‌عنوان preference ذخیره نشده است. | API سیستم‌عامل/مرورگر خارج از این کد می‌تواند سیاست دیگری داشته باشد. |
| transcript always-on | از native listener به JS handler می‌رسد؛ اگر UI/listener قابل‌استفاده نباشد و ادامه مجاز باشد، candidate به closed route می‌رود. `PREF_PENDING_TRANSCRIPTS` تعریف شده، ولی `drainPendingTranscripts()` آن را remove می‌کند و آرایهٔ خالی برمی‌گرداند؛ نوشتن transcript به آن در مسیر بررسی‌شده پیدا نشد. | این نتیجه را به SpeechRecognizer سیستم، مرورگر یا پیاده‌سازی iOS ناموجود تعمیم ندهید. |
| PCM PTT Sherpa | `ManualPcm` در RAM تا ۱۲ ثانیه، سپس در `SherpaPushToTalk.run()` پس از transcription نمونه‌ها با صفر پر می‌شوند. | Vosk/SpeechRecognizer داخل dependency/OS است و این صفرکردن به آن‌ها سرایت نمی‌کند. |
| PCM speaker enrollment | آرایهٔ `captured` تا ۴٫۵ ثانیه و حدود ۵٫۲ ثانیه مهلت capture برای embedding استفاده می‌شود؛ فایل PCM خام در مسیر ذخیره‌سازی نوشته نمی‌شود. در تابع enrollment بررسی‌شده، پاک‌سازی صریح همین آرایه قبل از خروج دیده نشد. | صفرکردن نشدن heap buffer به معنی ذخیرهٔ durable نیست؛ اما lifecycle حافظه برای حریم خصوصی/آزمایش امنیتی باید جدا بررسی شود. |
| پروفایل speaker | `filesDir/speaker_verification/profiles.json`: نام، embedding نمونه‌ها، centroid، spread و timestamps. فایل atomic write می‌شود. | در کد مورد بررسی رمزنگاری مستقل فایل/embedding مشاهده نشد؛ private app directory را با encryption تضمین‌شده یا حذف خودکار برابر نگیرید. |
| مدل گفتار | Vosk/Sherpa در فضای داخلی app پس از انتخاب ZIP/پوشه؛ Silero می‌تواند asset یا model user باشد. | source repository به‌تنهایی ثابت نمی‌کند کدام مدل در APK/user device نصب است. |

**پاک‌سازی مهم:** `SpeakerVerification.deleteModel()` فایل ONNX و metadata مدل را حذف می‌کند، اما `profiles.json` را حذف نمی‌کند؛ حذف مدل به‌تنهایی پاک‌کردن embeddingهای نام‌دار نیست. برای حذف دادهٔ پروفایل، delete/reset پروفایل‌ها مسیر جداست؛ این رفتار را در متن UI/privacy policy صریح کنید و با حذف مدل یکی ندانید.

### ۱۰) ورود مدل و حد اعتماد فایل

| خانواده | اعتبارسنجی در سورس | مواردی که احراز نمی‌شود |
|---|---|---|
| Vosk | SAF ZIP/پوشه؛ traversal/مسیر مطلق رد؛ عمق مسیر/تعداد entry محدود؛ حداکثر expanded size=1,500,000,000 bytes و 30,000 entry؛ پیدا کردن ریشه تا عمق محدود؛ بررسی وجود ساختار V1/V2، graph و `model.json`؛ انتقال به فضای خصوصی. زبان از نام archive/پوشه حدس زده می‌شود. | Vosk import در مسیر بررسی‌شده upstream signature/hash ثابت ندارد؛ برچسب `fa-IR` از نام، زبان واقعی مدل را ثابت نمی‌کند؛ سقف ۱٫۵ GB لزوماً برای هر گوشی امن/قابل‌جا نیست. |
| Sherpa | staging ZIP/پوشهٔ مشابه؛ `SherpaModelStore.install` دقیقاً یک دایرکتوری با `tokens.txt` و نام‌گذاری graphهای ONNX برای CTC یا RNNT می‌خواهد؛ ID تصادفی hex، engine/model انتخاب جدا. | ساختار و extension/content-name، منشأ معتبر یا سازگاری کامل مدل را ثابت نمی‌کند. JNI model load ممکن است fail شود؛ hash/publisher trust در route import بررسی‌شده دیده نشد. |
| Silero VAD | فقط v6.3 یا v5.1.2 با اندازه و SHA-256 pin‌شده؛ هم `prepareSileroAsset` و هم `SileroVadGate.installModel` verify می‌کنند؛ نصب از temp و rename انجام می‌شود. | وجود مدل/نسخهٔ pin‌شده کیفیت تشخیص روی اتاق/گوشی را ثابت نمی‌کند. |
| Speaker embedding | حد اندازهٔ 256 KiB تا 85 MiB؛ header protobuf-style، رد چند فرمت شناخته‌شده و تلاش بارگذاری extractor/dim=64..1024 قبل از نصب؛ SHA-256 در metadata نگهداری می‌شود. | hash metadata fingerprint همان فایل است، نه امضای ناشر/allow-list. header + loader validation، مقاومت امنیتی مدل ONNX ناشناس را ثابت نمی‌کند. |

نکته: مسیر Import با file picker صریح کاربر شروع می‌شود و این audit هیچ فایلی را نصب/اجرا نکرده است. این جدول صرفاً contractهای parser/generator را ثبت می‌کند؛ توصیهٔ آن این است که فایل مدل از منبع مورداعتماد باشد، نه اینکه فرمت‌سنجی فعلی را signature verification معرفی کند.

### ۱۱) ریسک‌ها/نقاطی که باید صریح‌تر از ادعاهای قابلیت نوشته شوند

موارد H-1 تا M-2 در بخش یافته‌های اولویت‌دار قبلی همچنان برقرارند. افزوده‌های زیر از خواندن دقیق‌تر implementation به دست آمده‌اند؛ هیچ‌کدام با runtime آزمایش نشده‌اند:

#### M-3 — score نامزدها confidence مدل گفتار نیست

**اثر:** متوسط برای ادعای دقت/رفتار N-best · **اطمینان سورسی:** زیاد

Vosk alternativeها در parser به رشته تبدیل می‌شوند و score اجرا از شباهت همان رشته به phrase/نام دستگاه می‌آید. `executeVoiceCommandFromCandidates` مقدار 0.94 را برای fast accept و اختلاف 0.06 را برای ارتقای candidate دارد؛ این عدد posterior ASR نیست. هیچ probability یا acoustic confidence از provider به این تابع ورودی داده نمی‌شود. نام‌گذاری «confidence-aware» در comment function را به «احتمال درست‌بودن transcript» تفسیر نکنید؛ برای ادعای کالیبره‌شده باید confidence واقعی ASR و ارزیابی مجموعهٔ دادهٔ برچسب‌خورده اضافه شود.

#### M-4 — macro سفارشی در PTT و closed route معنای یکسانی ندارد

**اثر:** متوسط برای پیش‌بینی action · **اطمینان سورسی:** زیاد

Closed route با allow-list ساده فقط macro دیجیتال/بدون شرط را قبول می‌کند. PTT در `collectCustomCommandActions` macro را به `targetPin` و `actionOn ?? true` flatten می‌کند؛ توصیف `MacroAction` شامل HTTP، conditions، analog mode، target value، `powerToggle` و effect است ولی این تابع آن semantic کامل را به موتور macro نمی‌سپارد. پیش از اتکا به phraseی که به macro چندمرحله‌ای/شرطی اشاره می‌کند، رفتار مورد انتظار PTT را تعیین و contract test با actionهای ترکیبی اضافه کنید.

#### M-5 — موفقیت batch الزاماً اتمیک نیست

**اثر:** زیاد برای تصور «همه یا هیچ» · **اطمینان سورسی:** زیاد

مسیر native closed payloadهای نامعتبر/مبهم را پیش از یک send رد می‌کند؛ مسیر JS/`executeBatchPinUpdate` می‌تواند permission denial را per-pin فیلتر کند و batch analog/digital را به چند transport call موازی بشکند. شکست یک عضو rollback اعضای ارسال‌شده را تضمین نمی‌کند. عبارت موفقیت UI، truthy transport result، تغییر optimistic store و ACK فیزیکی چهار سطح متفاوت‌اند؛ protocol فعلی اتکاپذیری/اتمی‌بودن همهٔ گروه را اثبات نمی‌کند.

#### M-6 — حذف مدل speaker، embeddingهای پروفایل را حذف نمی‌کند

**اثر:** متوسط/بالا برای پاک‌سازی دادهٔ زیستی · **اطمینان سورسی:** زیاد

`deleteModel()` فقط `speaker_embedding.onnx` و `model_meta.json` را حذف می‌کند. `profiles.json` و vectorهای مربوط به افراد در این مسیر باقی می‌مانند؛ پاک‌سازی پروفایل API/UI جداگانه دارد. enrollment PCM نیز در memory buffer نگهداری و در مسیر بررسی‌شده به فایل نوشته نمی‌شود، اما صفرکردن صریح آن buffer دیده نشد. flow حذف داده باید مدل، پروفایل‌ها و دادهٔ موقت حافظه را جدا توضیح دهد.

#### M-7 — اعتبارسنجی مدل‌های Vosk/Sherpa را با provenance/امضای ناشر اشتباه نگیرید

**اثر:** متوسط برای زنجیرهٔ اعتماد فایل مدل · **اطمینان سورسی:** متوسط تا زیاد

Vosk ساختار فایل‌ها را می‌سنجد و Sherpa شکل فایل/graph را؛ Silero SHA pin دارد و speaker embedding loader/header قوی‌تری دارد. برای Vosk/Sherpa hash یا signature upstream در import بررسی‌شده پیدا نشد. این به‌تنهایی اثبات exploit نیست، ولی «مدل معتبر/فارسی/از ناشر اصلی» از directory layout یا پسوند فایل نتیجه نمی‌شود.

#### M-8 — guard فارسی دامنهٔ محدود و وابسته به transcript است

**اثر:** متوسط برای false accept/false reject · **اطمینان سورسی:** زیاد

نفی/شرط/روایت از مجموعهٔ واژه‌های صریح و transcript ASR استخراج می‌شود؛ نه از معنای آکوستیک/نحوی کل جمله. تغییر گویش، صرف فعل تازه، تصحیح نادرست ASR، اسم دستگاهی که واژهٔ guard را دارد یا phraseهای مبهم می‌توانند نتیجه را تغییر دهند. تست با چند رشتهٔ ثابت coverage قواعد را نشان می‌دهد، نه recall/precision در مکالمهٔ واقعی. متن UI بهتر است «برخی الگوهای شناخته‌شده را فیلتر می‌کند» بگوید، نه «هر پرسش/نفی را قطعاً می‌فهمد».

### ۱۲) ماتریس شواهد و آزمون‌هایی که در این turn اجرا نشدند

| فایل/گروه | چیزی که از سورس/تست قابل اثبات است | چیزی که ثابت نمی‌شود | وضعیت این turn |
|---|---|---|---|
| `tests/prepare-android-generators.test.mjs`، `tests/always-on-vosk-contract.test.mjs` | assert روی محتوای فایل تولیدشده، Vosk-only worker، wake/endpoint/route symbols و metric hooks. | build Android موفق، runtime service، plugin registration در APK یا ASR واقعی. | فقط متن خوانده شد؛ اجرا نشد. |
| `tests/voice-far-field-pipeline.test.mjs`، `tests/always-on-voice-range.test.mjs` | قرارداد helper/DSP/range و پاره‌ای مرزهای معماری source. | distance واقعی ۵ یا ۱۰ متر، room acoustics، false wake یا first-word clipping. | فقط متن خوانده شد؛ اجرا نشد. |
| `tests/voice-battery-accuracy.test.mjs` | batching/idle gate، عددهای endpoint، helperهای DSP/telemetry و persistence معماری را assert می‌کند. | mAh/hour، CPU profile، دمای گوشی، OEM kill rate یا دوام واقعی. | فقط متن خوانده شد؛ اجرا نشد. |
| `tests/voice-fallback-recovery.test.mjs`، `tests/voice-worklet-and-matching.test.mjs` | نمونه‌های string matching، intent، worklet/fallback و بعضی candidateها. | کیفیت ASR از میکروفون/مدل واقعی یا prevalence false matches. | فقط متن خوانده شد؛ اجرا نشد. |
| `tests/voice-durability.test.mjs`، `tests/voice-settings.test.mjs` | migration/storage journal و حالت‌های status/فرم تنظیمات در دادهٔ mock. | ذخیره‌سازی واقعی WebView/Android روی دستگاه upgradeشده یا permission UI. | فقط متن خوانده شد؛ اجرا نشد. |
| `tests/speaker-verification.test.mjs` | generated endpoint symbols و چند مقدار/رابطهٔ threshold محاسبهٔ Smart Mode. | احراز هویت زیستی، FAR/FRR، attack/replay resistance یا calibration مدل روی اعضای خانواده. | فقط متن خوانده شد؛ اجرا نشد. |
| `.github/workflows/ios-native-validation.yml` | workflow دستی macOS/Simulator و `ios:prepare`/build Simulator در YAML. | اجرای CI در این turn، signing/IPA، پلاگین speech native یا microphone/fa-IR روی iPhone. | اجرا نشد؛ منبع Swift در checkout یافت نشد. |

### ۱۳) مرزبندی عددهای timing و telemetry

| عدد/metric | مبدأ/پایان واقعی در code path | معنای غیرمجاز |
|---|---|---|
| Always-on recognition latency | از زمان `UtteranceDecoder.begin` روی onset تخمینی تا `commandResult` که Vosk result را تحویل می‌گیرد. | latency از اولین موج صوتی فیزیکی تا actuator یا latency صدور اعلان. |
| Always-on JS queue | از realtime clock قبل از `mainHandler.post` تا شروع runnable روی main thread. | زمان آماده‌شدن MQTT/برد/relay. |
| `native-result-to-action-dispatch` JS log | اختلاف timestamp رویداد native با لحظهٔ پایان handler/resolution در JS، در صورت matched+dispatched. | ACK یا اجرای قطعی دستگاه؛ ممکن است transport نتیجهٔ send-only باشد. |
| Closed action send | اختلاف شروع dispatch تا لحظهٔ پیش از `WebSocket.send(payload)`. | زمان ACK؛ در این نقطه send فقط فراخوانی می‌شود. |
| Android Vosk manual `recognizeLatency` | از ثبت `voskStopRequestedAtMs` هنگام درخواست stop تا callback `onFinalResult`. | کل زمان از pointer-down تا نهایی‌شدن transcript. |
| `getLast...LatencyMs()` | مقدار scalar آخر/atomic counter؛ در این مسیر histogram/نمونه‌گیری آماری یا percentile نداریم. | median/p95، مقایسهٔ قبل‌وبعد یا ادعای بهبود. |

برای ادعای latency انتهابه‌انتها باید timestampهای هم‌ساعت از onset صوت تا acknowledgment واقعی برد/actuator ثبت شوند؛ ASR، JS queue، transport send، firmware receive/apply و state feedback جدا گزارش شوند. هیچ‌کدام از این زمان‌بندی‌ها به‌تنهایی تأیید سخت‌افزاری نیستند.

### ۱۴) حداقل چک‌لیست برای ارزیابی بعدی (بدون اجرای این turn)

- **Consent/privacy:** fresh install، ارتقا از نسخهٔ پیش از migration 16، microphone grant قبلی PTT، نصب/تغییر مدل، `alwaysOnVoiceEnabled=true`، تغییر visibility، قفل صفحه، task removal، notification stop، user-stop و restore را روی دستگاه با log صریح وضعیت mic بررسی کنید.
- **ماتریس engine:** no model / Vosk only / Sherpa only / both with Vosk active / both with Sherpa selected؛ برای هر مورد PTT و always-on را جدا اجرا و status نهایی/native error ثبت کنید. گیت‌های M-1 باید جدا آزموده شوند.
- **ASR/matching:** phraseهای فارسی برچسب‌خورده با speaker/noise/far/near، negation، past tense، question، address، room name مشابه، exact/semantic، wake one-breath/two-breath، no-wake، N-best متعارض و `[unk]`. false accept/reject و FAR/FRR گزارش شوند، نه فقط مثال‌های موفق.
- **Transport/authorization:** role/read-only/group/composite/analog/HTTP/conditional macro، local WS/MQTT/BLE availability، denied partial batch و mixed analog/digital failure در محیط آزمایشگاهی؛ ثبت جداگانهٔ transport send، firmware ACK/state update و نتیجهٔ فیزیکی. از endpoint/credential تولیدی استفاده نشود.
- **Battery/OS:** چند دستگاه/OS/OEM، screen-on/off، charging/15–18%، Power Saver، battery optimization، calls, NS/AGC/AEC available/unavailable؛ طول تست و دورهٔ baseline یکسان باشد و mAh/CPU/temperature اندازه‌گیری شوند.
- **iOS:** source واقعی plugin و registration را قبل از هر تست publishable بیابید؛ سپس permission states، locale `fa-IR`, on-device support و fallback-to-Apple network را در device trace مستقل بسنجید.

## ردّ منابع اصلی

- وب و PTT مشترک: [`useVoiceCommand.ts`](features/iot/hooks/useVoiceCommand.ts#L22)، [`voiceRecognitionHelpers.ts`](features/iot/hooks/voiceRecognitionHelpers.ts#L250)، [`voiceAudioWorklet.ts`](lib/audio/voiceAudioWorklet.ts#L238)
- Android دستی/همیشه‌روشن: [`android-runtime-permissions.mjs`](scripts/native/android-runtime-permissions.mjs#L832)، [`always-on-voice-service.mjs`](scripts/native/always-on-voice-service.mjs#L55)، [`useAlwaysOnVoiceBridge.ts`](features/iot/hooks/useAlwaysOnVoiceBridge.ts#L38)
- native closed route و محدودیت آن: [`nativeVoiceRoutes.ts`](features/iot/services/nativeVoiceRoutes.ts#L13)، [`closed-voice-dispatch.mjs`](scripts/native/closed-voice-dispatch.mjs#L49)
- تطبیق و guard: [`voiceIntentMatching.ts`](features/iot/utils/voiceIntentMatching.ts#L921)، [`VoiceCommandButton/utils.ts`](components/MasterHeader/VoiceCommandButton/utils.ts#L457)
- preferences/journal/config: [`usePreferencesStore.ts`](features/iot/hooks/usePreferencesStore.ts#L280)، [`voiceCommandJournal.ts`](features/iot/services/voiceCommandJournal.ts#L25)، [`cloudflare/mappers.ts`](features/iot/services/cloudflare/mappers.ts#L424)، [`configBackupService.ts`](features/iot/services/configBackupService.ts#L50)
- iOS: [`ios-speech-recognition.ts`](lib/capacitor/ios-speech-recognition.ts#L11)، [`iosVoiceRecognitionHelpers.ts`](features/iot/hooks/iosVoiceRecognitionHelpers.ts#L100)، [`prepare-ios.mjs`](scripts/prepare-ios.mjs#L70)، [`ios-native-validation.yml`](.github/workflows/ios-native-validation.yml#L1)
- speaker & safety policy: [`speaker-verification.mjs`](scripts/native/speaker-verification.mjs#L719)، [`AI-HARDWARE-ACTION-BOUNDARY.md`](docs/AI-HARDWARE-ACTION-BOUNDARY.md#L14)
