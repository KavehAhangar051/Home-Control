# راهنمای انتخاب Skillها

این فایل نقطهٔ ورود سبک برای کشف مهارت‌های مخزن است. ابتدا همین فایل را بخوان، سپس فقط دسته‌ای را که با کار فعلی ارتباط دارد باز کن و در نهایت `SKILL.md` مهارت منتخب را کامل بخوان. توضیحات این فهرست جایگزین دستورالعمل اجرایی خود Skill نیست.

## روش مطالعه (Progressive Disclosure)

- **برای پاک‌سازی، معماری، کیفیت و کارایی کد:** [فهرست مهارت‌های کد و معماری](catalog/code-quality.md)
- **برای React، Next.js، UI و طراحی محصول:** [فهرست مهارت‌های React و رابط کاربری](catalog/react-and-ui.md)
- **برای دیباگ، تست و گردش‌کار توسعه:** [فهرست مهارت‌های دیباگ و workflow](catalog/debugging-and-workflows.md)
- **برای استتیک، تصویر، برند و طراحی موبایل:** [فهرست مهارت‌های بصری و تصویر](catalog/visual-and-image.md)
- **برای امنیت، پلتفرم، رشد، Three.js و ویدیو:** [فهرست مهارت‌های پلتفرم و رسانه](catalog/platform-growth-and-media.md)

قواعد ثابت مخزن در `AGENTS.md` مقدم‌اند. برای هر کار فقط مهارت‌های واقعاً مرتبط و موجود را انتخاب کن؛ وجود نام در جدول به‌تنهایی به معنی نصب بودن Skill نیست. پیش از اجرا، وجود مسیر `agents/skills/<skill>/SKILL.md` و ابزارهای لازم را بررسی کن. Skillهای عمومی فقط با override صریح این پروژه قابل اجرا هستند: فقط `main`، بدون branch/worktree/PR/merge، بدون Playwright و بدون تست جدید مگر با درخواست صریح برای منطق حیاتی دامنه/پروتکل. از نصب/clone مهارت یا اجرای ابزار ناسازگار خودداری کن.

---

## ⚡ جدول تصمیم‌گیری سریع

اگر مطمئن نیستید کدام Skill مناسب است، سناریو را در جدول پیدا کنید؛ سپس به دستهٔ بالا و `SKILL.md` محلی آن مراجعه کنید. هر ردیف = سناریو → مهارت:

