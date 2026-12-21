# VOICE_AI_PHASE0_AUDIT — ممیزی فاز صفر (Read-only) و ثبت Baseline

**تاریخ اجرا:** 2026-12-21 (UTC)
**Repository واقعی بررسی‌شده:** `KavehAhangar051/Home-Control` (والد) — پوشهٔ `Dashboard/` همان ریشهٔ `KavehAhangar051/Home-Control-Dashboard` است.
**مسیر این فایل:** `Dashboard/VOICE_AI_PHASE0_AUDIT.md` (کنار `VOICE_PIPELINE_AUDIT.md` موجود)
**شاخهٔ کاری:** `arena/30fbc41b-home-control` (از `5519b47`، هم‌تراز با `origin/main`)
**محدودهٔ تغییرات:** فقط همین فایل جدید. هیچ فایل سورس، تست، config، سند یا template موجودی تغییر نکرده است.

> **یادداشت مهم درباره نام و ساختار:** نقشهٔ اجرایی از `Home-Control-Dashboard` و `scripts/native/` در ریشهٔ ریپو نام می‌برد. در checkout فعلی، `scripts/native/` داخل `Dashboard/` قرار دارد و ریشهٔ والد فقط شامل `AGENTS.md`، `SYNC_ARCHITECTURE.md`، `Dashboard/`، `Hardware/`، `Database/` است. همهٔ مسیرهای این گزارش نسبت به `Dashboard/` نوشته شده‌اند، مگر اینکه صریحاً ذکر شود.

---

## 0. Git, Workspace & Toolchain Snapshot

### 0.1 Git
| مورد | مقدار |
|---|---|
| شاخهٔ فعلی | `arena/30fbc41b-home-control` |
| HEAD | `5519b47261e588147a96a09076422b732ef8f9c8` |
| `origin/main` (بعد از `git fetch origin main`) | `5519b47` — هم‌تراز؛ نیازی به merge نبود |
| `git status --short` قبل از این ممیزی | خروجی خالی (هیچ تغییر uncommitted کاربر وجود نداشت) |
| تعداد commit در تاریخچهٔ محلی | **۱** (`5519b47 chore(sync): reconcile Dashboard from KavehAhangar051/Home-Control-Dashboard`) |

**یادداشت:** تاریخچهٔ محلی squash/sync شده است و ۱۰ commit اخیر مرتبط با voice/android/safety قابل استخراج نیست. commit مبنای `VOICE_PIPELINE_AUDIT.md` (`78e6941…`) در این تاریخچه **موجود نیست**؛ بنابراین آن گزارش با HEAD فعلی قابل مقایسهٔ commit-به-commit نیست.

### 0.2 پوشه‌های native
| مسیر | وضعیت |
|---|---|
| `Dashboard/android/` | **MISSING** (تولیدی توسط `prepare-android.mjs`، gitignored) |
| `Dashboard/ios/` | **MISSING** (تولیدی توسط `prepare-ios.mjs`، gitignored) |
| `.gitignore` (`Dashboard/.gitignore`، سطر `ios/` و `android/`) | هر دو پوشه gitignored هستند؛ همچنین `*.jks`، `*.keystore`، `android-signing/`، `silero_vad.onnx`، `.env*` ignored اند. |

### 0.3 ابزارهای محیط اجرا (بررسی با `command -v`)
| ابزار | وضعیت |
|---|---|
| Node | `v22.22.3` ✅ |
| npm | `10.9.8` ✅ |
| Bun | **MISSING** ❌ (ریپو `bun.lock` دارد، اما اسکریپت‌های `docs`/`lint`/`typecheck` با `npm run` اجرا شدند) |
| Rust / cargo / rustc / rustup | **MISSING** ❌ — بنابراین targetهای `aarch64-linux-android`، `armv7-linux-androideabi`، `x86_64-linux-android` نصب‌نشده‌اند |
| JDK / javac | **MISSING** ❌ |
| Android SDK (`sdkmanager`) / NDK (`ANDROID_NDK_HOME`) | **MISSING** ❌ (`ANDROID_HOME` تنظیم نشده) |
| Gradle | **MISSING** ❌ |
| CMake | **MISSING** ❌ |

**نتیجه:** هیچ build یا toolchain native در این محیط قابل اجرا نیست. هر مسیر `android:debug-apk`، `android:sync`، Gradle، cross-compile Rust یا `xcodebuild` بلاک است.

### 0.4 `VOICE_PIPELINE_AUDIT.md` موجود (بدون تغییر)
- **تاریخ/دامنه:** 2026-12-19، شاخهٔ `arena/e0744cc2-home-control-dashboard`، مبنا `78e6941`، ۴۳۱ خط، فقط Markdown، بدون اجرای build/test.
- **یافته‌های کلیدی:**
  - H-1: guard ایمنی actuator به مسیر تولیدی وصل نیست (صف تأیید/guard هنوز به transport تولیدی متصل نشده‌اند).
  - H-2: تنظیم پیش‌فرض می‌تواند always-on را خودکار فعال کند.
  - H-3: مسیر native iOS در مخزن قابل اثبات نیست (wrapper JS هست، پلاگین Swift/ObjC نیست).
  - M-1: شرط مدل always-on با پشتیبانی واقعی موتور ناهم‌خوان است.
  - M-2: Speaker Verification در حالت ناقص fail-open است (`verified=true` وقتی گزینه خاموش یا پروفایل خالی است).
  - M-6/M-7: حذف مدل speaker پروفایل‌ها را پاک نمی‌کند؛ اعتبارسنجی مدل Vosk/Sherpa با provenance/امضا انجام نمی‌شود.
- **انطباق با کد فعلی:**
  - ✅ منطبق: مسیرهای Android always-on/Vosk، `prepare-android.mjs` (Vosk/JNA/Sherpa/Java-WebSocket)، `ios-speech-recognition.ts` به‌عنوان wrapper، وجود `FakeCommandSink`-مانند guard ناقص در `lib/iot/safety-boundary/`.
  - ⚠️ قدیمی/ناقص: مبنای commit متفاوت است؛ اعداد و شماره خطوط احتمالاً جابه‌جا شده‌اند؛ ادعای «هیچ build/test اجرا نشد» همچنان برای این ممیزی صادق است.
  - ❗ **ناهم‌خوانی با نقشهٔ اجرایی:** `docs/TINYASR-PERSIAN-ANDROID-RESEARCH.md` می‌گوید هدف نهایی «TinyASR + Persian Lombalo و حذف Vosk/Sherpa/SpeechRecognizer» است؛ کد فعلی هنوز Vosk و Sherpa را دارد (`docs/ANDROID-VOSK-SPEECH-MODELS.md` صریحاً می‌گوید TinyASR هنوز ادغام نشده است).

---

## 1. Governance Docs & Architecture Constraints

### 1.1 وضعیت فایل‌های خواسته‌شده
- `AGENTS.md` (ریشهٔ والد): **موجود** (۵۵ خط). `CLAUDE.md` (والد): **موجود**.
- `AGENTS.md` / `CLAUDE.md` در `Dashboard/`: موجود.
- همهٔ مسیرهای زیر **داخل `Dashboard/`** موجودند (در ریشهٔ والد MISSING‌اند):
  `docs/AI-HARDWARE-ACTION-BOUNDARY.md`، `.ai-architect/architecture-contract.yaml`، `agents/skills/SKILLS-GUIDE.md`، `docs/AGENT-INSTRUCTIONS.md`، `docs/iot-safety-contracts.md`، `ARCHITECTURE.md`، `DESIGN.md`، `VERSIONING.md`، `CONTRIBUTING.md`، `docs/TESTING.md`، `docs/ANDROID-INSTALLATION.md`، `docs/ANDROID-RELEASE-SIGNING.md`، `docs/native/RELEASE-OPERATIONS.md`، `biome.json`، `.oxlintrc.json`، `knip.json`، `tsconfig.json`، `capacitor.config.json`، `next.config.ts`، `version.json`.
- `docs/SI-AGENT-CODER-TOOLS.md` (ارجاع‌شده در `AGENTS.md` والد): در ریشهٔ والد MISSING است؛ نسخه‌اش در `Dashboard/docs/SI-AGENT-CODER-TOOLS.md` موجود است (محتوا بررسی نشد).
- `.ai-architect/architecture-contract.yaml` (والد): MISSING؛ نسخهٔ `Dashboard/` موجود است.
- `Dashboard/docs/AGENT-INSTRUCTIONS.md` و `Dashboard/CLAUDE.md` را خواندم؛ محتوای کامل این فایل‌ها در این ممیزی به‌صورت خلاصه بررسی شد.

