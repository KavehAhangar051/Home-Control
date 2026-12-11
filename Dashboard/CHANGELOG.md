## Dashboard 1.41.16 — Free Canvas frame-budget optimization

- Replaces per-frame full-node viewport scans with a 512px world-space spatial grid; caches viewport dimensions through ResizeObserver and ignores unrelated nested DOM mutations.
- Keeps the SVG wire list stable during drag and updates only edges connected to nodes whose transient geometry changed.
- Coalesces worker geometry updates to one in-flight message, recycles transferable geometry buffers, reuses Rust/WASM memory and JavaScript scratch buffers, and caches per-track particle bounds.
- Samples each particle once per phase and reuses its position for both glow/core Canvas2D fills; skips unchanged canvas CSS geometry writes.
- Adds CodSpeed coverage for 10,000-node spatial culling, 2,000-wire subscription fan-out, reusable worker buffers, cached particle bounds and two-phase rendering.
- Keeps semantic Canvas nodes in the DOM, camera motion compositor-friendly, and particle drawing in OffscreenCanvas; no WebGPU rewrite or backend/ESP32/MQTT/WebSocket behavior change.
- Dashboard-only PATCH; Native remains 1.10.5.

## Dashboard 1.41.15 — Incremental Free Canvas geometry

- Reuses unchanged per-wire Bezier sample tracks across transient geometry frames, so Drag updates recalculate only changed connections.
- Keeps the worker's JavaScript fallback active if a browser's WASM compute call fails, and aligns Rust sampling with the existing TypeScript Float32/arc-length behavior.
- Adds CodSpeed comparisons for single-wire Rust/JavaScript updates and full 96-wire sampling.
- Dashboard-only PATCH; Native remains 1.10.5.

## Dashboard 1.41.14 — Rust Canvas Engine and worker-first rendering

- Moves active wire-particle Bezier track preparation into the existing OffscreenCanvas worker using transferable packed geometry; retains the main-thread Canvas2D fallback.
- Adds overscanned world-space node culling, preserving selected and actively dragged nodes, and removes full node-record copying during transient wire updates.
- Adds a dependency-free Rust/WebAssembly Bezier sampling engine inside the worker, with JavaScript worker fallback when WASM is unavailable.
- Builds the WASM artifact as part of GitHub Pages and Capacitor OTA exports. Other dashboard engines, ESP32, MQTT/WebSocket, device state and persistence remain unchanged.
- Dashboard-only PATCH; Native remains 1.10.5.

## Dashboard 1.41.13 / Native 1.10.5 — انتشار یکپارچه آخرین وضعیت

- Dashboard: انتشار آخرین وضعیت `main` شامل انتقال پردازش تصویر پروفایل و تحلیل/خروجی CSV سنسورها به Worker؛ قراردادهای داده و ارتباط سخت‌افزار تغییر نمی‌کنند.
- Native: بسته Android از همین وضعیت داشبورد بازسازی می‌شود تا نصب مستقیم و به‌روزرسانی Native، رابط و قابلیت‌های فعلی را دریافت کنند؛ `androidVersionCode: 79239`.
- این انتشار فقط بسته‌های Dashboard OTA و Native را به‌روزرسانی می‌کند؛ تغییری در منطق بک‌اند یا پروتکل ESP32 در این commit انتشار اعمال نشده است.

## Dashboard 1.41.12 / Native 1.10.4 — همگام‌سازی قفل وابستگی و نسخه‌ها

- قفل Bun با وابستگی Valibot در `package.json` همگام شد تا نصب frozen در CI به‌دلیل نبود رکورد قفل شکست نخورد.
- انتشار Dashboard این نسخه، تغییرات اجرایی ادغام‌شده پس از `dashboard-v1.41.11` را ثبت می‌کند؛ Native نیز تغییرات صوت/مجوزهای Android را در نسخهٔ 1.10.4 ثبت می‌کند (versionCode 79238).
- Dashboard PATCH؛ Native PATCH.

## Dashboard 1.41.10 — تفکیک سرویس پشتیبان‌گیری

- منطق پشتیبان‌گیری و بازیابی به ماژول‌های متمرکز برای نوع‌ها، تنظیمات، فضای Trellis/Canvas/Spatial و اعتبارسنجی گردش‌کارها تقسیم شد؛ `configBackupService.ts` نمای عمومی قبلی را حفظ می‌کند.
- قالب `home-control-backup-v4`، سازگاری ورودی با نسخه‌های قبلی، payloadها، مسیر ذخیره‌سازی و رفتار مجوزها بدون تغییر باقی ماندند.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.11 — تقسیم ماژولار موتور صحنه سه‌بعدی فضایی

- فایل `features/iot/components/spatial/spatialSceneEngine.ts` (۱۲۵۱ خط) به ماژول‌های متمرکز تقسیم شد: `spatialSceneEngine.types.ts`، `spatialSceneEngine.constants.ts`، `spatialSceneEngine.helpers.ts`، `spatialSceneEngine.engine.ts` و `spatialSceneEngine.ts` به عنوان barrel.
- رفتار رندر WebGL، OrbitControls، CSS3D، raycast و ناوبری کیبورد بدون تغییر؛ شمارنده‌های listener ۱۴/۱۴، `cancelAnimationFrame` ۱/۱؛ ۲۵۹ تست پاس.
- `tsc --noEmit` پاک؛ `biome` 0 خطای جدید؛ API قبلی حفظ شده.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.9 — تفکیک پنل مدیریت کاربران

- پنل بزرگ مدیریت کاربران به هماهنگ‌کننده و اجزای متمرکز فهرست، ساخت حساب، ویرایش مجوز، انتخاب دستگاه و گزارش فعالیت‌ها تقسیم شد.
- وضعیت ویرایش هنگام جابه‌جایی بین تب‌ها حفظ می‌شود؛ محاسبهٔ فیلترهای گزارش فقط هنگام نمایش تب گزارش انجام می‌شود. مسیرهای موجود احراز هویت، RBAC، Worker/DB و داده‌ها بدون تغییر هستند.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.8 — تقسیم ماژولار موتور ژست‌ها و ویوپورت شیت

- فایل `features/iot/components/canvas/useSheetViewportGestures.ts` (۱۰۷۰ خط) به شش ماژول متمرکز تقسیم شد: تایپ‌ها، ثابت‌های آستانهٔ ژست، تشخیص هدف‌های DOM، بچینگ زوم با چرخ موس، ماشین حالت ژست قفل‌شده بر pointer-id؛ هوک اصلی اکنون orchestrator نازکی است که همان API قبلی را برمی‌گرداند.
- رفتار پن با موس/لمس، pinch-to-zoom، اینرسی، handoff به اسکرول فرزند و زوم با چرخ کاملاً بدون تغییر باقی ماند؛ شمارنده‌های listener و cleanup یکسان‌اند و هر ۲۵۹ تست پاس می‌شوند.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.7 — تفکیک و ساده‌سازی نرمال‌سازی قوانین Cloudflare

- نرمال‌سازی قوانین دیجیتال و بازه‌های آنالوگ به `segmentRules.ts` منتقل شد؛ `mappers.ts` با حفظ exportهای قبلی کوچک‌تر شد.
- نرمال‌سازی مشترک target pin، مقدار PWM، تأخیر و فرادادهٔ HTTP/آنالوگ در یک مسیر واحد انجام می‌شود؛ قرارداد payload و منطق بک‌اند تغییری نکرده است.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.6 — تقسیم ماژولار تجهیزات ترکیبی

- فایل `features/iot/utils/compositeDevices.ts` (۱۱۵۳ خط) به هشت ماژول متمرکز تقسیم شد: ثابت‌ها، متادیتای نوع تجهیز، نرمال‌سازی رکورد، نقشه‌های استفاده، اعتبارسنجی پیش‌نویس، ارزیابی ترموستات و کامپایل قانون سخت‌افزاری، ارزیابی در هوشمند و تبدیل‌های رنگ RGB؛ `compositeDevices.ts` اکنون فقط re-export است.
- رفتار نرمال‌سازی، اعتبارسنجی، hysteresis ترموستات، قوانین ESP32 و تبدیل‌های PWM↔رنگ کاملاً بدون تغییر باقی ماندند؛ API عمومی (۳۳ export) یکسان است.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.5 — تقسیم ماژولار مخزن احراز هویت محلی

- فایل `features/auth/services/localAuthVault.ts` (۱۳۰۱ خط) به ده ماژول متمرکز تقسیم شد: تایپ‌ها، ثابت‌ها، پارس/اعتبارسنجی سند، ذخیره‌سازی، هستهٔ نشست و حسابرسی، جریان احراز هویت، مدیریت کاربران، خودخدمت کاربر، کش آفلاین حساب‌های ابری؛ کلاس `LocalAuthVault` اکنون پوستهٔ سبکی است که به ماژول‌ها واگذار می‌کند.
- رفتار امنیتی (قفل ورود، PBKDF2، RBAC، حسابرسی)، payload ذخیره‌سازی و API عمومی (۴ export) کاملاً بدون تغییر باقی ماندند؛ بهبود در خوانایی، سرعت HMR و tree-shaking است.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.4 — Add safe offline group voice control

- Adds natural Persian on/off matching for named groups in push-to-talk and Android always-on voice control. Group names enter Vosk's contextual grammar, but the resolver only dispatches a group when every member is a unique, writable output the current user is authorized to control; mixed, inaccessible, invalid, or ambiguous groups fail closed. No operation beyond on/off is introduced. Dashboard-only PATCH; Native remains 1.10.3.

## Dashboard 1.41.3 — تقسیم ماژولار موتور ماکرو (دکمه‌های سفارشی)

- فایل `features/iot/utils/macroEngine.ts` (۱۱۷۳ خط) به هفت ماژول متمرکز تقسیم شد: تایپ‌ها، برچسب‌های فارسی UI، پریمتیوهای شرط، ارزیابی شرط‌ها، برنامهٔ اجرا، نرمال‌سازی رکورد و اعتبارسنجی پیش‌نویس؛ `macroEngine.ts` اکنون فقط re-export است.
- رفتار ارزیابی شرط‌ها، dispatch دیجیتال/آنالوگ/HTTP، payload و API عمومی (۲۵ export) کاملاً بدون تغییر باقی ماندند؛ بهبود در خوانایی، سرعت HMR و tree-shaking است.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).
## Dashboard 1.41.1 — میزبانی آنلاین پلی‌لیست بیکلام برای جلوگیری از افزایش حجم برنامه

- فایل‌های صوتی ۱۹ قطعهٔ پلی‌لیست بیکلام از `public/audio/playlist/` به `assets/audio/playlist/` منتقل شدند تا در خروجی استاتیک (`out/`)، بستهٔ OTA و APK اندروید بسته‌بندی نشوند و حجم اپلیکیشن افزایش نیابد.
- `playlist.ts` و `AmbientManager.ts` برای دریافت آنلاین قطعات از روی مخزن عمومی (`cdn.jsdelivr.net` با fallback به `raw.githubusercontent.com`) هنگام فعال‌سازی موزیک پس‌زمینه و کش انتخابی در `CacheStorage` به‌روزرسانی شدند.
- Dashboard PATCH؛ Native بدون تغییر (1.10.3).

## Dashboard 1.41.0 — جایگزینی پلی‌لیست بیکلام محلی برای موزیک پس‌زمینه

- پلی‌لیست جدید شامل ۱۹ قطعهٔ بیکلام (`public/audio/playlist/*.mp3`) جایگزین دریافت آنلاین از Archive.org شد تا با روشن کردن «موزیک پس‌زمینه»، قطعات بدون نیاز به اینترنت و با پشتیبانی از مسیر GitHub Pages و Capacitor پخش شوند.
- پخش خودکار قطعهٔ بعدی پس از پایان هر قطعه و نمایش دکمه‌های «آهنگ قبلی»، «آهنگ بعدی» و «دانلود موزیک» برای پلی‌لیست محلی در `AudioTrackInfo` فعال شد؛ خطاها و کش `localStorage` نیز به منبع جدید (`local-playlist`) منتقل شدند.
- Dashboard MINOR؛ Native بدون تغییر (1.10.3).

