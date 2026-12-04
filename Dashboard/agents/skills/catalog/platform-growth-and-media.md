## ی) خاص-پلتفرم و امنیت

## فهرست این سند

- پلتفرم و امنیت
- Three.js و سه‌بعدی
- اپلیکیشن موبایل

---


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

## ک) مهارت‌های رشد و SEO

مهارت‌های SEO و بازاریابی فهرست‌شده در نسخه‌های قدیمی این کاتالوگ در مخزن فعلی پوشه یا `SKILL.md` محلی ندارند؛ بنابراین به‌عنوان Skill نصب‌شده انتخاب یا اجرا نشوند. در صورت درخواست مشخص، از مستندات رسمی و منابع بیرونی استفاده کن.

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

## ن) تولید ویدیو

Skillهای Remotion که در نسخه‌های قدیمی این کاتالوگ نام برده شده‌اند در مخزن فعلی موجود نیستند. برای کار ویدیویی فقط ابزار یا Skill واقعاً در دسترس را انتخاب کن؛ این فهرست مرجع نصب Remotion نیست.


### capacitor-platform

**چیست:** راهنمای محلی یکپارچه‌سازی و نگهداشت Capacitor Android متناسب با نسخه واقعی پروژه؛ مستندات API و migration از شاخه نسخه 8 مستقیماً از مستندات رسمی Capacitor خوانده می‌شوند.

**کی استفاده:** هنگام تغییر چرخه عمر اپ، پلاگین‌های Native، مجوزهای Android، آماده‌سازی پلتفرم، تنظیمات Capacitor، OTA یا سازگاری نسخه‌های Capacitor/Capgo. ابتدا `agents/skills/capacitor-platform/SKILL.md` و بخش Capacitor در `ARCHITECTURE.md` را بخوان. پروژه فعلی Capacitor 8 است؛ راهنمای Capacitor 9 را برای تغییر نسخه اجرا نکن و ارتقا را بدون بررسی سازگاری Capgo Updater آغاز نکن.