### 1.2 قیود کلیدی

**Git و workflow (تضاد احتمالی — بخش 1.3):**
- والد `AGENTS.md`: «فقط روی `main` کار کن؛ شاخهٔ feature نساز؛ `git pull` ممنوع؛ force-push ممنوع».
- `Dashboard/AGENTS.md` خط ۱۶: «branch کاری را با `main` sync کن؛ وقتی کار مستقیم روی `main` ممکن نیست، push به branch و PR به `main`؛ merge فقط با مجوز».
- `Dashboard/CONTRIBUTING.md`: «commit و push فقط روی branch تخصیص‌یافته؛ PR به `main` وقتی کار مستقیم ممکن نیست».

**Safety (`docs/AI-HARDWARE-ACTION-BOUNDARY.md`):**
- سطوح: Tier 0 (خواندن)، Tier 1 (شبیه‌سازی)، Tier 2 (پیکربندی، نیاز به تأیید صریح)، Tier 3 (عملیات فیزیکی، نیاز به تأیید صریح + payload bounds + cooldown).
- Voice، AI، scene و workflow «origin خودکار» هستند.
- **وضعیت پیاده‌سازی (صریح در سند):** primitiveهای تأیید/صف/guard آزمایشی هنوز روی transportهای actuator تولیدی اعمال نشده‌اند؛ writerهای خام قابل دسترس‌اند؛ origin end-to-end حفظ نمی‌شود.
- تله‌متری «سلامت/interlock» اثبات ایمنی فیزیکی نیست.

**Android signing (`docs/ANDROID-RELEASE-SIGNING.md`، `docs/ANDROID-INSTALLATION.md`، `DESIGN.md`):**
- برای به‌روزرسانی APK باید یک keystore پایدار استفاده شود؛ certificate آن با `docs/android-release-certificate.sha256` تطبیق داده شود؛ هرگز keystore/secret در git نباشد.
- این ممیزی هیچ keystore یا secret ندیده و نخوانده است.

**Versioning (`VERSIONING.md`، `version.json`):**
- `version.json`: `dashboard=1.56.16`، `native=1.17.4`، `androidVersionCode=79264`.
- `validate-version.mjs` در این ممیزی اجرا شد و موفق بود (بخش 7).
- Dashboard و Native track جدا دارند؛ tagها توسط workflow همگام‌سازی والد ساخته می‌شوند و نباید دستی ساخته شوند.
- تغییرات docs/tests/tooling نباید نسخه را bump کنند.

**Lint / format / TS (`biome.json`، `.oxlintrc.json`، `tsconfig.json`، `knip.json`):**
- Biome: `lint` روی `app components features lib`؛ `format:check` مبتنی بر تغییرات نسبت به base (`scripts/check-format.mjs`).
- oxlint 1.98.0 با `--deny-warnings` در `lint:ox`.
- knip: `knip:check` (با نسخهٔ 6.50.0، `--production`، `--cycles`).
- anti-slop rules: `test:anti-slop` (در `tools/oxlint/anti-slop/`).
- `scripts/check-module-resolution-collisions.mjs` در `check:module-resolution` و build اجرا می‌شود.
- **سقف طول فایل:** در `biome.json`/`.oxlintrc.json` بررسی شد؛ قاعدهٔ صریح max-lines در این دو فایل پیدا نشد (نیازمند بررسی بیشتر در `knip.json`/`.ai-architect`).

**Testing (`docs/TESTING.md`):** تست‌ها `node --import ./tests/ts-loader.mjs --test tests/*.test.mjs` هستند. این ممیزی طبق درخواست کاربر تست اجرا نکرد.

### 1.3 تضادهای بین اسناد و نقشهٔ اجرایی
| # | تضاد | منبع‌ها |
|---|---|---|
| C-1 | **سیاست branch/PR:** والد می‌گوید فقط `main`، بدون feature branch؛ `Dashboard/AGENTS.md` و `CONTRIBUTING.md` می‌گویند branch + PR وقتی کار مستقیم ممکن نیست؛ نقشهٔ `docs/TINYASR-PERSIAN-ANDROID-RESEARCH.md` (بخش ۰.۷ و خط ۳۰) می‌گوید «مستقیماً روی `main`؛ branch جدید و PR نساز». | `AGENTS.md`، `Dashboard/AGENTS.md`، `Dashboard/CONTRIBUTING.md`، `docs/TINYASR-PERSIAN-ANDROID-RESEARCH.md` |
| C-2 | **شماره‌گذاری فازها:** نقشه در بخش ۱۴ (`فازبندی اجرایی`، خط ۶۶۳) و بخش ۱۹ (`نقشهٔ شروع`، خط ۸۳۳) فازها را جداگانه تعریف می‌کند؛ به‌صورت دقیق بررسی نشد که شمارهٔ فاز ۰/۱/…/۱۹٫۱ کاملاً هم‌خوان باشد. **نیازمند راستی‌آزمایی بیشتر.** | `docs/TINYASR-PERSIAN-ANDROID-RESEARCH.md` |
| C-3 | **موتور ASR:** نقشه می‌گوید هیچ Vosk/Sherpa/SpeechRecognizer باقی نماند؛ کد و `prepare-android.mjs` همچنان Vosk و Sherpa را وصل می‌کنند. | نقشه ↔ `scripts/prepare-android.mjs` (خطوط ۵۱۳–۵۱۴، ۴۶۶–۴۸۹) |
| C-4 | **Build مستندات دربارهٔ Native‌ها:** `docs/ANDROID-INSTALLATION.md` (خط ۱۷) می‌گوید ABI-specific APKs بدون split هستند و Vosk/Sherpa native libs بسته‌بندی می‌شوند؛ نقشه TinyASR-only را هدف گرفته است. | `docs/ANDROID-INSTALLATION.md` |
| C-5 | **Scope نام ریپو:** نقشه می‌گوید `Home-Control-Dashboard`؛ root والد `Home-Control` است. | `AGENTS.md` والد |

---

## 2. Build System, Generators, Capacitor & OTA Model

### 2.1 اسکریپت‌های مهم `Dashboard/package.json` (نسخه `1.56.16`)
| اسکریپت | کار |
|---|---|
| `dev` / `start` | `next dev --turbopack -p 3000 -H 0.0.0.0` / `next start` |
| `build` | `check-module-resolution-collisions` → `build:canvas-wasm` → `build:assemblyscript-wasm` → `next build --turbopack` → `compress-export` |
| `android:prepare` | `install-capacitor-platform.mjs` → `prepare-android.mjs` (تولید `android/`) |
| `android:sync` | `cap sync android` |
| `android:debug-apk` | build با `CAPACITOR_BUILD=true` → sync → `./gradlew assembleDebug` |
| `android:version` | `stamp-android-version.mjs` |
| `ios:prepare` / `ios:sync` / `ios:build:simulator` | `prepare-ios.mjs` / `cap sync ios` / `xcodebuild` |
| `lint` / `lint:ox` / `format` / `format:check` | Biome / oxlint / Biome write / `check-format.mjs` |
| `typecheck` | `tsc --noEmit` |
| `test` | `node --test tests/*.test.mjs` |
| `test:anti-slop` | `tools/oxlint/anti-slop/tests/run.ts` |
| `knip:check` | knip سه‌مرحله‌ای |
| `docs:check` | `validate-doc-links.mjs` |
| `version:check` / `version:history` / `version:tracks` | `validate-version.mjs` / `validate-release-history.mjs` / `check-track-version-bump.mjs` |
| `verify:ci` | زنجیرهٔ کامل: module-resolution → lint → anti-slop → lint:ox → typecheck → format:check → test → knip |
| `build:canvas-wasm`، `build:assemblyscript-wasm`، `fire:wasm`/`fire:check` | WASM |

### 2.2 `capacitor.config.json` (ساختار، بدون حساس)
- `appId: com.homecontrol.dashboard`، `appName: Home Control`، `webDir: out`.
- `android.allowMixedContent: true` و `server.cleartext: true` — با توضیح صریح اینکه برای `ws://`/`http://` به دستگاه‌های LAN (RFC-1918) است و «نباید در build اینترنتی/صنعتی ship شود».
- پلاگین‌ها: `CapacitorUpdater` (`autoUpdate: false`، `appReadyTimeout: 20000`، `autoDeleteFailed`/`autoDeletePrevious: true`، `resetWhenUpdate: true`)؛ `SystemBars`.
- `includePlugins`: `@capacitor/app`، `@capacitor-community/bluetooth-le`، `@capgo/capacitor-updater`.

