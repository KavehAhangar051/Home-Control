# گلوگاه‌های «هوش مصنوعی صوتی» و «فرمان صوتی» — بازرسی هدفمند دقت / سرعت / باتری

| | |
|---|---|
| **تاریخ** | 2026‑12‑26 |
| **نسخهٔ مخزن** | `1.70.0` (native `1.18.7`، versionCode `79274`) |
| **کامیت پایه** | `5d5479d` — `fix(tests): restore VAD contract test declaration` |
| **شاخه** | `arena/7dcb17d7-home-control-dashboard` |
| **دامنه** | مسیر Android‑only «TinyASR + Silero VAD + Wake Word + تطبیق فارسی + dispatch» |
| **نوع** | بازرسی ایستا + اندازه‌گیری هدفمند JS (بدون تغییر رفتار تولیدی) |

این سند مکمل `VOICE_PIPELINE_AUDIT.md` و `VOICE_AI_PHASE0_AUDIT.md` است، اما برخلاف آن‌ها روی **معیارهای محصول** (دقت تشخیص فرمان، دقت عبارت بیدارباش، سرعت اجرا، مصرف باتری) و روی **نسخهٔ فعلی کد** (TinyASR، نه نسل Vosk) تمرکز دارد.

---

## ۰) خلاصهٔ اجرایی — پنج گلوگاهی که بیشترین اثر را دارند

| # | گلوگاه | محور | اثر تخمینی | ریسک تغییر | وضعیت |
|---|---|---|---|---|---|
| **۱** | **KWS واقعی وجود ندارد**: تشخیص عبارت بیدارباش با اجرای کامل موتور ASR انجام می‌شود | باتری + دقت wake + تأخیر | هر «burst» گفتار (تلویزیون، مکالمه، در زدن) یک Session کامل ASR + replay و در بدترین حالت finish re‑decode می‌سازد؛ تا ~۱.۹–۲.۲ ثانیه ASR برای هر رخداد صوتی که به wake نرسد | متوسط (نیازمند مدل KWS فارسی) | [کد] اثبات‌شده |
| **۲** | **مسیر always‑on فریم‌ها را به chunk موتور تجمیع نمی‌کند**، در حالی‌که مسیر PTT این کار را می‌کند | تأخیر + باتری | ۵ برابر (۳۱.۲۵ در برابر ~۶.۲۵ در ثانیه) عبور JNI + ساخت String + parse JSON؛ شروع هر capture با ۲۲ عبور JNI پیاپی برای pre‑roll | پایین (الگوی آماده در PTT) | [کد] اثبات‌شده |
| **۳** | **واژگان «پایان فرمان» ناقص است** (`COMPLETE_COMMAND_ACTIONS`) | تأخیر اجرا | برای فرمان‌هایی مثل «لامپ رو زیاد کن» یا «حالت سینما» end‑point زودگذر فعال نمی‌شود و تا EOU یا تا انتهای پنجرهٔ ۴–۵.۵ ثانیه‌ای منتظر می‌ماند | پایین تا متوسط | [کد] اثبات‌شده |
| **۴** | **هیچ watchdog برای پاسخ WebView نیست** و مسیر dispatch می‌تواند ۵ ثانیه منتظر MQTT بماند | تأخیر + قابلیت‌اطمینان اجرا | اگر WebView در پس‌زمینه throttle/freeze شود، فرمان نه اجرا می‌شود نه fallback می‌گیرد؛ اگر WS محلی نباشد، `await` تا ۵۰۰۰ms | پایین | [کد] اثبات‌شده |
| **۵** | **بودجهٔ context bias سقف ثابت ۶۴ دارد، بدون اولویت‌بندی؛ و پرچم `join` موتور دور ریخته می‌شود** | دقت | در خانه‌های بزرگ، نام تجهیزات انتهای لیست بی‌صدا حذف می‌شود؛ اتصال/جداسازی توکن‌ها به‌جای استفاده از سیگنال موتور با حدس جبران می‌شود | پایین | [کد] اثبات‌شده |

قاعدهٔ کلی که از این بازرسی بیرون می‌آید:

> **گلوگاه در «هوش مصنوعی» نیست، در «مرزها» است**: مرز Java↔Rust (JNI)، مرز Native↔WebView، مرز موتور ASR با نقش KWS، و مرز دو پیاده‌سازی مستقل NLU فارسی (Kotlin و TypeScript). موتور مدل و الگوریتم تطبیق فارسی از بودجهٔ بهینه‌سازی خود عبور کرده‌اند؛ هزینه در عبور از این مرزها خرج می‌شود.

---

## ۱) روش، دامنه و مرز شواهد

### ۱.۱ آنچه در این turn اجرا شد (شواهد مثبت)

```sh
# ۳۶ suite / ۱۴۹ تست مرتبط با voice، wake-word، tinyasr، silero و executor
node --import ./tests/ts-loader.mjs --test \
  tests/voice-*.test.mjs tests/wake-word-contract.test.mjs \
  tests/tinyasr-*.test.mjs tests/silero-vad-rust-contract.test.mjs \
  tests/background-voice-executor-contract.test.mjs
# → tests 149 | pass 149 | fail 0 | suites 34
```

```text
# اندازه‌گیری مستقیم هزینهٔ تطبیق فارسی در JS (Node 22، دسکتاپ)
# ۴۰ سگمنت + ۱۲ فرمان سفارشی + ۲ گروه، حالت conversational + strictConversationGuard
exact device command     warm 54.5 µs   fresh-array 65.0 µs
colloquial device        warm 48.7 µs   fresh-array 59.7 µs
custom command           warm  7.2 µs   fresh-array 10.9 µs
group command            warm 62.9 µs   fresh-array 76.9 µs
no-match chatter         warm  2.1 µs   fresh-array  4.7 µs
human addressed          warm 197.1 µs  fresh-array 189.6 µs
```

**نتیجهٔ مهم:** تطبیق فرمان فارسی در JS **گلوگاه نیست** (میکروثانیه‌ای؛ حتی با ضریب ۱۰–۲۰× کندی روی گوشی ≤ ۴ms). کش‌های `WeakMap` + «content signature» در `VoiceCommandButton/utils.ts` کار خود را می‌کنند.

### ۱.۲ آنچه اجرا نشد (و بنابراین ادعایی دربارهٔ آن نمی‌شود)

- بیلد Gradle/JUnit اندروید، `cargo build` پل Rust، و اجرای روی دستگاه واقعی در این محیط ممکن نبود.
- هیچ عدد تأخیر/باتری *اندازه‌گیری‌شده روی گوشی* در این سند ادعا نمی‌شود؛ هر عدد تخمینی با برچسب **[تخمین]** مشخص شده است.

### ۱.۳ برچسب‌گذاری شواهد

- **[کد]** — مستقیماً از سورس فعلی قابل اثبات است (با ارجاع فایل:خط).
- **[اندازه‌گیری]** — در همین turn اجرا و عدد گرفته شده.
- **[فرضیه]** — استدلال مهندسی معتبر اما نیازمند اندازه‌گیری روی دستگاه.

---

## ۲) نقشهٔ انتها‑به‑انتها و اینکه زمان کجا می‌رود

