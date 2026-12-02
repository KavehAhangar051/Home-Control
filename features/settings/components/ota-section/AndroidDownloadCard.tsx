import Link from "next/link";
import { Download, Smartphone } from "lucide-react";

const APK_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk";

export default function AndroidDownloadCard() {
  return (
    <section
      aria-labelledby="android-download-title"
      className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4"
      dir="rtl"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Smartphone className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 id="android-download-title" className="text-sm font-bold text-text-primary">
            اپلیکیشن اندروید
          </h2>
          <p className="text-xs leading-6 text-text-secondary">
            آخرین فایل نصب داشبورد را مستقیم از انتشار رسمی GitHub دریافت کنید.
          </p>
        </div>
      </div>
      <Link
        href={APK_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        دانلود فایل APK
        <Download className="size-4" aria-hidden="true" />
      </Link>
      <p className="text-[11px] leading-5 text-text-muted">
        امضای هر نسخه موقت است؛ برای نصب نسخه جدید باید نسخه قبلی را حذف و دوباره نصب کنید. ممکن است
        داده‌های محلی برنامه پاک شوند.
      </p>
    </section>
  );
}