### 2.3 `next.config.ts` (۱۶۰ خط)
- بررسی دقیق سطرهای static export/basePath/headers/PWA در این ممیزی کامل نشد. **MISSING در بررسی:** خروجی `next.config.ts` در این گزارش به‌صورت کامل ثبت نشد؛ برای Milestone 1 لازم است قبل از تغییر بازخوانی شود.

### 2.4 نسخه‌ها و native targets
- `compileSdk`، `targetSdk`، `minSdk`، AGP، Gradle، Kotlin: در تولیدکننده (`prepare-android.mjs`) مستقیم هاردکد نشده‌اند؛ `android/` هنوز تولید نشده است، بنابراین مقدار نهایی در این ریپو **قابل تأیید نیست** (MISSING در سورس).
- `abiFilters` / ABI هدف (از `prepare-android.mjs` خط ۵۶۹):
  - `def homeControlSupportedAbis = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64']`
  - APKهای ABI-filtered مستقل (بدون split metadata) — خط ۵۷۷–۵۷۹.
- Capacitor: `@capacitor/core` `8.7.1`، `@capacitor/app` `8.1.2`، `@capgo/capacitor-updater` `8.54.6`، `@capacitor-community/bluetooth-le` `8.4.0`. `install-capacitor-platform.mjs` تضمین می‌کند major نسخه‌ها یکسان باشد.
- Native Java/Kotlin deps که `prepare-android.mjs` اضافه می‌کند:
  - `com.alphacephei:vosk-android:0.3.75@aar` (خط ۵۱۴)
  - `net.java.dev.jna:jna:5.18.1@aar` (خط ۵۱۳)
  - `org.java-websocket:Java-WebSocket:1.6.0` (خط ۵۰۵)
  - `com.k2fsa.sherpa.onnx:sherpa-onnx-static-link-onnxruntime:<version>@aar` از GitHub releases (خط ۴۸۰–۴۸۹)
  - Capacitor `androidx.webkit` (خط ۵۲۵–۵۳۴)

### 2.5 `rust/` و `assemblyscript/`
- `Dashboard/rust/canvas-engine/` (`Cargo.toml`، `Cargo.lock`، `src/lib.rs`) در سورس موجود است و خروجی آن `public/wasm/canvas_engine.wasm` با `build-canvas-wasm.mjs` ساخته می‌شود. Cargo در محیط نصب نیست و بررسی کامل آن انجام نشد.
- `Dashboard/assemblyscript/sensor-stats.ts` (۲۶ خط) → `build-assemblyscript-wasm.mjs` → `public/wasm/sensor_stats.wasm` (gitignored).
- **Cross-compile Android Rust:** الگوی آماده‌ای برای cross-compile اندروید در ریپو **پیدا نشد**. toolchain در محیط فعلی وجود ندارد.

### 2.6 OTA model (`docs/native/RELEASE-OPERATIONS.md`، `VERSIONING.md`)
- **با OTA (CapacitorUpdater) قابل به‌روزرسانی:** اجزای وب `out/` (UI، منطق JS/TS، CSS، assets، WASM، صفحات)، با حفظ سیاست `autoUpdate: false` و تأیید کاربر.
- **نیاز به APK جدید:** تغییر در `android/` (manifest، permissions، `<service>`/`<receiver>`، Gradle deps، ABI، ProGuard/R8)، افزودن یا تغییر Capacitor plugin native، تغییر `versionCode`، تغییر signing، تغییر Native track (`native-vX.Y.Z`) و هر کدی که در Kotlin/Java تولید می‌شود.
- انتشار Native: tag `native-vX.Y.Z` پس از sync موفق، سپس pipeline APK/AAB امضاشده. Dashboard OTA: tag `dashboard-vX.Y.Z` پس از deploy موفق Pages.

---

## 3. Complete `scripts/native/` & `scripts/prepare-*.mjs` Inventory

### 3.1 فایل‌های `scripts/native/` (با تعداد خط)
| فایل | خط | وظیفه | خروجی generated / نکته |
|---|---|---|---|
| `always-on-voice-service.mjs` | 1974 | سرویس foreground Always-on: AudioRecord، ring buffer، Vosk، wake، guard مکالمه، WakeLock، chime | `android/app/src/main/java/.../AlwaysOnVoiceService.java` (تولیدی) |
| `kotlin-voice-engine.mjs` | 1268 | موتور KotlinVoice (grammar/prewarm/telemetry/DSP) | Plugin `KotlinVoice` |
| `closed-voice-dispatch.mjs` | 551 | مسیر dispatch بسته (WebSocket به `ws://<host>:81`) | `ClosedVoiceDispatch` |
| `speaker-verification.mjs` | 933 | Speaker Verification با `com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor` | Plugin + Model |
| `silero-vad-gate.mjs` | 241 | VAD اختیاری Silero + fallback ریاضی | `silero_vad.onnx` (gitignored) |
| `sherpa-asr-engine.mjs` | 253 | موتور Sherpa-ONNX (offline ASR) | وابستگی AAR |
| `android-runtime-permissions.mjs` | — | Plugin مجوزهای runtime (`AndroidRuntimePermissions`) | خط‌به‌خط بررسی نشد |
| `animated-icon-widget.mjs`، `app-icon.mjs`، `daily-icon-shortcuts.mjs` | — | Widget/آیکون/shortcut | غیر Voice؛ بررسی نشد |

**کامل‌بودن:** فهرست بالا با `ls scripts/native` تأیید شد (۱۰ فایل). **بررسی عمیق:** برای فایل‌های ۱۹۷۴ و ۱۲۶۸ و ۹۳۳ خطی در این ممیزی فقط نقاط کلیدی با grep ثبت شد (بخش ۴)؛ خواندن کامل همه خطوط انجام نشده است.

### 3.2 `prepare-android.mjs` (۹۱۷ خط) و `prepare-ios.mjs` (۱۲۱ خط)
- `prepare-android.mjs`:
  - ثبت پلاگین‌ها در `MainActivity` با `registerPlugin(...)` (خطوط ۱۹۲–۲۴۵): `NATIVE_PLUGIN_CLASS`، `DAILY_ICON_SHORTCUTS_PLUGIN_CLASS`، `AnimatedIconWidgetPlugin`، `APP_ICON_PLUGIN_CLASS`، `KOTLIN_VOICE_PLUGIN_CLASS`.
  - تزریق Manifest (خطوط ۲۶۵–۴۴۷): permissions، `<uses-feature microphone required=false>`، `<service>`، `<receiver>`.
  - Gradle deps (خطوط ۴۶۶–۵۳۴) و ABI (خطوط ۵۵۰–۵۹۷).
  - R8/ProGuard rules برای Vosk/JNA و Sherpa (خطوط ۶۸۲–۷۴۴).
  - ذخیرهٔ `silero_vad.onnx` در کش/assets (خط ۹۰۴–۹۰۵).
- `prepare-ios.mjs`: پروژهٔ Capacitor iOS را روی macOS/Xcode می‌سازد و کلیدهای permission را به `Info.plist` می‌افزاید؛ `ios/` در checkout نیست (MISSING).

### 3.3 Dependencyهای Voice در `prepare-android.mjs`
- Vosk: `com.alphacephei:vosk-android:0.3.75@aar` (خط ۵۱۴) — **Voice**.
- JNA: `net.java.dev.jna:jna:5.18.1@aar` (خط ۵۱۳) — **Voice** (وابستگی Vosk).
- Java-WebSocket `1.6.0` (خط ۵۰۵) — **Voice (closed dispatch)**.
- Sherpa-ONNX (خط ۴۸۰–۴۸۹) — **Voice (ASR دستی و speaker)**.
- `androidx.webkit` (خط ۵۲۵–۵۳۴) — غیر Voice (WebView).