## Dashboard 1.40.0 — پشتیبانی از ماژول‌های آماده و رفع موانع بیلد

- پشتیبانی داشبورد از ماژول‌های آمادهٔ چندپایه، از جمله شیفت‌رجیستر 74HC595 با تخصیص سه GPIO و مدیریت کانال‌های مجازی اضافه شد.
- مسیر کامپوننت هشدار، export ثابت‌های vPin و تعریف مشترک Segment اصلاح شد تا کامپایل Next.js و typecheck روی مدل کامل سگمنت‌ها انجام شود.
- یک هشدار lint در کلاس متن ticker و اختلاف‌های نهایی Biome نیز رفع شدند.
- قالب خروجی ESP_CFG_V2 و انتظار تست‌های تایمر با قرارداد فعلی هماهنگ شدند؛ قالب‌بندی فایل‌های Mergeشده نیز با Biome یکسان شد.
- Dashboard MINOR؛ Native بدون تغییر (1.10.3).

## Dashboard 1.39.2 — دسترسی صحیح به تنظیمات محلی اشتراکی

- پنل قالب‌های اشتراکی به مسیر «تنظیمات اصلی → پایداری و بهینه‌سازی → پشتیبان‌گیری و همگام‌سازی» منتقل شد؛ دیگر در تحلیل سنسورها نمایش داده نمی‌شود.
- دو قرارداد تست قدیمی تایمر با امضای فعلی محاسبهٔ زمان و تشخیص نوع اتوماسیون هماهنگ شدند تا گیت تست مانع بسته‌سازی OTA نشود.
- PATCH داشبورد؛ Native بدون تغییر (1.10.3).

## Dashboard 1.39.1 — تکمیل انتشار قالب‌های اشتراکی

- اصلاح قالب‌بندی فایل‌های کلاینت قالب‌های اشتراکی برای عبور از گیت قالب‌بندی مخزن؛ رفتار انتشار، دریافت و اعمال تنظیمات تغییری نکرده است.
- PATCH Dashboard؛ Native بدون تغییر (1.10.3).

## Dashboard 1.39.0 — اشتراک‌گذاری تنظیمات محلی

- امکان انتشار بسته‌های شخصی‌سازی محلی با عنوان دلخواه در پایگاه داده اضافه شد؛ کاربران واردشده می‌توانند عنوان و نام منتشرکننده را در بخش «پایداری و بهینه‌سازی → پشتیبان‌گیری و همگام‌سازی» ببینند و نسخهٔ انتخاب‌شده را روی داشبورد خود دریافت و اعمال کنند.
- هر کاربر می‌تواند بسته‌های منتشرشدهٔ خودش را حذف کند؛ مالکیت حذف در Worker بررسی می‌شود و عنوان هر کاربر در محدودهٔ حساب خودش یکتا است.
- فقط رنگ‌ها، تم، چیدمان گروه‌ها و قطعات، شخصی‌سازی‌ها و طرح‌های ذخیره‌شدهٔ Trellis منتقل می‌شوند؛ اطلاعات پروفایل، گفتار، آیکون‌های شخصی و پیکربندی سخت‌افزار/ESP32/MQTT جدا می‌مانند.
- Dashboard MINOR؛ Native بدون تغییر (1.10.3).

## Dashboard 1.38.12 — ورود آفلاین حساب‌های همگام‌شده

- پس از ورود موفق آنلاین، حساب همان کاربر با هش امن رمز در حافظهٔ محلی همان دستگاه ثبت می‌شود تا در قطع اینترنت نیز بتوان به داشبورد وارد شد.
- خزانهٔ آفلاین هر Cloudflare Worker جداست؛ اطلاعات حساب و مجوزها در اتصال آنلاین تازه‌سازی می‌شوند و محدودیت تغییرات سروریِ دریافت‌نشده در زمان آفلاین به کاربر اعلام می‌شود.
- نشست محلی از توکن Cloudflare جدا نگه داشته می‌شود و پاسخ 401 سرویس ابری، ورود آفلاین را به‌اشتباه باطل نمی‌کند.
- PATCH داشبورد؛ Native بدون تغییر.

## Dashboard 1.38.11 — انتخاب سادهٔ آیکون برنامه

- بخش شلوغ تقویم آیکون‌ها با یک انتخاب‌گر ساده برای آیکون اصلی برنامه جایگزین شد؛ گزینهٔ فاویکان مرورگر و توضیحات فنی از رابط شخصی‌سازی حذف شدند. انتخاب طرح فقط در نسخهٔ نصب‌شدهٔ Android نمایش داده می‌شود و تغییر آن از طریق قابلیت بومی برنامه انجام می‌گیرد.
- PATCH داشبورد؛ Native به 1.10.3 ارتقا یافته است تا پشتیبانی واقعی لانچر همراه همین تغییر ارائه شود.

## Native 1.10.3 — اعمال آیکون انتخاب‌شده در لانچر Android

- پنج ورودی لانچر (پیش‌فرض و چهار طرح آماده) به‌صورت Activity Alias در بستهٔ Android تعریف شدند. انتخاب کاربر در SharedPreferences بومی ذخیره و فقط همان ورودی فعال می‌شود؛ بنابراین آیکون واقعی برنامه پس از بستن و بازکردن آن باقی می‌ماند.
- دارایی‌های آیکون هنگام آماده‌سازی Android در منابع APK قرار می‌گیرند؛ تغییر آیکون از مسیر میانبر صفحهٔ اصلی یا ویجت عبور نمی‌کند. Native PATCH با Android versionCode برابر 79237.

<!-- Canonical product history: Dashboard and Native release notes belong here. VERSIONING.md defines policy and automation, not a second changelog. Documentation/CI-only maintenance does not create a product version entry. -->

## Dashboard 1.38.10 — Silence notifications, size them for phones, protect animation quality

- Adds a notification control in Settings → Stability → «عملکرد و تجربه کاربری». Its card switch mutes the stack outright, and a three-way pill chooses «همه» / «فقط مهم» / «هیچ‌کدام». The choice is browser-local (`notificationsMode`, persisted with the other preferences) and is applied once inside the toast runtime, so it covers every notification source — store toasts, Cloudflare sync, MQTT, voice feedback — without touching their ~40 call sites. Muting clears what is already on screen and stops queuing new toasts; «فقط مهم» keeps warnings, errors and any toast that carries an action.
- Keeps accessibility truthful while muted: hidden routine notifications no longer reach `aria-live`, but errors and action-bearing notifications are still announced, so turning visuals off cannot hide a failure from a screen reader.
- Shrinks the notification card on phones, which was the oversized element in the app: title 14px → 13px on a single 2-line clamp, message 12px → 11px with a 1-line clamp, padding and gaps tightened, close button 36px → 32px, and the stacked-card overlap 42px → 30px. The desktop card keeps its current metrics.
- Enforces the rule that animation quality is never traded for frame rate: `resolveAdaptivePerformanceTier` now returns the full design whenever animations are enabled, on every device, and only the explicit "animations off" preference selects the lite tier. The frame-budget sampler still records cadence for diagnostics but can no longer change what is rendered; `tests/animation-fidelity.test.mjs` and `tests/frame-budget.test.mjs` assert that a 100%-dropped-frame session keeps the full tier.
- Adds `lib/notifications/policy.ts` with `tests/notification-policy.test.mjs` (7 cases) so visibility, announcement and persisted-value rules are testable without a DOM. Dashboard MINOR series continues as 1.38.10; Native remains 1.10.2.

## Dashboard 1.38.9 — Normalize condition search once per filter pass

- Normalizes the Persian search query once when it changes instead of repeating the same Unicode normalization for every input segment. Segment filtering and results are unchanged. Dashboard-only PATCH; Native remains 1.10.2.

## Dashboard 1.38.8 — Skip unused segment search work

- The Modules segment list now avoids constructing and normalizing each segment's search text when the search field is empty, and only builds it for entries that pass the selected type and group filters. Search behavior and displayed UI remain unchanged. Dashboard-only PATCH; Native remains 1.10.2.

## Dashboard 1.38.5 — Choose the Animations switch effect

- Adds three persisted effects for the square switch in “Animations UI”: the thumb breaks into moving grains, the background fills in steps (mirrored for RTL/LTR), or the switch uses its standard motion. Only that switch changes; other Dissolve toggles keep their existing appearance. Dashboard and system reduced-motion settings snap the switch immediately. Dashboard-only PATCH; Native remains 1.10.1.

## Dashboard 1.38.4 — Measure and guard the APK payload

- Adds `scripts/analyze-apk-size.mjs`, which reads an APK's zip central directory and attributes every stored byte to a payload (`assets/public` web export, each ABI's native libraries, `classes.dex`, `res`) plus a per-ABI table and named `libvosk.so`/`libjnidispatch.so` sizes. It accepts `--max-assets-pct` and `--max-apk-mb` as a release budget. On the arm64 native build the web payload is 7.65 MB raw (216 chunks, 2.2 MB gzip) and `libvosk.so` is roughly 46% of the file.
- Adds `scripts/verify-native-web-assets.mjs` to both builds in `ota-release.yml`. A `bun run build` without `CAPACITOR_BUILD=true` leaves 442 `.br`/`.gz` sidecars in `out/`; Capacitor copies every one into `assets/public`, and Android stores assets uncompressed, so the web payload's share of the APK roughly doubles (measured 252 files / 7.65 MB clean vs 694 files / 12.02 MB with sidecars, +4.37 MB of duplication). The pre-flight now fails with a file-annotated error instead of shipping that, and also rejects source maps. Covers `tests/apk-size-budget.test.mjs` (10 cases, including real zip central-directory parsing).
- `docs/APK-SIZE-BUDGET.md` records how to measure, what the numbers are, and the ranked remaining levers (drop the dead `/download` HTML entry from the native export, replace ECharts for the single sensor line chart, Vosk delivery strategy) with their limits. Build-tooling and CI only: no app code, assets or runtime behaviour changed; Dashboard 1.38.x, Native remains 1.10.1.

## Dashboard 1.38.3 — Restore ordinary button motion

- Removes the tab-only animation selector added in 1.37.5 after clarifying the request concerns standard dashboard buttons. The existing tab behavior remains unchanged; the earlier selector is removed. Dashboard-only PATCH; Native remains 1.10.1.

## Dashboard 1.38.2 — Heading hierarchy and one type ladder

- Gives every heading in the dashboard a single, documented role: `<h1>` `heading-page`, hero `heading-hero` on `<h2>`, panel `heading-panel` on `<h2>`, item `heading-item` on `<h3>`/`<h4>`, group `heading-group` on `<h3>`/`<h4>`, subgroup `heading-subgroup` on the deepest `<h4>`–`<h6>`. Six utilities in `app/globals.css` now own size, weight, line height and colour, and 74 screens and components stop sizing headings with ad-hoc `text-*` classes.
- Fixes the structural gaps behind the inconsistent prominence: `CardTitle` can render as `<h2>`, `<h3>` or `<h4>`, canvas/trellis/spatial/palette headers move from `<h3>`-only to `<h2>` with the compact `heading-group` tier, settings panels (MQTT, Wi-Fi, OTA, stability, macros, conditions) sit at `panel`, their sub-cards at `item` and `group`, and the condition editor's `<h4>`/`<h5>` chain is replaced by a strictly descending `<h3>`–`<h6>` outline.
- Adds `tests/heading-hierarchy.test.mjs` to CI: it walks every `.tsx` under `app/`, `components/` and `features/`, rejects skipped levels, a second `<h1>` that is not in a separate render branch, and any heading that sets its own size instead of a role. `DESIGN.md` § Typography documents the ladder and the level-to-role mapping.
- Presentation only: component props, data contracts, ESP32 behavior and persisted settings are unchanged. Dashboard MINOR release series (1.38.0); this patch carries it as 1.38.1; Native remains 1.10.1.
## Dashboard 1.37.5 — Choose a tab selection effect

