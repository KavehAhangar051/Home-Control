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
import AndroidDownloadCard from "@/features/settings/components/ota-section/AndroidDownloadCard";

export const metadata = {
  title: "دانلود اپلیکیشن اندروید | Home Control",
  description: "دانلود مستقیم آخرین فایل نصب اپلیکیشن Home Control برای اندروید.",
};

const DOWNLOAD_FAQ_ITEMS: readonly FaqItem[] = [
  {
    value: "install-upgrade",
    question: "چرا پیش از نصب نسخه جدید باید نسخه قبلی را حذف کرد؟",
    answer:
      "اگر کلید امضای پایدار در CI تنظیم نشده باشد، فایل APK با کلید موقت ساخته می‌شود؛ در این حالت برای نصب نسخه جدید باید نسخه قبلی را حذف کنید و ممکن است داده‌های محلی پاک شوند.",
  },
  {
    value: "cpu-variants",
    question: "آیا باید نسخه مخصوص پردازنده را انتخاب کنم؟",
    answer:
      "خیر. انتشار فعلی یک APK عمومی دارد. بررسی واقعی فایل‌های قبلی نشان داد بسته‌های ARM64، ARMv7، x86_64 و عمومی بایت‌به‌بایت یکسان بودند؛ بنابراین انتخاب معماری هیچ بهبود عملکردی ایجاد نمی‌کرد. فایل AAB برای توزیع فروشگاهی است.",
  },
  {
    value: "android-versions",
    question: "برای Android 9 و Android 10 فایل جداگانه لازم است؟",
    answer:
      "خیر. سازگاری نسخه اندروید با حداقل API و قابلیت‌های زمان اجرا تعیین می‌شود، نه با نام فایل APK. یک فایل عمومی روی تمام نسخه‌های پشتیبانی‌شده نصب می‌شود.",
  },
  {
    value: "ota-vs-apk",
    question: "تفاوت به‌روزرسانی OTA با نصب مجدد APK چیست؟",
    answer:
      "بخش به‌روزرسانی در تنظیمات، سیستم‌عامل وب و میان‌افزار ESP32 را ارتقا می‌دهد؛ اما تغییرات پوسته اندروید و دسترسی‌های بومی با نصب فایل APK جدید اعمال می‌شوند.",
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
                آخرین نسخه اپلیکیشن کنترل خانه هوشمند را مستقیماً دریافت و روی گوشی نصب کنید.
              </p>
            </div>
          </header>

          <AndroidDownloadCard />

          <FaqPanel items={DOWNLOAD_FAQ_ITEMS} defaultValue="install-upgrade" />
        </div>

        <AndroidAppStageshow />
      </div>
    </main>
  );
}