```text
AudioRecord (16k, mono, PCM16, read=1024 smp/64ms)          audio-foundation.mjs
  └─ AudioFramer → AudioFrame(512 smp = 32ms) + PreRollRingBuffer
       └─ audioQueue (64 فریم = 2s، سیاست drop-oldest)       tinyasr-model-manager.mjs
            └─ TinyAsrSimLoop (تک‌ترد، pin به big core)
                 ├─ STANDBY: StandaloneSileroVad (energy gate + Silero ONNX)
                 │     └─ speechDetected → beginCapture(AWAITING_CUSTOM_WAKE)
                 │           ├─ asrEngine.startSessionWithBias(...)   ← ساخت Session + ۶۴ نشانهٔ bias
                 │           └─ replay ۲۲ فریم pre‑roll (۲۲ عبور JNI)  ← نقطهٔ داغ
                 └─ CAPTURING: هر ۳۲ms → asrEngine.pushFrame(frame)   ← ۳۱.۲۵ عبور JNI/ثانیه
                       ├─ partial → evaluateTranscript → wake (state-only، بدون dispatch)
                       └─ endpoint → finishSession() (full-context re‑decode)
                             └─ SimulatedCommandGuard (Kotlin) ──────────┐
                                                                        ├─ دو NLU مستقل
                             proposal (Capacitor event) ────────────────┘
                                  └─ JS bridge: executeVoiceCommand (TypeScript NLU)
                                        └─ evaluateVoiceCommandSafety (fail-closed)
                                              └─ handleSetPinState → local WS | MQTT | BLE
```

**تخصیص تقریبی زمان تا اجرای فیزیکی** (برای فرمان موفق در حالت always‑on) **[تخمین]**:

| مرحله | سهم | قابل کاهش؟ |
|---|---|---|
| سکوت پایانی برای end‑point (`COMMAND_SILENCE_ENDPOINT_MS=500` / partial‑quiet `350`) | ~۰.۵–۰.۹s | فقط با تغییر سیاست endpoint؛ ریسک بریدن فرمان |
| EOU/timedOut وقتی فرمان با فعل «ناشناخته» تمام می‌شود | تا ۴.۰–۵.۵s | **بله — گلوگاه ۳** |
| finish re‑decode + عبور proposal→JS (دو executor + پل Capacitor) | ~۱۰۰–۴۰۰ms | بله (تجمیع JNI، حذف serialize اضافی) |
| تطبیق JS + safety gate | ۰.۰۱–۴ms | خیر (اندازه‌گیری‌شده: ناچیز) |
| transport (WS محلی) | ~۵–۳۰ms | خیر |
| transport وقتی WS محلی نیست و MQTT وصل نیست | تا ۵۰۰۰ms | **بله — گلوگاه ۴** |

---

## ۳) گلوگاه‌های **دقت** (تشخیص فرمان و عبارت بیدارباش)

### A‑1 — عبارت بیدارباش «آکوستیک» نیست؛ خروجی ASR است ⭐

**شواهد [کد]**
- `scripts/native/tinyasr-model-manager.mjs:595` و `:1203` → `Collections.<DedicatedKwsBackend>emptyList()`
- `scripts/native/tinyasr-ptt.mjs:573` → همان
- `scripts/native/wake-word.mjs:839` (`WakeWordModeSelector`): بدون backend، `CUSTOM_PHRASE_VAD_GATED_ASR` با `higherStandbyPowerExpected=true` انتخاب می‌شود
- `scripts/native/voice-orchestrator.mjs:728` → اولین chunk گفتار، `beginCapture(AWAITING_CUSTOM_WAKE)`

**مکانیزم افت دقت**
1. recall عبارت بیدارباش به **درستی رونویسی ASR** گره می‌خورد؛ «هی خانه» باید در partial یا final به شکل قابل تطبیق تولید شود.
2. پنجرهٔ wake محدود است (`DEFAULT_MAX_WAKE_WINDOW_MS=1900`، برای flagship `2200`) و فقط با «سکوت partial ≥ ۱۰۰۰ms» باطل می‌شود (`voice-orchestrator.mjs:414`,`:421`). عبارت دور از میکروفون + دستگاه کند = باطل‌شدن پیش از رسیدن partial.
3. نبود KWS به‌معنی نبود «لایهٔ دوم تأیید» است: هر چیزی که ASR شبیه عبارت بیدارباش بنویسد، wake می‌شود (نرخ false‑wake فقط با تطبیق متنی مهار می‌شود).

**راه‌حل (بدون افت کیفیت)**
- میان‌مدت: افزودن یک `DedicatedKwsBackend` واقعی. **رابط‌ها از قبل وجود دارند** (`DedicatedKwsBackend`, `WakeWordModeSelector`, `WakeWordMode.DEDICATED_KWS`) و فقط باید پیاده‌سازی شود — یعنی تغییر محدود به یک فایل Rust/Kotlin + wiring در `tinyasr-model-manager.mjs:1203`.
- کوتاه‌مدت (بدون مدل جدید): **hysteresis روی VAD** پیش از ساخت Session (بند L‑5) + کاهش هزینهٔ «wake منفی».

**آزمون پذیرش:** روی مجموعهٔ ثابت فارسی: recall wake ≥ ۹۵٪ در ۳ فاصله (۱m / ۳m / ۶m) و FAR ≤ ۱ در ساعت با تلویزیون روشن؛ و «تعداد Session در ساعت» باید با تلویزیون روشن حداقل ۵× کاهش یابد.

---

### A‑2 — بودجهٔ context bias: سقف ثابت ۶۴، بدون اولویت‌بندی ⭐

**شواهد [کد]**
- `features/iot/utils/voiceBiasBuilder.ts:1` → `MAX_BIAS_PHRASES = 64`؛ ترتیب پرکردن: wake + واریانت‌های محاوره‌ای → دستگاه‌ها → گروه‌ها → اتاق‌ها → segments → ۲۲ فعل عمومی (`:55`–`:90`)
- `scripts/native/tinyasr-model-manager.mjs:606`–`:630` → ادغام با `BASE_HOME_BIAS_PHRASES` (۲۳ عبارت) **فقط تا سقف ۶۴**
- `rust/tinyasr-android-bridge/src/lib.rs:203` → `MAX_BIAS_PHRASES = 64` و trim/dedup/cap دوباره در Rust
- وزن bias ثابت: `tinyasr-model-manager.mjs:509` → `DEFAULT_BIAS_WEIGHT = 2.0f`

**اثر**
- در خانهٔ با ۶۰+ نام یکتا (تجهیز + گروه + اتاق)، انتهای لیست **بی‌صدا** حذف می‌شود ⇒ همان تجهیزاتی که کاربر بیشتر از همه صدا می‌زند ممکن است bias نگیرند و خروجی ASR به مترادف محاوره‌ای نزدیک بچسبد و به تطبیق fuzzy سپرده شود.
- با ثابت‌بودن وزن 2.0 و رشد تعداد عبارات، اثر هر عبارت روی logits کاهش می‌یابد ⇒ افت تدریجی دقت با بزرگ‌شدن خانه (دقیقاً همان الگوی «برای برخی تجهیزات کار می‌کند، برای برخی نه»).

