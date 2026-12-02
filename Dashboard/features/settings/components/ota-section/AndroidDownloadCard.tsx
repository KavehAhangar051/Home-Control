import Link from "next/link";
import { ArrowLeft, Smartphone } from "lucide-react";

export default function AndroidDownloadCard() {
  return (
    <section
      aria-labelledby="android-access-title"
      className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4"
      dir="rtl"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Smartphone className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 id="android-access-title" className="text-sm font-bold text-text-primary">
            دسترسی به داشبورد در اندروید
          </h2>
          <p className="text-xs leading-6 text-text-secondary">
            انتشار APK مستقل فعلاً متوقف است. داشبورد را در Chrome باز کنید و از منوی مرورگر گزینه
            «نصب برنامه» یا «افزودن به صفحه اصلی» را انتخاب کنید.
          </p>
        </div>
      </div>
      <Link
        href="/"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        باز کردن داشبورد
        <ArrowLeft className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}
