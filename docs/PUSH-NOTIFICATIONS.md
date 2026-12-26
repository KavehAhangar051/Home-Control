# راه‌اندازی اعلان‌های پس‌زمینه

سامانهٔ اعلان دو مسیر تحویل جداگانه دارد:

- **وب و PWA:** Web Push با کلیدهای VAPID و نمایش اعلان توسط Service Worker.
- **اپلیکیشن بومی Android:** Firebase Cloud Messaging (FCM HTTP v1).

ثبت دستگاه فقط بعد از انتخاب صریح «فعال‌سازی» انجام می‌شود. هر اشتراک به حساب کاربری Cloudflare متصل است و در زمان خروج کاربر از حساب، اشتراک همان دستگاه لغو می‌شود.

## 1. تنظیم Web Push در Cloudflare

یک جفت کلید VAPID بساز:

```bash
npx --yes web-push generate-vapid-keys
```

سه مقدار زیر را به‌عنوان Secret روی Worker با نام `home-control-db` ثبت کن:

```bash
wrangler secret put VAPID_PUBLIC_KEY
wrangler secret put VAPID_PRIVATE_KEY
wrangler secret put VAPID_SUBJECT
```

برای `VAPID_SUBJECT` از نشانی تماس مثل `mailto:admin@example.com` استفاده کن. کلید خصوصی هرگز به Dashboard ارسال نمی‌شود.

PWA برای ثبت Web Push باید روی HTTPS اجرا شود. کاربر هم باید با حساب آنلاین متصل به Worker وارد شده باشد.

## 2. تنظیم Firebase برای Android

1. در Firebase یک پروژه بساز یا پروژهٔ موجود را انتخاب کن و اپ Android با package name دقیق `com.homecontrol.dashboard` اضافه کن.
2. Firebase Cloud Messaging را فعال کن.
3. یک Service Account با مجوز ارسال FCM HTTP v1 ایجاد کن.
4. فایل `google-services.json` مخصوص همین اپ را دانلود کن و هنگام ساخت Native در مسیر `android/app/google-services.json` قرار بده.
5. افزونهٔ Capacitor خودش Firebase SDK و Manifest لازم را فراهم می‌کند؛ نیازی به افزودن دستی Firebase SDK یا تغییر Manifest نیست. مجوز Android 13 نیز هنگام فعال‌سازی در اپ درخواست می‌شود.
6. این فایل را هرگز در Git یا خروجی عمومی Dashboard قرار نده. برای Buildهای پاک GitHub Actions باید آن را از طریق Secret امن به‌صورت فایل تزریق کرد.

مقادیر زیر را به‌صورت Secret روی Worker ثبت کن:

```bash
wrangler secret put FCM_PROJECT_ID
wrangler secret put FCM_CLIENT_EMAIL
wrangler secret put FCM_PRIVATE_KEY
```

اگر کلید خصوصی را با `\\n` وارد کردی، Worker آن را به newline واقعی تبدیل می‌کند.

**محدودیت فعلی:** مسیر Native FCM در این مرحله برای Android پیاده‌سازی شده است. اپ Native iOS به پیکربندی APNs/Firebase جداگانه نیاز دارد و هنوز به این سرویس متصل نشده است؛ Web Push در مرورگرهای پشتیبانی‌شده مستقل از آن است.

## 3. مسیر اجرای اعلان

- قوانین دیجیتال: Firmware فقط تغییر وضعیت و نتیجهٔ شرط محلی را به Worker گزارش می‌کند؛ Worker شرط‌های سمت سرور را ارزیابی و Notification را ارسال می‌کند.
- قوانین آنالوگ: رویداد ورود یا خروج از بازه با همان مسیر به Worker می‌رسد.
- ماکروها و اتوماسیون‌های زمان‌بندی‌شده: عملیات Notification در Worker اجرا می‌شود و به خروجی GPIO تبدیل نمی‌شود.
- اگر Dashboard باز باشد، پیام به Toast داخل اپ می‌رسد؛ اگر هیچ صفحهٔ قابل‌مشاهده‌ای باز نباشد، Web Push یا FCM اعلان سیستم‌عامل را نشان می‌دهد.

اتصال مستقیم MQTT بدون Cloudflare Worker قادر به تحویل اعلان از راه دور نیست؛ عملیات Notify در این حالت نباید به‌عنوان عملیات سخت‌افزاری تفسیر شود.

## 4. آزمون عملی

**وب/PWA:** روی HTTPS وارد حساب آنلاین شو، اعلان پس‌زمینه را در تنظیمات فعال کن، سپس یک شرط دیجیتال یا آنالوگ را فعال کن؛ تست را یک بار با صفحهٔ باز و یک بار بعد از بستن PWA انجام بده.

**Android:** APK را با فایل Firebase مخصوص همان package name بساز، وارد حساب آنلاین شو، مجوز اعلان Android را بده و اعلان را در حالت پیش‌زمینه، پس‌زمینه و پس از بستن اپ آزمایش کن.

Worker اشتراک‌های منقضی‌شدهٔ Web Push و توکن‌های غیرمعتبر FCM را پس از پاسخ قطعی سرویس‌دهنده حذف می‌کند.