### 3.4 Permissions/`uses-feature`/service/receiver در Manifest تولیدی (`prepare-android.mjs`)
- `uses-permission` (خطوط ۲۶۵–۲۸۰):
  `INTERNET`، `ACCESS_NETWORK_STATE`، `CHANGE_WIFI_MULTICAST_STATE`، `POST_NOTIFICATIONS`، `RECORD_AUDIO`، `FOREGROUND_SERVICE`، `FOREGROUND_SERVICE_MICROPHONE`، `WAKE_LOCK`، `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`، `RECEIVE_BOOT_COMPLETED`، `BLUETOOTH_SCAN`، `BLUETOOTH_CONNECT`، `BLUETOOTH`، `BLUETOOTH_ADMIN`.
- `uses-feature android.hardware.microphone` با `required=false` (خط ۳۸۶).
- `<service>` با `android:exported="false"` و `android:foregroundServiceType="microphone"` (خطوط ۴۰۹–۴۱۳).
- `<receiver>` با `android:exported="false"` و intent `BOOT_COMPLETED` (خطوط ۴۳۱–۴۴۷).
- **حساسیت:** `RECEIVE_BOOT_COMPLETED` + `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` + `WAKE_LOCK` همزمان؛ این ترکیب باید در Play/policy و UX بازبینی شود (مرتبط با H-2 در گزارش موجود).

### 3.5 ممیزی dependencyهای Voice در کل ریپو (کلیدواژه‌ها)
| کلیدواژه | تعداد فایل (بدون `agents/`، بدون `node_modules`) | نمونه/مسیر | مصرف‌کنندهٔ Voice؟ |
|---|---|---|---|
| `vosk` | ۴۱ | `scripts/prepare-android.mjs:513-514`، `scripts/native/always-on-voice-service.mjs` | ✅ Voice |
| `jna` | ۸ (بیشتر bun.lock) | `prepare-android.mjs:513`، ProGuard خط ۶۸۸ | ✅ Voice |
| `sherpa` | ۱۴ | `prepare-android.mjs:466-489`، `scripts/native/sherpa-asr-engine.mjs`، `speaker-verification.mjs:16-17` | ✅ Voice |
| `silero` | ۱۵ | `scripts/native/silero-vad-gate.mjs:18-41`، `.gitignore:47` | ✅ Voice |
| `speaker` / `SpeakerVerification` | ۳۱ / ۹ | `scripts/native/speaker-verification.mjs`، `lib/capacitor/speaker-verification.ts`، `features/settings/.../SpeakerVerificationDisclosure.tsx` | ✅ Voice |
| `SpeakerEmbedding` | ۳ | `speaker-verification.mjs:16-17`، `docs/TINYASR-…md:310` | ✅ Voice |
| `Java-WebSocket` | ۲ | `prepare-android.mjs:504-505`، `closed-voice-dispatch.mjs:25,410-420` | ✅ Voice |
| `onnx` | ۱۶ | `.gitignore:47`، `speaker-verification.mjs`، `silero-vad-gate.mjs` | ✅ Voice |
| `SpeechRecognizer` (Android) | ۹ | `NATIVE-APP-ROADMAP.md:24`، `AndroidRuntimePermissions` | ✅ Voice (دستی، fallback) |
| `IOSSpeechRecognition` | ۵ | `lib/capacitor/ios-speech-recognition.ts`، `features/iot/hooks/iosVoiceRecognitionHelpers.ts` | ✅ Voice (iOS) |
| `SFSpeechRecognizer` | ۴ | `docs/IOS-VOICE-RECOGNITION.md:13` | ✅ Voice (iOS) |
| `webkitSpeechRecognition` / `SpeechRecognition` | ۵ / ۱۸ | `features/iot/hooks/useVoiceCommand.ts`، `features/iot/hooks/voiceRecognitionHelpers.ts`، `components/MasterHeader/VoiceCommandButton/` | ✅ Voice (Web) |
| `getUserMedia` | ۵ | `VOICE_PIPELINE_AUDIT.md:198`، `lib/audio/voiceAudioWorklet.ts` | ✅ Voice (monitor وب) |
| `AudioWorklet` | ۶ | `lib/audio/voiceAudioWorklet.ts` | ✅ Voice (monitor، غیر ASR) |
| `AudioRecord` | ۸ | `always-on-voice-service.mjs:1238` (`new AudioRecord`) | ✅ Voice (تنها مالک میکروفون native در always-on) |
| `MediaRecorder` | ۲ | `always-on-voice-service.mjs:28,115,1233` — فقط به‌عنوان `AudioSource` | ✅ Voice (ثابت AudioSource، نه ضبط) |
| `tinyasr` | ۳ | فقط `docs/` (`ANDROID-VOSK-SPEECH-MODELS.md:3`، `TINYASR-…md`) | ❌ **در کد وجود ندارد** (فقط مستند) |
| `lombalo` | ۱ | فقط `docs/TINYASR-PERSIAN-ANDROID-RESEARCH.md` | ❌ **در کد وجود ندارد** |
| `dpdfnet` | ۱ | فقط docs (Noise Suppression آزمایشی) | ❌ در کد وجود ندارد |
| `openwakeword` | ۱ | فقط docs (پژوهشی) | ❌ در کد وجود ندارد |
| `HOTWORD` | ۱ | فقط docs (AOSP VoiceInteraction) | ❌ در کد وجود ندارد |

### 3.6 فایل‌های باینری/مدل/WASM در ریپو
- `.onnx` / `.tzf` / `.so` / `.aar` / `.jar` / `.tflite` / `.bin` مرتبط با Voice: **هیچ‌کدام در ریپوی tracked نیست** (`git ls-files`).
- `.wasm`: `Dashboard/public/wasm/canvas_engine.wasm` (غیر Voice). `sensor_stats.wasm` و `iot_safety.mjs` فقط build output هستند (gitignored).
- `.mp3`: ۱۹ فایل در `Dashboard/assets/audio/playlist/` (پخش موسیقی/صدا، **نه** مدل ASR/VAD).
- `silero_vad.onnx` gitignored؛ در checkout فعلی **موجود نیست**.
- مدل Vosk فارسی/Sherpa: در Git نیست؛ طبق UI کاربر وارد می‌شود (`SpeechModelManager.tsx`).

---

## 4. Deep Dive: Existing Android Native Audio, Lifecycle, Manifest & Permissions

> **هشدار دامنه:** این بخش با grep و خواندن هدفمند نوشته شده است. همه خطوط فایل‌های بزرگ خوانده نشده‌اند؛ شماره‌خط‌ها از خروجی grep هستند.

### 4.1 `always-on-voice-service.mjs` (۱۹۷۴ خط)
**AudioRecord و PCM (خطوط ۸۹، ۱۲۳۳–۱۲۴۳، ۱۳۳۳، ۱۵۳۷):**
- `SAMPLE_RATE = 16000` (خط ۸۹).
- Sourceها: `UNPROCESSED` → `VOICE_RECOGNITION` → `MIC` به ترتیب اولویت؛ اگر `raw` خاموش باشد از `VOICE_RECOGNITION` شروع می‌شود (خطوط ۱۲۳۳–۱۲۳۵).
- `new AudioRecord(sources[i], SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, …)` (خط ۱۲۳۸) — **یک** AudioRecord در هر لحظهٔ روشن بودن always-on.
- bufferSize از `AudioRecord.getMinBufferSize(...)` (خط ۱۳۳۳).
- Audio format: PCM 16-bit mono (`ENCODING_PCM_16BIT`) — بر اساس `AudioFormat` و کامنت‌ها؛ تبدیل PCM16→Float32 در Kotlin/Java برای مدل Vosk استفاده نمی‌شود (Vosk PCM16 می‌گیرد).
- در `VOICE_RECOGNITION`/`UNPROCESSED` خاموش‌کردن AGC و NS سخت‌افزاری (خط ۱۵۳۷).

**Pre-roll ring buffer (خط ۹۳ و کامنت ۶۵):**
- `PRE_ROLL_FRAMES = 12` ⇒ کامنت می‌گوید «۳۸۴ms»؛ این یعنی frame ≈ ۳۲ms (۵۱۲ نمونه @16kHz). **تأیید شد:** ساختار دقیق بافر (آرایهٔ `short[][]` یا `ByteBuffer`) و سیاست overflow در خروجی grep دیده نشد — **نیازمند خواندن خطوط ۱۲۸۰–۱۵۰۰**.
- Thread-safety: `volatile` برای `lastAudioSource` (خط ۱۱۵)، `synchronized` برای WakeLock (خط ۳۶۶، ۳۸۴)؛ ring buffer در همین بررسی بازخوانی نشد.