| اگر می‌خواهید / می‌بینید | Skill مناسب |
|--------------------------|-------------|
| کد تولیدشده با هوش مصنوعی کامنت‌ها یا بررسی‌های دفاعی اضافی دارد | deslop |
| جاوااسکریپت کند است | optimize-javascript، performance-optimization، web-performance-auditor |
| پروفایلینگ اسکریپت‌های Node/Bun/Python، رتبه‌بندی Android ART یا پورت توابع داغ به Rust | fast-anything |
| فایل/وابستگی/export بی‌استفاده | knip (و configure-knip برای تنظیمات) |
| کد بیش از حد پیچیده/over-engineered است | ponytail-review / ponytail-audit |
| ساختار کد بد است بدون تغییر رفتار | refactor، refactoring-guru، refactoring |
| قبل از merge بازبینی می‌خواهید | code-review، code-review-and-quality |
| می‌خواهید کد را تمیز/شکننده نشود | simplify، deslop، ponytail-review |
| كد legacy بدون تست دارید | working-effectively-with-legacy-code |
| معماری بزرگ یا لایه‌ها | clean-architecture، clean-code، a-philosophy-of-software-design، the-pragmatic-programmer |
| سیستم دادهمحور / توزیع | designing-data-intensive-applications |
| مدل‌سازی دامنه پیچیده | domain-driven-design، domain-driven-design-distilled، implementing-domain-driven-design |
| سیستم‌های enterprise | patterns-of-enterprise-application-architecture |
| سیستم باید در production مقاوم باشد | release-it |
| سلامت React | react-doctor، react-best-practices |
| انیمیشن بین صفحات/state در React | react-view-transitions |
| طراحی کامپوننت‌های React با prop زیاد | composition-patterns |
| طراحی UI از صفر | impeccable، frontend-design، frontend-ui-engineering، landing-page-design |
| بازبینی UI/WCAG | impeccable، rams، web-design-guidelines، better-accessibility، interface-review، better-interface |
| ممیزی motion و transition | better-motion، motion-design، better-accessibility |
| ساخت سیستم رنگ | better-colors، impeccable |
| بهبود متن و حذف لحن مکانیکی از مستندات/رابط | better-writing، review-prose، humanizer، lieflat-less-ai-tone |
| نقشه ابعادی / Spec Sheet / آناتومی کامپوننت و انیمیشن آن | dimensional-drawing، dimensional-drawing-motion |
| ماکاپ محصول، دمو با مکان‌نما، کارت ویژگی یا بنتوی نمایشی | stageshow |
| طراحی لندینگ با تبدیل بالا | landing-page-design، gpt-tasteskill، popular-web-designs |
| انتخاب بین چند ظاهر | variant |
| تست استرس یک کامپوننت | break |
| فهمیدن چطور چیزی ساخته شده | explain-interface |
| ساخت اپ موبایل | design-mobile-apps، appllama-app-design-skill، appllama-usage، imagegen-frontend-mobile |
| ساخت هویت برند | brandkit، claude-design |
| طراحی/بازطراحی premium | impeccable، soft-skill، taste-skill، redesign-skill، minimalist-skill |
| مشکل قراردادن در خروجی کامل | output-skill |
| قبل از کار خلاقانه | brainstorming |
| برنامه‌ریزی کار چندمرحله‌ای | طرح کوتاه در گفتگو؛ `writing-plans` در این مخزن نصب نیست |
| اجرای plan | اجرای مستقیم مرحله‌ای؛ `subagent-driven-development` فقط در صورت دسترسی واقعی به subagent |
| کارهای مستقل موازی | `dispatching-parallel-agents` فقط در محیط دارای subagent؛ در غیر این صورت صرفاً خواندن/تحقیق مستقل را موازی کن |
| ایزوله‌سازی feature | `using-git-worktrees` در این مخزن نصب نیست؛ فقط `main` مجاز است |
| تکمیل کار | `finishing-a-development-branch` با override محلی `main`-only |
| نگهداشت/رشد محصول | improve-app، improve-retention، improve-business، improve-website، improve-code-quality |
| ممیزی سلامت پروژه | improve، project-audit، improve-codebase-architecture |
| پرس‌و‌جو درباره ساختار کدبیس | codebase-design |
| سؤال React/NPM/عملکرد | react-best-practices، performance-optimization |
| توسعه/دیباگ Capacitor Android، چرخه عمر Native، مجوزها یا OTA | `capacitor-platform` + بخش Capacitor در `ARCHITECTURE.md` |
| تغییر/بهینه‌سازی Next.js | مستندات نسخه نصب‌شده در `next/dist/docs/` و راهنمای تولیدشده Next.js 16.3+؛ برای bundle از `next-bundle-optimizer` فقط به‌صورت remote و بدون نصب |
| تغییر Firmware/ESP32 | راهنمای `AGENTS.md` مخزن Firmware؛ در این مخزن Skill محلی embedded وجود ندارد |
| امنیت/آسیب‌پذیری | security-audit |
| سئو و رشد ارگانیک | Skill محلی در این مخزن موجود نیست؛ فقط در صورت نیاز از مستندات رسمی/منابع بیرونی استفاده کن |
| ثبت دانسته‌ها/آموزش | learnings |

## گردش‌کار Better Design برای رابط کاربری

پلاگین Better Design یک مرجع تصمیم‌گیری و بازبینی طراحی است؛ جایگزین Design System، مستندات پروژه یا مهارت‌های محلی نیست و خودش به‌تنهایی کد مخزن را تغییر نمی‌دهد.

- پیش از تغییر UI، دامنه را به یک صفحه یا جریان کامل محدود و دستورالعمل‌های همان بخش را بخوان.
- برای مسائل بصری از اصل مرتبط با `get_ui_principle` و برای فرم/ناوبری/فرایند از `get_ux_principle` استفاده کن؛ فقط موضوعات مرتبط را دریافت کن.
- پس از پیاده‌سازی، قواعد `get_review_rules` را برای دامنه و دسته‌های مرتبط بگیر و یافته‌ها را با شواهد کد تطبیق بده.
- خروجی Better Design را به تصمیم‌های اجرایی تبدیل کن؛ پیاده‌سازی باید با توکن‌ها، کامپوننت‌ها، RTL، موشن و قراردادهای همین مخزن انجام شود. برای جزئیات اجرایی از Skillهای محلی `better-interface` و `better-*` استفاده کن.
- بررسی کد با تأیید بصری یکی نیست. بدون مشاهده خروجی واقعی در اندازه‌های هدف، نتیجه را «بازبینی کد» گزارش کن و وضعیت بصری را «تأییدنشده» بگذار.
- Better Design مجوز تغییر منطق دامنه، payload، پروتکل، persistence، رفتار ESP32 یا افزودن وابستگی جدید نیست.