- Adds persisted dashboard choices for the shared tab controls: a gliding indicator, a stepped background fill, or a static selected state. Only one effect runs at once; disabling dashboard animations forces the static state. Dashboard-only PATCH; Native remains 1.10.1.

## Dashboard 1.37.4 — Keep mobile dock panels aligned

- Prevents the Modules and Automations popover panels from becoming narrower than the mobile dock bar by enforcing the measured bar width as their minimum width. Navigation and automation behavior are unchanged. Dashboard-only PATCH release; Native remains 1.10.1.

## Dashboard 1.37.3 — Smooth Morph Select interactions

- Reduces Morph Select work on open and hover by avoiding duplicate option registrations and limiting active-row updates to affected items. Keeps the shared-surface morph and option reveal, with a bounded stagger and a quicker single-layer active highlight. Dashboard-only PATCH release; Native remains 1.10.1.

## Dashboard 1.37.2 — Align mobile dock panels and improve heading hierarchy

- Matches the mobile dock's expandable panels to the rendered navigation bar width, including home, modules, automations and related panels. Makes the panel heading a clear semantic H2 while preserving existing navigation and automation behavior. Dashboard-only PATCH release; Native remains 1.10.1.

## Dashboard 1.37.1 — Mobile voice-command settings polish

- Reflows local speech-model setup, always-on voice controls, and command editing for narrow mobile and Android WebView widths. Long Persian explanations and device/model names wrap inside their controls; key actions remain touch-sized and visible. Speech recognition, stored settings, command matching and hardware behavior are unchanged. Dashboard-only PATCH release; Native remains 1.10.1.

## Dashboard 1.37.0 — Mobile-first sensor analytics redesign

- Rebuilds «تحلیل سنسورها» as one reading-first column: a header with a connection dot, a sensor rail whose chips already show each sensor's current reading, a hero gauge, one range switch, one trend card and a collapsible threshold panel. The desktop view widens the same column instead of swapping composition, so nothing is mobile-only.
- The live reading is now a `gauge-ui` hero dial (`SensorHeroGauge`) that uses the sensor's own configured display range and precision, with thresholds painted as gauge zones — the analytics dial and the segment card can no longer disagree.
- Replaces the hand-written SVG polyline with a tree-shaken Apache ECharts line (`components/charts/use-sensor-line-chart.ts`: line, grid, tooltip, mark-line and SVG renderer only): smooth LTTB-sampled line with an area gradient, axis tooltip with Persian time/value, threshold `markLine` rules, `ResizeObserver` sizing, one instance per mount and full disposal on unmount. Gauge stays on `gauge-ui`; charts are ECharts only.
- Statistics are one compact divided row under the plot instead of three nested cards, the range switch sits at thumb height, and CSV export / history clearing moved into the trend card footer.
- Presentation only: recorder, storage keys, sampling interval, MQTT/WebSocket payloads, ESP32 contracts and threshold semantics are unchanged. Dashboard MINOR release (1.37.0); Native unchanged.

## Dashboard 1.36.0 — Mobile user and permissions management

- Reworks the mobile Users & Access workspace into a focused roster-to-editor flow with responsive account cards, a clear return path, prominent save action, and touch-sized controls. Audit logs and long identifiers reflow for narrow screens; authorization, account data, and audit contracts remain unchanged. Dashboard-only MINOR release; Native remains 1.10.1.

## Dashboard 1.35.4 — BeUI Morph Select across the dashboard

- Replaces the previous portaled dropdown surface with the composable BeUI Morph Select interaction: the trigger and option panel share one surface that grows open and folds back into the trigger. Applies through the shared `Select` adapter across dashboard dropdowns, preserving existing `<option>`/`<optgroup>` call sites, values, keyboard selection, RTL, validation and form names. Dashboard-only PATCH release; Native remains 1.10.1.

## Dashboard 1.35.3 — Backup and cloud sync settings polish

- Brings backup, restore, sharing and Cloudflare synchronization into a clearer responsive group in Stability settings, using the dashboard's shared button and toggle controls. Keeps existing JSON transfer, Worker save/refresh, and manual layout-save behavior unchanged; Dashboard-only PATCH release, Native remains 1.10.1.

## Dashboard 1.35.2 — Add-segment form no longer scrolls inside itself

- Removes the double scroll region from the "افزودن قطعه جدید" wizard. The card previously capped itself at 88dvh and put another `overflow-y-auto` box around the step content, so on the Modules page almost every step scrolled inside a box that ordinary page scrolling could not reach and the action row was often clipped. The card now takes its natural height and the workspace scroller is the only scroll owner.
- Keeps the progress header and step navigation reachable in normal flow, adds `scroll-mt-24`, and scrolls the wizard root into view on step change instead of resetting an inner scroller. Header actions are now "افزودن برد کمکی" plus a compact "بستن" button, so leaving the form no longer depends on the tab bar.
- No draft state, validation, submission, store or backend behaviour changes; Dashboard-only PATCH release, Native remains 1.10.1.

## Native 1.10.1 — Android APK preparation fix

- Fixes Java quote escaping in `scripts/native/animated-icon-widget.mjs`, which prevented Node.js from parsing the generated animated-widget plugin during `android:prepare`. The Native pipeline can now proceed to its signing and Gradle build stages; Native PATCH release with Android `versionCode` 79235.

## Dashboard 1.35.1 — Line icon picker redesign to match the emoji picker

- Redraws the "آیکون خطی" tab of the icon picker with the emoji picker's own surface system, so switching modes no longer looks like two different components: the same 8px inset for the search field, tabs, folder headings and first glyph column; the shadcn line-variant tab bar for the 8 folders; fixed-height sticky folder headings; 44px cells with 32px glyphs (the emoji grid's slack, so selection paint and tap targets match); a hidden scrollbar with edge scroll fades instead of the old visible scrollbar; whole-column `auto-fill` sizing; and a 40px preview footer mirroring the emoji footer.
- Replaces ad-hoc tab/heading/cell colours with the shared tokens already used by the emoji grid (`bg-card-hover-bg` hover, `bg-accent3/10` + inset ring selection). No catalog, registry, persisted key, store or backend behaviour changes; Dashboard-only PATCH release, Native remains 1.10.0.

## Dashboard 1.35.0 — Optional animated Android home-screen widget

- Adds a separate per-profile opt-in for an animated Android home-screen widget. It defaults to off, synchronizes with the authenticated user's preferences, and does not change the regular installed-app icon or the existing daily shortcut setting.
- Lets the user explicitly request the 1×1 widget from the Dashboard. The widget follows the weekly app-icon assignments; GIFs are reduced to at most 12 small frames, while static images remain static. Disabling the option makes an already placed widget show the regular app icon; removing the widget itself remains a launcher action.
- Keeps uploaded image/GIF bytes on the current device. Only the on/off preference and existing icon assignment metadata are synchronized; no image data enters IoT configuration, MQTT/WebSocket messages or ESP32 payloads. Dashboard MINOR release; Native advances independently to 1.10.0.

## Native 1.10.0 — Opt-in animated Android home-screen widget

- Adds a generated Capacitor plugin, AppWidget provider and RemoteViews collection service for a 1×1 home-screen widget. AdapterViewFlipper advances through downscaled PNG frames in the launcher; GIF decoding is capped at four density-aware frames (roughly 42 dp per side).
- Adds a user-initiated requestPinAppWidget flow and refreshes the widget on local day, time-zone/time and boot changes. No always-running foreground service or periodic 30-minute widget update is introduced.
- The preference defaults to off. When disabled, an existing widget falls back to the installed app icon; the launcher remains responsible for removing a placed widget. Animation cadence and visibility are launcher-dependent. Native MINOR release; Android versionCode advances to 79234.

## Dashboard 1.34.0 — Expanded icon catalog for segments, groups and macros

- Expands the line-icon picker from 158 to 279 icons (121 new `lucide-react` icons) across the existing 8 Persian folders, covering kitchen/food, health/sport, pets, transport, office, garden, cleaning, security and cloud/weather variants with Persian labels and bilingual search keywords. The same expanded catalog is shared by segment, group and macro icon selection through `DashboardIconPicker` without changing persisted icon keys, payloads or store contracts.
- Expands offline emoji suggestions from 70 to 135 with Persian search hints for air-gapped ESP32 networks. Dashboard-only MINOR release; Native remains 1.9.0 (Android `versionCode` 79233).

## Dashboard 1.33.0 — Per-user daily icon calendar and animated favicon

- Adds a seven-day icon calendar to appearance settings. Each weekday has independent favicon and Android home-screen shortcut slots, with a one-action option to reuse the same image for both.
- Keeps the four supplied artworks (gold mandala, lion/compass, lion/sun and Faravahar) as permanent built-in presets. Supports PNG, JPG, WebP and animated GIF uploads up to 8 MiB; GIF files remain animated for browsers that support animated favicons.
- Updates the current browser favicon for the local weekday and refreshes after midnight, tab focus and visibility changes. Per-user assignments synchronize through the existing authenticated `/me/preferences` flow; image/GIF binaries remain in local IndexedDB and must be uploaded again on another device.
- Keeps custom image data out of IoT configuration, Cloudflare device state, MQTT/WebSocket messages and ESP32 payloads.

## Native 1.9.0 — Personalized Android daily shortcuts

- Adds a Capacitor plugin for profile-scoped Android pinned home-screen shortcuts and a native receiver that refreshes them at local day changes, boot and system time/time-zone changes.
- Native shortcut images are stored in app-private files and rendered as static PNG; GIF uploads use their first frame. Shortcut refresh timing remains subject to Android Doze and launcher scheduling.
- This is a separate home-screen shortcut, not a replacement for the installed APK launcher icon. The release increments Android `versionCode` to 79233.

## Dashboard 1.32.4 — Hue-preserving background intensity

- Fixes dark/light background sliders so they adjust the selected color's OKLCH lightness without washing its hue toward gray or replacing it with pure black/white. Keeps relative in-gamut chroma and alpha intact; value 70 remains neutral. Dashboard-only PATCH release; Native remains 1.8.2 (Android `versionCode` 79232).

## Dashboard 1.32.3 — CI reliability and unused export cleanup

- Retires superseded in-progress GitHub Pages deployment records before publishing, preventing cancelled deployments from blocking the next deployment.
- Removes unused voice-matching compatibility helpers and the unused auxiliary-chip reverse map; keeps BLE GATT UUIDs private to the BLE client. No Native code or protocol behavior changes; Native remains 1.8.2 (Android `versionCode` 79232).

## Dashboard 1.32.2 — Nested action-condition editor layout

- Flattens nested action-condition editors inside segment and macro actions, removing redundant card borders while preserving standalone card presentation and the responsive touch-friendly controls. Dashboard-only PATCH release; Native remains 1.8.2 (Android `versionCode` 79232).

## Native 1.8.2 — Always-On Voice recognition build fix

- Fixes the Android Native release compilation failure by passing the configured conversation-guard flag to the Vosk pre-roll candidate handler, matching the current four-argument method signature. Dashboard remains 1.32.1; Native PATCH release with Android `versionCode` 79232.

rgument method signature. Dashboard remains 1.32.1; Native PATCH release with Android `versionCode` 79232.

<!-- Canonical product history: Dashboard and Native release notes belong here. VERSIONING.md defines policy and automation, not a second changelog. Documentation/CI-only maintenance does not create a product version entry. -->

## 1.32.1 — Mobile typography hierarchy and Stability settings UX refinements