**Lifecycle (خطوط ۲۶۵–۳۳۲):**
- `onStartCommand(Intent, flags, startId)` (خط ۲۶۵): return `START_STICKY` اگر `keepAlive` باشد، در غیر این صورت `START_NOT_STICKY` (خط ۲۶۹). اگر intent `null` باشد و keepAlive باشد `ACTION_START` را فرض می‌کند.
  - `ACTION_STOP` → `stopAlwaysOnInternal` و `START_NOT_STICKY` (خط ۲۷۱–۲۷۷).
  - `ACTION_RELOAD_CONFIG` → بازخوانی تنظیمات و `START_NOT_STICKY` (خط ۲۷۹–۲۸۶).
  - `EXTRA_MODEL_PATH` در SharedPreferences ذخیره می‌شود (خط ۲۹۰–۲۹۱).
  - `startForegroundWithNotification()` (خط ۲۹۳)؛ در خطا `START_NOT_STICKY` (خط ۲۹۷).
  - WakeLock با `PARTIAL_WAKE_LOCK` و tag `packageName:AlwaysOnVoice` (خط ۳۷۵).
- `onTaskRemoved(Intent)` (خط ۳۱۷): اگر کاربر متوقف نکرده باشد، مسیر «ادامه پس از حذف task» (`PREF_CONTINUE`، خط ۱۱۶) فعال می‌شود.
- `onDestroy()` (خط ۳۳۰) → `stopAlwaysOnInternal` که AudioRecord، wake feedback، SpeakerVerification، worker و WakeLock را آزاد می‌کند (خط ۳۳۵–۳۵۴، ۳۸۴).

**Foreground / notification:**
- Channel: `CHANNEL_ID = "home-control-always-on-voice"` (خط ۸۷).
- Notification: `buildForegroundNotification` (خط ۵۱۵)؛ عنوان فارسی «گوش دادن همیشگی فعال است» (خط ۵۲۹)؛ اکشن توقف با extra `userStop` (خط ۵۶۶).
- `foregroundServiceType`: `FOREGROUND_SERVICE_TYPE_MICROPHONE` در API ≥ ۲۹ (خط ۵۸۹، شرط نسخه در ۵۸۸).
- Thread/executor: در grep `Executor`/`newSingleThreadExecutor` دیده نشد؛ **نیازمند بررسی خطوط ۱۲۰۰–۱۴۰۰ و ۱۹۰۰–۱۹۷۴**.

**Audio focus / تماس / screen-off / permission revoke:** در grep `AudioFocus`، `PHONE_STATE`، `ACTION_SCREEN` پیدا نشد؛ **در کد این سرویس صریحاً مدیریت نشده** (نیازمند تأیید بیشتر).

**ارتباط با WebView / Plugin / handoff:**
- Listener Java (interface `AlwaysOnListener` در خط ~`127`): `onTranscript(String, List<String>, long)` و `onStateChanged(boolean, String, String)`.
- بین WebView حاضر و Closed Dispatch: اگر listener JS فعال باشد، رویداد به JS می‌رود؛ وگرنه `ClosedVoiceDispatch` بومی (خط ۳۰۵–۳۱۴ در `closed-voice-dispatch.mjs`).
- در JS، listenerها در `useAlwaysOnVoiceBridge.ts` (خطوط ۳۷۲–۳۷۶) به `AndroidRuntimePermissions.addListener` وصل می‌شوند.
- Handoff PTT ↔ Always-on: در این ممیزی مکانیزم مشترک و قفل مالکیت میکروفون پیدا نشد؛ نقشه این را «یک مالک میکروفون» می‌خواهد (TODO فاز صفر/یک).

### 4.2 `kotlin-voice-engine.mjs` (۱۲۶۸ خط)
- بخش‌های قابل reuse (DSP، normalization، telemetry، conversion): **نیازمند خواندن کامل** — در این ممیزی جزئیات بیشتر راستی‌آزمایی نشد.
- بخش‌های وابسته به Vosk/Sherpa را باید پس از بازخوانی جدا کرد.
- Plugin ثبت‌شده: `KotlinVoice` (در TS با `registerPlugin("KotlinVoice")`، `lib/capacitor/kotlin-voice.ts:43`) با متدهای `prewarm`، `telemetry`.

### 4.3 `sherpa-asr-engine.mjs` (۲۵۳ خط)
- موتور offline ASR Sherpa-ONNX (NeMo RNNT/CTC) — `OfflineRecognizer` در ProGuard keep rules (`prepare-android.mjs:730–741`).
- بازخوانی کامل در این ممیزی انجام نشد.

### 4.4 `silero-vad-gate.mjs` (۲۴۱ خط)
- `prepareSileroAsset(assets, sources)` (خطوط ۱۸–۴۱):
  - sourceهای ورودی + target (`silero_vad.onnx` در assets) را می‌گردد.
  - فقط اگر size با مدل pin‌شده مطابقت داشته باشد sha256 محاسبه می‌شود.
  - اگر `pin` معتبر بود، در صورت نیاز کپی و `true` برمی‌گرداند.
  - اگر هیچ منبعی معتبر نبود، پیام `"Optional Silero model unavailable; mathematical VAD fallback enabled."` (خط ۳۹) و `false`.
  - **نکته امنیتی:** fallback (`false`) بدون خطا ادامه می‌دهد؛ ریسک «خاموش‌شدن بی‌صدای VAD مدل» را باید در UI/telemetry نشان داد.
- `prepareSileroVadGate(sourceDirectory, packageName)` (خط ۴۳) — Kotlin gate با `threshold = when (sensitivity)` (خط ۱۷۳). جزئیات fallback ریاضی VAD داخل Kotlin خوانده نشد.

### 4.5 `speaker-verification.mjs` (۹۳۳ خط) و `lib/capacitor/speaker-verification.ts` (۱۸۴ خط)
- Import از `com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor` و `SpeakerEmbeddingExtractorConfig` (خطوط ۱۶–۱۷).
- `verifyUtterance()`: در حالت خاموش/بدون مدل/بدون پروفایل، `verified=true` (fail-open، مطابق M-2 در گزارش قبلی).
- `deleteModel()` فایل ONNX و metadata را حذف می‌کند ولی `profiles.json` را خیر (M-6).
- Threshold JS: در `tests/speaker-verification.test.mjs` قرارداد دارد (اجرا نشد).

### 4.6 `closed-voice-dispatch.mjs` (۵۵۱ خط)
- `prepareClosedVoiceDispatch(directory, packageName)` (خط ۵).
- کلاس `ClosedVoiceDispatch` (خط ۳۲)، `static volatile current`، `Handler` روی `MainLooper`.
- ثابت‌ها: `STATES_CACHE_TTL_MS = 6000L` (۳۵)، `FALLBACK_AMBIGUITY_MARGIN = 0.12` (۳۶)، `AMBIGUITY_LL_GAP = 1.5` (۳۷).
- `privateAddress(host)` (خط ۸۸) — فقط آدرس‌های private مجاز هستند.
- `configure(context, plan)` (خط ۱۳۴)، `prewarm` (خط ۱۴۶)، `dispatch(context, candidates, wakeLabel, wakeAlreadyVerified)` (خط ۳۰۵)، `dispatchScored(...)` (خط ۳۱۴).
- `DispatchSocket extends WebSocketClient` (خط ۴۱۰) با `URI.create("ws://" + host + ":81")` (خط ۴۲۰) — **cleartext** و پورت ثابت ۸۱؛ `connectTimeout` = 2000.
- `feedback(context, text)` (خط ۵۳۹) — TTS/صدای بازخورد.

### 4.7 Manifest، ثبت Plugin و TS Interface
- Manifest: در §3.4.
- Plugin در `MainActivity`: `registerPlugin(KOTLIN_VOICE_PLUGIN_CLASS)` (`prepare-android.mjs:245`) و `registerPlugin(NATIVE_PLUGIN_CLASS)` (خط ۲۱۱).
- TS:
  - `lib/capacitor/kotlin-voice.ts`: `registerPlugin<KotlinVoicePlugin>("KotlinVoice")` با `prewarmKotlinVoiceGrammar` و `getKotlinVoiceTelemetry`.
  - `lib/capacitor/speaker-verification.ts`: interface Speaker.
  - Plugin Permissions `AndroidRuntimePermissions`: listenerها `alwaysOnVoiceTranscript`، `speechModelStateChanged`، `alwaysOnVoiceStateChanged` (در `useAlwaysOnVoiceBridge.ts:372–376`).