راهنمای کامل و چک‌لیست پذیرش در [docs/BETTER-DESIGN-WORKFLOW.md](../../docs/BETTER-DESIGN-WORKFLOW.md) آمده است.

### چک‌لیست نگارش فرم افزودن قطعه
- عنوان‌ها: «خروجی دیجیتال»، «خروجی PWM»، «ورودی دیجیتال»، «ورودی آنالوگ».
- شرح خروجی دیجیتال: «خاموش و روشن کردن تجهیزات و المان‌ها».
- برچسب‌های تزئینی مانند `GPIO OUT · Digital` از کارت انتخاب نوع حذف شوند؛ جزئیات فنی لازم در تنظیمات سخت‌افزار باقی بمانند.
- مرحله‌ای که ProgressSteps نشان می‌دهد، دوباره با شمارنده متنی نمایش داده نشود؛ اعلان معنایی مرحله برای صفحه‌خوان حفظ شود.
- راهنما فقط در صورت رفع ابهام واقعی یا کمک به انتخاب/بازیابی نمایش داده شود؛ عنوان، مقدار انتخاب‌شده یا پیام گرافیکی را تکرار نکند. عنوان گروه فقط وقتی حذف شود که گزینه‌ها هدف انتخاب را به‌تنهایی روشن کنند؛ برچسب فیلد و دستورالعمل ضروری را برای کاهش شلوغی پنهان نکن.

## اجرای متمرکز Skillها برای فرم افزودن قطعه جدید — ۲۰۲۶-۱۲-۰۲

این مجموعه به‌عنوان لایه اجرایی پروژه به Skillهای عمومی اضافه شد؛ قواعد `AGENTS.md`، `ARCHITECTURE.md` و بخش Add Segment در `DESIGN.md` اولویت دارند. اجرای این Skillها فقط به `features/iot/components/modules-drawer/` و pickerهای مستقیمی که این فرم مصرف می‌کند محدود است.

### مرحله UI/UX (به‌ترتیب اجرا)

1. `impeccable` — حالت Operate، خواندن `operate.md` و `craft-floor.md`، ارزیابی، ممیزی فنی و پرداخت نهایی.
2. `frontend-ui-engineering` و `frontend-design` — معماری ترکیبی، کیفیت طراحی، طراحی مرجع‌محور و حفظ هویت موجود.
3. `better-interface` — تجمیع گزارش رتبه‌بندی‌شده؛ `interface-review` — بازبینی تغییرات و رگرسیون‌ها.
4. `better-accessibility` و `rams` — WCAG 2.2 AA، کیبورد، فوکوس، فرم، دیالوگ و screen reader.
5. `better-layout` و `responsive-design` — ریسپانسیو مبتنی بر عرض کانتینر، 320px، RTL، zoom و safe area.
6. `better-colors` — کنتراست و توکن‌های semantic در هر دو تم.
7. `better-typography` و `better-writing` — متن فارسی واقعی، خوانایی، خطا و پیشنهاد نام.
   - در فرم افزودن قطعه، پیش از افزودن متن کمکی وضوح عنوان/کنترل را بررسی کن؛ متنِ مرحله، انتخاب یا مقدارِ از قبل قابل‌مشاهده را تکرار نکن. برچسب کارت‌ها فارسی و کارکردمحور باشد و شناسه‌های فنی فقط در محل تصمیم‌گیری سخت‌افزاری نمایش داده شوند. معنای صفحه‌خوان و ارتباط خطا با فیلد حفظ شود. عنوان گروه فقط در صورت روشن‌بودن هدف از خود گزینه‌ها حذف شود؛ برچسب‌های لازم و دستورالعمل‌های قالب/محدودیت نباید صرفاً برای کاهش متن پنهان شوند.
8. `better-ui` — سطوح، آیکون‌ها، حالت‌های تعاملی و جزئیات بصری.
9. `better-motion` و `interaction-design` و `motion-design` — بازخورد، ریتم، انیمیشن و کاهش حرکت.

