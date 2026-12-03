## ی) خاص-پلتفرم و امنیت

## فهرست این سند

- پلتفرم و امنیت
- رشد محصول و بازاریابی
- Three.js و سه‌بعدی
- اپلیکیشن موبایل
- تولید ویدیو

---


### sentry
**چیست:** الگوهای پایش خطا و Tracing عملکرد Sentry برای اپلیکیشن‌های Next.js.

**کی استفاده:** هنگام یکپارچه‌سازی یا رفع issues در Sentry داخل پروژه Next.js.

### embedded-systems
**چیست:** توسعه فریمور برای میکروکنترلرها (STM32, ESP32, FreeRTOS, bare-metal)، RTOS و بهینه‌سازی مصرف انرژی — peripheral، interrupt handler، DMA و timing.

**کی استفاده:** هر کار embedded یا real-time.

### security-audit
**چیست:** راهنمای امنیتی Cloudflare؛ متدولوژی و ۱۴ سند مرحله‌ای مستقیماً از مخزن بالادستی و commit ثابت خوانده می‌شوند. Schema، validatorها و تست‌های validator محلی حفظ شده‌اند، چون نسخه پروژه با بالادست تفاوت دارد.

**کی استفاده:** سؤال امنیتی، بازبینی متمرکز، تحقیق آسیب‌پذیری، pen test یا audit کامل. ابتدا `SKILL.md` محلی و سپس `SKILL.md` بالادستی؛ فقط اسناد فاز/کلاس حمله مرتبط را از GitHub بخوان. هیچ نصب یا clone انجام نده.

### performance-optimization
**چیست:** بهینه‌سازی عملکرد اپلیکیشن در فرانت‌اند، بک‌اند، کوئری‌ها و دیتابیس — Core Web Vitals، N+1 و bottleneck.

**کی استفاده:** وقتی الزام عملکرد دارید یا Profiling گلوگاه نشان می‌دهد.

### project-audit
**چیست:** ممیزی سلامت پروژه و کیفیت مستندات.

**کی استفاده:** ارزیابی کلی وضعیت یک پروژه (کد + مستندات).

### agent-architecture-audit
**چیست:** ممیزی ۱۲ لایه‌ای معماری ایجنت، حلقه‌های پنهان (repair/retry/sync)، آلودگی حافظه و persistence، انضباط اجرای ابزارها/فرامین و فساد لایه رندرینگ یا ترنسپورت همراه با گزارش ساختاریافته `ecc.agent-architecture-audit.report.v1` و فیکس‌های code-first.

**کی استفاده:** هنگام بررسی رگرسیون در لایه‌های wrapper، تداخل حافظه/کش، فراخوانی‌های پنهان یا قبل از انتشار سیستم‌های مبتنی بر ایجنت و فرامین هوشمند.

### ai-first-engineering
**چیست:** مدل عملیاتی مهندسی برای تیم‌ها و کدبیس‌های AI-First — تعریف مرزهای صریح، قراردادهای پایدار و تایپ‌شده (حذف `any` در مرزهای دامنه/سرویس/هوک/کامپوننت)، تست‌های قطعی (deterministic) و گیت‌های بازبینی مبتنی بر رفتار، امنیت و یکپارچگی معماری.

**کی استفاده:** هنگام استانداردسازی کدبیس برای توسعه با ایجنت‌های کدنویسی، ارتقای تست‌های رگرسیون و قراردادهای مرزی، و تنظیم گیت‌های کیفیت و CI.

---

## ک) رشد محصول و بازاریابی (پوشه seo)

این خانواده Skillهای رشد/بازاریابی SaaS است؛ هر کدام یک حوزهٔ مشخص دارد و غالباً به skillهای دیگر ارجاع می‌دهد (مثلاً «برای پیاده‌سازی tracking ببین analytics»). خلاصه‌ی هر کدام:

### محصول-محور
- **product-marketing** — زمینه‌ی بازاریابی محصول (پوزیشن، ICP، مخاطب) را در `.agents/product-marketing.md` ثبت می‌کند تا مهارت‌های دیگر ارجاع دهند. **اولین قدم هر پروژه مارکتینگ جدید.**
- **marketing-plan** — پلان جامع ۱۳-بخشی مبتنی بر AARRR، سفارشی برای بودجه/تیم/مرحله و قفل با milestones تامین مالی؛ خروجی Notion-paste-ready. برای fCMO/professional plan.
- **marketing-ideas** — برای وقتی متوقف مانده‌اید ایده‌های بازاریابی/رشد برای SaaS ارائه می‌دهد (نقطه شروع وقتی نمی‌دانید بعدی چه باشد).
- **launch** — برنامه‌ریزی لانچ محصول/feature/نسخه (Product Hunt، GTM، waitlist، checklist).
- **pricing** — تصمیمات قیمت‌گذاری و بسته‌بندی (tiers، freemium، free trial، value metric، Van Westendorp).
- **paywalls** — به‌به‌بود لحظه‌های درون‌برنامه‌ایِ درخواست ارتقا (paywall، upgrade screen، trial expiry). متمایز از pricing که درباره قیمت‌گذاری عمومی است.
- **signup** — بهینه‌سازی ثبت‌نام/ساخت حساب (کاهش dropoff، trial activation).
- **onboarding** — بهینه‌سازی تجربه پس از ثبت‌نام: activation، first-run، aha moment، empty states.
- **churn-prevention** — کاهش churn: cancel flow، save offer، dunning (بازیابی پرداخت ناموفق)، win-back، exit survey.
- **referrals** — برنامه ارجاع/افیلیت/دهان‌به‌دهان.
- **community-marketing** — ساخت و رشد جامعه (Discord/Slack/forum) و community-led growth.
- **customer-research** — پژوهش مشتری (مصاحبه، VOX، JTBD، persona، mining از G2/Reddit).
- **prospecting** — یافتن/کیفی‌سازی لیست ICP برای outbound.
- **revops** — سیستم‌های اتصال مارکتینگ به فروش: lead scoring، MQL/SQL، pipeline، CRM automation.
- **sales-enablement** — کولترال فروش: pitch deck، one-pager، objection handling، demo script، playbook.
- **product-marketing** — (بالا)

### کانال‌های ارتباطی
- **emails** — سکوئنس ایمیل خودکار/دِرایپ/لایف‌سایکل (welcome، nurture، re-engagement، trigger-based).
- **cold-email** — ایمیل سرد B2B و follow-up برای بازاریابی مستقیم به لید (SDR).
- **sms** — کپین SMS/MMS برای welcome، abandoned cart، post-purchase، win-back و کمپین‌های transactional.
- **social** — ساخت/اسکچول محتوای اجتماعی، repurposing، short-form video و social listening.
- **public-relations** — رسانه=Earned media: press pitch، newsjacking، HARO، media kit، op-ed.
- **popups** — پاپ‌آپ/مودال/overlay برای conversion (exit intent، جمع‌آوری ایمیل، announcement banner).
- **co-marketing** — شراکت‌های Go-to-market: partner، joint campaign، integration marketing.

### تبلیغات
- **ads** — استراتژی کمپین پولی: Google Meta LinkedIn X؛ اتوماسیون میان‌بر PPC، ROAS، audience targeting، bidding.
- **ad-creative** — تولید/تکرار کریتیو تبلیغی (headline، primary text، RSA) — مکمل ads که استراتژی‌ست.
- **ab-testing** — طراحی/اجرای آزمون A/B و برنامه آزمایش رشد (آزمون‌سازی سیستماتیک).

### سئو و وب‌سایت
- **seo-audit** — ممیزی فنی/روشنِ سئو: «چرا رتبه ندارم»، Core Web Vitals، crawl error و indexing.
- **ai-seo** — بهینه‌سازی برای موتورهای جستجوی AI و LLM citation: AEO/GEO/LLMO، OKF، llms.txt، AI Overviews.
- **schema** — نشانه‌گذاری ساختاریافته/JSON-LD برای rich results در گوگل.
- **site-architecture** — نقشه سلسله‌مراتب صفحات، ناوبری، URL structure و internal linking. (نه XML sitemap.)
- **programmatic-seo** — تولید صفحات مبتنی بر template و داده در مقیاس ([keyword]+[city]، directory، comparison).
- **directory-submissions** — ثبت در دایرکتوری‌های استارتاپ/SaaS/AI برای backlink و domain rating.
- **content-strategy** — تصمیم درباره «چه محتوایی» بسازیم (topic cluster، editorial calendar).
- **copywriting** — نوشتن/بازنویسی کپی وب‌سایت برای صفحات (home، pricing، feature، hero، CTA).
- **copy-editing** — ویرایش/بازبینی کپی موجود یا refresh محتوای قدیمی.
- **competitor-profiling** — پروفایل ساختاریافته از رقبا برای یک فهرست URL.
- **competitors** — صفحات مقایسه/جایگزین برای SEO و فروش ([Product] vs [Product]، alternative).
- **free-tools** — ساخت ابزار رایگان برای جذب لید/لینک («engineering as marketing»).
- **lead-magnets** — ایجاد/توزیع محتوای gated برای ایمیل (ebook, checklist, template).
- **image** — تولید/ادیت/بهینه‌سازی تصاویر مارکتینگ (Flux, Midjourney, DALL-E و…).
- **video** — تولید/ادیت ویدیو با ابزارهای AI (Remotion, HeyGen, Veo, Sora و…) یا فریمورک‌های برنامه‌محور.
- **marketing-psychology** — کاربرد اصول روانشناسی و behavioral science در مارکتینگ.
- **analytics** — راه‌اندازی/بهبود/ممیزی ردیابی (GA4، GTM، events، UTM، attribution).