### 4.8 نقشهٔ مالکیت میکروفون (Android/Web/iOS)
| نقطه | فایل | وضعیت |
|---|---|---|
| `AudioRecord` (Always-on) | `always-on-voice-service.mjs:1238` | مالک اصلی native |
| `AudioRecord` (Sherpa دستی) | `sherpa-asr-engine.mjs` / `kotlin-voice-engine.mjs` (نیازمند تأیید بیشتر) | **احتمال دوم مالک** — باید تأیید شود |
| `AudioRecord` (Speaker) | `speaker-verification.mjs` (نیازمند تأیید) | **احتمال سوم** |
| `SpeechRecognizer` (دستی Android) | `AndroidRuntimePermissions` | مالک جدا |
| `MediaRecorder` | فقط `AudioSource` constant | بدون ضبط |
| `getUserMedia` + `AudioWorklet` (Web) | `lib/audio/voiceAudioWorklet.ts` | مانیتور سطح، جدا از ASR |
| `SpeechRecognition` (Web) | `features/iot/hooks/useVoiceCommand.ts` | مالک جدا روی وب |
| `SFSpeechRecognizer` (iOS) | پلاگین native ادعاشده، در checkout **MISSING** | ناموجود |

**نتیجه:** احتمال چند مالک میکروفون روی Android (Always-on + دستی + Speaker) وجود دارد؛ نقشه این را «یک مالک» می‌خواهد. این موضوع در بخش ۸ به‌عنوان بدهی فنی ثبت می‌شود.

---

## 5. JS/TS Voice AI Layer, Web/iOS Leakage & Reusable Persian NLP

### 5.1 فایل‌های JS/TS اصلی
| فایل | خط | نقش |
|---|---|---|
| `features/iot/hooks/useVoiceCommand.ts` | 123 | انتخاب session بر اساس پلتفرم (Web/Android/iOS)؛ وب: `continuous=true`، `interimResults=true`، `fa-IR` |
| `features/iot/hooks/androidVoiceRecognitionHelpers.ts` | 227 | helperهای دستی Android (Sherpa/Vosk/SpeechRecognizer) |
| `features/iot/hooks/iosVoiceRecognitionHelpers.ts` | 211 | helperهای iOS (`IOSSpeechRecognition`) |
| `features/iot/hooks/voiceRecognitionHelpers.ts` | 431 | helper مشترک (وب و PTT) |
| `features/iot/hooks/useAlwaysOnVoiceBridge.ts` | 526 | bridge always-on: `buildCurrentAlwaysOnConfig` (خط ۳۸)، hook اصلی (خط ۱۱۶)، listenerها (۳۷۲–۳۷۶)، `guardedExecuteMacro` (۲۶۴) |
| `features/iot/public/AlwaysOnVoiceBridge.ts` | — | public barrel |
| `lib/capacitor/ios-speech-recognition.ts` | 70 | wrapper TS برای پلاگین iOS (`checkVoicePermissions`، `requestVoicePermissions`، `isSpeechRecognitionAvailable`، `start/stop/cancelSpeechRecognition`) |
| `lib/capacitor/kotlin-voice.ts` | 78 | `registerPlugin("KotlinVoice")` |
| `lib/capacitor/speaker-verification.ts` | 184 | Speaker TS |
| `features/iot/services/nativeVoiceRoutes.ts` | — | مسیرهای native ↔ action |
| `features/iot/services/voiceCommandJournal.ts` | — | ژورنال فرمان |
| `features/iot/utils/voiceIntentMatching.ts` | — | تطبیق intent |
| `lib/audio/voiceAudioWorklet.ts` | — | AudioWorklet مانیتور |

### 5.2 UI، Settings، Onboarding و gating پلتفرم
- Components:
  - `components/MasterHeader/VoiceCommandButton/` (index، Horizontal/VerticalVoiceButton، conversationalMatcher، useVoiceCommandHandler، utils، types).
  - `features/settings/components/voice-commands-section/` (شامل `AlwaysOnVoiceCard.tsx`، `SpeakerVerificationDisclosure.tsx`، `SpeechModelManager.tsx`، `VoiceCommandEditor.tsx`، `VoiceTranscriptOverlay.tsx`، `listeningState.ts`، `voiceActions.ts`).
  - `features/settings/components/android-section/` (AndroidPlatformSection، PermissionsStatusCard، AndroidDeviceInfoCard، …).
  - `features/settings/components/layout-section/WakeLockToggle.tsx`.
  - `components/stageshow/AndroidAppStageshow.tsx`.
- Gating: در `features/settings/public/` و `features/iot/public/` از barrelها استفاده می‌شود. **نحوهٔ دقیق gate پلتفرم (dynamic import یا asset مشترک)** در این ممیزی کامل بررسی نشد — نیازمند `grep -n "isNative\|Capacitor.getPlatform\|dynamic(" features/settings/.../voice*`.

### 5.3 Service Worker / PWA / `public/` / `assets/`
- `Dashboard/public/` ۷۶۱ فایل (بیشتر static)؛ مرتبط با voice: `public/wasm/canvas_engine.wasm` (غیر voice)، مدل voice در `public/` وجود ندارد.
- Service Worker/PWA cache: **نیازمند بررسی** (`public/sw.js` یا `next-pwa` در `next.config.ts`) — در این ممیزی ثبت نشد.
- `assets/audio/playlist/*.mp3` (۱۹ فایل): پخش موسیقی/صدا، بدون ارتباط ASR.

### 5.4 ماژول‌های قابل reuse برای Persian NLP/intent
| قابلیت | مسیر | ورودی/خروجی | وضعیت |
|---|---|---|---|
| تطبیق مکالمه‌ای فارسی | `components/MasterHeader/VoiceCommandButton/conversationalMatcher.ts` | transcript + شیء فرمان → نتیجه تطبیق | قابل reuse |
| تطبیق intent مشترک | `features/iot/utils/voiceIntentMatching.ts` | متن → intent | قابل reuse |
| helper مشترک | `features/iot/hooks/voiceRecognitionHelpers.ts` (۴۳۱ خط) | نرمال‌سازی و candidate | قابل reuse (با بازبینی) |
| نرمال‌سازی Native (DSP/fold) | `scripts/native/closed-voice-dispatch.mjs:36–60` (foldedWordSet، Protected tokens، Filler tokens) | token list → similarity | قابل reuse با پورت به Kotlin/TS |
| guardهای نفی/پرسش/شرط | `always-on-voice-service.mjs:616–624` (`shouldDropInNativeGuard`، `doesPartialLookLikeCompleteCommand`) | transcript → bool | قابل reuse |
| context biasing (اتاق/گروه/segment) | در خواندن کامل بررسی نشد | — | نیازمند بررسی |

### 5.5 تست‌های مرتبط با voice/native/safety در `tests/`
| تست | تمرکز (از نام و بررسی سرسری) |
|---|---|
| `always-on-voice-range.test.mjs` | بازهٔ حساسیت/فاصله Always-on |
| `always-on-vosk-contract.test.mjs` | قرارداد Vosk Always-on |
| `voice-battery-accuracy.test.mjs` | مصرف باتری (بدون اندازه‌گیری واقعی) |
| `voice-far-field-pipeline.test.mjs` | قرارداد far-field (بدون داده دستگاه) |
| `voice-fallback-recovery.test.mjs` | بازیابی fallback |
| `voice-settings.test.mjs` | تنظیمات voice |
| `voice-worklet-and-matching.test.mjs` | AudioWorklet + تطبیق |
| `speaker-verification.test.mjs` | قرارداد class/hook/threshold |
| `prepare-android-generators.test.mjs` | خروجی generatorهای Android |
| `apk-size-budget.test.mjs` | بودجه حجم APK |
| `capacitor-updater-bridge.test.mjs` | OTA bridge |
| `android-back-navigation.test.mjs` | ناوبری Back |
| `iot-safety-boundary.test.mjs`، `iot-confirmation-queue.test.mjs`، `iot-origin-propagation.test.mjs`، `iot-transport-wiring.test.mjs`، `boundary-contracts.test.mjs`، `safety-net.test.mjs`، `iot-pwm-group.test.mjs` | ایمنی و مرز actuator |
| `local-ws-batch-pin.test.mjs`، `mqtt-*.test.mjs` | writerهای WS/MQTT |