**راه‌حل**
1. اولویت‌بندی به‌جای «اول‌آمد اول سرویس»: (الف) wake + واریانت‌ها (همیشه)، (ب) افعال و شکل‌های دستوری (همیشه)، (ج) N تجهیزِ **پرکاربردترین/آخرین‌استفاده‌شده** (از `voiceCommandJournal` که همین حالا وجود دارد)، (د) بقیه.
2. در نظر گرفتن `targetCount` در انتخاب وزن: `weight = clamp(2.0 + k·log(n))` یا حداقل کاهش وزن با رشد لیست.
3. اگر لیست از سقف گذشت، به‌جای حذف بی‌صدای انتهای لیست، سقف Rust را (همراه با تست قراردادی آن) به مقدار بزرگ‌تری مثل ۱۲۸ ببر و هزینهٔ آن را با RTF اندازه‌گیری کن؛ در موتور TinyASR لیست bias روی `set_context_phrases` می‌نشیند و هزینهٔ هر عبارت اضافه باید سنجیده شود، نه حدس زده شود.

**هشدار قراردادی:** `tests/voice-bias-and-bridge-contract.test.mjs:67` روی `phrases.length === 64` assert دارد؛ هر تغییری باید تست را هم به‌روز کند.

---

### A‑3 — پرچم `join` موتور دور ریخته می‌شود ⇒ جبران با حدس ⭐

**شواهد [کد]**
- `rust/tinyasr-android-bridge/src/lib.rs:418`–`:436`: برای هر واژه، در صورت `w.join` فیلد `"join":true` صادر می‌شود.
- `scripts/native/tinyasr-engine.mjs:287` (`parseWords`): فقط `text`, `start`, `end` خوانده می‌شود؛ `join` **نادیده** می‌شود.
- `scripts/native/tinyasr-engine.mjs:993` (`joinWords`): همیشه با فاصله می‌چسباند.

**اثر:** موتور به ما می‌گوید «این واژه با واژهٔ قبلی یک واحد است» (مثل ترکیبات فارسی/نام تجهیزات)، ولی ما آن را با فاصله مصنوعی تبدیل به دو توکن می‌کنیم. شاهد غیرمستقیم این افت: در TS دو لایهٔ جبران برای همین موضوع وجود دارد (`splitGluedPersianTokens`, tier «boundary shift» در `PersianWakePhraseMatcher.matchBoundaryShift`).

**راه‌حل:** `TinyAsrWordEvent` یک فیلد `join` بگیرد، `joinWords` هنگام `join=true` فاصله نگذارد، و لایه‌های fuzzy به‌عنوان fallback باقی بمانند. ریسک پایین؛ سود مستقیم روی نام‌های ترکیبی و کاهش اتکا به تطبیق fuzzy (که خودش منبع false‑match است).

---

### A‑4 — دو NLU موازی؛ NLU ضعیف‌تر اول اجرا می‌شود ⭐

**شواهد [کد]**
- Kotlin: `scripts/native/voice-orchestrator.mjs:214`–`:318` (`SimulatedCommandGuard`) — فهرست توکن‌های negation/question/conditional/narrative با تطبیق **توکنی**.
- TS: `features/iot/utils/voiceIntentMatching.ts` + `VoiceCommandButton/utils.ts` — استخراج بند محاوره‌ای (`extractConversationalStateClauses`)، تفکیک بند منفی/سؤالی، پوشش کلمات خنثی، امتیازدهی fuzzy.
- ترتیب اجرا: Kotlin اول و **fail‑closed** ⇒ هر فرمانی که NLU سادهٔ Kotlin رد کند، هرگز به NLU دقیق‌تر TS نمی‌رسد (`voice-orchestrator.mjs:1012` (`validateAndSimulate`)).

**واگرایی دقیق دو پیاده‌سازی (نه فقط «تفاوت سلیقه»):**

| قاعده | Kotlin (`SimulatedCommandGuard`) | TS (`shouldIgnoreConversationalSpeech`) |
|---|---|---|
| توکن `نه` / `نخیر` | در `NEGATION_TOKENS` → **رد قطعی** | در `NEGATION_WORDS` **نیست** (`voiceIntentMatching.ts:184`) → رد نمی‌شود |
| توکن‌های سؤالی | `چی`, `چند`, `کجا`, `کی`, … → **رد قطعی و بی‌قید** | فقط اگر «سؤالی + حالت‌نما + بدون فعل عملی» باشد (منطق سه‌شرطی) |
| نقش جمله | بی‌توجه به بند؛ یک توکن کافی است | تفکیک بند با حفظ اندیس‌ها (`voiceIntentMatching.ts:1116`، کامنت خط `1125`) |

**نمونهٔ واقعی افت — با اجرا تأیید شد [اندازه‌گیری]:** روی یک context واقعی (یک سگمنت، حالت conversational + `strictConversationGuard` + `wakeTriggered`) خروجی TS این است:

```text
"نه، لامپ پذیرایی رو روشن کن"                → matched=true  kind=segment  dispatched=1
"چند لحظه دیگه لامپ پذیرایی رو خاموش کن"      → matched=true  kind=segment  dispatched=1
"لامپ پذیرایی رو روشن نکن"                   → matched=false dispatched=0   ← نفی واقعی، توسط خود TS رد می‌شود
```

یعنی دو جملهٔ اول در Kotlin با `negation_rejected` و `question_rejected` می‌میرند و هرگز به TS نمی‌رسند، در حالی که TS آن‌ها را فرمان معتبر می‌داند — و جملهٔ سوم نشان می‌دهد حذف ردِ توکنی Kotlin، دروازهٔ ایمنی را باز نمی‌کند چون TS خودش نفی واقعی را می‌گیرد (مشروط به نگه‌داشتن فیلتر سخت برای مسیر بدون WebView).

نکتهٔ مهم: این واگرایی در مسیر PTT هم هست (`tinyasr-ptt.mjs:227` → `commandGuard.evaluate`)، و هیچ **تست parity** بین دو پیاده‌سازی وجود ندارد؛ فقط شمارندهٔ `rejectedCommandCount` و `recentRejections` (۱۶ مورد آخر) برای عیب‌یابی باقی می‌ماند.

**راه‌حل پیشنهادی (بدون حذف ایمنی)**
- Kotlin نقش «فیلتر ایمنی سخت» را فقط برای الگوهای واقعاً خطرناک نگه دارد (سؤال/شرط/نقل خاطره) و موارد مرزی (negation توکنی) را به‌صورت **پرچم** (`suspectReason`) پاس بدهد تا TS با منطق بندی خودش تصمیم بگیرد.
- برای مسیر «بدون WebView» (background executor) همان فیلتر سخت Kotlin بماند — آن‌جا NLU دوم وجود ندارد.
- سپس یک **تست parity** روی یک corpus فارسی مشترک: هر دو پیاده‌سازی باید روی «فرمان‌های مجاز» یکسان تصمیم بگیرند.

---

### A‑5 — حسگر «حساسیت گوش‌دادن همیشگی» به موتور صدا وصل نیست (knob مرده)

