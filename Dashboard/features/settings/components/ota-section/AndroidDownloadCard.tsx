import { Download, Smartphone } from "lucide-react";
import Link from "next/link";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { cn } from "@/lib/utils";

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
      {/* Source: https://microinteractions.dev/text-swap/ */}
      <Link
        href={APK_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="دانلود فایل APK آخرین نسخه از GitHub"
        className={cn(
          TEXT_SWAP_HOST_CLASSES,
          "inline-flex min-h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-[opacity,transform] hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3",
        )}
      >
        <TextSwapLabel label="دانلود فایل APK" nextLabel="دریافت از GitHub" />
        <Download className="size-4 shrink-0" aria-hidden="true" />
      </Link>
      <p className="text-[11px] leading-5 text-text-muted">
        امضای هر نسخه موقت است؛ برای نصب نسخه جدید باید نسخه قبلی را حذف و دوباره نصب کنید. ممکن است
        داده‌های محلی برنامه پاک شوند.
      </p>
    </section>
  );
}