### تبدیل
- **cro** — بهینه‌سازی نرخ تبدیل صفحه/فرم (home، landing، pricing، lead form). وقتی «این صفحه کانورت نمی‌کند».

---

## ل) سه‌بعدی (THREE.js)

### مجموعه ابزارهای سه‌بعدی و موشن

پنج زیرمهارت تخصصی از `Moh4696/open-3d-skills@abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`:

- `alpha-cutout` — حذف پس‌زمینه ویدیو و ساخت خروجی شفاف.
- `cursor-rig` — دنبال‌کردن مکان‌نما با کاراکتر/تصویرسازی.
- `exploded-view` — نمایش تعاملی قطعات و نمای انفجاری محصول.
- `motion-assets` — برنامه‌ریزی و آماده‌سازی دارایی‌های تصویری/ویدیویی.
- `scroll-film` — ویدیوی قابل اسکراب با اسکرول.

ابتدا `SKILL.md` محلی هر زیرمهارت را بخوان؛ سپس دستورالعمل canonical را مستقیماً از GitHub باز کن. اسکریپت‌ها و دارایی‌های اجرایی در مسیر محلی باقی مانده‌اند و نیازی به نصب یا clone مجموعه نیست.

ده مهارت کوچک برای توسعه Three.js؛ هر کدام یک موضوع:

ده راهنمای تخصصی Three.js در `CloudAI-X/threejs-skills@0e181866f095b5f06d005133876e926515390d95` به‌صورت مستقیم از GitHub خوانده می‌شوند؛ فایل‌های محلی فقط trigger و گاردریل‌های Home-Control را نگه می‌دارند. هیچ نصب یا clone لازم نیست. راهنمای بالادستی نسخه جدیدتری از Three.js را هدف می‌گیرد؛ نسخه نصب‌شده و معماری فعلی پروژه مقدم‌اند.

- **threejs-fundamentals** — راه‌اندازی صحنه، دوربین، renderer، سلسله‌مراتب Object3D و سیستم‌های مختصات.
- **threejs-geometry** — ساخت هندسه (built-in shapes، BufferGeometry، custom، instancing).
- **threejs-materials** — PBR و مواد، textures، shader materials، بهینه‌سازی.
- **threejs-lighting** — انواع نور، سایه، محیط IBL و بهینه‌سازی روشنایی.
- **threejs-shaders** — نوشتن shader سفارشی (GLSL، ShaderMaterial، uniforms).
- **threejs-textures** — textures، UV mapping، environment maps و تنظیمات.
- **threejs-loaders** — بارگذاری GLTF، texture، مدل و محیط HDR.
- **threejs-animation** — keyframe، skeletal، morph targets و animation mixing.
- **threejs-interaction** — raycasting، controls، ورودی موس/لمس و انتخاب شیء.
- **threejs-postprocessing** — EffectComposer، bloom، DOF و screen effects.

---

## م) اپ موبایل (Appllama)

- **appllama-app-design-skill** — ساخت اسکرین‌های موبایل native-feeling (Expo/React Native) با رعایت Apple HIG، semantic colors، Reanimated و ضد-اسلپ؛ workflow مطالعه اپ‌های واقعی اول. Trigger: «build a screen»، «make this better»، «design onboarding».
- **appllama-usage** — استفاده درست از MCP اپلاما (mcp.appllama.io) برای تحقیق اپ‌های پردرآمد، صفحات، flows و عناصر UI، سپس ساخت از روی آن. وقتی MCP وصل است و task موبایل است.

---

## ن) ویدیو (Remotion)

دوازده مهارت کوچک برای ساخت ویدیو با Remotion (فریمورک ویدیوی مبتنی بر React)؛ هر کدام یک مرحله از چرخه:

- **remotion-create** — ساخت یک ویدیوی جدید با Remotion (راه‌اندازی پروژه).
- **remotion-markup** — بهترین شیوه های محتوا/انیمیشن/افکت در markup.
- **remotion-best-practices** — روترِ اصلی تمام مهارت‌های Remotion (نقطه ورود).
- **remotion-render** — خروجی/رندر گرفتن نهایی ویدیو.
- **remotion-studio** — پیش‌نمایش ویدیو در استودیو.
- **remotion-captions** — رونویسی، نمایش و جابه‌جایی زیرنویس/کپشن.
- **remotion-interactivity** — ساختار markup برای تعامل (کلیک/ورودی).
- **remotion-multimedia** — کار با مدیا (Mediabunny) — عکس/صدا/ویدیو.
- **remotion-maps** — انیمیشن نقشه (Maps) در Remotion.
- **remotion-docs** — جستجو در مستندات Remotion.
- **remotion-upgrade** — ارتقای نسخه Remotion و پکیج‌های مرتبط.
- **remotion-saas** — ساخت اپلیکیشن کامل با Remotion (SAAS ویدئو).

**کی استفاده:** هر کاری درباره تولید ویدیو با Remotion — ساخت، تدوین، رندر، زیرنویس یا ارتقا.

---