**شواهد [کد]**
- `features/iot/hooks/usePreferencesStore.ts:120` و `:487` → `alwaysOnSensitivity: "quiet" | "balanced" | "noisy"`
- هیچ متد plugin متناظر وجود ندارد؛ فهرست کامل متدها: `lib/capacitor/tinyasr-simulation.ts:247`–`:541`
- آستانه‌های VAD **ثابت** هستند: `scripts/native/silero-vad-rust.mjs:179`–`:205` (`0.30f` / `0.22f` / `ENERGY_GATE_MIN_RMS 0.0025f` / `ENERGY_GATE_RATIO 2.2f`)
- اسلایدر «حساسیت بیدارشدن» در UI (`features/settings/components/android-section/VoiceCommandsAndroidSection.tsx:683`) در واقع `wakeWord.sensitivity` را ذخیره می‌کند (که فقط روی نسبت fuzzy در `PersianWakePhraseMatcher` اثر دارد)

**اثر:** کاربری که در محیط شلوغ false‑wake می‌گیرد یا در فاصلهٔ دور wake نمی‌شود، هیچ راه مؤثری برای تنظیم دروازهٔ آکوستیک ندارد؛ راهنمای `docs/VOICE-AI-GUIDE.md` هم او را به همین تنظیم بی‌اثر ارجاع می‌دهد.

**راه‌حل:** یک متد `setVadProfile(profile)` در plugin + نگاشت به سه پروفایل مشخص (آستانه‌های on/off، `ENERGY_GATE_*`, و `SPEECH_ENERGY_*` در orchestrator)؛ یا حذف کامل این تنظیم و اصلاح مستندات. (پروفایل‌ها باید در تست کنتراتی ثبت شوند تا رگرسیون نکنند.)

---

### A‑6 — سیگنال اطمینان و N‑Best وجود دارد، اما به مسیر تولیدی وصل نیست

**شواهد [کد]**
- `executeVoiceCommandFromCandidates` (با منطق promotion و جلوگیری از dispatch دوباره) در `components/MasterHeader/VoiceCommandButton/utils.ts:1815` پیاده و تست شده — اما **فقط** در تست‌ها و بنچمارک استفاده می‌شود (`tests/*`, `benchmarks/condition-studio.bench.mjs`). مسیر تولیدی: `features/iot/hooks/useTinyAsrLiveBridge.ts:607` → `executeVoiceCommand` تک‌کاندید.
- `confidence` در proposal عملاً ثابت است: `1.0f` در حالت عادی و `0.5f` در fallback early‑wake (`voice-orchestrator.mjs:990`, `:1004`, `:967`).
- `rust/tinyasr-android-bridge/src/lib.rs:418` فقط `text/start/end/join` صادر می‌کند (موتور در این rev امتیاز واژه نمی‌دهد) و `EOU` احتمال دارد (`"p"`).

**راه‌حل (بدون توهم دقت)**
- از آنچه موتور واقعاً می‌دهد اطمینان بساز: احتمال EOU، شمار partialهای پایدار، و «آیا متن نهایی با partial منطبق بود» → `confidence` واقعی به‌جای ثابت ۱.۰.
- اگر موتور در آینده n‑best داد، payload proposal را با `candidates[]` گسترش بده تا مسیر تست‌شدهٔ N‑Best روشن شود (تغییر ۲ فایل + تست).

---

## ۴) گلوگاه‌های **تأخیر** (مخصوصاً «اجرای فرمان تشخیص‌داده‌شده»)

### L‑1 — always‑on فریم‌ها را قبل از عبور JNI تجمیع نمی‌کند؛ PTT می‌کند ⭐⭐

**شواهد [کد]**
- PTT (الگوی درست): `scripts/native/tinyasr-ptt.mjs:45`–`:47`
  ```java
  // Coalesce 32ms capture frames into the engine's native chunk before crossing
  // JNI/JSON. No audio is dropped; the trailing partial chunk flushes on finish.
  private float[] pendingSamples = new float[4096];
  ```
  و `:139`–`:160` + `:181`–`:205` (`pushPending` با `targetSamples = chunkMs*16`).
- always‑on (الگوی پرهزینه): `scripts/native/voice-orchestrator.mjs:789`
  ```java
  snap = asrEngine.pushFrame(frame);      // هر ۳۲ms، بدون تجمیع
  ```
  و **بدتر**، شروع هر capture: `:769`–`:777` → ۲۲ فریم pre‑roll، هر کدام یک `pushFrame` مستقل.
- هزینهٔ هر عبور: `rust/tinyasr-android-bridge/src/lib.rs:845`–`:859` → `get_float_array_region` + `session.push` + `events_to_json` + `env.new_string` (تخصیص String) + در سمت Java، `TinyAsrEventParser.parseEvents` (parse کامل JSON) در `tinyasr-engine.mjs:885`–`:898`.

**محاسبهٔ ساده**

| | always‑on فعلی | با تجمیع تا chunk فرضی ۱۶۰ms |
|---|---|---|
| عبور JNI در هر ثانیهٔ شنود | ۳۱.۲۵ | ۶.۲۵ |
| عبور JNI در شروع هر capture (pre‑roll ۷۰۴ms) | ۲۲ | ۱ |
| تخصیص String + parse JSON | همان نسبت | ÷۵ |

**اثر روی تأخیر:** کاهش jitter روی ترد صوتی (که تنها ترد پردازش است) و کاهش زمان «شروع capture» که مستقیماً در latency wake نشسته است.
**اثر روی باتری:** کاهش کار CPU به‌ازای هر ثانیهٔ فرمان و کاهش GC.

**ریسک و کنترل:** باید ثابت شود `Session::push` نسبت به طول بلوک بی‌طرف است (ساختار خروجی `Event`/`Word` مستقل از اندازهٔ بلوک). **پذیرش:** روی WAV ثابت، متن نهایی و ترتیب partialها بیت‌به‌بیت یکسان باشد + JUnit موجود سبز بماند. اگر موتور به بلوک‌های chunk‑aligned حساس بود، همان `chunkMs` استفاده شود (مثل PTT).

---

### L‑2 — واژگان «پایان فرمان» ناقص است ⇒ دم تأخیر چندثانیه‌ای ⭐⭐

**شواهد [کد]**
- `scripts/native/voice-orchestrator.mjs:441`–`:446`:
  ```java
  "روشن", "روشنش", "روشنشو", "خاموش", "خاموشش", "خاموششو",
  "فعال", "فعالش", "غیرفعال", "غیرفعالش", "وصل", "قطع",
  "باز", "بازش", "بسته", "ببند", "ببندش", "بزن", "اجرا"
  ```
- end‑point زودگذر مشروط است: `:860`–`:868` → فقط اگر `hasCompleteCommandAction(lastPartialTranscript)` (یعنی آخرین توکن یا «فعل + کن»).
- در غیر این صورت منتظر `snap.isEndOfTurnDetected()` یا `timedOut = commandWindowMs` می‌ماند؛ و پنجرهٔ فرمان بین ۴۰۰۰–۵۵۰۰ms است (`scripts/native/device-compute-profile.mjs:236`,`:243`,`:251`).

**موارد بیرون‌مانده (نمونه):** «زیاد»، «کم»، «بیشتر»، «کمتر»، «بالا»، «پایین»، «تنظیم»، «افزایش»، «کاهش»، و **همهٔ فرمان‌های سفارشی** («حالت سینما»، «بریم خواب»). برای این‌ها end‑point زودگذر هرگز fire نمی‌شود.