### مرحله بهینه‌سازی و کیفیت (به‌ترتیب اجرا)

10. `performance-optimization` و `web-performance-auditor` — اندازه‌گیری/ممیزی بارگذاری، تعامل، رندر و bundle؛ بدون ادعای عدد اندازه‌گیری‌نشده.
11. `react-best-practices` و `react-doctor` — معماری React، رندر، state/effect، split/lazy loading و صحت.
12. `optimize-javascript` و `performance-optimization` — تحلیل hot pathها و هزینه allocation/DOM؛ فقط با شواهد و بدون ادعای بهبود اندازه‌گیری‌نشده.
13. `deslop` و `simplify` و `ponytail-review` — پاک‌سازی diff و حذف پیچیدگی بدون تغییر رفتار.
14. `code-review-and-quality` — بازبینی نهایی correctness، maintainability، accessibility، performance و security.
15. گیت‌های کیفیت `AGENTS.md` و فرمان‌های `docs/TESTING.md` — در صورت امکان lint، format و typecheck و بررسی نتیجه واقعی CI؛ این بررسی‌ها طبق `AGENTS.md` غیرمسدودکنندهٔ commit/push هستند.

**گیت‌های ثابت:** هیچ تغییری در منطق سخت‌افزار، ظرفیت، GPIO/ADC validation، payload، persistence یا store action مجاز نیست؛ `datalist` بومی ممنوع و quick-name chips لازم است؛ انتخاب‌های چندگزینه‌ای باید fieldset/radio واقعی باشند؛ modal باید portal + focus containment + inert background + scroll lock تا پایان خروج + focus restoration داشته باشد؛ picker باید lazy-load شود؛ همه کنترل‌های مهم 44px و فرم در 320px/RTL/200% zoom قابل استفاده باشد؛ `animationsEnabled` و `prefers-reduced-motion` هر دو رعایت شوند. از Playwright و تست‌های صرفاً بصری استفاده نشود.

این جدول اجرای مهارت‌ها را برای همین سطح feature مشخص می‌کند و جایگزین خواندن فایل `SKILL.md` و referenceهای هر مهارت نیست.


### Additional skills executed for this Add Segment pass

- `web-design-guidelines` — reviewed its bundled guideline snapshot and applied form/focus/motion/touch/content/performance checks.
- `unslop` — audited surfaces, type, icons, spacing, copy and motion against product identity; only evidence-backed refinements retained.
- `tailwind-design-system` — responsive behavior, Tailwind v4 container queries, semantic tokens and lazy boundaries. `frontend-mobile-development-frontend-developer` در این مخزن Skill محلی ندارد و در این مرحله اجرا نشده است.
- `clean-code` + `clean-architecture` + `refactor` — corrected stale references to missing mini files; used the actual full references and enforced presentation/domain separation.
- `application-performance-frontend-developer` در این مخزن نصب نیست؛ ارزیابی hot pathها فقط با Skillهای محلی موجود و شواهد کد انجام می‌شود.
- `code-review` — Standards and Spec axes applied against the pre-batch `main` baseline and project docs.
- `knip` — existing Knip CI audit used as the authoritative unused-code check; no new dependencies or dynamic-import removals.
- `finishing-a-development-branch` — adapted to the repository's main-only commit policy; CI completion is reported truthfully.

Skills that require a Sleek API key, install/update a vendored Oxlint plugin, create new animation primitives, or implement React's native View Transition API were reviewed for scope and not invoked because they do not apply to this existing wizard refinement.


## Verification و Commit/Push

- `bun run verify:ci`، هر فرمان Build و `bun run check` بررسی‌های اختیاری‌اند و پیش‌نیاز Commit/Push نیستند.
- در صورت امکان، بررسی‌های مرتبط و کم‌هزینه را اجرا کن؛ نتیجهٔ واقعی را گزارش بده و شکست یا عدم دسترسی را شفاف ثبت کن، اما صرفاً به همین دلیل Commit/Push را متوقف نکن.
- `bun run format` فرمان تغییردهنده است و بررسی نهایی محسوب نمی‌شود؛ بررسی قالب‌بندی فقط با `bun run format:check` انجام می‌شود.
- فرمان‌های composite در `package.json` مرجع‌اند؛ `tools/agent-bridge.py` نباید آن‌ها را به فهرست کوتاه‌تر تبدیل کند.