**اجرا نشدند** (طبق درخواست کاربر، تست اجرا نشد).

---

## 6. Hardware Command Writers & Safety Boundary Map (Read-Only)

### 6.1 Writerهای سخت‌افزاری (تشخیص با grep روی `publish(`، `.send(`، WebSocket، MQTT، BLE، HTTP)
مسیرهای مهم (فهرست کامل حدود ۷۰ فایل در `features/`، `lib/`، `app/`، `components/`):
- **MQTT:** `features/iot/services/mqtt/client.ts`، `init.ts`، `lazyPublishers.ts`، `protocol.generated.ts`، `features/settings/components/mqtt-section/*`.
- **Local WebSocket:** `features/iot/services/localWs/client.ts`.
- **Device gateway / Cloudflare:** `features/iot/services/deviceGatewayAdapter.ts`، `features/iot/services/cloudflare/mappers.ts`، `features/iot/hooks/achaemenidState/useCloudflarePush.ts`.
- **Direct/batch/macro/queue:**
  - `features/lighting/hardwareDispatch.ts`، `lightingOriginDispatch.ts`
  - `features/iot/hooks/achaemenidState/usePinOperations.ts`، `useSegmentUpdates.ts`، `useConnectionStrategy.ts`، `buildEspConfig.ts`
  - `features/iot/hooks/publishRemovedHwModuleSegments.ts`
  - `features/iot/hooks/useAlwaysOnVoiceBridge.ts` (`guardedExecuteMacro`، خط ۲۶۴)
  - `lib/iot/safety-boundary/confirmation-queue.ts`، `confirmation-challenges.ts`، `cooldown-registry.ts`
- **Native (Kotlin):** `ClosedVoiceDispatch` (`closed-voice-dispatch.mjs:410–420`، `ws://<host>:81`).
- **BLE:** `@capacitor-community/bluetooth-le` در `package.json`؛ writerهای BLE در بررسی مشخص نشدند.

### 6.2 وضعیت فعلی (طبق `docs/AI-HARDWARE-ACTION-BOUNDARY.md` و `docs/iot-safety-contracts.md`)
| کنترل | وضعیت |
|---|---|
| Confirmation queue | وجود دارد (`confirmation-queue.ts`) ولی **به transport تولیدی وصل نیست** |
| Authorization / ACL | بخشی (`auth-rbac.test.mjs`، `features/auth`) — به actuator end-to-end متصل نیست |
| Cooldown | وجود دارد (`cooldown-registry.ts`) |
| Payload bounds | در `iot-safety-boundary.test.mjs` قرارداد دارد؛ enforcement تولیدی تأیید نشد |
| Origin tracking | `iot-origin-propagation.test.mjs` و `lightingOriginDispatch.ts` — **نشت origin** طبق سند پذیرفته شده |
| `FakeCommandSink` / transport mock | قابل تزریق در `iot-transport-wiring.test.mjs` (نیازمند تأیید کد) |
| Telemetry = interlock | ❌ اثبات ایمنی فیزیکی نیست (سند صریح) |

### 6.3 مسیر فرمان از `useAlwaysOnVoiceBridge.ts` تا writer
1. Native Always-on (`AlwaysOnVoiceService`) → Plugin event `alwaysOnVoiceTranscript` (`useAlwaysOnVoiceBridge.ts:372`).
2. `handleTranscriptEvent` → تطبیق (`conversationalMatcher`/`voiceIntentMatching`) → نتیجه با `dispatchedCount`.
3. `guardedExecuteMacro` (خط ۲۶۴) → cooldown/confirmation (در صورت وجود).
4. dispatch به action (`nativeVoiceRoutes.ts` / `hardwareDispatch.ts`) → writer (MQTT/WS/Cloudflare).
5. مسیر موازی native: اگر WebView حاضر نباشد → `ClosedVoiceDispatch` → `ws://<host>:81` (بدون مسیر JS guard).

**نقطهٔ ضعف:** مسیر ۵ (native closed route) از guard JS عبور نمی‌کند؛ این همان ریسک M-4 در گزارش قبلی است.

---

## 7. Baseline Verification Results (Safe Read-Only Commands)

> **روش:** چون `Dashboard/` در checkout فعلی `node_modules` ندارد و `npm ci` به‌دلیل نبود `package-lock.json` شکست خورد، یک کپی از `Dashboard/` (بدون `.git`) در `/tmp/dash` ساخته شد، `npm install --ignore-scripts` (۱۹۱ بسته، ~۳۳ ثانیه) اجرا شد و تمام دستورها **در کپی** اجرا شدند. هیچ فایل ریپو تغییر نکرد.
> **محدودیت:** lockfile npm ساخته‌شده با `bun.lock` یکسان نیست؛ نسخه‌ها ممکن است کمی متفاوت باشند.

| دستور | Exit | مدت | نتیجه |
|---|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **0** | ~35s | بدون خطا |
| `npm run lint` (Biome) | **0** | ~4s | 847 فایل بررسی شد؛ **96 warning، 21 info** |
| `npm run lint:ox` (oxlint 1.98.0 + `--deny-warnings`) | **1** | ~6s | **1280 error، 1 warning** در ۸۸۴ فایل (baseline شکست‌خورده). بیشترِ خطاها از قواعد anti-slop سفارشی‌اند: `require-readable-spacing` (~871)، `no-shape-in-symbol-names` (~253)، `require-safety-comment-for-type-assertion` (~69)، `no-known-value-widening` و غیره؛ بیشترین تمرکز در `features/settings`، `components/conditions-section`، `features/iot`، `components/canvas` |
| `npm run format:check` (داخل ریپو) | **0** | ~1s | «no changed source files» (چون base تغییری ندارد؛ این اسکریپت diff-based است و کل درخت را تأیید نمی‌کند) |
| `npm run docs:check` | **0** | <1s | ۱۳ سند canonical، لینک‌ها معتبر |
| `npm run version:check` | **0** | ~1s | `dashboard=1.56.16`، `native=1.17.4`، `androidVersionCode=79264` |
| `npm test` | — | — | **اجرا نشد** (طبق درخواست کاربر) |
| `npm run android:prepare` / `android:sync` / `android:debug-apk` | — | — | **اجرا نشد**: Java/SDK/Gradle/Rust نصب نیست؛ `android/` وجود ندارد؛ اجرای `prepare-android.mjs` پوشهٔ `android/` را می‌سازد و `configure-android-signing.mjs` در Gradle می‌نویسد. `git status` قبل و بعد برابر ماند. |
| `npm run build` / `ios:*` | — | — | **اجرا نشد** (طبق درخواست کاربر و عدم ابزار) |

**تفکیک:**
- `lint:ox` شکست‌خورده است؛ این یک **baseline موجود** است و نباید به‌عنوان regression این فاز شناخته شود.
- `format:check` به‌تنهایی کافی نیست؛ برای اعتبارسنجی کامل باید `FORMAT_BASE_SHA` تنظیم شود.

---

## 8. Native Debt, Risks, Open Decisions & Exact Milestone 1 File Map