- Establishes a clear descending typographic hierarchy (`H1` page title -> `H2` section groups -> `H3` card headings -> supporting descriptions) across the Stability («پایداری») settings workspace (`WorkspaceSection.tsx`, `StabilitySection.tsx`, and all Stability sub-cards).
- Fixes mobile text wrapping and switch collisions in `HapticsToggle`, `WakeLockToggle`, `AnimationsToggle`, `Accent4CycleToggle`, and `LowDataToggle` by registering the `whitespace-*` conflict group in `cn()` (`lib/utils.ts`) so `whitespace-normal` cleanly overrides `toggleVariants`'s `whitespace-nowrap`.
- Standardizes card surfaces, mobile padding, touch targets, RTL spacing, and status alignment across `PermissionsStatusCard`, `AndroidDeviceInfoCard`, `PwaInstallCard`, `BackupRestoreSection`, and `CloudflareIntegration`. Dashboard-only PATCH release; Native remains `1.8.1` (`androidVersionCode`: `79231`).

## 1.32.0 — Multi-User Authentication, Hierarchical RBAC & Per-User Personalized Dashboards

- Adds secure, non-spoofable multi-user identification and role-based access control (`owner` / `manager` / `member`) in `features/auth` and `lib/authSessionBridge.ts`:
  - **One-time immutable Owner («رئیس سامانه») bootstrap** via `AuthGate`, PBKDF2-SHA256 (`100_000` iterations, random 16-byte salt, constant-time byte verification), SHA-256 session tokens, exponential brute-force login lockout, optional `ADMIN_SETUP_KEY` support on Cloudflare Worker, and explicit user-management & audit console (`UsersManagementWorkspace`) exclusive to `owner`.
  - **Granular per-user permissions**: allowed workspace views, hardware configuration gate (`canEditHardwareConfig`), output switching gate (`canControlOutputs`), macro execution gate (`canExecuteMacros`), voice command gate (`canUseVoiceCommands`), and device visibility/control policies (`all` / `allowlist` / `denylist` per group, segment, and composite device) enforced across Grid, Trellis, Free Canvas, 3D Spatial, Group Filter, Voice AI, and Macro Sidebar.
  - **Per-user personalized dashboards** (`useUserPreferencesSync`): theme presets, fonts, display modes, group/segment visual customizations, and profile fields sync independently per user ID (`GET/PUT /me/preferences` and local vault isolation) alongside self-service profile editing and password changes in `ProfileWorkspace`.
- Adds **`docs/DB-AUTH-RBAC-SYNC.md`** specifying the exact Cloudflare Worker + `AuthDurableObject` SQLite schema, CORS updates, 13 auth/RBAC/audit API contracts, `ESP_DEVICE_KEY` hardware isolation, and server-side RBAC enforcement for `Home-Control-DB`, plus unit tests in `tests/auth-rbac.test.mjs`. Dashboard-only MINOR release; Native remains `1.8.1` (`androidVersionCode`: `79231`).

## 1.31.0 — Composite Smart Devices (Thermostat, Smart Door, RGB Controller & Custom Bundles)

- Adds **Composite Smart Devices («تجهیزات ترکیبی»)** so users can combine multiple single-pin base segments into unified interactive appliances inside any dashboard group (such as «پذیرایی» or «حیاط») with a custom name, icon, and optional hiding of encapsulated raw pin cards on the Home view.
- Introduces four built-in device templates with dedicated interactive cards across Grid, Trellis, and Free Canvas views:
  - **Smart Thermostat («ترموستات هوشمند»)**: pairs an analog temperature sensor (e.g. LM35) with one or more heating/cooling outputs (digital relay or PWM analog), live `gauge-ui` Celsius dial, 0.5 °C stepper + `DashboardSlider` target control (`5..45 °C`), 4-mode strip (`خودکار / گرمایش / سرمایش / خاموش`), hysteresis deadband control, and automatic compilation/sync into native ESP32 `AnalogRangeRule` (`0x14`) hardware rules.
  - **Smart Door («در هوشمند»)**: pairs a digital input door sensor (configurable NO/NC polarity) with a digital output opener (`pulse` or `toggle`) and optional electric lock output.
  - **RGB Controller («کنترلر RGB»)**: combines 3 PWM analog outputs (R/G/B + optional White) with resolution-aware (`8..12` bit) PWM↔Hex/brightness conversion, curated presets, master power memory, master brightness slider, and expandable per-channel sliders.
  - **Custom Bundle («تجهیز ترکیبی سفارشی»)**: groups any 2+ active segments into one compact interactive card.
- Adds the **«تجهیزات ترکیبی»** workspace tab under Modules (`CompositeDevicesWorkspace`), group menu quick-creation shortcut, segment-list membership indicators, full Cloudflare Workers + JSON backup serialization (`compositeDevices`), and unit test coverage (`tests/composite-devices.test.mjs`). Dashboard-only MINOR release; Native remains 1.8.1 (`androidVersionCode`: 79231).

## 1.30.2 / Native 1.8.1 — Peak-load Voice AI battery, speed & Persian accuracy optimizations

- Optimizes Android native `AlwaysOnVoiceService` and `AndroidRuntimePermissionsPlugin` (`scripts/prepare-android.mjs`) for full-load battery efficiency and lower command latency: adds a thread-safe reference-counted shared Vosk `Model` pool (eliminating duplicate 50–150 MB RAM copies and cold reloads between Always-On and Push-to-Talk), tri-cadence adaptive DMA microphone batching (32 ms active speech -> 128 ms short idle -> 192 ms deep silence, cutting idle CPU wakeups by 4x–6x), dynamic Android EAS thread-priority scaling (`THREAD_PRIORITY_BACKGROUND` on LITTLE efficiency cores during silence -> `THREAD_PRIORITY_AUDIO` on speech onset), integer-only squared-energy + spectral-ratio + ZCR VAD (zero `Math.sqrt` on silent frames), passive event-driven `BroadcastReceiver` for battery/Power-Saver/screen state, 1.2 s throttled `AudioManager` polling with dynamic `AcousticEchoCanceler` gating, bounded rolling 10-minute `PARTIAL_WAKE_LOCK`, deduplicated foreground notification updates, native Java pre-WebView filtering (wake word + human-addressed/conversation-guard rejection + two-breath `"هی خانه"` 5 s armed window), adaptive fast endpointing (160 ms post-Kaldi endpoint / 380 ms complete-command partial vs. previous 720 ms), and 4.2 s early `[unk]`-only TV/music abort.
- Fixes a Persian Vosk OOV grammar bug in `buildVoskGrammarHints` (`features/iot/utils/voiceIntentMatching.ts`) by preserving Persian `آ` spellings (`آشپزخانه`, `آب`, `آینه`, …) alongside normalized/colloquial variants, removes 19 hardcoded unrelated room/device nouns, injects compact `"<segment> روشن/خاموش"` command bigrams and conversation-guard anchor words (`عزیزم`, `مامان`, `دیروز`, …), expands colloquial Persian forms (`کنین`, `روشنشو`, `خاموششون`, `راه رو` -> `راهرو`), and memoizes grammar generation.
- Upgrades the TypeScript Persian matching engine (`conversationalMatcher.ts`, `VoiceCommandButton/utils.ts`) with banded Ukkonen Levenshtein, `WeakMap`-cached compiled segment/command indices with O(1) exact lookups, O(1) length-ratio window pruning, exact-prefix wake-word fast path, confidence-aware N-best ranking without double-dispatch, and deduplicated Android Always-On bridge config syncing (`useAlwaysOnVoiceBridge.ts`, `AlwaysOnVoiceCard.tsx`, `useVoiceCommandHandler.ts`). Measured JS voice pipeline speedups: `buildVoskGrammarHints` **52.3x** (`27.21 -> 0.52 µs`), N-best rescue **6.04x** (`255.42 -> 42.26 µs`), non-command chatter rejection **5.06x** (`251.37 -> 49.71 µs`), embedded conversational segment hit **4.88x** (`220.89 -> 45.29 µs`), wake-word hit **4.30x** (`11.95 -> 2.78 µs`), direct segment hit **3.87x** (`92.64 -> 23.91 µs`), and wake-word miss **3.02x** (`21.93 -> 7.27 µs`). Dashboard PATCH + Native PATCH release (Android `versionCode`: 79231).

## 1.30.1 — BLE GATT compatibility and test diagnostics

- Keeps the BLE connection call compatible with the pinned Capacitor BLE 8.3 API.
- Surfaces failed/oversized BLE writes before the existing Wi-Fi fallback and logs successful ATT write latency for transport comparison. Dashboard-only PATCH; Native 1.8.0 remains the required native plugin release.

## 1.30.0 / Native 1.8.0 — BLE local control alongside Wi-Fi transports

- Adds a foreground BLE connection control to the native dashboard using the Capacitor 8 BLE plugin and the ESP32 Achaemenid GATT service. The phone stays connected to its existing Wi-Fi network while sending segment commands over BLE.
- Routes digital output, analog output and batch state commands over BLE first when explicitly connected; WebSocket and MQTT remain automatic fallbacks. BLE notifications consume ESP32 acknowledgements and state snapshots.
- Adds Android 12+ Bluetooth scan/connect permissions without location derivation, legacy Bluetooth/location permission caps, and the iOS Bluetooth usage description. Dashboard MINOR + Native MINOR release (Android versionCode: 79230).

## 1.29.2 — Preserve theme color opacity and blend intensity from the selected color

- Background pickers now expose the alpha channel, and all custom accent colors retain their selected opacity in the CSS theme tokens and derived transparency variants.
- Dark/light intensity sliders no longer overwrite the selected background. They blend its RGB channels toward black or white from a neutral value of 70 while preserving its alpha; derived surfaces and contrast polarity follow the rendered/composited background.
- Keeps the existing browser-local preference format, settings controls, ESP32/Cloudflare payloads and Native application unchanged. Dashboard-only PATCH release.

## 1.29.1 — Restore appearance controls and stabilize Color Picker loading

- Restores the previous theme-transition effects, slider-style editor and live preview, accent color pickers, optional fourth-accent cycle color, dark/light intensity sliders and full appearance reset alongside the new presets and independent background color pickers.
- Keeps presets additive and preserves browser-local preference storage. Editing legacy accent or intensity controls remains functional while a built-in preset is selected.
- Keeps the lightweight `m.*` Color Picker primitives but provides `domMax` synchronously from a local `LazyMotion` boundary inside the already lazy-loaded settings feature, removing the popover's dependency on a second asynchronous feature-chunk load.

## 1.29.0 — Coordinated dashboard theme presets and focused appearance customization

- Adds paired light/dark dashboard palettes (Classic, Absolutely, Midnight, Ocean, Forest and Sunset) that coordinate backgrounds, cards, borders and accent colors.
- Adds four optional advanced overrides for the two accents and both appearance backgrounds; derived surfaces and readable foreground colors adapt automatically. Preferences remain browser-local and do not change ESP32, MQTT, Cloudflare or Native behavior.

## 1.28.0 / Native 1.7.0 — Hardened Always-On Vosk VAD, battery/OEM resilience, strict Persian conversation guard & user guide

- Upgrades `AlwaysOnVoiceService` in `scripts/prepare-android.mjs` with zero-allocation single-pass RMS + Zero-Crossing Rate (ZCR) speech-band VAD and 2-frame (64 ms) onset debouncing to reject steady fan/AC hum and short clicks before waking Kaldi, grammar-signature caching to skip redundant `Recognizer` rebuilds, Java-side `[unk]` chatter filtering before waking WebView, automatic low-battery (`<=15%` unplugged, resume `>=18%` or charging) and Android Power-Saver auto-pause with `PARTIAL_WAKE_LOCK` release during pauses, persisted `START_STICKY` model recovery, and manufacturer-aware OEM background/AutoStart settings launching (`openOemBackgroundSettings`) for Xiaomi/Redmi/POCO, Samsung, Huawei/Honor, Oppo/Realme, OnePlus, and Vivo.
- Hardens Persian conversational safety and matching speed (`voiceIntentMatching.ts`, `conversationalMatcher.ts`, `VoiceCommandButton/utils.ts`) with a single-pass pre-filter (`shouldIgnoreConversationalSpeech`) and pre-tokenized custom-command scoring: always ignores emotional/affectionate and human-addressed utterances (e.g. `عزیزم`/`مامان`/`داداش ...`) in both Always-On and Push-to-Talk modes, and blocks past-tense stories (`دیروز روشن کردم`/`روشن بود`), conditionals (`اگه`/`شاید`), negations, and status questions.
- Refines `AlwaysOnVoiceCard` and `usePreferencesStore` (v11) with toggleable optional `"هی خانه"` wake word (with one-tap reset), conversation-guard toggle, low-battery auto-pause toggle, brand-aware OEM background settings button, and an inline collapsible Persian quick guide.
- Adds `docs/VOICE-AI-GUIDE.md` explaining Adaptive VAD + ZCR, dynamic grammar + `[unk]`, false-trigger protection examples, optional `"هی خانه"` wake word, battery protection, and Xiaomi/Samsung/Huawei setup in plain Persian. Dashboard MINOR + Native MINOR release (Android `versionCode`: 79229).

