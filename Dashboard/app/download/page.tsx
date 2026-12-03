import { ArrowRight, Smartphone } from "lucide-react";
import Link from "next/link";
import AndroidAppStageshow from "@/components/stageshow/AndroidAppStageshow";
import AndroidDownloadCard from "@/features/settings/components/ota-section/AndroidDownloadCard";

export const metadata = {
  title: "دانلود اپلیکیشن اندروید | Home Control",
  description: "دانلود مستقیم آخرین فایل نصب اپلیکیشن Home Control برای اندروید.",
};

export default function DownloadPage() {
  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-6 px-4 py-6 sm:px-6 sm:py-10"
    >
      <Link
        href="/"
        className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        <ArrowRight className="size-4" aria-hidden="true" />
        بازگشت به داشبورد
      </Link>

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

          <p className="text-xs leading-6 text-text-secondary">
            فایل APK از آخرین انتشار رسمی دریافت می‌شود. نصب نسخه جدید نیازمند حذف نسخه قبلی است.
          </p>
        </div>

        <AndroidAppStageshow />
      </div>
    </main>
  );
}
