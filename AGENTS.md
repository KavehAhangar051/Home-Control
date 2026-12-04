# ترجیحات کلی

## نحوه پاسخ‌گویی و شروع کار
- خلاصه، دقیق و صادق باش؛ از اغراق، تکرار و توضیحات اضافه پرهیز کن.
- برای ویرایش‌های محدود، کل فایل را بازنویسی نکن. هرگز `.env` را حذف نکن.
- فایل `ARCHITECTURE.md` را هنگام تغییر کد، معماری یا ناوبری بخوان (برای پرس‌وجوهای ساده نیازی به خواندن کامل آن نیست).

## قبل از کدنویسی و استاندارد کد
- **Think Before Coding:** فرضیات و ابهام‌ها را پیش از اجرا مشخص کن؛ راه‌حل ساده‌تر را ترجیح بده؛ کارهای مستقل (خواندن/ویرایش فایل‌ها) را موازی انجام بده.
- **Simplicity & Surgical Changes:** حداقل کد لازم برای حل نیاز کاربر؛ بدون قابلیت ناخواسته، abstraction تک‌باره، یا refactor غیرمرتبط؛ فایل‌ها را ماژولار و خوانا (~۲۰۰–۳۰۰ خط، سقف ~۴۰۰ خط) نگه دار و برای توابع پیچیده توضیح استاندارد بنویس.
- **پریمتیوهای یکپارچه داشبورد (بدون کروم خام مرورگر):** از `<select>`، `<input type="checkbox">`، `<input type="time">` یا تولتیپ خام مرورگر (`title="..."` و `<svg><title>` نمایشی) استفاده نکن؛ همیشه از کامپوننت‌های داشبورد (`Select`، `Checkbox`، `TimeInput`، `Tooltip` با `z-[150]` و `dir="rtl"`، سوئیچ‌های `GrainToggleEffect`/`Toggle` بدون رپر دوتایی و `DashboardSlider`) استفاده کن.
- **اصالت هسته Dissolve UI:** برای افزودن یا اصلاح کامپوننت‌های `components/dissolve/`، همیشه هسته رسمی (`*.core.ts` از `dissolve-ui` روی `kit.ts`/`react.ts`) را مبنا بگیر و فقط هندسه، توکن‌ها، `animationsEnabled` و RTL داشبورد را تطبیق بده؛ هرگز شبه‌پیاده‌سازی ساده‌شده جایگزین نکن.
- **پریمتیوهای موشن Animate UI (`@/components/animate-ui/primitives/effects`):** برای تغییر ارتفاع پویا (آکاردئون‌ها، فرم‌های چندمرحله‌ای، پنل‌های خطا/وضعیت و تغییر تب‌های تنظیمات) همیشه از `AutoHeight`، برای ورود/خروج ترکیبی و حالت‌های خالی از `Effect`/`Effects`، برای فوکوس نرم عنوان‌ها و پیش‌نمایش‌ها از `Blur`/`Blurs`، و برای جابه‌جایی صفحات و نماهای اصلی از `PageTransition`/`PageTransitionShared` (مبتنی بر View Transitions API و ایزوله از `ThemeToggle`) استفاده کن؛ انیمیشن دستی `height: 0 -> "auto"` ننویس و کارت‌های کنترلی بلادرنگ IoT / بوم Canvas / نودهای Workflow را بدون رپرهای بلور یا AutoHeight سریع و آنی نگه دار.
- **Skill Selection:** فقط وقتی کاری واقعاً به مهارت تخصصی نیاز دارد به `agents/skills/SKILLS-GUIDE.md` رجوع کن و مهارت مرتبط را با قوانین پروژه تطبیق بده؛ در کارهای عادی این فایل حجیم را بیهوده نخوان.