**اثر:** برای زیرمجموعه‌ای از فرمان‌ها، تأخیر پرسپچوال از ~۰.۵s به «EOU یا ۴–۵.۵s» می‌پرد — دقیقاً همان چیزی که کاربر به‌عنوان «کند اجرا می‌شود» تجربه می‌کند؛ و در end‑of‑turn ضعیف، فرمان ممکن است با timeout بریده شود.

**راه‌حل سه‌لایه**
1. گسترش واژگان با افعالی که به‌عنوان **توکن پایانی** بی‌ابهام‌اند (`زیاد`, `کم`, `بیشتر`, `کمتر`, `بالا`, `پایین`, `تنظیم`).
2. «تصمیم پایان» فقط به فعل تکیه نکند: معیارهای مکمل → (الف) partial پایدار (دو partial یکسان متوالی)، (ب) احتمال EOU بالای آستانهٔ دوم (مثلاً ۰.۳۵ به‌جای فقط >۰.۵ در `isEndOfTurnDetected`)، (ج) «آیا متن partial دقیقاً یکی از فرمان‌های سفارشی یا الگوی `تجهیز + فعل` است» — با همان هوش موجود در `PersianWakePhraseMatcher` و بدون نیاز به WebView.
3. **آزمون رگرسیون تأخیر:** corpus ثابت فارسی + اندازه‌گیری p50/p95 زمان «آخرین نمونهٔ صوتی → finalize» قبل/بعد؛ شرط پذیرش: p95 ≤ قبل، بدون افزایش `rejectedCommandCount`.

---

### L‑3 — فرمان تشخیص‌داده‌شده می‌تواند در مرز Native↔WebView گم شود یا دیر اجرا شود ⭐⭐

**شواهد [کد]**
- `scripts/native/tinyasr-model-manager.mjs:550`–`:566` (`RoutingCommandSink`):
  ```java
  if (proposal != null && "voice_always_on".equals(proposal.origin()) && statusCallback == null) {
      TinyAsrBackgroundExecutor.dispatch(appContext, proposal);
  }
  ```
  یعنی fallback بومی **فقط** وقتی plugin/WebView از بین رفته باشد. اگر WebView زنده باشد ولی throttle/freeze شده باشد (حالت رایج در `alwaysOnContinueWhenAppClosed`)، proposal به یک listener بی‌اثر می‌رسد: نه اجرا، نه fallback، نه بازخورد.
- هیچ ack/watchdog برای proposal در مسیر وجود ندارد (`emitLatestCommandProposal` → `notifyListeners("commandProposal", …)` در `:1795`–`:1815`).

**راه‌حل**
1. پس از dispatch به JS، یک تایمر بومی (مثلاً ۷۰۰ms) بگذار؛ اگر `ackCommandProposal(key)` از JS نرسید، همان proposal به `TinyAsrBackgroundExecutor` (که از قبل fail‑closed و whitelisted است) سپرده شود.
2. JS در ابتدای `processProposal` (قبل از تطبیق) ack بفرستد تا «گرفتن فرمان» از «اجرای فرمان» جدا شود.
3. همین مکانیزم، متریک «پروپوزال بدون ack» را برای سنجش قابلیت‌اطمینان تولید می‌کند.

---

### L‑4 — مسیر dispatch می‌تواند ۵ ثانیه منتظر MQTT بماند (و بازخورد را عقب بیندازد) ⭐

**شواهد [کد]**
- `features/iot/services/deviceGatewayAdapter.ts:304`–`:306` → اگر local WS «unavailable» باشد: `await waitForMqttConnection()`.
- `features/iot/services/mqtt/client.ts:107` → `MQTT_CONNECT_TIMEOUT_MS = 5000`.
- در bridge، نتیجهٔ همین `await` است که «executed» و توست و فیدبک را تعیین می‌کند (`features/iot/hooks/useTinyAsrLiveBridge.ts:755`–`:800`).

**اثر:** در پس‌زمینه (صفحه خاموش) که WS محلی ممکن است قطع باشد، فرمان یا تا ۵ ثانیه معلق می‌ماند یا `dispatch_failed` ثبت می‌شود — در حالی که UI optimistic flip را انجام داده است.

**راه‌حل:** برای `origin === "voice"`، انتظار اتصال را محدود کن (مثلاً ۸۰۰ms) و بقیه را به‌صورت «ارسال در پس‌زمینه + بازخورد نهایی async» ادامه بده؛ برای حالت voice هرگز مسیر اجرا را روی «آماده‌شدن transport» بلوکه نکن.

---

### L‑5 — ساخت Session ASR روی اولین chunk گفتار (بدون hysteresis) ⭐

**شواهد [کد]**
- `scripts/native/voice-orchestrator.mjs:728`–`:729` → با `speechDetected` از **یک** chunk (۳۲ms، آستانهٔ ۰.۳۰) Session ساخته می‌شود.
- `beginCapture` (`:733`–`:762`) شامل `startSessionWithBias` + replay ۲۲ فریم است — یعنی سخت‌ترین بخش مسیر، روی «شاید گفتار» اجرا می‌شود.

**اثر:** هر ضربه/صدای گذرا یک Session کامل (و در بدترین حالت یک finish re‑decode) می‌سازد ⇒ jitter روی مسیر صوتی + باتری + تأخیر wake واقعی (چون پردازش دروازه با ترافیک صوتی رقابت می‌کند).

**راه‌حل (با صفر افزایش تأخیر، چون pre‑roll ۷۰۴ms داریم):** شروع Session را به تأیید K chunk گفتار (مثلاً ۲–۳ chunk = ۶۴–۹۶ms) مشروط کن و از pre‑roll عقب‌تر replay کن. تأخیر افزوده: صفر (۷۰۴ms > ۹۶ms)، کاهش Session برای صداهای گذرا: قابل توجه. **[فرضیه]** باید روی دستگاه با `sessionsPerHour` سنجیده شود.

---

### L‑6 — هر تغییر وضعیت، یک status کامل به WebView می‌فرستد

**شواهد [کد]**
- `scripts/native/tinyasr-model-manager.mjs:1780`–`:1790` → `ioExecutor.execute(() -> notifyListeners("statusChanged", buildStatusObject(!partial), false))` برای **همهٔ** دلایل، بدون توجه به foreground/background WebView.
- `buildStatusObject(true)` (`:2214`–`:2300`) شامل `inspectModelFile` برای هر مدل رجیستری (stat + SHA cache)، `TinyAsrBackgroundExecutor.routeCount()` و `dispatchCount()` (SharedPreferences)، `TinyAsrForegroundService.isServiceRunning()`.
- throttle فقط برای partial است (`:1761` → ۱۸۰ms).

**اثر [فرضیه]:** در حالت صفحه‌خاموش، هر فرمان ۳–۵ رویداد status را به یک JS context کم‌اولویت تحویل می‌دهد؛ هزینهٔ serialize + بیدارکردن JS thread بدون فایدهٔ UX.

**راه‌حل:** ارسال status فقط وقتی WebView مرئی/فعال است (یک flag از lifecycle به plugin)؛ رویدادهای سبک `commandProposal` و `wakeDetected` همان‌طور مستقل بمانند؛ بخش‌های static در status با cache ساختاری (نه `inspectModelFile` در هر بار) سرو شوند.