## 1.27.0 / Native 1.6.0 — Always-on Android Vosk listening & conversational Persian command extraction

- Adds `AlwaysOnVoiceService` in `scripts/prepare-android.mjs` (Android `microphone` Foreground Service with `PARTIAL_WAKE_LOCK`, persistent notification with one-tap Stop action, `VOICE_RECOGNITION` audio source, hardware `NoiseSuppressor` / `AutomaticGainControl` / `AcousticEchoCanceler`, adaptive RMS VAD with 320 ms pre-roll ring buffer that skips Kaldi decoding during silence, automatic pause during phone calls and push-to-talk, and pending-transcript recovery).
- Upgrades Vosk recognition accuracy and speed across both always-on and push-to-talk paths with dynamic user-vocabulary grammar biasing (`buildVoskGrammarHints` + `"[unk]"`), top-3 N-best acoustic alternative decoding (`setMaxAlternatives(3)`), and one-tap Android battery optimization exemption helpers (`requestBatteryOptimizationExemption`).
- Upgrades Persian natural-speech intent extraction (`voiceIntentMatching.ts`, `conversationalMatcher.ts`, `VoiceCommandButton/utils.ts`) to extract colloquial and slightly altered commands embedded inside casual home conversation (e.g., `لامپ آشپزخونه رو روشن عزیزم`, `لامپ آشپزخونه روشن بشه`, `لامپ اشپرخانه روشن شود`), with phonetic/spaceless Levenshtein scoring, optional fuzzy wake-word gating, negation/question/false-positive guards, and 2.5 s duplicate-command cooldown.
- Adds the Android-only `AlwaysOnVoiceCard` inside `SpeechModelManager` and the global `useAlwaysOnVoiceBridge` runtime listener in `DeferredPlatformRuntime` with strictly device-local preferences in `usePreferencesStore` (v10). Dashboard MINOR + Native MINOR release (Android `versionCode`: 79228).

## 1.26.5 — 60 FPS UI, Motion, Spatial 3D & UX optimization wave (49 modules / 22.4k executable LOC)

- Optimizes 49 previously untouched UI, motion, gauge, slider, picker, card, dock, analytics, 3D spatial, 2D canvas, workflow, lighting, and OTA modules (22,424 executable non-comment lines) to sustain smooth 60 FPS with animations enabled across every device tier while refining tactile UI/UX.
- Eliminates GPU-stalling `filter: blur()` transitions, heavy `backdrop-blur` layers on compact surfaces, non-composited `clipPath` animations, Three.js `ExtrudeGeometry` churn, layout-thrashing tab measurements, duplicate haptic fires in `PinToggle`, missing `useShallow` subscriptions in `SpatialGroupHtmlCard`, and per-frame object/regex allocations across gauges, sliders, pickers, workflow nodes, lighting ticks, and OTA parsing.
- Improves UI/UX across mobile and desktop: consistent tactile press feedback (`active:scale`), crisp keyboard focus-visible rings, `>= 44px` mobile touch targets, `tabular-nums` alignment, smoother SVG area-gradient rendering on sensor analytics charts, faster perceived motion settle (`<= 200ms`), and cleaner hover/drag affordances.
- Benchmark highlights (before -> after): `getStaggerDelay` **60.7x faster** (`6,012 -> 99.1 ns`), 3D tabletop mesh creation `createSpatialNodeMesh` **13.6x faster** (`90.66 ms -> 6.66 ms`, dropping well below one 16.6 ms 60 FPS frame), gauge `arcPath`/`arcBox`/`stepValues` **11.6x faster** (`109.7 µs -> 9.49 µs`), `cn()` class merge **10.2x faster** (`27.39 µs -> 2.69 µs`), 3D `syncMeshTransform + visualState` **7.11x faster** (`13.23 µs -> 1.86 µs`), `buildSegmentPersonalizationStyle` **3.13x faster** (`1,488 -> 475 ns`), `FrameBudgetTracker.getSnapshot()` **1.89x faster** (`26.05 µs -> 13.81 µs`), `LazyIconRegistry` **1.56x faster**, OTA version/notes/ABI pipeline **1.41x faster**, `CircuitBreaker.getState()` **1.28x faster**, and gauge drag polar math **1.19x faster**. Dashboard-only PATCH release.

## 1.26.4 — Core engine hot-path optimization wave (12.5k+ executable LOC)

- Optimizes 12,568 executable non-comment lines across 25 core runtime engines (MQTT parser/publisher/dispatcher, Cloudflare & backup mappers, `ESP_CFG_V2` builder, workflow graph evaluator, GPU LUT & wire particle geometry, 2D Canvas & 3D Spatial geometry/scene engines, macro/analog/auxiliary/voice matching, sensor analytics, and IoT Zustand store/pin operations) with zero UI or protocol changes.
- Eliminates repeated per-tick/per-frame allocations, regex passes, redundant `Object.keys`/`.map`/`.filter` pipelines, and O(N²) scans across hot paths using typed-array scratch buffers, dense numeric indices, single-pass loops, direct character/byte codecs, and lazy memoized caches.
- Benchmark highlights (before -> after): analog `displayToRaw`/`rawToDisplay` **18.9x–40.6x faster** (`1,063–2,168 ns -> 53–56 ns`), Persian voice normalization & command matching **13.7x–15.6x faster** (`54.3 µs -> 4.0 µs`), sensor 24h range summary **10.6x faster** (`54.6 µs -> 5.2 µs`), canvas magnetic target lookup **6.45x faster** (`1,066 ns -> 165 ns`), auxiliary node normalization & MAC validation **3.9x–6.4x faster**, spatial floor collision resolution **4.74x faster** (`8.76 µs -> 1.85 µs`), LUT Bezier/HSV sampling **4.64x faster**, `ESP_CFG_V2` build **3.75x faster** (`12.75 µs -> 3.40 µs`), workflow wire validation & live tick evaluation **2.30x–2.67x faster**, wire particle sampling **2.55x–2.59x faster**, macro scene evaluation **2.09x faster**, and Cloudflare config serialize/deserialize **1.77x–2.02x faster**. Dashboard-only PATCH release.

## 1.26.3 / Native 1.5.2 — Smaller app footprint, faster startup, and zero-UI-change 60 FPS lock

- Eliminates the ~161 KB `@danfessler/trellis` leak from initial `/` startup by extracting pure storage-key helpers (`trellisStorageKeys.ts`) and lazy-loading `sanitizeTrellisDocument` only during backup restoration, and moves `WelcomePortal`, `SensorAnalyticsWorkspace`, and post-paint `SensorAnalyticsRecorder` onto dedicated `features/iot/public/*` lazy entry points, reducing initial `/` JS from 1,655.7 KB to 1,468.9 KB (-186.8 KB / -11.3%).
- Code-splits per-card `SegmentSettingsMenu`, `AnalogInputConfigEditor` (including `LdrCalibrationEditor`), and `GroupSettingsMenu` so editing popovers never bloat initial Grid/Canvas/Trellis chunks, replaces `@react-three/fiber` in `lib/r3fDiagnostics.ts` with a direct lazy-loaded `three` WebGL probe (reducing total `.next/static/chunks` from 6.35 MB to 6.17 MB), and adds `lucide-react` to `optimizePackageImports`.
- Locks sustained 60 FPS without visual changes by replacing the permanent idle `requestAnimationFrame` loop in `usePerformanceTierObserver` with bounded startup/interaction bursts (zero idle wakeups), coalescing rapid Canvas wheel zoom events per animation frame with cached container bounds, deferring `SensorAnalyticsRecorder` JSON persistence to `scheduleIdleStorageWrite`, caching the `meta[name="theme-color"]` element in `DashboardStyles`, and replacing dynamic `* { cursor: grabbing !important; }` drag stylesheet injection in `DndGridWorkspace` with a root `data-dragging` attribute.
- Optimizes Android APK/AAB size and WebView responsiveness in `scripts/prepare-android.mjs`: trims packaged resources to `fa`/`en` locales, excludes redundant `META-INF` packaging metadata, strips `android.util.Log` `v`/`d`/`i` calls in release R8 builds, sets `WebView.setRendererPriorityPolicy(RENDERER_PRIORITY_IMPORTANT, false)` on API 26+, and disables remote WebView debugging in non-debuggable release builds. Dashboard PATCH + Native PATCH release (Android `versionCode`: 79227).

## 1.26.2 / Native 1.5.1 — Fast low-latency Vosk speech engine & smart mobile memory lifecycle

- Pre-warms the active Vosk model and `Recognizer` in the background (`warmupSpeechModel`, `load()`, `handleOnStart()`, and model activation) at `THREAD_PRIORITY_BACKGROUND` when the device is not under memory pressure (non-low-RAM and >= 256 MB available memory), eliminating the 1.5–3.5 s cold-load delay on push-to-talk.
- Reuses the warm `Recognizer` across sessions via sub-millisecond `reset()` with lightweight decoding options (`setWords(false)`, `setPartialWords(false)`, `setMaxAlternatives(0)`), silences Kaldi `LOG(INFO)` noise via `LibVosk.setLogLevel(LogLevel.WARNINGS)`, elevates `voskExecutor` to `THREAD_PRIORITY_AUDIO` while listening, and moves `SpeechService.shutdown()` off the Android UI thread.
- Automatically releases native Vosk RAM after 45 s in the background (`handleOnStop`) or under OS memory pressure (`ComponentCallbacks2`), and re-warms on foreground resume.
- Deduplicates unchanged Vosk partial transcripts before crossing the Capacitor bridge, caches the active model directory in memory, removes the redundant `isSpeechRecognitionAvailable` pre-check roundtrip in `androidVoiceRecognitionHelpers.ts`, upgrades ZIP/folder model import to 64 KB buffered streams, and surfaces concise readiness state in `SpeechModelManager`. Dashboard PATCH + Native PATCH release (Android `versionCode`: 79226).

## 1.26.1 — Resilient published-release discovery & reliable OTA publication

- Updates `otaReleaseService.ts` to probe up to 8 descending stable SemVer tags via the lightweight `git/matching-refs` and `releases/tags/<tag>` endpoints (never falling back to `/releases?per_page=100`), returning the newest actually published Release instead of failing with a blocking error whenever a newly pushed tag is still building or stuck in draft.
- Surfaces a calm, non-blocking status notice (`pendingReleaseVersion`) in `OtaSection` and `NativeUpdateCard` when a newer tag is still building/publishing in CI, while still allowing installation of the latest verified published release.
- Fixes `.github/workflows/publish-ota-draft.yml` to resolve draft releases by database ID via `gh release view` instead of `repos/.../releases/tags/$TAG` (which GitHub REST API always answers with HTTP 404 for drafts).
- Hardens `.github/workflows/ota-release.yml` so optional per-file OTA delta upload failures or GitHub secondary rate limits gracefully skip the delta manifest and still verify and publish the already-uploaded, attested full `home-control-ota.zip` instead of leaving the release permanently stuck in draft. Dashboard-only PATCH release.

## 1.26.0 / Native 1.5.0 — Fix Vosk dynamic-graph model validation & add mobile folder import

