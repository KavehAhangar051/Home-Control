import { Download, Smartphone } from "lucide-react";
import Link from "next/link";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { cn } from "@/lib/utils";

const RELEASE_DOWNLOAD_BASE =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/";

const ABI_DOWNLOADS = [
  { file: "Home-Control-Dashboard-arm64-v8a.apk", label: "ARM64", detail: "گوشی‌های جدید (پیشنهادی)" },
  { file: "Home-Control-Dashboard-armeabi-v7a.apk", label: "ARMv7", detail: "گوشی‌های قدیمی ۳۲ بیتی" },
  { file: "Home-Control-Dashboard-x86_64.apk", label: "x86_64", detail: "شبیه‌سازها و دستگاه‌های Intel/AMD" },
] as const;

const UNIVERSAL_APK_URL = RELEASE_DOWNLOAD_BASE + "Home-Control-Dashboard.apk";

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
        href={UNIVERSAL_APK_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="دانلود نسخه عمومی APK آخرین نسخه از GitHub"
        className={cn(
          TEXT_SWAP_HOST_CLASSES,
          "inline-flex min-h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-[opacity,transform] hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3",
        )}
      >
        <TextSwapLabel label="دانلود نسخه عمومی" nextLabel="دریافت از GitHub" />
        <Download className="size-4 shrink-0" aria-hidden="true" />
      </Link>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-text-secondary">نسخه‌های مخصوص معماری پردازنده</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ABI_DOWNLOADS.map((variant) => (
            <Link
              key={variant.file}
              href={RELEASE_DOWNLOAD_BASE + variant.file}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 flex-col justify-center rounded-xl border border-border-color px-3 py-2 transition-colors hover:border-accent3/50 hover:bg-accent3/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
            >
              <span className="text-xs font-semibold text-text-primary">{variant.label}</span>
              <span className="text-[11px] leading-5 text-text-muted">{variant.detail}</span>
            </Link>
          ))}
        </div>
        <p className="text-[11px] leading-5 text-text-muted">
          برای بیشتر گوشی‌های اندرویدی ARM64 را انتخاب کنید. اگر معماری دستگاه را نمی‌دانید، نسخه عمومی بالا مناسب‌تر است.
        </p>
      </div>
      <p className="text-xs leading-5 text-text-muted">
        اگر کلید امضای پایدار تنظیم نشده باشد، نسخه جدید امضای متفاوتی دارد و باید نسخه قبلی را حذف کنید؛ این کار ممکن است داده‌های محلی برنامه را پاک کند.
      </p>
    </section>
  );
}