### 8.1 جدول بدهی فنی Native
| # | بدهی/شکاف | شواهد | شدت |
|---|---|---|---|
| D-1 | Guardrail ایمنی actuator به مسیر تولیدی وصل نیست | `docs/AI-HARDWARE-ACTION-BOUNDARY.md`، `VOICE_PIPELINE_AUDIT.md` H-1 | 🔴 بالا |
| D-2 | `ClosedVoiceDispatch` بدون guard JS و با `ws://…:81` cleartext | `closed-voice-dispatch.mjs:410–420` | 🔴 بالا |
| D-3 | چند مالک احتمالی `AudioRecord` (Always-on، Sherpa دستی، Speaker) | بخش 4.8 | 🟠 متوسط-بالا |
| D-4 | Vosk و Sherpa هم‌زمان؛ نقشه TinyASR-only می‌خواهد | `prepare-android.mjs:466–514`، C-3 | 🟠 متوسط |
| D-5 | Speaker fail-open (`verified=true` وقتی خاموش/بدون پروفایل) | `speaker-verification.mjs`، M-2 | 🔴 بالا (امنیتی) |
| D-6 | `RECEIVE_BOOT_COMPLETED` + `WAKE_LOCK` + `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | `prepare-android.mjs:265–280`، `:431–447` | 🟠 متوسط (policy/UX) |
| D-7 | `usesCleartextTraffic`/`cleartext: true` در build | `capacitor.config.json` | 🟠 متوسط (فقط LAN) |
| D-8 | Silero fallback بی‌صدا؛ VAD بدون مدل ریاضی تأیید نشده | `silero-vad-gate.mjs:39` | 🟡 پایین |
| D-9 | `deleteModel()` profiles را پاک نمی‌کند | `speaker-verification.ts`، M-6 | 🟡 پایین |
| D-10 | Web/iOS leakage: `SpeechRecognition` و `IOSSpeechRecognition` در bundle مشترک | `useVoiceCommand.ts`، `ios-speech-recognition.ts` | 🟡 پایین-متوسط |
| D-11 | `lint:ox` baseline شکست‌خورده (1280 error) | بخش 7 | 🟠 متوسط |
| D-12 | iOS native پلاگین ناموجود در checkout | `docs/IOS-VOICE-RECOGNITION.md`، H-3 | 🟠 متوسط |
| D-13 | Tooling native در محیط نصب نیست (Java/SDK/NDK/Rust/Gradle/CMake/Bun) | بخش 0.3 | 🔴 بلاکر برای Milestone |
| D-14 | تاریخچهٔ git squash شده؛ مبنای VOICE_PIPELINE_AUDIT قابل مقایسه نیست | بخش 0.1 | 🟡 پایین |

### 8.2 تصمیم‌ها و blockerهای باز
- **عبارت نهایی Wake Word فارسی:** تصمیم‌نشده (در نقشه ذکر شده اما انتخاب نهایی ثبت نشده).
- **دیتاست/مدل KWS:** در ریپو نیست؛ نیازمند تصمیم و provenance.
- **دستگاه‌های تست:** Redmi Note 11 با Android 13 و یک دستگاه Android 14+ — در دسترس نبودند و هیچ تست دستگاهی اجرا نشد.
- **Toolchain Rust/NDK/JDK/Gradle/CMake:** نصب نیست.
- **مجوز Lombalo:** در ریپو مدرک/اعلان مجوز ثبت نشده (فقط docs).
- **سیاست branch/PR/main:** تضاد C-1 تا حل نشود، Milestone ها نباید آغاز شوند.
- **شماره‌گذاری فازها (C-2):** نیازمند تطبیق دقیق بخش ۱۴ و ۱۹ در نقشه.
- **Signing:** keystore پایدار و certificate pin ـ در این ممیزی هیچ secret بررسی نشد (عمداً).

### 8.3 Milestone 1 (Android Native Audio Foundation) — نقشهٔ پیشنهادی فایل‌ها
> **پیشنهاد، نه اجرا.** فقط templateها/سورس مبدأ و تست‌ها؛ فایل generated در `android/` تغییر نمی‌کند.

**فایل‌های تغییرکننده/ایجادشونده (پیشنهادی):**
- `scripts/native/audio-owner.mjs` (جدید): مالک واحد `AudioRecord` با قرارداد start/stop/handoff.
- `scripts/native/audio-ring-buffer.mjs` (جدید): ring buffer جدا از سرویس با تست‌پذیری.
- `scripts/native/always-on-voice-service.mjs` (تغییر): استفاده از `audio-owner`؛ حذف AudioRecord تکراری.
- `scripts/native/sherpa-asr-engine.mjs` و `speaker-verification.mjs` (تغییر): حذف ساخت AudioRecord مستقل.
- `scripts/prepare-android.mjs` (تغییر): ثبت وابستگی‌های جدید؛ حذف Vosk/Sherpa در فازهای بعدی (نه در M1).
- `lib/capacitor/speaker-verification.ts` و `lib/capacitor/kotlin-voice.ts` (تغییر محدود به contract).
- `tests/audio-owner-contract.test.mjs` (جدید).
- `tests/audio-ring-buffer.test.mjs` (جدید).
- `tests/prepare-android-generators.test.mjs` (تغییر برای سازگاری).
- `tests/speaker-verification.test.mjs` (تغییر: fail-closed).

**تست‌های unit/contract که اول (TDD) نوشته می‌شوند (نام پیشنهادی):**
1. `audio-owner-single-recorder`: بیش از یک AudioRecord در یک لحظه مجاز نیست.
2. `audio-owner-handoff`: انتقال مالکیت بین Always-on و PTT بدون race.
3. `ring-buffer-384ms`: ظرفیت دقیق ۱۲ فریم و overflow رفتار مشخص.
4. `speaker-fail-closed`: بدون مدل/پروفایل، `verified=false`.
5. `closed-dispatch-no-cleartext-public`: فقط آدرس private و هشدار cleartext.

> **یادداشت:** اجرای این تست‌ها طبق درخواست کاربر در این فاز انجام نشد.

---

## 9. Key Raw Code Excerpts Appendix

> قطعه‌ها کوتاه و بدون اطلاعات حساس‌اند. برای جزئیات کامل فایل اصلی را ببینید.

### 9.1 `scripts/native/always-on-voice-service.mjs` (ثابت‌ها و `AudioRecord`، خطوط ۸۹–۹۳، ۱۲۳۳–۱۲۴۳)
```java
private static final int SAMPLE_RATE = 16000;
private static final int PRE_ROLL_FRAMES = 12; // 384ms ring buffer so first syllable is never clipped
...
int[] sources = {MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.VOICE_RECOGNITION,
                 MediaRecorder.AudioSource.MIC};
...
record = new AudioRecord(sources[i], SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, ...);
```

### 9.2 `scripts/native/always-on-voice-service.mjs` (`onStartCommand`، خطوط ۲۶۵–۲۷۷)
```java
public int onStartCommand(Intent intent, int flags, int startId) {
    ...
    int restartMode = keepAlive ? START_STICKY : START_NOT_STICKY;
    String action = intent == null ? (keepAlive ? ACTION_START : ACTION_STOP) : intent.getAction();
    if (ACTION_STOP.equals(action)) {
        ...
        return START_NOT_STICKY;
    }
```

### 9.3 `scripts/native/always-on-voice-service.mjs` (Foreground type، خطوط ۵۸۸–۵۹۱)
```java
startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
```

### 9.4 `scripts/native/silero-vad-gate.mjs` (fallback، خطوط ۳۸–۴۰)
```js
console.info("[Android] Optional Silero model unavailable; mathematical VAD fallback enabled.");
return false;
```

### 9.5 `scripts/native/closed-voice-dispatch.mjs` (WebSocket cleartext، خطوط ۴۱۰–۴۲۰)
```java
private final class DispatchSocket extends WebSocketClient {
    ...
    super(URI.create("ws://" + host + ":81"), new Draft_6455(), null, 2000);
```

### 9.6 `scripts/prepare-android.mjs` (Gradle deps، خطوط ۵۱۳–۵۱۴ و Manifest، ۴۰۹–۴۱۳)
```js
"    implementation 'net.java.dev.jna:jna:5.18.1@aar'",
"    implementation 'com.alphacephei:vosk-android:0.3.75@aar'",
...
'            android:foregroundServiceType="microphone" />',
```

### 9.7 `features/iot/hooks/useAlwaysOnVoiceBridge.ts` (listenerها، خطوط ۳۷۲–۳۷۶)
```ts
AndroidRuntimePermissions.addListener("alwaysOnVoiceTranscript", handleTranscriptEvent),
AndroidRuntimePermissions.addListener("speechModelStateChanged", (event) => { ... }),
AndroidRuntimePermissions.addListener("alwaysOnVoiceStateChanged", (stateEvent) => { ... }),
```

---

## پایان کار و بازبینی نهایی
- `git status` بعد از نوشتن این فایل: فقط `Dashboard/VOICE_AI_PHASE0_AUDIT.md` (untracked/new).
- هیچ سکرت، `.env` واقعی، keystore، token، URL دارای credential یا IP خصوصی در این فایل ثبت نشده است. آدرس `ws://<host>:81` placeholder است.
- اجرای تست و build انجام نشد؛ typecheck، lint، lint:ox، format:check، docs:check و version:check اجرا شد.
- **پوشش این ممیزی:** بخش‌های ۰، ۱، ۲، ۳ و ۷ کامل‌تر؛ بخش‌های ۴، ۵ و ۶ با grep و خواندن هدفمند (نه خط‌به‌خط). مواردی که «نیازمند بررسی» علامت خورده‌اند، در فاز بعد باید تکمیل شوند.
