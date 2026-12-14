import type { Metadata } from "next";
// Sources: https://microinteractions.dev/plucked-underline/ , https://microinteractions.dev/chevron-morph/ , https://microinteractions.dev/faq-panel/
import {
  CHEVRON_MORPH_HOST_CLASSES,
  ChevronMorphIcon,
  type FaqItem,
  FaqPanel,
  PluckedNextLink,
} from "@/components/microinteractions";
import AndroidAppStageshow from "@/components/stageshow/AndroidAppStageshow";
import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { LtrTerm } from "@/components/ui/ltr-term";
import AndroidDownloadCard from "@/features/settings/public/AndroidDownloadCard";

const DOWNLOAD_TITLE = "دانلود اپلیکیشن اندروید | Home Control";
const DOWNLOAD_DESCRIPTION = "دانلود و بررسی آخرین فایل نصب رسمی Home Control برای اندروید.";
const BASE_PATH = process.env.GITHUB_PAGES === "true" ? "/Home-Control-Dashboard" : "";
const SHARE_IMAGE = `${BASE_PATH}/icons/pwa-512x512.png`;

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
    answer: (
      <>
        خیر. نسخه‌های رسمی با کلید امضای پایدار پروژه منتشر می‌شوند و <LtrTerm>Android</LtrTerm> باید
        آن‌ها را روی نسخه رسمی قبلی نصب کند. اگر خطای ناسازگاری امضا دیدید، فایل و نسخه نصب‌شده امضای
        یکسان ندارند؛ پیش از حذف برنامه از داده‌های لازم پشتیبان بگیرید.
      </>
    ),
  },
  {
    value: "cpu-variants",
    question: (
      <>
        چرا نسخه مخصوص پردازنده (<LtrTerm>ABI</LtrTerm>) پیشنهاد می‌شود و کدام را انتخاب کنم؟
      </>
    ),
    answer: (
      <>
        به‌خاطر کتابخانه‌های بومی تشخیص گفتار آفلاین (<LtrTerm>Vosk</LtrTerm>)، بسته عمومی (
        <LtrTerm>Universal</LtrTerm>) شامل کتابخانه‌های هر چهار معماری است و حجم بالاتری دارد. صفحه
        دانلود به‌صورت خودکار معماری پردازنده گوشی شما (مانند <LtrTerm>ARM64</LtrTerm> برای اکثر
        گوشی‌های مدرن یا <LtrTerm>ARMv7</LtrTerm> برای دستگاه‌های ۳۲ بیتی) را تشخیص می‌دهد تا فقط فایل
        کم‌حجم مخصوص همان گوشی دریافت شود. در صورت ابهام، نسخه عمومی روی تمام دستگاه‌ها نصب می‌شود.
        فایل <LtrTerm>AAB</LtrTerm> مخصوص <LtrTerm>Google Play</LtrTerm> است و مستقیماً نصب نمی‌شود.
      </>
    ),
  },
  {
    value: "android-versions",
    question: (
      <>
        برای <LtrTerm>Android 9</LtrTerm> و <LtrTerm>Android 10</LtrTerm> فایل جداگانه لازم است؟
      </>
    ),
    answer: (
      <>
        خیر. همان <LtrTerm>APK</LtrTerm> عمومی روی نسخه‌های پشتیبانی‌شده اجرا می‌شود. حداقل نسخه
        موردنیاز <LtrTerm>Android 7</LtrTerm> یا <LtrTerm>API 24</LtrTerm> است.
      </>
    ),
  },
  {
    value: "verify-package",
    question: "چطور از رسمی‌بودن فایل مطمئن شوم؟",
    answer: (
      <>
        فایل را فقط از <LtrTerm>GitHub Releases</LtrTerm> همین مخزن دریافت کنید،{" "}
        <LtrTerm>SHA-256</LtrTerm> آن را با <LtrTerm>SHA256SUMS</LtrTerm> همان انتشار تطبیق دهید و
        در صورت نیاز گواهی منشأ ساخت <LtrTerm>GitHub</LtrTerm> را بررسی کنید.
      </>
    ),
  },
  {
    value: "ota-vs-apk",
    question: (
      <>
        تفاوت به‌روزرسانی <LtrTerm>OTA</LtrTerm> با نصب <LtrTerm>APK</LtrTerm> چیست؟
      </>
    ),
    answer: (
      <>
        <LtrTerm>OTA</LtrTerm> فقط <LtrTerm>HTML</LtrTerm>، <LtrTerm>CSS</LtrTerm>،{" "}
        <LtrTerm>JavaScript</LtrTerm> و فایل‌های وب را جایگزین می‌کند. تغییرات کد بومی{" "}
        <LtrTerm>Android</LtrTerm>، مجوزها، افزونه‌های <LtrTerm>Capacitor</LtrTerm> و تنظیمات{" "}
        <LtrTerm>Gradle</LtrTerm> به <LtrTerm>APK</LtrTerm> جدید نیاز دارند.
      </>
    ),
  },
];

export default function DownloadPage() {
  return (
    <main
      dir="rtl"
      className="@container/download mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-fluid-md px-[max(var(--page-inset),env(safe-area-inset-left,0px),env(safe-area-inset-right,0px))] pt-[max(var(--surface-padding-lg),env(safe-area-inset-top,0px))] pb-[max(var(--surface-padding-lg),env(safe-area-inset-bottom,0px))]"
    >
      <PluckedNextLink
        href="/"
        className={`${CHEVRON_MORPH_HOST_CLASSES} min-h-11 w-full justify-center text-text-primary/85 hover:text-text-primary sm:w-fit`}
      >
        <ChevronMorphIcon direction="previous" className="size-4" />
        <span>بازگشت به داشبورد</span>
      </PluckedNextLink>

      <div className="grid min-w-0 grid-cols-1 items-center gap-fluid-lg @3xl/download:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] @3xl/download:gap-x-fluid-xl @3xl/download:gap-y-fluid-md">
        <header className="min-w-0 space-y-3 @3xl/download:col-start-1 @3xl/download:row-start-1">
          <span className="flex size-12 items-center justify-center rounded-2xl border border-accent3/25 bg-accent3/10 text-accent3">
            <Smartphone animateOnHover={false} className="size-6" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h1 className="heading-page">دانلود اپلیکیشن اندروید</h1>
            <p className="text-sm leading-7 text-text-primary/85">
              آخرین <LtrTerm>APK</LtrTerm> رسمی را دریافت کنید و پیش از نصب، منبع و{" "}
              <LtrTerm>SHA-256</LtrTerm> فایل را بررسی کنید.
            </p>
          </div>
        </header>

        <div className="min-w-0 @3xl/download:col-start-1 @3xl/download:row-start-2">
          <AndroidDownloadCard surface="download" />
        </div>

        <div className="min-w-0 @3xl/download:row-span-3 @3xl/download:col-start-2 @3xl/download:row-start-1">
          <AndroidAppStageshow />
        </div>

        <section
          aria-labelledby="download-faq-heading"
          className="min-w-0 space-y-3 @3xl/download:col-start-1 @3xl/download:row-start-3"
        >
          <h2 id="download-faq-heading" className="heading-panel">
            سوالات متداول
          </h2>
          <FaqPanel items={DOWNLOAD_FAQ_ITEMS} defaultValue="install-upgrade" />
        </section>
      </div>
    </main>
  );
}
