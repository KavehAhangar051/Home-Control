## ه) React / Next.js

## فهرست این سند

- React / Next.js
- طراحی UI و فرانت‌اند

---


### react-doctor
**چیست:** تشخیص و رفع مشکلات سلامت کدبیس React — امنیت، عملکرد، درستی و کیفیت کد.

**کی استفاده:** هنگام بازبینی کد React، رفع مشکلات عملکرد، ممیزی امنیت یا بهبود کیفیت.

### react-best-practices
**چیست:** راهنمای Vercel برای بهینه‌سازی React و Next.js؛ فایل‌های مرجع به‌صورت remote از مخزن بالادستی خوانده می‌شوند و در پروژه کپی یا نصب نمی‌شوند.

**کی استفاده:** هنگام نوشتن/بازبینی/refactor کد React یا Next — data fetching، bundle optimization و بهبود عملکرد. ابتدا `SKILL.md` بالادستی و سپس فقط Rule مرتبط از `rules/` خوانده شود؛ برای ممیزی گسترده، `AGENTS.md` بالادستی نیز مطالعه شود. گاردریل‌های محلی داخل `agents/skills/react-best-practices/SKILL.md` مقدم‌اند.

### react-view-transitions
**چیست:** راهنمای Vercel برای View Transition API در React. پنج reference و سند تجمیعی `AGENTS.md` مستقیماً از `vercel-labs/agent-skills@5a37a6329fbad3666c3207392a6a7c0110e92efb` خوانده می‌شوند؛ در مخزن محلی کپی نمی‌شوند. `SKILL.md` و `AGENTS.md` محلی فقط مسیر مطالعه و گاردریل‌های Home-Control را نگه می‌دارند.

**کی استفاده:** هر جا انیمیشن بین state/page/route در React مطرح است. ابتدا `SKILL.md` محلی؛ سپس فقط reference مرتبط از GitHub. برای دید کامل، `AGENTS.md` بالادستی را بخوان؛ هیچ نصب یا clone انجام نده.

### composition-patterns
**چیست:** الگوهای ترکیب React که مقیاس می‌گیرند — avoidance از boolean prop proliferation، compound components، render props، context providerها و React 19 API changes.

**کی استفاده:** هنگام refactor کامپوننت با پراپ‌های boolean زیاد، ساخت کتابخانه کامپوننت یا طراحی APIهای قابل استفاده مجدد.

---

## و) طراحی UI و فرانت‌اند

### impeccable
**چیست:** مجموعه جامع کارگردانی طراحی و مهندسی فرانت‌اند (`pbakaus/impeccable`؛ snapshot محلی `4.13.0`، بالادست `4.13.1`) شامل راهنماهای تخصصی برای طراحی از صفر، بازطراحی، نقد (`critique`)، ممیزی (`audit`)، پولیش، ساده‌سازی (`distill`)، مقاوم‌سازی (`harden`)، انیمیشن، تایپوگرافی، رنگ، دسترس‌پذیری و مستندسازی سیستم طراحی (`DESIGN.md` و توکن‌ها) برای وب و صفحات موبایل بومی. بیشتر Referenceها و ابزارهای اجرایی آن به‌دلیل تفاوت با بالادست و گاردریل‌های اختصاصی پروژه محلی باقی می‌مانند؛ پنج مرجع byte-for-byte یکسان نیز تا تکمیل ممیزی پیوندهای ورودی محلی نگه داشته شده‌اند.

**کی استفاده:** هر زمان قصد طراحی، بازطراحی، نقد بصری/UX، پولیش دقیق، بولدتر یا آرام‌تر کردن یک رابط کاربری، داشبورد، لندینگ یا کامپوننت را دارید.

### frontend-design
**چیست:** راهنمای طراحی بصری متمایز و عمدی برای UI جدید یا بازطراحی UI موجود — جهت استتیک، تایپوگرافی و انتخاب‌هایی که شبیه قالب آماده نیستند.

**کی استفاده:** هنگام ساخت UI جدید یا تغییر شکل UI موجود برای هویت بصری خاص.

### frontend-ui-engineering
**چیست:** ساخت UI با کیفیت production — نه تنها رابط یعنی کامپوننت، layout، state management و احساس «حرفه‌ای» به جای «AI-ساخته».

**چیست (نسخه همگام‌شده با Addy Osmani):** راهنمای جامع ساخت UI production-grade شامل معماری کامپوننت و composition، مدیریت state، رعایت design system و ضد-AI-aesthetic، دسترس‌پذیری WCAG، responsive، حالت‌های تعاملی، performance و verification با ابزارهای خود پروژه.

**کی استفاده:** هنگام ساخت یا تغییر صفحات و کامپوننت‌های کاربرمحور، اصلاح UX، responsive، دسترس‌پذیری یا کیفیت مهندسی فرانت‌اند.

