# راهنمای محیط Bash و چرخه PR در Home-Control-Dashboard

این سند تجربهٔ عملیِ کار با محیط Bash/سندباکس این پروژه را جمع می‌کند تا چرخهٔ «خواندن ← ویرایش ←
تأیید ← PR ← merge» در چت‌های بعدی کوتاه‌تر و کم‌خطاتر شود. مکانیکِ محیط را شرح می‌دهد؛
سیاستِ ریپازیتوری (خط‌مشی، ممنوعیت‌ها، نسخه‌بندی) همچنان [`AGENTS.md`](../AGENTS.md) و
[`VERSIONING.md`](../VERSIONING.md) اولویت دارند و این سند آن‌ها را بازنویسی نمی‌کند.

## ۱) واقعیت‌های محیط

| مورد | وضعیت | کاربرد جایگزین |
| --- | --- | --- |
| `bun` | نصب نیست (`command not found`، خروج ۱۲۷) | `npx` برای ابزارهایی که `bun run` می‌آورد |
| `node` / `npm` | Node v22.22.3، npm 10.9.8 | اجرای مستقیم اسکریپت‌های `.mjs` |
| `rtk` / `bun run r` | پوشش‌دهندهٔ `tools/r` رتک را از GitHub دانلود می‌کند؛ شبکه فقط چند هاست را مجاز می‌داند و `curl` با `SSL_ERROR_SYSCALL` شکست می‌خورد | دستورها را مستقیم اجرا کن؛ خروجی را خودت با `grep`/`tail` کوتاه کن |
| `next dev` | در این محیط کامل نمی‌شود: `@babel/runtime/regenerator` برای بستهٔ `mqtt` نصب نیست و `/` و `/download` با ۵۰۰ پاسخ می‌دهند | تغییرات را با `tsc`، تست‌ها و بررسی منبع اعتبارسنجی کن؛ تست مرورگر در این ریپو از طبقه‌بندی AGENTS.md ممنوع است |
| `playwright` | ممنوع (`AGENTS.md`: بدون تست موقت/تزئینی/UI) | هیچ‌کدام |

خود محیط: هر فراخوانی Bash در `cwd` پیش‌فرض ریشهٔ ریپو اجرا می‌شود، بدون TTY و با `stdin`
بسته. `cd`، متغیرها، alias و jobهای پس‌زمینه بین فراخوانی‌ها باقی نمی‌مانند؛ پس همیشه یا
`cd /home/user/Home-Control-Dashboard && ...` بنویس یا مسیر مطلق بده. خروجی هر فرمان تا حدود
۲۰٬۰۰۰ نویسه جمع می‌شود و بخش میانیِ بلندترین خروجی‌ها حذف می‌شود؛ برای فایل‌های بزرگ از
`read_file` با `offset`/`limit` استفاده کن. فرمان‌های طولانی (سرور، تماشا) را در Bash راه نینداز —
`start_process` + `get_process_output` بهتر است، چون `bash` در پایان `timeout` فرایند را
می‌بندد.

## ۲) معادل‌های دستورها (چون `bun` نیست)

| فرمان رسمی | معادل در این محیط |
| --- | --- |
| `bun run test` | `node --import ./tests/ts-loader.mjs --test tests/*.test.mjs` |
| `bun run typecheck` | `npx tsc --noEmit` |
| `bun run lint` | `npx biome lint --max-diagnostics=1000 app components features lib` |
| `bun run format:check` | `npx biome ci` (اسکریپت رسمی از `bunx` استفاده می‌کند و می‌شکند) |
| `bun run format` | نویسنده؛ با `npx biome format --write <فایل>` فقط روی فایل‌های هدف، سپس `biome ci` دوباره |

`biome format --check` در Biome 2.x زیرفرمان معتبری نیست؛ از `biome ci` یا `biome format`
(با `--write` برای اصلاح) استفاده کن. `npx biome ci --colors=off` خروجی خوانا و بدون ANSI می‌دهد.

## ۳) خطاهای تکرارشونده و راه‌حل‌هایشان

- **`tsc` فایل ردیابی‌شدهٔ `tsconfig.tsbuildinfo` را بازنویسی می‌کند.** بعد از هر `tsc --noEmit`
  با `git checkout -- tsconfig.tsbuildinfo` برگردان، وگرنه diff را آلوده می‌کند.
- **`next dev` فایل `next-env.d.ts` را بازنویسی می‌کند** (مسیرها از `.next/types` به
  `.next/dev/types` می‌روند). اگر یک‌بار dev را روشن کرده‌ای، قبل از commit آن را برگردان؛
  این فایل تولیدشده است و نباید در PR بیاید.
- **`git worktree add /tmp/base HEAD` برای «خط‌مشی پیش‌فرض» به‌درد نمی‌خورد**: بیوم و پیکربندی
  پروژه از ریشهٔ اصلی خوانده می‌شوند و در ویکی‌ورک‌ت از دست می‌روند. روش ساده‌تر برای
  تشخیص خطای پیش‌فرض: `git stash -u`، اجرای همان بررسی روی فایل، و سپس `git stash pop`.
  این کار دو بار در این جلسه (برای `organizeImports` و `noImportantStyles`) با نتیجهٔ
  قاطع استفاده شد.
