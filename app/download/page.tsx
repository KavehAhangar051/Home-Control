import Link from "next/link";
import { ArrowRight, CheckCircle2, Smartphone } from "lucide-react";
import AndroidDownloadCard from "@/features/settings/components/ota-section/AndroidDownloadCard";

export const metadata = {
  title: "دانلود اپلیکیشن اندروید | Home Control",
  description: "دریافت مستقیم آخرین نسخه اپلیکیشن اندروید خانه هوشمند.",
};

export default function DownloadPage() {
  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-6 sm:justify-center sm:px-6 sm:py-10"
    >
      <Link
        href="/"
        className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        <ArrowRight className="size-4" aria-hidden="true" />
        بازگشت به داشبورد
      </Link>

      <header className="space-y-3">
        <span className="flex size-14 items-center justify-center rounded-2xl border border-accent3/25 bg-accent3/10 text-accent3">
          <Smartphone className="size-7" aria-hidden="true" />
        </span>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            دریافت اپلیکیشن اندروید
          </h1>
          <p className="text-sm leading-7 text-text-secondary">
            آخرین نسخه رسمی داشبورد کنترل خانه هوشمند را دریافت و روی دستگاه اندرویدی خود نصب کنید.
          </p>
        </div>
      </header>

      <AndroidDownloadCard />

      <section className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4">
        <h2 className="text-sm font-bold text-text-primary">مراحل نصب</h2>
        <ol className="space-y-3 text-xs leading-6 text-text-secondary">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-1 size-4 shrink-0 text-accent3" aria-hidden="true" />
            فایل APK را دانلود و در دستگاه اندرویدی باز کنید.
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-1 size-4 shrink-0 text-accent3" aria-hidden="true" />
            اگر اندروید درخواست کرد، اجازه نصب برنامه از این منبع را فعال کنید.
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-1 size-4 shrink-0 text-accent3" aria-hidden="true" />
            گزینه نصب را بزنید؛ برای نسخه‌های بعدی نیز می‌توانید APK جدید را روی نسخه قبلی نصب کنید.
          </li>
        </ol>
      </section>

      <p className="text-center text-[11px] leading-6 text-text-muted">
        دریافت APK و ZIP از آخرین انتشار رسمی مخزن GitHub انجام می‌شود.
      </p>
    </main>
  );
}