### web-design-guidelines
**چیست:** بازبینی کد UI بر اساس Web Interface Guidelines.

**کی استفاده:** وقتی از شما خواسته شود «review UI»، «check accessibility»، «audit design» یا «check against best practices».

### web-performance-auditor
**چیست:** تست و هل Core Web Vitals، بارگذاری، رندر و بهینه‌سازی شبکه.

**کی استفاده:** برای ممیزی عملکردِ وب و کشف anti-patternهای ساختاری؛ «this is slow» غالباً به آن ختم می‌شود.

### rams
**چیست:** اجرای بازبینی دسترس‌پذیری (WCAG) و طراحی بصری روی کامپوننت‌ها.

**کی استفاده:** هنگام بازبینی کد UI برای WCAG و مسائل طراحی.

### interface-review
**چیست:** بازبینی یک **تغییر** (نه یک screen) — scope را مشخص، فایل‌های تغییر‌کرده را به سطح‌هایی که تحت تأثیر قرار می‌دهد بسط و هر یافته را طبقه‌بندی می‌کند. دستتان را به better-interface می‌دهد.

**کی استفاده:** وقتی می‌پرسید «آیا این تغییر، بدتر کرد» — بررسی‌یِ تغییر نه کل codebase.

### better-* (family)
این خانواده گروهی از مهارت‌های تخصصی UI هستند که هر کدام یک بُعد را ارزیابی و بهبود می‌دهند:

- **better-accessibility** — انطباق با استانداردهای دسترس‌پذیری (WCAG).
- **better-colors** — ساخت سیستم رنگ، تولید پالت، semantic tokens، تبدیل فرمت‌ها و بررسی کنتراست.
- **better-layout** — گروه‌بندی، تراز، ترتیب خواندن، progressive disclosure و جزئیات layout.
- **better-typography** — نوع‌سنجی: scale و spacing، variable fonts، OpenType features، wrapping و truncation.
- **better-ui** — پولیش کلی UI: border radius، optical alignment، عمق سطح، icons و hit areas.
- **better-motion** — بررسی حرکت و transition، رفتار drag، ورود/خروج، انیمیشن layout، interruption و هزینه عملکردی motion.
- **better-writing** — بهبود copy محصول و پیام در پروژه؛ ممیزی واژگان یکپارچه، متن راهنمای ضروری، حذف تکرار متن/گرافیک، برچسب‌های کارکردمحور فارسی و حفظ اعلان‌های دسترس‌پذیر.
- **better-interface** — ترکیب همه better-* ها در یک بازبینی (accessibility, layout, writing, typography, color, UI polish و motion).

**کی استفاده:** هر کدام در حوزه تخصصی‌اش هنگام ساخت/ویرایش UI؛ better-interface به عنوان بازبینی جامع.

### popular-web-designs
**چیست:** کاتالوگ ۵۴ سیستم طراحی واقعی (Stripe, Linear, Vercel و…) از مخزن Hermes Agent؛ فقط راهنمای محلی باقی مانده و قالب‌ها هنگام نیاز مستقیماً از منبع بالادستی خوانده می‌شوند.

**کی استفاده:** برای تحقیق بصری و استخراج اصول طراحی برندها. ابتدا `SKILL.md` منبع و سپس فقط `templates/<brand>.md` انتخاب‌شده را بخوان؛ کل کاتالوگ را دریافت نکن و دستورهای اختصاصی Hermes را اجرا نکن.

### variant
**چیست:** از یک توصیف UI، سه نسخه متفاوت (روی یک محور) می‌سازد و پشت یک picker در صفحه واقعی قرار می‌دهد تا کاربر انتخاب کند.

**کی استفاده:** وقتی می‌خواهید گزینه‌های جایگزین را ببینید و انتخاب کنید. (داوری نیست؛ تولید است.)

### break
**چیست:** یک کامپوننت را در هر state و سناریوی ممکن، روی صفحه موقت رندر و stress test می‌کند — خروجی گزارش بصری است از اینکه کجا شکست می‌خورد.

**کی استفاده:** برای تست مقاومت کامپوننت در برابر بدترین محتوا؛ مستقیم روی یک کامپوننت متمرکز.

### explain-interface
**چیست:** کشف میکند «چطور» چیزی ساخته شده — لایه‌کشیِ تکنولوژی، سیستم‌های طراحی و جلوه‌های گرافیکی. توضیح می‌دهد نه قضاوت.

**کی استفاده:** وقتی از شما می‌پرسند این سایت/المان چطور ساخته شده.

### blueprint-animation
**چیست:** انیمیشن blueprint که تصمیمات UX را قدم‌به‌قدم توضیح می‌دهد — Before/After، بازسازی ماژول‌های تغییرکرده و حاشیه‌نویسی برای case study.

