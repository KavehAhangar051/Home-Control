# تحلیل جامع زبان‌های Native و مهاجرت به WebAssembly در Home-Control-Dashboard

این گزارش وضعیت واقعی کدهای Native/WASM در مخزن `KavehAhangar051/Home-Control-Dashboard` (نسخه `1.70.0`) را بر پایه فایل‌های واقعی و پشته `TypeScript ^7.1.2`، `React ^19.3.1`، `Next.js ^16.5.3`، `Turbopack`، `React Compiler`، `Three.js ^0.188.0`، `ECharts 6.1.0` و `Capacitor 9.2.1` بررسی می‌کند. آستانه‌های بنچمارک و Go/No-Go صرفاً **پیشنهاد مهندسی** هستند و نتیجه تست اجراشده محسوب نمی‌شوند.

## ۱. خلاصه اجرایی و ماتریس مقایسه جامع

اکثر بخش‌های داشبورد (UI، مدیریت وضعیت، شبکه MQTT و DOM) باید در TypeScript بمانند. بهترین الگوی مهاجرت برای این پروژه: **Rust** به‌عنوان موتور اصلی محاسبات WASM، **Fire** به‌عنوان گارد اثبات صوری (همراه لایه جدید هوش مصنوعی)، حفظ **AssemblyScript** فقط برای ماژول کوچک موجود (`sensor-stats.ts`)، عدم ورود **Zig** در شرایط فعلی، محدود کردن **Go** به سمت سرور/لبه و **ممنوعیت تولیدی Rattle**.

| معیار | Rust (`wasm32-unknown-unknown`) | Zig | Fire (`firelang.si`) | Go | Rattle (`anthropics/rattle`) |
| --- | --- | --- | --- | --- | --- |
| حجم باینری WASM | بسیار کم (`canvas_engine.wasm`: `17,097` بایت ≈ `16.7 KiB`) | بسیار کم (`ReleaseSmall`؛ `ReleaseFast` همراه `simd128` بزرگ‌تر) | کم (برای توابع قراردادی کوچک + wrapper `.mjs`/`.d.ts`) | بسیار زیاد (`~2 MB` سربار ران‌تایم خالی) | غیررسمی/آزمایشی (مخزن اصلی فقط x86-64 Linux AVX2) |
| Garbage Collector | ندارد | ندارد | ندارد | دارد | ندارد |
| ایمنی حافظه | بسیار بالا (Borrow Checker؛ به‌جز بلوک‌های `unsafe`) | متوسط (کنترل دستی بدون Borrow Checker) | بالا در قراردادهای تعریف‌شده (Z3؛ کامپایلر هنوز آزمایشی) | بالا (GC و بررسی مرزها) | دارای شکاف‌های ایمنی، ممیزی‌نشده |
| Capacitor Android/iOS | عالی (`chrome >= 111`, `ios_saf >= 16.4`) | بسیار خوب (حالت freestanding) | مشروط (نیاز به `fire`/`z3` در بیلد؛ fallback به TS دارد) | ضعیف (سربار حجم در OTA با `@capgo/capacitor-updater`) | نامناسب |
| اثبات صوری | خارج از زبان | ندارد | بومی (`requires`/`ensures`، `by decide`، `Z3`، خروجی `.lean`/`.smt2`) | ندارد | بومی در پژوهش (`AnTT` و بک‌اند x86 O3) |
| اکوسیستم | بسیار بالغ (`cargo`, `simd128`, `core::arch::wasm32`) | سبک و در حال رشد | بسیار جدید (`fire-0.0.3.6`) | بالغ در سرور، محدود در WASM سبک | متوقف‌شده (بدون نگهداری فعال) |
| سرعت بیلد | متوسط/کند با `lto = true` | بسیار سریع | سریع + زمان Z3 | بسیار سریع | بسیار کند (bootstrap حدود ۴–۶ ساعت روی ۱۲ هسته/۳۲GB) |
| بلوغ تولیدی | آماده تولید | نیمه‌بالغ | آزمایشی | آماده در سرور؛ ضعیف در WebView | پیش‌نمایش پژوهشی، **ممنوع در تولید** |
| نقش پیشنهادی | موتور اصلی محاسبات سنگین | گزینه فرعی فوق‌کوچک | اثبات صوری و گارد عددی AI | فقط سرور/لبه (`MQTT ↔ WS`) | صرفاً پایش پژوهشی |

## ۲. وضعیت فعلی کدهای Native/WASM در مخزن

مخزن دارای سه پیاده‌سازی با مسیر fallback امن به JS/TS است:

- **Rust Canvas Engine (`rust/canvas-engine/`)**:
  - `Cargo.toml`: پکیج `canvas_engine` (`0.1.0`, edition `2021`, `publish = false`), `crate-type = ["cdylib"]`, پروفایل `release` با `opt-level = "s"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = true`.
  - `src/lib.rs`: ثابت‌های `GEOMETRY_COMPONENTS = 8` و `FINE_SAMPLES = 48`. توابع صادرشده (`#[no_mangle] pub extern "C"`): `alloc_f64`, `alloc_f32`, `dealloc_f64`, `dealloc_f32` و `sample_bezier_tracks(input_pointer, track_count, output_steps, output_pointer) -> usize` (ورودی `8` مقدار `f64` به ازای هر منحنی بیزیر، خروجی `(steps + 1) * 2` مقدار `f32` هم‌تراز با Float32 Bernstein LUT و `Math.round`).
  - باینری: `public/wasm/canvas_engine.wasm` (`17,097` بایت). اسکریپت `scripts/build-canvas-wasm.mjs` در صورت نبود `cargo` یا هدف `wasm32-unknown-unknown` (وقتی `REQUIRE_CANVAS_WASM !== "true"`) از باینری موجود/fallback استفاده می‌کند.
- **Fire Formal Bounds (`fire/render_bounds.fire`)**:
  - توابع با قرارداد `requires`/`ensures`: `next_frame_slot`, `safe_luminance_milli`, `lerp_coord_milli`, `blend_byte`.
  - قضایای `by decide`: `frame_wraps`, `frame_advances`, `reduced_motion_locks_base` و بررسی‌های `#eval` برای هر چهار تابع.
  - `scripts/build-fire-wasm.mjs`: اختیاری بودن `firec`/`fire` و `z3` (مگر با `--strict`)، اجرای `check` و کامپایل `wasm --ts -o lib/fire-wasm/<name>.wasm`، بررسی `.mjs`/`.d.ts` و کپی wrapper به `public/wasm/<name>.mjs`.
- **AssemblyScript (`assemblyscript/sensor-stats.ts`) و Worker (`features/iot/workers/sensorStatsWasm.ts`)**:
  - خروجی `summarize(valuesPointer, length, outputPointer)`: رد مقادیر `!isFinite` و نوشتن ۵ مقدار `f64` (`40` بایت): `count`, `min`, `max`, `mean`, `latest`.
  - `scripts/build-assemblyscript-wasm.mjs`: بیلد با `assemblyscript 0.28.21` و `--runtime stub --optimizeLevel 3 --shrinkLevel 2 --noAssert` به `public/wasm/sensor_stats.wasm`.
  - `sensorStatsWasm.ts`: دریافت از پارامتر URL با تایم‌اوت `15_000` میلی‌ثانیه (`createTimeoutSignal`)، اعتبارسنجی کامل exportها (`readSensorStatsExports`) و رشد حافظه در صفحات `65_536` بایتی (`64 KiB`). **نقطه بهبود:** فیلتر `validValues` هنوز در JS آرایه جدید می‌سازد و خروجی در شیء جدید کپی می‌شود.
- **پیکربندی کلیدی پروژه**: `package.json` دارای `bun@1.5.0`، `zustand ^5.1.1`، `valibot ^1.6.0`، `mqtt ^5.18.1`، `naga-wasm ^31.1.0`، `tinybench ^6.2.6`، `@biomejs/biome ^2.6.12` و `oxlint 1.99.0` است. `next.config.ts` دارای `output: "standalone"`، `reactCompiler: true`، `images: { unoptimized: true }`، `typescript: { ignoreBuildErrors: false }` و `turbopack: {}` است.

## ۳. بخش‌هایی که باید در TypeScript 7.1 + React 19.3 + Next.js 16.5 بمانند

1. **کامپوننت‌ها، هوک‌ها و رویدادهای React/Next**: بهره‌مندی مستقیم از `reactCompiler: true` و `turbopack`.
2. **لایه DOM/CSS Culling (`features/iot/components/canvas/canvasViewportCulling.ts`)**: وابستگی عمیق به `WeakMap`، `MutationObserver`، `ResizeObserver`، `content-visibility: auto/hidden`، `contain-intrinsic-size` و `scheduleIdleWork`.
3. **وضعیت، اعتبارسنجی و شبکه (`zustand`, `valibot`, `mqtt`)**: منطق رشته‌محور و رویدادمحور در V8/JSC سریع‌تر و ایمن‌تر است.
4. **تصویرسازی بومی مرورگر (`lib/offscreenImage.ts`)**: `encodeBitmapToBlob` بر پایه `OffscreenCanvas.convertToBlob` / `canvas.toBlob` از انکودر بومی مرورگر استفاده می‌کند و `encodeBlobToBase64` (`chunkSize = 0x6000`) در صورت انتقال به WASM هزینه عبور رشته را تحمیل می‌کند.
5. **لایه سطح بالای Three.js و ECharts**: مدیریت صحنه WebGL و تعامل با DOM در JS می‌ماند.