---

### L‑7 — معماری: «NLU معتبر» داخل WebView است، پس هر فرمان باید از پل Capacitor بگذرد

**شواهد [کد]**
- تنها مسیر authority واقعی (تطبیق + safety gate + dispatch) در TS است: `features/iot/hooks/useTinyAsrLiveBridge.ts` (کل فایل) + `features/iot/services/voiceSafetyGate.ts`.
- مسیر بومی موازی (`tinyasr-background-executor`) فقط یک whitelist لفظی دارد (`background-voice-executor.mjs`، route phrases) و همان هم از snapshot ساختهٔ JS تغذیه می‌شود (`buildBackgroundVoiceRoutes`، `useTinyAsrLiveBridge.ts:449`).

**اثر:** (۱) هر فرمان یک hop executor + پل Capacitor + صف JS دارد؛ (۲) وقتی WebView نیست/یخ‌زده است، «اجرا» به یک whitelist محدود (۶ فرمان در دقیقه، `:56`) فروکاسته می‌شود؛ (۳) منطق فارسی در دو/سه جا تکرار می‌شود (Kotlin guard، TS matcher، background executor) و همیشه در معرض drift است (نمونهٔ آن A‑4).

**راه‌حل بلندمدت:** یک «مسیر سریع بومی» برای فرمان‌های پرتکرار: جدول `متن نرمال‌شده → target + action` که **از همان واژگان TS در زمان build/زمان همگام‌سازی** تولید شود (بدون بازنویسی دستی قواعد) + تست parity. نتیجه: حذف hop وب‌ویو برای CDF غالب فرمان‌ها، رفتار یکسان در پیش/پس‌زمینه، و کاهش ریسک drift. این کار مکمل A‑1 است (KWS سبک + مسیر سریع بومی = پروفایل همیشه‌روشنِ ارزان).

---

## ۵) گلوگاه‌های **باتری**

### B‑1 — ASR به‌جای KWS: پرهزینه‌ترین مصرف در Standby
همان A‑1. در حالت always‑on، مصرف باتری پایه = میکروفون باز + VAD گیت‌شده (خوب) **به‌علاوهٔ** یک Session ASR برای هر رخداد گفتاری. در محیطی با تلویزیون، این عدد به ده‌ها Session در ساعت می‌رسد **[فرضیه، نیازمند `sessionsPerHour`]**.

### B‑2 — هزینهٔ ثابت هر ثانیه گوش‌دادن: عبور JNI + تخصیص String + parse JSON
همان L‑1، اما در قالب انرژی: ۳۱.۲۵ عبور/ثانیه در always‑on در برابر ۶.۲۵ در PTT؛ به‌علاوه ۲۲ عبور در شروع هر capture.

### B‑3 — هر بازگشت به Standby، حالت VAD را ریست می‌کند (ناهماهنگی کوچک اما تکراری)

**شواهد [کد]**
- `scripts/native/voice-orchestrator.mjs:1058`–`:1075` (`returnToStandbyOrContinuous`) → `standaloneVad.resetState()` + `wakeWordDetector.reset()`
- `scripts/native/silero-vad-rust.mjs:435`–`:446` (`resetState`) → `backend.reset()` (پاک‌شدن حالت LSTM) و `quietChunksSinceSpeech = 0`
- `:392`–`:394` → فاصلهٔ probe از ۳۲ chunk به ۱۶ chunk برمی‌گردد (یعنی ~۲× نرخ استنتاج Silero تا ۲۰ ثانیهٔ بعد از هر فرمان)

**اثر:** چند chunk اول پس از هر فرمان، VAD با حالت گرم‌نشده کار می‌کند (احتمال خطای مرزی) و نرخ استنتاج موقتاً بالا می‌رود. **راه‌حل:** فقط `speechActive`/`pending`/`gateHangover` پاک شود؛ `noiseRms` و حالت LSTM حفظ شوند (مگر در `start()` اولیه).

**نکتهٔ جانبی:** `wakeWordDetector.reset()` مقدار `lastTriggerTimestampNs` را به `-1` می‌برد (`wake-word.mjs:1021`) ⇒ debounce ۱۲۰۰ms پس از هر فرمان عملاً غیرفعال است (تکرار سریع عبارت بیدارباش دوباره پذیرفته می‌شود).

### B‑4 — WakeLock و نگه‌داری مدل‌ها

- `PARTIAL_WAKE_LOCK` فقط در حالت صفحه‌خاموش نگه داشته می‌شود (`scripts/native/tinyasr-foreground-service.mjs:340`–`:380`) — تصمیم درستی است.
- `POWER_GUARD_INTERVAL_MS = 60_000` هر ۶۰ ثانیه یک wakeup: قابل قبول، اما با رویدادمحور کردن (ACTION_BATTERY_CHANGED + PowerSaveMode listener) قابل حذف است.
- **بدون `onTrimMemory`**: هیچ مسیری برای آزادسازی مدل تحت فشار حافظه وجود ندارد (`closeModels` هست، اما فراخوان نمی‌شود) ⇒ در دستگاه‌های کم‌RAM، kill شدن سرویس و «خاموش شدن بی‌صدا»ی always‑on.

### B‑5 — چیزی که **نباید** به‌عنوان گلوگاه باتری دیده شود
دروازهٔ انرژی Silero واقعاً خوب تنظیم شده است: `SILENCE_PEAK_MAX/RMS_MAX`, `MAX_CONSECUTIVE_SILENCE_SKIPS=31`, `ENERGY_GATE_*`, probe ۱۶/۳۲ chunk (`silero-vad-rust.mjs:179`–`:205`). کاهش بیشتر آن (مثلاً افزایش probe interval یا آستانه‌های بالاتر) **مستقیماً دقت wake را قربانی می‌کند** و با شرط «بدون افت کیفیت» سازگار نیست.

---

## ۶) آنچه گلوگاه **نیست** (تا از دوباره‌کاری جلوگیری شود)

| مورد | حکم | شاهد |
|---|---|---|
| تطبیق فارسی TS (normalize + Levenshtein + بند محاوره‌ای) | **گلوگاه نیست** | [اندازه‌گیری] ۲.۱–۱۹۷µs روی دسکتاپ؛ `utils.ts:599`–`:760` کش‌ها |
| polling وضعیت (۱s) در پنل تنظیمات | حذف شده | `tests/voice-low-latency-contract.test.mjs` + `subscribeTinyAsrSimulationStatus` |
| partialهای نمایشی (۱۸۰ms throttle) | بهینه | `tinyasr-model-manager.mjs:1761` |
| SHA‑256 مدل‌ها در status | cache‌شده (size+mtime) | `tinyasr-model-manager.mjs:76`–`:90`, `:300`–`:305` |
| pre‑roll ۷۰۴ms | درست و لازم | `tinyasr-model-manager.mjs:506`, `:1206` |
| اجرای VAD داخلی و standalone به‌طور هم‌زمان | رخ نمی‌دهد (ownership درست) | `silero-vad-rust.mjs:525`–`:600` |
| early‑wake فقط حالت، بدون dispatch بر partial | رعایت شده | `voice-orchestrator.mjs:803`–`:830` |
| تراز «دقت↔باتری» در سطوح دستگاه | تنظیم‌شده | `device-compute-profile.mjs:212`–`:280` |