- Fixes Android Vosk model validation in `AndroidRuntimePermissionsPlugin` so modern dynamic-graph Vosk models without `graph/words.txt` (including `vosk-model-small-fa-0.42.zip` using `graph/HCLr.fst`, `graph/Gr.fst`, and `graph/disambig_tid.int`) as well as static-graph (`HCLG.fst`) V2 and V1 layouts are accepted, including nested archives and `./`-prefixed ZIP entries.
- Relaxes the Android SAF file picker MIME type to `*/*` so `.zip` archives transferred via USB, messengers, or browsers are always selectable, and adds `pickSpeechModelFolder` (`ACTION_OPEN_DOCUMENT_TREE` + `DocumentsContract`) to import already-extracted Vosk model directories into app-private storage with identical path-safety and 1.5 GB limits.
- Improves live Vosk partial/final transcript continuity and main-thread safety when stopping or switching speech models.
- Upgrades the Android-only `SpeechModelManager` UI to clearly display the active speech AI engine, support both ZIP and folder import, auto-activate the first introduced model, provide an explicit model assignment button, and surface clear Persian guidance when an older APK needs updating. Dashboard MINOR + Native MINOR release (Android `versionCode`: 79225).

## 1.25.0 — Product-ready sensor analytics

- Adds a per-sensor 24-hour summary with current, minimum, maximum and average values plus the last sample time.
- Distinguishes live, stale, frozen and missing sensor histories so stopped telemetry is never presented as a stable reading.
- Adds rising, falling and flat trend statements for the selected 1h/6h/24h range, including net change and change per hour in the sensor's interpreted display unit.
- Adds browser-local per-sensor minimum/maximum thresholds with normal, below-range and above-range states; thresholds never dispatch hardware commands or alter automation rules.
- Adds browser-side CSV export for the selected sensor and range with ISO/epoch timestamps, sensor identity, GPIO, interpreted value and unit.
- Preserves the existing 30-second sampling cadence, 24-hour/2880-point retention, history storage format, analog interpretation pipeline and all ESP32, MQTT/WebSocket, Cloudflare and Native contracts. Dashboard-only MINOR release.

## 1.24.1 / Native 1.4.6 — Fix OTA/Native GitHub API 502/504 timeouts & AGP bundle/ABI-split resource-shrinking conflict

- Replaces `releases?per_page=100` lookups in `otaReleaseService.ts` (and CI release verification/recovery scripts) with lightweight `git/matching-refs/tags/{dashboard-v,native-v}` + targeted `releases/tags/<tag>` probes, preventing GitHub REST API HTTP 502/504 gateway timeouts caused by serializing 16,600+ historical OTA delta asset records in a single page.
- Lowers `scripts/cleanup-github-releases.mjs` pagination size to `per_page=20` so automated release retention also stays well below GitHub's response timeout ceiling.
- Disables Gradle `splits.abi` automatically when `bundle*` tasks run (`!gradle.startParameter.taskNames.any { it.toLowerCase().contains('bundle') }`) and invokes `./gradlew assembleRelease` and `./gradlew bundleRelease` sequentially in `.github/workflows/ota-release.yml`, fixing the AGP `buildReleasePreBundle` failure (`Multiple shrunk-resources files found`, Google IssueTracker 402800800) while keeping `shrinkResources true`, per-ABI APKs (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), the universal APK, and the Play Store AAB intact. Dashboard PATCH + Native PATCH release.

## 1.24.0 / Native 1.4.5 — CPU-aware Android browser downloads & safe R8 resource shrinking

- Resolves the latest verified `native-v*` release directly in `AndroidDownloadCard` instead of pointing to `releases/latest` (which can resolve to a `dashboard-v*` OTA tag without APK assets), and renders the download selector on both desktop and mobile browsers on `/download/`.
- Detects client Android CPU architecture via User-Agent Client Hints (`navigator.userAgentData.getHighEntropyValues`) and User-Agent tokens to preselect the matching smaller ABI-specific APK (`arm64-v8a`, `armeabi-v7a`, `x86_64`, or `x86`), with an accessible variant selector (including the universal fallback), package size savings, and verified SHA-256 display.
- Enables safe Android Release resource shrinking (`shrinkResources true`) backed by `app/src/main/res/raw/keep.xml` (`tools:shrinkMode="safe"`) preserving Capacitor launcher icons, splash drawables, XML provider/config files, and string identifiers. Dashboard MINOR + Native PATCH release.

## 1.23.1 — Device-matched Native APK updates

- Selects the first available ABI-specific Native APK matching Android's ordered Build.SUPPORTED_ABIS list instead of silently falling back to the Universal APK.
- Adds x86_64 release packaging and asset verification alongside ARM64, ARMv7 and x86; the Universal APK remains available for manual installation and recovery only.
- Stops safely with an explicit message when device ABI detection or a matching verified package is unavailable. Dashboard + Native PATCH release.

## 1.23.0 — Sensor analytics workspace

- Adds a dedicated responsive sensor-analytics workspace for analog-input segments, with sensor selection, 1h/6h/24h history, current/minimum/maximum/average readings, and accessible SVG trend charts.
- Records bounded, browser-local samples every 30 seconds while the dashboard is open and the page is visible, even when another workspace is selected; pauses sampling when device connectivity is offline and preserves up to 24 hours across reloads.
- Reuses the existing analog interpretation and LM35/LDR calibration pipeline, shows transport connectivity separately from stored history, and adds desktop/mobile navigation. Dashboard-only MINOR release.

## 1.22.0 — Reorder custom-button actions

- Adds keyboard- and touch-accessible move-up/down controls to the custom-button action editor, with disabled list-boundary states and polite position announcements.
- Presents actions as a semantic ordered list and preserves the existing action object, draft identity, conditions, analog settings and HTTP configuration while reordering.
- Clarifies action-order evaluation and corrects quick-run copy without changing macro evaluation, digital/analog batching, ESP32 commands, MQTT/WebSocket payloads, Cloudflare records or Native behavior. Dashboard-only MINOR release.

## 1.21.9 — Stabilize Add Component wizard scrolling and focus

- Gives the wizard a bounded, internally scrollable step region with contained overscroll while keeping progress and navigation actions visible.
- Moves keyboard focus to each newly mounted step after its transition, resets the step viewport to its start, and directs hardware validation errors to the relevant field after the lazy-loaded step is ready.
- Preserves wizard draft state, step order, GPIO validation timing, segment configuration, and all ESP32, MQTT/WebSocket, Cloudflare and Native contracts.

## 1.21.8 — Index Workflow magnetic target candidates

- Builds an eligible input-port spatial grid once when a Workflow wire-connect gesture starts, then checks only grid cells intersecting the magnetic snap radius on each animation frame.
- Reuses a gesture-scoped candidate buffer and restores original node order before graph validation, preserving nearest-valid-target selection and equal-distance tie behavior.
- Rebuilds the spatial index only when the immutable workflow node array changes; the existing cycle, duplicate-edge, trigger-node and pointer-up validation contracts remain unchanged.

## 1.21.7 — Reuse transient Canvas drag geometry

- Reuses transient node rectangles across pointer frames instead of allocating a new object for each dragged node on every frame.
- Validates cached Bezier geometry against the current source and target coordinates, preserving live wire/particle updates when transient rectangle objects retain their identity.
- Keeps drag snapping, frame coalescing, node commit, gesture cleanup, visual paths and persistence behavior unchanged.

## 1.21.4 — Clarify IoT persistence failures

- Separates hardware-command dispatch results from Cloudflare persistence outcomes in the device synchronization contract.
- Shows an independent error notification when opted-in single-pin, analog, or batch Worker persistence fails; batch errors warn that partial persistence may have occurred.
- Prevents persistence-only requests from reporting success when Cloudflare is disabled or no persistence path applies. ESP32 payloads, MQTT topics, Worker API contracts, and Native behavior remain unchanged.

## 1.21.3 — Fix public SEO metadata and sitemap

- Corrects the Open Graph and Twitter image URL so GitHub Pages' base path is applied exactly once, while preserving the PWA icon path.
- Gives the Android download page its own Open Graph and Twitter title, description and share image metadata.
- Publishes a sitemap for the dashboard and Android download page and advertises it in robots.txt.

## 1.21.2 — Unified Capacitor platform detection boundary

- Centralizes Browser/Android/iOS detection and the legacy Capacitor `isNative` fallback in the zero-dependency platform runtime module.
- Routes shared IoT connection logic, Android/iOS plugin adapters, and the OTA feature adapter through the same platform guard without changing plugin payloads, permissions, Vosk recognition, local discovery, OTA readiness or release behavior.

## 1.21.1 — Isolated dashboard readiness subscriptions

- Separates the scalar dashboard-readiness signal from cloud-configuration loading status so group filtering, the main shell and the workspace subscribe only to the status each one uses. Existing filtering, loading behavior, actions, animations, hardware commands and device contracts remain unchanged.

## 1.21.0 — Cloud-evaluated segment rules and selective ESP reporting

- Routes only input-rule transitions with Worker-owned time guards or HTTP actions to Cloudflare; keeps GPIO/PWM-only rules and ordinary input/ADC changes on the ESP32.
- Adds Worker-backed time-range guards (overnight windows, weekdays and IANA time zones) and HTTP/HTTPS actions to digital and analog input segment rules.
- Adds explicit Worker execution for remote GPIO/PWM actions, prevents duplicate local execution, persists input/output state and broadcasts updated rule configuration to connected ESP devices.
- Preserves local rule behavior and rejects Worker-only action combinations the Worker cannot execute (deferred/duration actions and independent lighting effects).

## 1.20.1 — Mobile WebView Canvas Sheet, Dock & notification frame-pacing

- Eliminates per-frame GPU backdrop-blur passes on Android mobile safe mode (`html[data-mobile-safe-mode="true"]`) and scopes backdrop blur on Mobile Dock, Toast stack, and compact Canvas segment headers to desktop viewports (`md:`).
- Rebuilds `ExpandableTabs` (`MobileDockNav`) to keep the bottom Dock bar stable while animating the contextual panel above it strictly with GPU compositor `transform` and `opacity` (removing nested Motion `layout` FLIP measurements and `ResizeObserver` double-jumps on tap).
- Removes per-frame CSS `filter: blur(...)` animation from `ToastStackViewport` and warms the viewport chunk on browser idle time so notifications animate smoothly from the first toast.
- Optimizes `CanvasWorkspace` / `useSheetViewportGestures` touch pan/pinch by skipping mid-gesture React `isPanning` re-renders for touch pointers, scoping `will-change: transform` strictly to active gestures, and using 3D transforms.
- Reduces Dissolve `GrainToggleEffect` re-render and theme-sync overhead (`useDissolveCore` shallow prop comparison, `rgbOf` color cache, root theme signature filtering in `onThemeChange`, and resolved color caching in `createToggle`).
- Defers `usePreferencesStore` `localStorage` persistence through `scheduleIdleStorageWrite` (with automatic `pagehide`/`freeze`/`visibilitychange` flush) to avoid synchronous storage stalls on UI frames.
- Keeps ESP32 firmware, MQTT/WebSocket payloads, backend services and Native Android code unchanged.

## 1.20.0 — Calibrated LDR light sensing and LM35 thresholds

- Adds an LDR analog sensor model with editable reference lux-meter calibration points, validation for monotonic ADC/Lux curves, and explicit Apply/Reset behavior. Lux is displayed and available to interpreted conditions only after calibration is valid and applied; otherwise the segment remains in raw ADC mode.
- Adds calibrated Lux display and macro-condition support, including inverse conversion and analog range editing for either voltage-divider direction while preserving raw ADC rule storage and device contracts.
- Changes LM35 minimum-send-change controls to accept °C and convert the requested physical delta to the integer ADC threshold expected by the existing ESP32 firmware. Temperature deltas are preserved across ADC resolution and calibration updates.
- Keeps ESP32 firmware, MQTT/WebSocket payloads, backend services and Native code unchanged.

## 1.19.0 — Group-level segment personalization

