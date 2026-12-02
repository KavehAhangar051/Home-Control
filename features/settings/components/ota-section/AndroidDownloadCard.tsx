import { Download, ExternalLink, FileArchive, Smartphone } from "lucide-react";

const APK_DOWNLOAD_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk";
const ZIP_DOWNLOAD_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard-Android.zip";
const RELEASES_URL = "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest";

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
            دانلود اپلیکیشن اندروید
          </h2>
          <p className="text-xs leading-6 text-text-secondary">
            آخرین نسخه نصب‌شدنی داشبورد را مستقیم دریافت کنید. فایل ZIP نیز شامل همین APK است.
          </p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <a
          href={APK_DOWNLOAD_URL}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
        >
          <Download className="size-4" aria-hidden="true" />
          دانلود مستقیم APK
        </a>
        <a
          href={ZIP_DOWNLOAD_URL}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border-color bg-card-hover-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
        >
          <FileArchive className="size-4" aria-hidden="true" />
          دریافت فایل ZIP
        </a>
      </div>

      <a
        href={RELEASES_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-9 items-center gap-1.5 text-xs text-text-secondary transition-colors hover:text-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        مشاهده تغییرات نسخه
        <ExternalLink className="size-3" aria-hidden="true" />
      </a>
    </section>
  );
}
