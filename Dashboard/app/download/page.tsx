import type { Metadata } from "next";
import { Smartphone } from "lucide-react";
// Sources: https://microinteractions.dev/plucked-underline/ , https://microinteractions.dev/chevron-morph/ , https://microinteractions.dev/faq-panel/
import {
  CHEVRON_MORPH_HOST_CLASSES,
  ChevronMorphIcon,
  type FaqItem,
  FaqPanel,
  PluckedNextLink,
} from "@/components/microinteractions";
import AndroidAppStageshow from "@/components/stageshow/AndroidAppStageshow";
import AndroidDownloadCard from "@/features/settings/public/AndroidDownloadCard";

const DOWNLOAD_TITLE = "دانلود اپلیکیشن اندروید | Home Control";
const DOWNLOAD_DESCRIPTION = "دانلود و بررسی آخرین فایل نصب رسمی Home Control برای اندروید.";
const SHARE_IMAGE = "/icons/pwa-512x512.png";

export const metadata: Metadata = {
  title: DOWNLOAD_TITLE,
  description: DOWNLOAD_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "fa_IR",
    url: "/download/",
    title: DOWNLOAD_TITLE,
    description: DOWNLOAD_DESCRIPTION,
    siteName: "Home Control Dashboard",
    images: [
      {
        url: SHARE_IMAGE,
        width: 512,
        height: 512,
        alt: "دانلود اپلیکیشن Home Control",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: DOWNLOAD_TITLE,
    description: DOWNLOAD_DESCRIPTION,
    images: [SHARE_IMAGE],
  },
};

const DOWNLOAD_FAQ_ITEMS: readonly FaqItem[] = [
  {
    value: "install-upgrade",
    question: "آیا برای نصب نسخه جدید باید نسخه قبلی را حذف کنم؟",
    answer:
      "خیر. نسخه‌های رسمی با کلید امضای پایدار پروژه منتشر می‌شوند و Android باید آن‌ها را روی نسخه رسمی قبلی نصب کند. اگر خطای ناسازگاری امضا دیدید، فایل و نسخه نصب‌شده امضای یکسان ندارند؛ پیش از حذف برنامه از داده‌های لازم پشتیبان بگیرید.",
  },
  {
    value: "cpu-variants",
    question: "چرا نسخه مخصوص پردازنده (ABI) پیشنهاد می‌شود و کدام را انتخاب کنم؟",
    answer:
      "به‌خاطر کتابخانه‌های بومی تشخیص گفتار آفلاین (Vosk)، بسته عمومی (Universal) شامل کتابخانه‌های هر چهار معماری است و حجم بالاتری دارد. صفحه دانلود به‌صورت خودکار معماری پردازنده گوشی شما (مانند ARM64 برای اکثر گوشی‌های مدرن یا ARMv7 برای دستگاه‌های ۳۲ بیتی) را تشخیص می‌دهد تا فقط فایل کم‌حجم مخصوص همان گوشی دریافت شود. در صورت ابهام، نسخه عمومی روی تمام دستگاه‌ها نصب می‌شود. فایل AAB مخصوص Google Play است و مستقیماً نصب نمی‌شود.",
  },
  {
    value: "android-versions",
    question: "برای Android 9 و Android 10 فایل جداگانه لازم است؟",
    answer:
      "خیر. همان APK عمومی روی نسخه‌های پشتیبانی‌شده اجرا می‌شود. حداقل نسخه موردنیاز Android 7 یا API 24 است.",
  },
  {
    value: "verify-package",
    question: "چطور از رسمی‌بودن فایل مطمئن شوم؟",
    answer:
      "فایل را فقط از GitHub Releases همین مخزن دریافت کنید، SHA-256 آن را با SHA256SUMS همان انتشار تطبیق دهید و در صورت نیاز گواهی منشأ ساخت GitHub را بررسی کنید.",
  },
  {
    value: "ota-vs-apk",
    question: "تفاوت به‌روزرسانی OTA با نصب APK چیست؟",
    answer:
      "OTA فقط HTML، CSS، JavaScript و فایل‌های وب را جایگزین می‌کند. تغییرات کد بومی Android، مجوزها، افزونه‌های Capacitor و تنظیمات Gradle به APK جدید نیاز دارند.",
  },
];

export default function DownloadPage() {
  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-6 px-4 py-6 sm:px-6 sm:py-10"
    >
      <PluckedNextLink
        href="/"
        className={`${CHEVRON_MORPH_HOST_CLASSES} w-fit text-text-secondary hover:text-text-primary`}
      >
        <ChevronMorphIcon direction="previous" className="size-4" />
        <span>بازگشت به داشبورد</span>
      </PluckedNextLink>

      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-12">
        <div className="flex flex-col gap-6">
          <header className="space-y-3">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-accent3/25 bg-accent3/10 text-accent3">
              <Smartphone className="size-6" aria-hidden="true" />
            </span>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
                دانلود اپلیکیشن اندروید
              </h1>
              <p className="text-sm leading-7 text-text-secondary">
                آخرین APK رسمی را دریافت کنید و پیش از نصب، منبع و SHA-256 فایل را بررسی کنید.
              </p>
            </div>
          </header>

          <AndroidDownloadCard alwaysVisible />

          <FaqPanel items={DOWNLOAD_FAQ_ITEMS} defaultValue="install-upgrade" />
        </div>

        <AndroidAppStageshow />
      </div>
    </main>
  );
}
