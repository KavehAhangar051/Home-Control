# کنترل ابزار ریست توسعه در Build صنعتی

## هدف

دکمه «ریست داده‌های توسعه» در تب «پالایه و ماژول‌ها» فقط برای پاک‌سازی داده‌های آزمایشی است. این ابزار مخرب است و نباید در نسخه صنعتی یا Production در دسترس باشد.

## فعال‌سازی در محیط توسعه

فایل نمونه تنظیمات داشبورد در مسیر `Dashboard/.env.example` متغیر زیر را دارد:

```dotenv
NEXT_PUBLIC_ENABLE_DEV_RESET=true
```

برای فعال‌سازی محلی:

1. وارد پوشه `Dashboard` شوید.
2. فایل `.env.example` را به `.env.local` کپی کنید.
3. مقدار `NEXT_PUBLIC_ENABLE_DEV_RESET` را روی `true` قرار دهید.
4. سرور توسعه را مجدداً اجرا کنید.

فایل `.env.local` در Git نادیده گرفته می‌شود و نباید Commit شود.

## غیرفعال‌سازی برای Build صنعتی

پیش از ساخت نسخه صنعتی، مقدار متغیر را صریحاً روی `false` قرار دهید:

```dotenv
NEXT_PUBLIC_ENABLE_DEV_RESET=false
```

سپس Build را از نو اجرا کنید:

```bash
cd Dashboard
bun run clean
bun run build
```

اگر Build در CI/CD انجام می‌شود، همین متغیر را در Environment مربوط به مرحله Build تعریف کنید:

```text
NEXT_PUBLIC_ENABLE_DEV_RESET=false
```

**نکته مهم:** متغیرهای دارای پیشوند `NEXT_PUBLIC_` هنگام اجرای `next build` در کد JavaScript سمت مرورگر جای‌گذاری می‌شوند. تغییر مقدار متغیر پس از Build، خروجی ساخته‌شده را تغییر نمی‌دهد؛ برای اعمال مقدار جدید باید Build تازه تولید شود. بنابراین متغیر را در محیط Build تنظیم کنید، نه صرفاً در محیط زمان اجرا.

## محافظت دو مرحله‌ای

نمایش دکمه تنها زمانی مجاز است که هر دو شرط برقرار باشند:

- `NODE_ENV` برابر `development` باشد.
- `NEXT_PUBLIC_ENABLE_DEV_RESET` دقیقاً برابر `true` باشد.

اسکریپت Build داشبورد `NODE_ENV=production` را تنظیم می‌کند؛ بنابراین حتی اگر متغیر عمومی اشتباهاً `true` باقی مانده باشد، قابلیت ریست در Build صنعتی فعال نخواهد شد.

## چک‌لیست انتشار صنعتی

- [ ] مقدار `NEXT_PUBLIC_ENABLE_DEV_RESET=false` در محیط Build ثبت شده است.
- [ ] Build از نو و پس از تنظیم متغیر اجرا شده است.
- [ ] در نسخه منتشرشده، دکمه «ریست داده‌های توسعه» نمایش داده نمی‌شود.
- [ ] فایل `.env.local` یا هیچ Credential محلی وارد مخزن نشده است.

## مرجع

- [Next.js Environment Variables](https://nextjs.org/docs/app/guides/environment-variables) — متغیرهای `NEXT_PUBLIC_` در زمان Build در Bundle مرورگر جای‌گذاری می‌شوند.