## ۴. جدول کامل کاندیداهای مهاجرت

| مسیر دقیق فایل | گلوگاه فعلی | زبان هدف | هزینه مرز JS↔WASM | سود مورد انتظار | ریسک | اولویت |
| --- | --- | --- | --- | --- | --- | --- |
| `rust/canvas-engine/src/lib.rs` | `sample_bezier_tracks` بدون `simd128` | Rust (`+simd128`) | بسیار کم (بافر تخت) | متوسط در مسیرهای زیاد | کم (باینری `16.7 KiB`) | **P1** |
| `fire/render_bounds.fire` | محدودیت‌های عددی انیمیشن و کاهش حرکت | Fire (+ `Z3`) | ناچیز (`u64`) | اطمینان صوری و ایمنی AI | کم (fallback TS) | **P1** |
| `features/iot/components/spatial/spatialGeometry.ts` (`resolveSpatialFloorCollisions`) | BFS فاز ۱ و آرام‌سازی تا `maxIterations = 14` (الان دارای scratch bufferهای `Float64Array`/`Uint8Array`/`Int32Array`) | Rust (فقط صحنه‌های شلوغ) | کم تا متوسط | کم در صحنه کوچک؛ متوسط در گره زیاد | متوسط | **P2** |
| `features/iot/components/spatial/spatialGeometry.ts` (تبدیل‌های اسکالر مانند `domainToThreeCoords` و `snapSpatialCoordinate`) | عملیات کوتاه اسکالر | TypeScript | منفی (بیشتر از محاسبه) | هیچ | بی‌مورد | **No-Go** |
| `assemblyscript/sensor-stats.ts` + `sensorStatsWasm.ts` | ساخت آرایه `validValues` در JS | حفظ AS یا ادغام در Rust | کم‌بهینه فعلی | کم فعلاً؛ بالا برای صدک/FFT | کم | **P2** |
| `components/dissolve/toggle-dither-track.ts` | ماتریس `BAYER_4X4`، فنر (`covX`, `covV`) و `Math.sin` + `fillRect` | Rust (فقط با بافر پیکسلی) یا TS | متوسط | ناچیز اگر `fillRect` بماند | کم | **P3** |
| `features/iot/components/canvas/canvasViewportCulling.ts` (`createCanvasSpatialIndex`) | شاخص فضایی (بخش DOM می‌ماند) | Rust (فقط در گره بسیار زیاد) | متوسط | کم تا متوسط | متوسط | **P3** |
| `lib/offscreenImage.ts` | `OffscreenCanvas.convertToBlob` و Base64 تکه‌ای | TypeScript | بالا | ناچیز | بالا | **No-Go** |

## ۵. تحلیل عمیق زبان‌به‌زبان

- **Rust**: هدف `wasm32-unknown-unknown` (Tier 2، تخصیص‌دهنده `dlmalloc`، بدون importهای OS) بهترین گزینه تولیدی برای این داشبورد است. `simd128` با `-Ctarget-features=+simd128` یا `#[target_feature(enable = "simd128")]` و `core::arch::wasm32::*` قابل فعال‌سازی است (به‌جای تکیه صرف بر `core::simd` که در مواردی مانند `u8x32` دچار scalarization می‌شود). `std::fs`/`std::thread::spawn` پشتیبانی نمی‌شوند و باید مسیر غیر-SIMD یا JS برای WebViewهای قدیمی حفظ شود.
- **Fire (`github.com/justrach/firelang`)**: نسخه `fire-0.0.3.6` (دسامبر ۲۰۲۶) با Z3 قراردادهای `requires`/`ensures` و قضایا را چک می‌کند و خروجی `.lean`/`.smt2` مستقل می‌دهد. محدودیت: اثبات فقط شامل ویژگی‌های نوشته‌شده است و کامپایلر هنوز آزمایشی است (در ویندوز نیاز به linker سیستمی مثل Zig دارد). در این پروژه بهترین نقش آن، اعتبارسنجی ریاضی حدود رندر و خروجی‌های عددی لایه هوش مصنوعی پیش از ارسال به MQTT یا UI است.
- **Zig**: بیلد بسیار سریع و پشتیبانی `simd128`/`lime1` دارد، اما نبود Borrow Checker و تعادل حجم/سرعت در `ReleaseFast` باعث می‌شود افزودن آن به‌عنوان زنجیره ابزار سوم فعلاً توجیه‌پذیر نباشد.
- **Go**: به‌دلیل سربار `~2 MB` ران‌تایم WASM برای باندل مرورگر/Capacitor نامناسب است. کاربرد واقعی آن سرویس سرور/لبه (پل `MQTT ↔ WebSocket` یا CLI) است.
- **Rattle (`github.com/anthropics/rattle`)**: پیش‌نمایش پژوهشی **بدون نگهداری فعال**، ممیزی‌نشده و با هدف رسمی x86-64 Linux (AVX2). فورک‌های جامعه (`davesnx/rattle-wasm`, `research-ag/rattle-wasm`) آزمایشی و اثبات‌نشده‌اند (محدودیت نبود float/int128/`dyn` یا دور انداختن instance هنگام trap). در محیط تولید ممنوع است.