---

## ۷) برنامهٔ اجرایی پیشنهادی (به ترتیب نسبت سود/ریسک)

### فاز ۱ — «صفر تغییر رفتار، صرفاً هزینه» (۱–۲ روز)
| کار | فایل | معیار پذیرش |
|---|---|---|
| تجمیع فریم→chunk در always‑on + replay یکجای pre‑roll | `scripts/native/voice-orchestrator.mjs:769`,`:789` | متن نهایی/partialها روی WAV ثابت یکسان؛ `framesDropped=0`؛ ۳۶ suite سبز |
| ارسال status فقط برای WebView فعال؛ cache بخش‌های static | `tinyasr-model-manager.mjs:1780`, `:2214` | تعداد `statusChanged` در state «صفحه خاموش» ≥ ۷۰٪ کاهش |
| حذف حلقهٔ pre‑roll مرده در `AudioRecordOwner` | `audio-foundation.mjs:771` (بدون مصرف‌کننده) | build سبز، حافظهٔ کمتر |
| حفظ حالت VAD بین فرمان‌ها (بدون `backend.reset`) | `silero-vad-rust.mjs:435`, `voice-orchestrator.mjs:1058` | `vadChunksEvaluated` در ۶۰ ثانیه پس از فرمان کاهش؛ بدون افت wake recall |

### فاز ۲ — دقت، با کنترل رگرسیون (۳–۵ روز)
| کار | معیار پذیرش |
|---|---|
| انتقال پرچم `join` از Rust تا `joinWords` | تفکیک توکن‌های ترکیبی؛ کاهش اتکا به `splitGluedPersianTokens` |
| اولویت‌بندی bias (wake/فعل/پرکاربرد) + وزن تطبیقی | WER روی corpus ثابت ↓؛ `biasPhraseCount` برای خانهٔ ۸۰تجهیزه شامل همهٔ تجهیزات پرکاربرد |
| Kotlin guard: از «فیلتر قطعی» به «پرچم برای TS» (به‌جز مسیر background) | corpus فرمان‌های خودتصحیحی: نرخ پذیرش ↑، بدون افزایش false‑dispatch |
| گسترش واژگان end‑point + معیارهای مکمل پایان | p95 «آخرین صدا → finalize» ↓ ≥ ۳۰٪ برای فرمان‌های غیر‐فعل‌دار |

### فاز ۳ — سرعت/قابلیت‌اطمینان اجرا (۲–۳ روز)
| کار | معیار پذیرش |
|---|---|
| watchdog ack برای proposal + fallback بومی | سناریوی «WebView یخ‌زده»: نرخ اجرای موفق ≥ ۹۵٪ |
| محدودکردن انتظار MQTT برای origin=voice | p95 «finalize → dispatch resolve» ↓؛ `dispatch_failed` ↓ |
| متریک‌های جدید: `proposalToDispatchMs`, `dispatchToAckMs`, `sessionsPerHour`, `asrSecondsPerHour` | در `buildStatusObject` + پنل دیباگ (بدون ارسال به شبکه) |

### فاز ۴ — کارهای ساختاری (پروژه‌ای)
1. **KWS واقعی** (A‑1) — بزرگ‌ترین سود باتری/دقت wake؛ رابط‌ها آماده‌اند.
2. **مسیر سریع بومی برای فرمان‌های پرتکرار** (L‑7): جدول «متن نرمال‌شده → target+action» که از همان واژگان TS در زمان build تولید شود + تست parity؛ نتیجه: حذف کامل hop وب‌ویو برای فرمان‌های ساده، و اجرای یکسان در پیش/پس‌زمینه.
3. **بنچمارک تطبیقی دستگاه** — `DeviceComputeProfileStore.saveBenchmarkedThreads` هیچ‌گاه فراخوانی نمی‌شود (`device-compute-profile.mjs:525`)، بنابراین threads/beam فقط از tier ثابت می‌آید. یک بنچمارک یک‌بارهٔ RTF (۲۰۰ms صدا، در حالت idle/شارژ) → انتخاب threads و beam: سرعت بیشتر روی دستگاه‌های توانمند و peak current کمتر، **بدون تغییر مدل یا دقت**.

---

## ۸) شکاف سنجش: بدون این‌ها «بدون افت کیفیت» قابل اثبات نیست

| شکاف | امروز | پیشنهاد |
|---|---|---|
| WER/CER فارسی | هیچ معیار تکرارپذیری وجود ندارد | corpus ثابت (۵۰ فرمان × ۳ فاصله × ۲ نویز) + هارنس Node که WAV را به مسیر native/JUnit می‌دهد |
| نرخ false‑wake | فقط `falseWakeFilteredCount`, `wakeOnlyCount` | FAR در ساعت با پخش ۱ ساعت صدای تلویزیون |
| تأخیر پرسپچوال | `lastWakeLatencyMs` از **شروع capture** (شامل VAD onset و replay نیست) و `lastCommandLatencyMs` تا finalize (شامل سکوت end‑point) | سه متریک جدا: `speechOnset→wake`, `finalize→dispatch`, `dispatch→transportAck` |
| اطمینان/مقایسهٔ کاندیدها | `confidence` ثابت ۱.۰ | A‑6 |
| باتری | بدون اندازه‌گیری | Battery Historian یا `dumpsys batterystats` در سناریوی «۳۰ دقیقه standby با تلویزیون» قبل/بعد |
| تشخیص رخدادهای حذف‌شده | `framesDropped` در status هست، آستانه ندارد | هشدار در دیباگ وقتی `framesDropped > 0` در یک utterance |
| نگه‌داری داده | `MAX_SAMPLES=30` و opt‑in (`useVoiceDiagnostics.ts:55`) | برای ارزیابی میدانی، خروجی CSV محلی opt‑in (بدون ارسال شبکه) |

---

## ۹) پیوست — نقشهٔ ارجاع سریع

