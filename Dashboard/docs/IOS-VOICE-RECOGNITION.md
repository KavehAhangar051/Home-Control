# پشتیبانی فرمان صوتی در iOS

## معماری

اپلیکیشن Native iOS از پلاگین محلی Capacitor با نام `IOSSpeechRecognition` استفاده می‌کند. پلاگین از Apple Speech Framework برای تبدیل گفتار به متن و از `AVAudioEngine` برای دریافت زنده صدای میکروفون استفاده می‌کند. منطق تطبیق فرمان‌ها و اجرای عملیات IoT در کد مشترک Dashboard باقی می‌ماند.

## زبان و دسترسی‌ها

- زبان پیش‌فرض فرمان‌ها `fa-IR` است.
- برنامه قبل از ضبط، مجوز Speech Recognition و میکروفون را با تعامل مستقیم کاربر درخواست می‌کند.
- تب پایداری و راه‌اندازی اولیه از متدهای `checkVoicePermissions` و `requestVoicePermissions` پلاگین Native استفاده می‌کنند؛ وضعیت میکروفون (`AVAudioApplication` در iOS 17+ و `AVAudioSession` در نسخه‌های قدیمی‌تر) و مجوز Speech Recognition جداگانه خوانده می‌شوند.
- اگر هرکدام از مجوزها قبلاً رد شده باشند، سیستم‌عامل پنجره جدیدی نمایش نمی‌دهد؛ دکمه تنظیمات برنامه با `UIApplication.openSettingsURLString` صفحه تنظیمات همان اپ را باز می‌کند.
- زبان‌های پشتیبانی‌شده از `SFSpeechRecognizer.supportedLocales()` خوانده می‌شوند. اگر هیچ locale فارسی روی دستگاه موجود نباشد، ضبط شروع نمی‌شود و پیام مشخص نمایش داده می‌شود.
- اگر recognizer از پردازش روی دستگاه پشتیبانی کند، درخواست روی دستگاه محدود می‌شود؛ در غیر این صورت ممکن است صوت برای تشخیص به سرویس Apple ارسال شود.
- مجوزهای لازم در Info.plist تولیدشده قرار می‌گیرند و نباید حذف شوند.

## آماده‌سازی روی macOS

پیش‌نیازها: macOS، Xcode، Bun 1.4.4 و ابزارهای خط فرمان Xcode.

```bash
bun ci
bun run r -- bun run ios:build:assets
bun run r -- bun run ios:prepare
bun run r -- bun run ios:build:simulator
```

اسکریپت `ios:prepare` نسخه هم‌تراز `@capacitor/ios` و Capacitor CLI را موقتاً نصب می‌کند، پروژه iOS را در صورت نیاز تولید می‌کند، پلاگین گفتار را ثبت می‌کند و `cap sync ios` را اجرا می‌کند. پوشه `ios/` خروجی تولیدی است و در Git نگهداری نمی‌شود.

## اجرای روی iPhone

پروژه `ios/App/App.xcodeproj` را در Xcode باز کنید، Team و Bundle Identifier معتبر را برای دستگاه انتخاب کنید و سپس روی iPhone نصب کنید. بار اول، iOS دو مجوز جداگانه برای میکروفون و تشخیص گفتار نمایش می‌دهد.

## محدودیت‌های اعتبارسنجی

CI برای کامپایل Native یک صفحه HTML موقت می‌سازد؛ ساخت واقعی Dashboard در خط لوله اصلی پروژه جداگانه بررسی می‌شود. CI فقط ساخت Simulator را بدون امضای توزیع بررسی می‌کند. این کار جایگزین تست میکروفون روی iPhone واقعی، بررسی پشتیبانی `fa-IR`، یا امضای App Store/Ad Hoc نیست. انتشار IPA نیازمند Apple Developer Team و پروفایل امضای معتبر است.