- Adds a dedicated group-personalization mode to the existing Modules personalization workspace, allowing one background tint, accent border and decorative CSS pattern to be applied across every segment in a selected group.
- Adds subtle dot, grid, diagonal, stripe and crosshatch patterns using CSS gradients, with a live preview and explicit Save/Reset draft flow.
- Keeps explicit per-segment background and border colors as higher-priority overrides while inheriting the group's decorative pattern.
- Stores group appearance in browser-local preferences only. No IoT segment schema, Cloudflare configuration, MQTT/WebSocket payload, ESP32 firmware or Native behavior changes.

## Native 1.4.2 — Fix Capacitor Android activity-result import

- Imports `ActivityResult` from the AndroidX Activity Result API used by Capacitor's `@ActivityCallback`, allowing the native ZIP picker plugin to compile against the supported Capacitor API.
- Keeps the ZIP import flow, Vosk recognition lifecycle, and ESP32/backend behavior unchanged.

## 1.18.1 — Fix local speech model metadata display

- Render the installed Vosk model language and extracted size as actual values in the Android speech-model manager, including a clear fallback for unknown language metadata.

## 1.18.0 — Condition segment discovery and filtering

- Adds instant search across input segment names, GPIO pins and component metadata, with Persian/Arabic character and numeral normalization.
- Adds combined digital/analog input filters and a component-model selector for keys, PIR, generic digital sensors, LM35, generic analog sensors and resistive inputs.
- Shows filtered result counts, a clear-all action and a recoverable no-match state; condition cards now expose their component model more clearly.
- Dashboard-only UI enhancement. Segment records, rule drafts, validation, persistence, MQTT commands, ESP32 payloads and Native behavior remain unchanged.

## Native 1.4.1 — Fix generated Android speech plugin escaping

- Preserves Java backslashes in the generated Capacitor plugin source so Vosk model identifiers, ZIP path normalization, and `.zip` filename matching compile correctly. No speech-recognition routing, model validation, storage, or ESP32/backend behavior changes.

## 1.17.0 — Component-aware input segments

- Adds dashboard-only digital input classification for keys/buttons and digital sensors, including PIR and generic sensor models. Condition editors expose only immediate state-change triggers for digital sensors while preserving click/hold options for keys.
- Persists digital component metadata through the existing dashboard configuration mapper without adding it to ESP32 or auxiliary-node MQTT commands, binary frames, firmware settings, or hardware validation.
- Reuses the existing analog interpretation engine for LM35 temperature conditions and raw ADC conditions for generic sensors/resistors.

## 1.16.0 — Local Android speech models

- Adds an Android-only Vosk model manager to Voice Commands. Users can import a Vosk model ZIP from device storage, review installed models, activate one for speech recognition, switch back to Android's existing recognition service, or remove a model.
- Extracts models into app-private storage with ZIP path validation, bounded extraction size and model-layout validation. Imported models are not uploaded or bundled with the app.
- Routes Android voice sessions through the active local Vosk model when selected; keeps the existing Android SpeechRecognizer fallback and leaves command matching, macros, ESP32 dispatch, MQTT and WebSocket contracts unchanged.
- Adds the Vosk Android 0.3.75 and JNA 5.18.1 native dependencies. iOS and browser behavior remain unchanged.

## 1.15.1 — Render user profile inside the dashboard workspace

- Replaces the full-screen profile modal/portal with a first-class in-dashboard workspace view selected through the existing workspace state.
- Keeps the dashboard shell, sidebar, breadcrumb, and client-side workspace transition in place; profile editing no longer opens a separate route or body-level overlay.
- Preserves browser-local profile fields, avatar validation/compression, and the existing separation from IoT and Cloudflare payloads.

## 1.15.0 — Add browser-local user profile

- Adds a desktop sidebar profile widget beside the existing clock, opening an accessible profile editor for first/last name, optional age/gender, and avatar.
- Persists profile metadata and a resized, type-validated avatar only in the browser-local preferences store; no profile data is sent to Cloudflare, MQTT, WebSocket, or ESP devices.
- Preserves the existing device configuration schema, hardware protocols, and Native application behavior.

## 1.14.0 — Optimize pin persistence and confirm database saves

- Starts Cloudflare pin-state persistence independently from Local WebSocket/MQTT hardware dispatch, so a slow database response no longer delays the existing hardware dispatch path.
- Adds database-saved notifications for user-initiated digital, PWM and grouped output changes, displayed only after a positive Worker ACK; push-mode, unpersisted slider-drag and failed writes never show success.
- Makes Durable Object pin-state read-merge-write atomic, caches CORS preflight responses, and marks JSON API responses as non-cacheable.
- Preserves optimistic UI updates, device command routing, ESP32/MQTT/WebSocket payloads, configuration snapshots and Native behavior.

## 1.13.6 — Optimize Cloudflare configuration synchronization

- Prevents live digital/PWM output changes from triggering full configuration uploads; pin state continues through the existing pin-specific Worker endpoints.
- Removes the fixed 1200ms debounce and additional 800ms idle wait for durable configuration changes, coalescing synchronous store updates before persistence.
- Preserves full configuration writes for durable settings, manual-save behavior, Worker API contracts, MQTT/Local WebSocket hardware dispatch, ESP32 behavior and Native code.

## 1.13.5 — Harden local transport and development tooling

- Builds Local WebSocket state maps only from validated managed-pin entries, avoids dynamic property writes from remote values, and removes raw device payloads from state-sync logs.
- Restricts Service Worker control messages to same-origin clients inside its registration scope and validates Impeccable detector messages by origin and source.
- Hardens the local Brainstorming helper's cookie parsing, browser launcher and one-shot stop marker. Pins third-party GitHub Actions to immutable commit SHAs.
- Preserves ESP32 commands, GPIO validation, MQTT/WebSocket payloads, Cloudflare persistence and Native behavior; Dashboard-only PATCH.

## 1.13.4 — Fix LM35 gauge card layout

- Sizes the LM35 dial from the segment card's compact/regular density, fits the SVG to its configured sweep, and removes the flex minimum-size constraint that allowed the dial to overflow the card. Preserves the gauge configuration, live reading, refresh action, spring animation, sensor calibration, ADC interpretation, MQTT/WebSocket payloads and ESP32 behavior.

## 1.13.3 — Refine custom-button editor UX

- Clarifies the custom-button list and creation flow, removes nested operation-card framing, improves responsive operation selectors and aligns HTTP/analog input sizing for mobile. Preserves macro records, validation, GPIO/HTTP payloads, MQTT, ESP32 execution, and Native behavior.

## 1.13.2 — Refine analog condition and input UX

- Clarifies analog range state and measurement bounds, separates live-value indication from configured range bands, and formats LM35 threshold values to the sensor's configured display precision. Improves responsive grouping and field hierarchy without changing ADC conversion, LM35 calibration, rule validation, MQTT commands, persistence or Native behavior.

## 1.13.1 — Add Component wizard navigation

- Allows users to reach the name/group step without prematurely validating hardware fields. GPIO, auxiliary-board pin, capacity and output-category checks remain mandatory at final submission, with field errors returning users to hardware setup. No ESP32, MQTT/WebSocket, persistence or Native contracts change.

## 1.13.0 — Configurable LM35 Gauge

- Adds per-sensor Gauge title, unit, decimal precision, sweep angles and tick density controls. Analog condition ranges can select semantic tones that immediately update the active Gauge arc and indicator. Existing LM35 calibration, ADC sampling, MQTT/WebSocket payloads, ESP32 firmware contracts and Native behavior remain unchanged.

## 1.12.23 — LM35 gauge-ui

- Replaces the LM35 temperature dial with the upstream gauge-ui composable SVG gauge, preserving the requested spring animation, zones, ticks, value dot, typography and °C labels. ADC conversion, MQTT, persistence, hardware behavior and Native code are unchanged.

## [1.12.22] - 2026-12-06

### Fixed

- Reconciles the Add Component wizard's dynamic height after presence-driven step swaps and nested height transitions, so the name/group step does not depend on a later viewport resize to become visible. Restores the explicit default-event guard on step navigation while preserving the existing layout, animation timing, validation, and ESP32/MQTT behavior.

## [1.12.21] - 2026-12-06

### Changed

- Refines Settings custom-button management with a clearer responsive list and inline editor, compact operation summaries, shared accessible controls, and confirmed removal. Clarifies HTTP availability when no output is registered while preserving macro data and device command behavior.

## [1.12.20] - 2026-12-06

### Changed

- Refines digital and analog input condition cards with responsive grouping, clearer sensor status hierarchy, touch-sized rule controls, consistent form dimensions, and field-associated range-bound guidance. Preserves rule validation, action semantics, MQTT commands, and ESP32 payloads.

## [1.12.19] - 2026-12-06

### Changed

- Reduces the Morph Select trigger and popup corner radius from 20/16px to 12px for a less rounded appearance. Keeps the existing option spacing, sizing, interaction, and motion unchanged.

# Changelog

## [1.12.18] - 2026-12-06

### Fixed

- Prevents the permissions onboarding dialog from opening automatically on first load and blocking the entire dashboard. Users can still open and manage permissions explicitly from Settings.

## [1.12.17] - 2026-12-06

### Fixed

- Prevents OTA delta releases from reusing stale per-file assets when a built file changes. Delta asset names now include a SHA-256 identity of the destination path and final payload, keeping retried uploads immutable and manifest size/digest checks consistent.

## [1.12.16] - 2026-12-06

### Changed

- Combines the module add/list tabs and auxiliary-board action into one responsive toolbar, and reduces excess height in segment-type choices while preserving the existing selection behavior, accessibility and motion.

## [1.12.15] - 2026-12-06

### Changed

- Simplifies the mobile add-segment wizard header and selection cards with a compact progress-bar treatment, lighter selection surfaces, and tighter board-source choices. Preserves all segment types, board selection, keyboard access, and the existing animation behavior.

## [1.12.14] - 2026-12-06

### Changed

- Unifies dashboard dropdowns on the BeUI Morph Select interaction: the trigger and option panel morph as one shared surface, the selected value remains visible in the panel header, and options reveal with the original stagger. Preserves the existing Select API, grouped/disabled options, keyboard handling, RTL, validation, and reduced-motion behavior.

## [1.12.13] - 2026-12-06

### Fixed

- Coalesces concurrent permission-status refreshes across onboarding and Settings, and reads Android microphone/notification states through one native bridge call. Permission status remains live on each refresh; the onboarding UI and all existing motion are preserved.

### Changed

- Removes the duplicate mobile «برد کمکی» action from the Home header. The existing «افزودن برد کمکی» action remains in «پالایه و ماژول‌ها» beside its subsection tabs, with the same modal and board-creation behavior.

## [1.12.12] - 2026-12-06

### Fixed

- Keeps Home Canvas segment text and surfaces crisp during animated pan/zoom by avoiding permanently promoted 3D/backface-hidden layers and using 2D viewport/node transforms. Existing entrance, drag, resize, pan, zoom and inertia animations are preserved.

## [1.12.11] - 2026-12-06

### Fixed

- Keeps the animated custom cursor active over desktop scrollbars without removing native scrollbar interaction. Chromium scrollbar cursor handling is covered while the existing thin accent scrollbar appearance is preserved.

## [1.12.10] - 2026-12-06

### Fixed

- Prevents the mobile Dock's contextual panel from competing with a large workspace-chunk preload during its opening animation. Panel sizing now uses ResizeObserver delivery, nested layout projection preserves the original content proportions, and the deferred macros panel is warmed on pointer intent without reducing animation quality.

## [1.12.9] - 2026-12-06

### Fixed

- Routes microphone permission checks and requests through the native platform APIs in Capacitor apps. iOS now reports microphone and Speech Recognition authorization independently and can open the app's system settings; Android no longer follows its native `RECORD_AUDIO` grant with an unrelated WebView `getUserMedia` request. Browser permission behavior remains unchanged.

## [1.12.8] - 2026-12-06

### Changed

