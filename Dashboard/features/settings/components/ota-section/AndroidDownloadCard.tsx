"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Download, Smartphone } from "lucide-react";
import Link from "next/link";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { cn } from "@/lib/utils";

const UNIVERSAL_APK_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk";

export default function AndroidDownloadCard() {
  const [isMobileWeb, setIsMobileWeb] = useState(false);

  useEffect(() => {
    const mobileBrowser = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    setIsMobileWeb(!Capacitor.isNativePlatform() && mobileBrowser);
  }, []);

  if (!isMobileWeb) return null;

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
            یک APK عمومی برای تمام معماری‌ها و نسخه‌های پشتیبانی‌شده Android.
          </p>
        </div>
      </div>
      {/* Source: https://microinteractions.dev/text-swap/ */}
      <Link
        href={UNIVERSAL_APK_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="دانلود APK عمومی آخرین انتشار رسمی از GitHub"
        aria-describedby="android-download-compatibility"
        className={cn(
          TEXT_SWAP_HOST_CLASSES,
          "inline-flex min-h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-[opacity,transform] hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3",
        )}
      >
        <TextSwapLabel label="دانلود APK رسمی" nextLabel="دریافت از GitHub" />
        <Download className="size-4 shrink-0" aria-hidden="true" />
      </Link>
      <p id="android-download-compatibility" className="text-[11px] leading-5 text-text-muted">
        حداقل سیستم‌عامل موردنیاز Android 7 (API 24) است؛ برای Android 9 و 10 نیز همین فایل مناسب
        است.
      </p>
      <p className="text-[11px] leading-5 text-text-muted">
        فایل AAB برای انتشار در Google Play است و مستقیماً نصب نمی‌شود. نیازی به انتخاب ARM64، ARMv7
        یا x86_64 ندارید.
      </p>
      <p className="text-xs leading-5 text-text-muted">
        فایل را فقط از انتشار رسمی دریافت کنید و SHA-256 آن را با فایل SHA256SUMS همان انتشار تطبیق
        دهید. نسخه‌های رسمی با کلید پایدار پروژه امضا می‌شوند.
      </p>
    </section>
  );
}