## متن رابط کاربری (UI Copy)
- هر متن باید کار مشخصی برای کاربر انجام دهد؛ عنوان، مقدار یا وضعیتی را که با گرافیک یا کنترل به‌وضوح نمایش داده شده دوباره با متن تکرار نکن.
- پیش از افزودن راهنما، عنوان، سؤال، گروه‌بندی یا خود کنترل را واضح کن. راهنما فقط وقتی اضافه شود که ابهام واقعی، محدودیت، قالب ورودی یا راه بازیابی را روشن کند.
- برچسب‌های قابل‌مشاهده باید فارسی، روشن و کارکردمحور باشند. شناسه‌هایی مانند `GPIO OUT`، `Digital`، `ADC1` و `LEDC` را به‌عنوان برچسب تزئینی یا برچسب دوم کارت انتخاب نوع نمایش نده؛ فقط در محل تنظیم یا عیب‌یابی لازم بیاور.
- اگر مرحله، انتخاب یا وضعیت با مؤلفه بصری روشن است، شمارنده یا شرح متنی موازی نساز؛ معنای مرحله و وضعیت جاری باید برای صفحه‌خوان‌ها حفظ شود.
- کوتاه‌نویسی نباید اطلاعات لازم برای انتخاب، اقدام، بازیابی از خطا یا دسترس‌پذیری را حذف کند.
- ساده‌سازی متن نباید نام فیلدهای ذخیره‌شده، payload، پروتکل، اعتبارسنجی یا منطق سخت‌افزار را تغییر دهد.

## ابزار بهینه‌سازی توکن (`rtk`)
- **اجرای یکپارچه شل با `bun run r -- <cmd>`:** تمام دستورات ترمینال (`git`، `grep`، `bun run lint/typecheck/test/build`، `diff` و...) را از طریق **`bun run r -- <cmd>`** (یا `bash ./tools/r <cmd>`) اجرا کن تا هم مجوز `+x` حفظ شود، هم خروجی‌های حجیم با `rtk` (`mode Lite`, `v1.2.1`) فشرده و در `.agent-state/rtk/data/history.db` ثبت شوند (`tsc/biome/test/next` خودکار به فیلتر بومی نگاشت می‌شوند). برای متن کاملِ بریده‌شده از `rtk recall <hash>`، برای آمار از `bun run rtk:gain` و برای بررسی سلامت ابزار از `bun run tools:check` استفاده کن.

## بعد از هر تغییر و معیار کیفیت
- **بیلد یک‌باره در پایان کار:** حین ویرایش فایل‌ها هیچ بیلد یا رندر میانی برای Preview اجرا نکن؛ فقط **یک بار در انتهای تمام تغییرات** بیلد نهایی را بگیر تا ترافیک اینترنت مصرف نشود.
- **Verification:** پیش از تحویل، `lint` (`biome`)، `format` و `typecheck` را اجرا کن و خروجی واقعی را بررسی کن (فقط به exit code بسنده نکن؛ هر بخش غیرقابل تست را صریحاً اعلام کن).
- **مستندسازی:** پس از تغییرات معنادار در کد، ساختار یا رفتار، مستندات مرتبط (`ARCHITECTURE.md`، `README.md`، `DESIGN.md`، `docs/*`) را همان‌جا بروزرسانی کن.
- **ممنوعیت‌ها:** هیچ تست موقت، تزئینی یا تست UI (کلاس Tailwind، پیکسل، انیمیشن، چیدمان) ننویس؛ تست جدید فقط با درخواست صریح کاربر برای منطق حیاتی دامنه/پروتکل. استفاده از `playwright` / `playwright-cli` مطلقاً ممنوع است. فایل‌ها و اسکرین‌شات‌های موقت بررسی را پاک کن.


## Cross-repository development and version policy

- `Dashboard/` in the parent `Home-Control` repository and this repository are synchronized bidirectionally through Git subtree history. Changes committed to `main` in either repository are propagated by GitHub Actions; do not maintain a second manual copy.
- Read the parent repository's `SYNC_ARCHITECTURE.md` before changing synchronization behavior. Do not resolve conflicts by overwriting one repository with the other.
- Use Conventional Commits. At task completion, classify the impact as Dashboard, Native, or both and recommend PATCH/MINOR/MAJOR with a reason.
- Never increment `version.json` or `package.json.version` on every ordinary push. Only update release metadata when the user explicitly requests release preparation or version changes.
- Keep `package.json.version` equal to `version.json.dashboard`; keep `version.json.native` independent and increase `androidVersionCode` monotonically for Native releases.
- Never create/push `dashboard-v*` or `native-v*` tags, publish a release, or change Android `versionCode` without explicit user authorization. Follow `VERSIONING.md` for release preparation.
- Do not use `git pull`, force-push, rewrite history, or work outside `main`.