- Displays mobile toast notifications as an overlapping stack, with the newest card in front and older notifications retained behind it; desktop layout and notification behavior remain unchanged.

## [1.12.7] - 2026-12-06

### Fixed

- Prevents an in-progress Canvas resize from restoring a node that was removed while the gesture was active; transient wire geometry now drops removed nodes safely.

All notable changes to Home Control Dashboard will be documented in this file. The project uses independent Semantic Versioning tracks for Dashboard and Native Android releases; see [VERSIONING.md](VERSIONING.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Published release artefacts and exact source commits remain authoritative on [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases).

This file is the single place where dashboard version entries are maintained. [VERSIONING.md](VERSIONING.md) defines the release policy and links here instead of repeating release notes.

## [1.12.6] - 2026-12-06

### Changed

- Refactors Canvas Sheet drag and resize into frame-coalesced geometry drafts, direct node CSS-variable updates, and a narrow transient wire-geometry subscription. Keeps SVG wires, active particles, group cascade movement, resize breakpoints, gesture feedback, and final persistence synchronized without rerendering the complete Canvas workspace on every pointer frame.

### Fixed

- Restores ordinary success and error toasts for cloud-only segment-setting saves without reintroducing hardware-command notifications, acknowledgement handling, retries, or rollback.

## [Unreleased]

### Added

- Project-wide MIT licence.
- Contribution and security policies.
- Structured issue forms and pull request template.
- Android installation and verification guide.
- Canonical agent-instruction map.

### Changed

- README navigation, CI status badges, contribution guidance, Android download guidance, and project media guidance.
- Android download page text now reflects persistent release signing and official checksum/provenance verification.

## [1.12.5] - 2026-12-06

### Changed

- Simplifies digital, PWM, grouped, and sensor-read controls by removing pending indicators, state rollback, manual retry actions, and command-specific notifications.
- Preserves immediate Dashboard state updates, existing MQTT/WebSocket command routes, live telemetry synchronization, and independent Cloudflare persistence.

## [1.12.4] - 2026-12-06

### Changed

- Isolates Canvas wire visuals by GPIO state, caches equal-arc particle tracks for unchanged geometry, and preserves the running particle timeline without restarting its frame loop or visibility listeners when active wires change. Particle speed, timing, phases, density, and visual effects remain unchanged.

## [1.12.3] - 2026-12-06

### Fixed

- Makes each lighting segment selection a single accessible checkbox control, preserving the full-card click target without nesting a checkbox button inside an invalid form label.
- Removes unused output-category metadata and keeps the flasher frame calculator private to its engine module.
- Shares one Add Segment validation-error field type between the form hook and its action component, preventing the two independently maintained unions from drifting.

## [1.12.2] - 2026-12-06

### Changed

- Removes success and mixed-result toast messages from device controls; transport failures remain visible without implying that the physical action was verified.
- Makes single-pin, PWM commit, and batch commands wait briefly for MQTT connectivity and retry once when the broker is still starting and Local WebSocket is unavailable. Live PWM slider updates remain non-blocking.
- Preserves optimistic Dashboard state updates and the existing MQTT/WebSocket command payloads, Cloudflare persistence, and firmware contracts.

## [1.12.1] - 2026-12-06

### Changed

- Added native speech vocabulary hints from configured commands and equipment names, improved iOS search-style recognition, and refined Android offline-service fallback.

## [1.12.0] - 2026-12-06

### Added

- Persian semantic voice-command matching with per-command exact matching, ambiguity protection, adaptive on-device speech recognition, and dynamic native vocabulary biasing for Android and iOS.

## [1.11.5] - 2026-12-06

### Changed

- Keeps segment cards focused on primary device state and sensor readings when per-segment settings menus are hidden.

## [1.11.4] - 2026-12-05

### Changed

- Removes the remaining per-pin feedback indicators, monitor bus, and post-command state/receipt listeners from Dashboard controls.

## [1.11.3] - 2026-12-05

### Changed

- Removes Dashboard-side firmware feedback waiting from digital, PWM, grouped, and sensor-read commands. Controls remain optimistic, notifications describe the requested action after transport dispatch, and live telemetry continues updating displayed device state.

## [1.11.2] - 2026-12-05

### Fixed

- Preserves analog PWM mode, step delta/unit, and power-toggle metadata when normalizing digital-input rules and legacy analog-range actions for Cloudflare save/load round trips.
## [1.11.1] - 2026-12-05

### Fixed

- Aligns condition-triggered analog PWM power actions with custom-button behavior: switching a condition action to power mode now defaults to Toggle, while saved explicit ON/OFF selections remain unchanged.

## [1.11.0] - 2026-12-05

### Added

- Adds explicit pin reservation for local GPIO pins 6-11 (ESP32 flash) and GPIO 1/3 (UART0), while allowing GPIO 16/17 as regular local pins. Auxiliary-board pins are no longer constrained by the ESP32 local GPIO table and use per-board capacity checks instead.
- Adds browser-level voice command profiles that map a required spoken phrase to a selected custom-button macro and can be enabled or disabled without changing the underlying macro.
- Adds a Voice Commands settings panel with speech recognition, Transcript preview, alternative candidates, microphone permission handling, and manual replay of the last command.
- Adds analog-input segment metadata with ADC1 pin enforcement (GPIO 32-39 excluding 37/38), configurable ADC resolution, sample interval, delta threshold, calibration, pull mode, invert flag and input rules.
- Adds dashboard controls for analog-input live monitoring and immediate telemetry refresh through the existing MQTT/Local WebSocket gateway path.

### Changed

- Introduces an explicit `auxiliary` capability profile that owns I2C master pins GPIO 21/22 and prevents local segments from claiming them while an auxiliary-board segment exists.
- Replaces hard-coded reserved labels in the add/edit UI with metadata-driven reasons for local GPIO conflict reporting.
- Extends generic input validation helpers to allow analog-input segments while preserving existing output safeguards.
- Uses per-field Persian validation messages for analog-input hardware settings and keeps the ESP32/worker contract schema synchronized.
- Persists voice command profiles only in the dashboard browser store; they are not uploaded to Cloudflare and are excluded from device protocol payloads.
- Extends configuration sync, MQTT commands and Local WebSocket payloads for analog-input add/update/remove operations without changing existing digital/PWM command envelopes.

### Security

- MQTT and Local WebSocket sync payloads are validated before state updates, and unsafe prototype keys are rejected in dynamic maps.

## [1.10.4] - 2026-12-05

### Changed

- Replaces per-element page-transition WAAPI batches with a route-level container transition for non-shared workspaces, reducing main-thread setup and temporary composition layers while preserving premium entrance, exit, view-transition, and reduced-motion behavior.

## [1.10.3] - 2026-12-05

### Changed

- Reduces per-line workflow canvas animation overhead by sharing one per-frame particle loop and caching equal-arc-length paths, while preserving cubic Bézier wire geometry, signal timing, reduced-motion behavior, and runtime pause behavior.

## [1.10.2] - 2026-12-05

### Changed

- Replaces per-event setState/render work during Canvas drag, resize, and pan with frame-coalesced geometry commits using CSS variables and targeted DOM updates. Keeps live connectors, particles, group selection, snapping, persistence, and gesture semantics intact.

## [1.10.1] - 2026-12-05

### Changed

- Improves Canvas and Workflow workspace performance by coalescing wheel/pinch/drag/resize updates to animation frames, eliminating synchronous storage writes during pointer frames, and avoiding per-frame React re-renders in high-frequency gesture paths.

## [1.10.0] - 2026-12-05

### Changed

- Rebuilt the performance settings area into an accessible preset workflow with «روان»، «متعادل» and «کامل» modes, advanced controls for pixel ratio/shadows/FPS, inline impact guidance, visual quality summaries, and a reset action.
- Connected the stored animations FPS setting to the dashboard runtime through an adaptive three-tier frame budget that throttles Three.js, Canvas sparks, Workflow signals, decorative effects and animation fidelity while preserving all IoT state, input and transport behavior.
- Respects reduced-motion by disabling decorative loops while retaining essential state transitions; applies GPU-specific quality caps without overriding the user's selected FPS target.
- Published runtime CSS selectors for the active performance tier and motion mode, and pauses remaining infinite loops when the page is hidden.

## [1.9.6] - 2026-12-05

### Changed

- Improves Workflow Canvas connection targeting by snapping to the nearest valid input port within the magnetic radius, excluding invalid, duplicate and cycle-forming candidates while preserving direct pointer hit behavior.

## [1.9.5] - 2026-12-05

### Changed

- Keeps Canvas ghost/spark visuals synchronized with their live DOM positions during pointer interactions and samples at most once per animation frame.

## [1.9.4] - 2026-12-05

### Changed

- Lazily loads Workflow and Spatial workspaces, preloads likely next workspaces during idle time, and exposes Workspace chunk loading status to desktop/mobile navigation without showing a blocking page loader.

## [1.9.3] - 2026-12-05

### Changed

- Adds viewport-aware canvas and workflow rendering, pausing expensive segment card content and workflow node motion when off-screen while keeping geometry, selection and wire endpoints intact.

## [1.9.2] - 2026-12-05

### Changed

- Replaces hand-written cloning in Cloudflare configuration persistence with `structuredClone` and keeps a validated snapshot plus independent retry timer outside the IoT store, reducing duplicate full-state copies and timer-driven whole-store rerenders.

## [1.9.1] - 2026-12-05

### Changed

- Replaces repeated dynamic-import retries with one centralized loader and scheduled reload fallback, preserving workspace loading behavior while deduplicating stale-chunk recovery.

## [1.9.0] - 2026-12-05

### Changed

- Refactors Workflow runtime evaluation into a precompiled execution plan with cached topology, trigger indices and condition data; unchanged workflow graphs reuse the same plan across executions.
- Keeps timer, segment, group and incoming-signal behavior, action ordering, cycle handling and device dispatch semantics unchanged.

## [1.8.22] - 2026-12-05

### Changed

- Loads Three.js, React Three Fiber and Trellis only when the Spatial workspace is selected and caches the deferred module for the session.
- Removes Spatial-only libraries from the default dashboard entry bundle while preserving WebGL/software fallback, drag controls, lighting, post-processing and store behavior.

## [1.8.21] - 2026-12-05

### Changed

- Keeps the selected sidebar/main workspace content mounted while desktop sidebar width animates, preventing route-state and scroll resets during sidebar expand/collapse.

## [1.8.20] - 2026-12-05

### Changed

- Adds a settings toggle for sidebar responsiveness. When enabled, the desktop sidebar tracks pointer position while preserving the existing animated collapsed/expanded presentation; when disabled, it remains expanded. The preference is persisted alongside existing performance settings.

## [1.8.19] - 2026-12-05

### Fixed

- Fixes first-route lazy loading for page-transitioned workspaces by running the transition stage when content is initially absent and remounting pending content after exit. Keeps current content visible until the next lazy chunk is ready and preserves direction-aware animations and reduced-motion behavior.

## [1.8.18] - 2026-12-05

### Changed

- Skips redundant canvas viewport and node DOM writes when frame-coalesced pointer updates produce unchanged geometry, preserving current pan, pinch, drag and resize behavior while reducing style recalculation work.

## [1.8.17] - 2026-12-05

### Fixed

- Fixes `saveConfigurationToCloudflare` shadowing inside pin-specific save helpers so digital and analog pin persistence call the intended Worker APIs instead of the configuration snapshot endpoint.

## [1.8.16] - 2026-12-05

### Changed

- Updates the code-quality stack to Biome 2.3.11 and Oxlint 1.35.0.
- Raises the supported toolchain to Node.js >=24.11.1 and Bun >=1.3.5.
- Moves linting to Biome plus Oxlint with deny-warnings enforcement.
- Expands Knip checks to production exports, types and dependency cycles.
- Replaces stale ignore files with explicit generated-file exclusions.

## Historical releases

Releases before 1.8.16 are preserved in Git history and GitHub Releases. This file intentionally starts its maintained release series at 1.8.16.