| موضوع | فایل:خط |
|---|---|
| حالت wake و انتخاب KWS | `scripts/native/wake-word.mjs:839`, `:916` |
| ثبت backend خالی | `tinyasr-model-manager.mjs:595`, `:1203`; `tinyasr-ptt.mjs:573` |
| شروع capture و replay pre‑roll | `voice-orchestrator.mjs:728`, `:733`–`:777` |
| pushFrame هر فریم | `voice-orchestrator.mjs:789` |
| تجمیع chunk در PTT (الگوی مرجع) | `tinyasr-ptt.mjs:45`–`:47`, `:139`–`:205` |
| عبور JNI و JSON | `rust/tinyasr-android-bridge/src/lib.rs:845`–`:859` |
| parse رویدادها | `tinyasr-engine.mjs:287`, `:885`–`:905`, `:993` |
| پرچم `join` (صادر می‌شود، دور ریخته می‌شود) | `rust/.../lib.rs:418`–`:436` |
| واژگان end‑point | `voice-orchestrator.mjs:441`–`:446`, `:860`–`:868` |
| پنجرهٔ فرمان بر اساس tier | `device-compute-profile.mjs:212`–`:280` |
| guard کاتلین | `voice-orchestrator.mjs:214`–`:318` |
| proposal → JS | `tinyasr-model-manager.mjs:1795`–`:1815` |
| fallback بومی فقط با WebView مرده | `tinyasr-model-manager.mjs:550`–`:566` |
| bridge و dispatch | `features/iot/hooks/useTinyAsrLiveBridge.ts:527`–`:800` |
| انتظار MQTT ۵ ثانیه | `features/iot/services/deviceGatewayAdapter.ts:304`; `mqtt/client.ts:107` |
| bias builder و سقف | `features/iot/utils/voiceBiasBuilder.ts:1`, `:55`–`:90` |
| ادغام bias و وزن | `tinyasr-model-manager.mjs:509`, `:606`–`:630` |
| آستانه‌های VAD (ثابت) | `silero-vad-rust.mjs:179`–`:205` |
| reset وضعیت VAD | `silero-vad-rust.mjs:435`–`:446`; `voice-orchestrator.mjs:1058` |
| reset debounce wake | `wake-word.mjs:1021` |
| WakeLock/PowerGuard | `tinyasr-foreground-service.mjs:67`–`:70`, `:340`–`:380` |
| بنچمارک threads فراخوانی‌نشده | `device-compute-profile.mjs:525` |
| تطبیق TS و کش‌ها | `components/MasterHeader/VoiceCommandButton/utils.ts:599`–`:760`, `:1794` |
| N‑Best بلااستفاده در تولید | `utils.ts:1815`; `useTinyAsrLiveBridge.ts:607` |
| متریک‌های تأخیر | `voice-orchestrator.mjs:414`–`:440`, `:1012`–`:1050` |
| قرارداد bias ۶۴ (تست) | `tests/voice-bias-and-bridge-contract.test.mjs:67` |

---

## ۱۰) انحراف مستندات از واقعیت (مهم برای تصمیم‌گیری)

`docs/VOICE-AI-GUIDE.md` هنوز نسل **Vosk** را توصیف می‌کند: «گرامر هوشمند + `[unk]`»، «پیش‌گفتار ۳۸۴ms»، «پس از ۴٫۲ ثانیه نویز قطع می‌شود»، «حساسیت فیلتر سکوت» و تنظیمات سرویس قدیمی. در کد فعلی:

- موتور = TinyASR (`tinyasr` rev `b96f6cd1`)، بدون grammar/`[unk]`؛
- پیش‌گفتار = ۷۰۴ms (`MIN_PRE_ROLL_FRAMES=22`)؛
- `buildVoiceGrammarHints` و `BASE_VOSK_GRAMMAR_WORDS` (`features/iot/utils/voiceIntentMatching.ts:284`, `:1446`) در مسیر تولیدی **هیچ مصرف‌کننده‌ای ندارند** و فقط تست/export هستند؛
- «حساسیت فیلتر سکوت» به هیچ متد بومی وصل نیست (A‑5).

این انحراف باعث می‌شود کاربر برای رفع مشکل دقت/تأخیر، تنظیماتی را عوض کند که هیچ اثری ندارند. پیشنهاد: بازنویسی راهنما بر پایهٔ همین سند و حذف/علامت‌گذاری کد مردهٔ گرامر.

---

## ۱۱) وضعیت اجرا — چه چیزی در همین شاخه اصلاح شد

این بخش بعد از بازرسی نوشته شده و فقط کارهای انجام‌شده را ثبت می‌کند؛ هیچ عدد اندازه‌گیری‌شده‌ای روی دستگاه ادعا نمی‌شود.

| گلوگاه | تغییر انجام‌شده | جای تغییر |
| --- | --- | --- |
| L‑3 پایان‌دهی دیرهنگام utterance (انتظار ۴–۵ ثانیه‌ای برای EOU) | واژگان اکشن کامل شد (زیاد/کم/بیشتر/کمتر/بالا/پایین/تنظیم/شروع/توقف/بذار/بنداز/برگردون/…)، پنجرهٔ سکوت به ۴۰۰ms و سکوت partial به ۲۵۰ms رسید، و یک **آستانهٔ دوم** (`COMMAND_UTTERANCE_ENDPOINT_MS = 900`) اضافه شد تا جملهٔ پایدار بدون اکشن شناخته‌شده هم بدون انتظار پنجرهٔ فرمان بسته شود | `scripts/native/voice-orchestrator.mjs` |
| wake تکراری («هی خانه» دوباره) بی‌واکنش می‌ماند | در پنجرهٔ follow-up، عبارت بیدارباش تکراری روی partial تشخیص داده می‌شود، همان‌جا رویداد wake (ویبره) صادر می‌شود و پنجرهٔ فرمان از نو مسلح می‌گردد؛ قبلاً همان جمله به‌عنوان «فرمان» رمزگشایی می‌شد و تا final بدون لرزش می‌ماند | `voice-orchestrator.mjs` (`wake_detected_repeat`, `armFollowUpWindow`) |
| L‑3/L‑4 بدون هیچ پیش‌بینی در حین گفتار | پیش‌بینی جریانی در پل JS: هر partial جدید با همان موتور تطبیق (روی sink ضبط‌کننده، بدون dispatch) ارزیابی می‌شود و در صورت تطبیق، ترانسپورت اجرا از قبل گرم می‌شود | `features/iot/hooks/useTinyAsrLiveBridge.ts` (`primeVoicePrediction`, `prewarmVoiceDispatchTransport`) |
| L‑5 تأخیر اعلام نتیجه (صدا/ویبره بعد از رفت‌وبرگشت شبکه) | بازخورد «پذیرفته‌شده» بلافاصله بعد از عبور از گیت ایمنی پخش می‌شود، نه بعد از پایان ارسال به دستگاه | همان فایل |
| تست قراردادی «پنجرهٔ follow-up» | شمارش خطی جای خود را به تست ساختاری `armFollowUpWindow(...)` داد و سه تست قراردادی تازه برای این رفتارها اضافه شد | `tests/voice-low-latency-contract.test.mjs` |

**آنچه هنوز باز است** (بدون تغییر در این شاخه): KWS آکوستیک واقعی (A‑1)، تجمیع فریم پیش از JNI در always‑on (L‑1)، سقف/اولویت bias (A‑2/L‑7)، watchdog و ack سمت دستگاه (L‑5)، و اتصال سیگنال اطمینان/N‑Best (A‑6). برای عدد گرفتن از بهبود، همان سه متریک پایان‌بخش لازم است: onset→wake، finalize→dispatch، dispatch→ack.

---

### جمع‌بندی یک‌خطی

> با سه تغییر محدود و کم‌ریسک (تجمیع JNI + پایان‌دهی هوشمند utterance + watchdog اجرا) می‌توان **تأخیر اجرای فرمان** را به‌طور محسوس کاهش داد، و با دو تغییر ساختاری (KWS واقعی + اولویت‌بندی bias) **دقت wake و دقت نام تجهیزات** را بالا برد؛ در هر چهار مورد، مسیر رسیدن به «بدون افت کیفیت» همان است: corpus ثابت + سه متریک جدا (onset→wake، finalize→dispatch، dispatch→ack) + شمارنده‌های Session/ASR‑seconds.