- **خطای «فایل بستهٔ موقت پیدا نشد» در تست‌ها** معمولاً به `path.join(workspaceRoot, "public", …)`
  نیاز دارد، نه مسیر نسبی از cwd؛ تست‌های `.mjs` در `tests/` از ریشه اجرا می‌شوند اما
  `import.meta.url` را می‌توانی به‌عنوان منبع امن به کار برد.
- **خطای نصب سراسری Python** (در کارهای مربوط به فونت‌ها): `pip install` با
  «externally managed environment» شکست می‌خورد؛ `pip install --target /tmp/<name>`
  کار می‌کند. برای پارس WOFF2 به‌علاوهٔ `brotli` در همان target لازم است.
- **`gh` و git احراز هویت‌شده‌اند** و نیاز به پرس‌وجو ندارند؛ توکن‌ها را در هیچ فرمانی چاپ نکن.

## ۴) چرخهٔ git/PR که در این پروژه کار کرد

1. روی شاخهٔ جاری کار کن (`arena/9a41953d-home-control-dashboard`)؛ `main` را دست‌نخورده
   بگذار و هیچ‌وقت `git pull`، force-push یا بازنویسی تاریخچه انجام نده.
2. تغییرات را با Conventional Commit ثبت کن (مثلاً
   `feat(dashboard): unify spacing and proportion scale`).
3. `git push -u origin <branch>`؛ در این sandbox `git push origin main` معمولاً
   «Everything up-to-date» برمی‌گرداند، چون `main` محلی fast-forward نشده است — پس شاخه را
   پوش کن و از PR مسیر برو.
4. `gh pr create --base main --title … --body …`؛ شمارهٔ PR را از خروجی بگیر.
5. `gh pr merge <number> --merge`؛ دستور merge آخرین فرمان زنجیره باشد و خروجی‌اش را
   pipe/redirect نکن. از `--auto` استفاده نکن.
6. `git fetch origin main` و یک‌بار `git log --oneline -1 origin/main` برای تأیید لرند.

اگر `scripts/validate-release-history.mjs` را اجرا می‌کنی، به `GITHUB_REF_NAME`
(مثلاً `dashboard-v1.47.0`) و به تگِ موجود نیاز دارد؛ در این sandbox تگ‌ها دریافت نشده‌اند،
پس شکست آن یعنی «تگ نیست»، نه «کد خراب».

## ۵) زمان‌بندی تقریبی (برای برنامه‌ریزی پاسخ)

- تست کامل: حدود ۶۰ ثانیه (۳۰۳ تست / ۶۸ سوت در آخرین اجرا)
- `tsc --noEmit`: حدود ۲۵ ثانیه
- `biome ci` روی چند فایل: کمتر از ۱ ثانیه
- یک نوبت تست پایانی بعد از تغییرات مستندی یا یک خط CSS کافی است؛ چرخهٔ کامل را
  برای تغییر مستقلِ سبک/رنگ تکرار نکن.

## ۶) صداقت خروجی

اگر فرمانی اجرا شد، خروجی واقعی‌اش را گزارش کن؛ اگر ابزار نبود یا شکست خورد، همان را بگو و
«پاس» اعلام نکن. خطایی که دیده `noImportantStyles` در CSS قسمت view-transition یا
infoyای `useTemplate` در `ColorsSection` هست، پیش‌فرضِ ریپو است و مالِ این کار نیست —
آن را «درست» نکن. برای خلاصه‌گیری خروجی: `2>&1 | tail -n 12` برای نتیجه، `grep -n` برای
مکان خطا، و `git diff --check` برای فاصله‌های ناخواسته.

## ۷) الگوی کار با تست‌ها و توکن‌های طراحی

تست‌های موجود `.mjs` و با `tests/ts-loader.mjs` به منبع TypeScript وصل می‌شوند؛ برای قراردادهای
طراحی می‌توان یک تست ریز نوشت که هم متن `app/globals.css` را بخواند و هم عددها را
assert کند (الگوی `tests/spacing-proportion.test.mjs`: توکن‌های clamp را با regex می‌گیرد،
پیکسل‌ها را محاسبه می‌کند، و سپس نسبت‌ها و «حذف حاشیهٔ منفی» را قفل می‌کند). این کار از
درخواست تست موقتِ بصری اجتناب می‌کند و قرارداد را در CI هم نگه می‌دارد.

## ۸) چک‌لیست سریع پیش از پایان هر تغییر

1. `npx tsc --noEmit` → ۰ خطا، سپس `git checkout -- tsconfig.tsbuildinfo`.
2. `npx biome ci --colors=off` روی فایل‌های لمس‌شده (تنها خطاهای شناخته‌شدهٔ پیش‌فرض را بپذیر).
3. `node --import ./tests/ts-loader.mjs --test tests/*.test.mjs` → همهٔ تست‌ها سبز.
4. `git diff --check` → خالی.
5. `node scripts/validate-version.mjs` → نسخهٔ داشبورد و نیتیو هم‌زمان.
6. اگر نسخه‌بندی لازم بود: `package.json.version` و `version.json.dashboard` با یک شمارهٔ SemVer
   بالاتر، بدون دست‌زدن به `version.json.native` یا `androidVersionCode`، سپس
   `CHANGELOG.md` و مستندات مرتبط.