## ۶. معماری بهینه مرز JS ↔ WASM

- **حافظه خطی و Zero-Copy Views**: یک بار با `alloc_f64`/`alloc_f32` فضا تخصیص داده و `Float32Array`/`Float64Array` view بسازید. پس از هر `memory.grow()` بافر قبلی `detached` می‌شود؛ بنابراین همیشه تغییر `memory.buffer` را چک کرده و view را بازسازی کنید.
- **Batching در هر فریم**: داده کل فریم را در یک آرایه تخت بسته‌بندی و با یک فراخوانی واحد به WASM بدهید (مشابه الگوی `sample_bezier_tracks`). پردازش‌های حجیم مانند تاریخچه سنسورها در Web Worker اجرا شوند.
- **Fallback در Capacitor**: مطابق `browserslist` (`chrome >= 111`, `ios_saf >= 16.4`)، الگوی سه‌لایه حفظ شود: (۱) بررسی `WebAssembly` و exportها، (۲) `WebAssembly.instantiate(arrayBuffer)` با تایم‌اوت (`15_000ms` مشابه `sensorStatsWasm.ts`)، (۳) بازگشت امن به موتور JS/TS در صورت خطا.

## ۷. معیارهای بنچمارک و شرایط Go/No-Go

| معیار | آستانه پیشنهادی Go | شرط No-Go |
| --- | --- | --- |
| زمان فریم `p95` | ۱۵٪ تا ۲۵٪ کاهش نسبت به JS بهینه (زیر `16.6ms` برای 60fps / `8.3ms` برای 120fps) | بهبود کمتر از ۱۰٪ یا جِتِر در `p99` |
| بودجه حجم فشرده | زیر `30 KiB` به ازای هر ماژول جدید (مجموع سفارشی زیر `100 KiB`) | عبور از بودجه بدون سود محسوس در `p95` |
| زمان راه‌اندازی (`init`) | کمتر از `20ms` روی موبایل میان‌رده | تأخیر بیش از `50ms` یا مسدود کردن نخ اصلی |
| تطابق و تست موبایل | تطابق عددی با JS و اجرای بی‌خطا در Capacitor Android/iOS + تست fallback | هرگونه اختلاف نتیجه یا خطای `memory.grow()` |

## ۸. نقشه راه مرحله‌ای و جمع‌بندی

1. **گام ۱ (بنچمارک پایه)**: نوشتن تست `tinybench` برای مقایسه JS و WASM فعلی در `sample_bezier_tracks` و `sensor-stats`.
2. **گام ۲ (بهینه‌سازی `sensorStatsWasm.ts`)**: حذف آرایه میانی `validValues` و بازاستفاده از scratch buffer؛ در صورت نیاز به آمار پیچیده (صدک/FFT)، ادغام در Rust.
3. **گام ۳ (جفت‌کردن Fire با لایه هوش مصنوعی)**: افزودن قراردادهای عددی ایمن فرمان‌های کنترل خانه به `fire/` و اجرای `node scripts/build-fire-wasm.mjs --check` در CI در صورت نصب بودن `fire`/`z3`.
4. **گام ۴ (گسترش کنترل‌شده Rust)**: آزمایش `simd128` (`core::arch::wasm32::*`) با fallback غیر-SIMD در `canvas-engine` و انتقال `resolveSpatialFloorCollisions` فقط اگر پروفایلینگ گلوگاه نشان دهد.

**جمع‌بندی**: با تکیه بر **Rust** برای توان محاسباتی و **Fire** برای اثبات ایمنی عددی در کنار لایه جدید هوش مصنوعی، همراه با پرهیز از Go/Rattle در باندل کلاینت و رعایت آستانه‌های واقعی بنچمارک روی Capacitor، داشبورد با کمترین ریسک و بالاترین کارایی توسعه می‌یابد.