**کی استفاده:** برای case study و پست‌های توضیحی درباره تغییر طراحی.

### dimensional-drawing
**چیست:** ساخت نقشه ابعادی تک‌رنگ به سبک Apple Accessory Dimensional Drawings (`enesozturk/dimensional-drawing`) برای کامپوننت‌های UI یا محصولات فیزیکی — شامل شیت کامل، عنوان‌بلاک، اسلات‌های معماری بدون کپی واقعی و جدول متغیرهای ابعادی (`S#`, `H#`, `R#`, `B`, `W`) در یک فایل HTML خودکفا.

**کی استفاده:** وقتی کاربر نقشه ابعادی، آناتومی کامپوننت، spec sheet یا redline مهندسی می‌خواهد.

### dimensional-drawing-motion
**چیست:** تبدیل نقشه ابعادی ساخته‌شده با `dimensional-drawing` به فیلم موشن حدوداً ۱۰ ثانیه‌ای به سبک اپل (رسم تدریجی خطوط، عقب‌رفتن دوربین، نمای منفجرشده لایه‌ها و ظاهر شدن کامل شیت) با تابع خالص زمانی `render(t)`.

**کی استفاده:** بعد از `dimensional-drawing` یا هنگام درخواست انیمیت کردن spec sheet و نقشه آناتومی.

### stageshow
**چیست:** راهنمای remote برای ساخت تصویر محصول، کارت ویژگی، بنتو و دموهای نمایشی؛ منبع اصلی `benjitaylor/skills` نسخه `1.1.1` است. فقط `SKILL.md` محلی، ابزار بررسی برخورد namespace کلاس‌های CSS و وابستگی آن نگهداری می‌شوند.

**کی استفاده:** هنگام ساخت پیش‌نمایش محصول، دموهای onboarding یا صفحه دانلود و الهام‌گیری از کادربندی/موشن. ابتدا `SKILL.md` بالادستی، سپس Referenceهای مرتبط و فقط مثال طلایی انتخاب‌شده را از GitHub بخوان؛ kit و کل مثال‌ها را کپی یا نصب نکن. Playwright و اسکریپت‌های فیلم‌برداری ممنوع‌اند؛ کنترل‌های واقعی ESP32 نباید با ماکاپ جایگزین شوند.

### better-motion
**چیست:** بازبینی دقیق motion موجود، شامل drag، layout animation، ورود/خروج، transition، interruption، reduced motion و هزینه رندر.

**کی استفاده:** ممیزی و اصلاح انیمیشن‌های یک بخش موجود؛ در کنار `motion-design` که اصول ساخت و choreography حرکت را پوشش می‌دهد.

### motion-design
**چیست:** اصول Motion Design — timing، easing، choreography و اصول انیمیشن دیزنی برای UI.

**کی استفاده:** هنگام ساخت هر نوع انیمیشن/transition/micro-interaction/loading state/scroll effect؛ قابل استفاده با CSS، Framer Motion، GSAP، Lottie، Spring. ۱۷ فایل مرجع با `LottieFiles/motion-design-skill@d77a9fc8cb371cab1ba5420df5bfd232cd14c9bb` دقیقاً یکسان‌اند و مستقیماً از GitHub خوانده می‌شوند؛ گاردریل‌های پروژه در `SKILL.md` محلی باقی می‌مانند.

---


## Framework-versioned Next.js references (verified 4 December 2026)

Next.js agent guidance has moved from `vercel-labs/next-skills` into the Next.js repository. The old standalone `next-best-practices` skill is no longer maintained as a separate skill. Next.js 16.3+ supplies version-matched framework guidance through its bundled `next/dist/docs/` content and the `AGENTS.md` / `CLAUDE.md` files generated by `next dev`.

For this repository (Next.js 16.4.6):

- Prefer the installed framework's bundled documentation and generated project guidance over generic or stale Next.js instructions.
- The official `next-performance` and `next-bundle-optimizer` workflows live under `vercel/next.js/skills/`; they are remote upstream workflows, not locally installed Skills. Read only the relevant workflow when a performance or bundle audit is requested. Do not install them or add dependencies just to consult them.
- `next-bundle-optimizer` documents `next analyze --output` and `next analyze export`; this repository already exposes these through `bun run analyze` and `bun run analyze:export`. Use the existing scripts and package manager.
- Do not invoke the generic `next-dev-loop` workflow here: its browser automation/Playwright-oriented verification conflicts with the project's explicit no-Playwright/no-UI-test policy.
- Keep React Best Practices separate from framework-specific Next.js docs. Its pinned upstream commit `5a37a6329fbad3666c3207392a6a7c0110e92efb` is still the current upstream `main` commit as checked on 4 December 2026; its 70 rule files remain current. No repinning or vendoring is needed.
