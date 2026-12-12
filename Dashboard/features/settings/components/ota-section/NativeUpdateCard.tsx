"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  LoaderCircle,
  Smartphone,
} from "lucide-react";
import { useEffect, useState } from "react";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { AndroidRuntimePermissions } from "@/lib/capacitor/android-permissions";
import { createTimeoutSignal } from "@/lib/resilience";
import { compareSemVer } from "@/lib/versioning/semver";
import {
  fetchLatestNativeRelease,
  type NativeRelease,
  selectNativeReleaseDownload,
  summarizeReleaseNotes,
} from "./otaReleaseService";

type NativeUpdateStatus = "checking" | "available" | "up-to-date" | "error";

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
  }

  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;

  return `${bytes} بایت`;
}

export default function NativeUpdateCard({ currentVersion }: { currentVersion: string }) {
  const [status, setStatus] = useState<NativeUpdateStatus>("checking");
  const [release, setRelease] = useState<NativeRelease | null>(null);
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPlayStoreInstall, setIsPlayStoreInstall] = useState(false);
  const [canDownloadDirectly, setCanDownloadDirectly] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    let mounted = true;
    let activeTimeoutCleanup: (() => void) | null = null;

    const check = async () => {
      const timeoutHandle = createTimeoutSignal(15000);
      activeTimeoutCleanup = timeoutHandle.cleanup;

      const [releaseResult, deviceResult] = await (async () => {
        try {
          return await Promise.allSettled([
            fetchLatestNativeRelease(timeoutHandle.signal),
            AndroidRuntimePermissions.getDeviceInfo(),
          ]);
        } finally {
          timeoutHandle.cleanup();
          activeTimeoutCleanup = null;
        }
      })();

      if (!mounted) return;

      if (deviceResult.status === "fulfilled") {
        const installer = deviceResult.value.installerPackageName;
        const bridgeVersion = compareSemVer(currentVersion, "1.1.8");

        setIsPlayStoreInstall(installer === "com.android.vending");
        setCanDownloadDirectly(
          bridgeVersion !== null &&
            bridgeVersion >= 0 &&
            installer !== undefined &&
            installer.length > 0 &&
            installer !== "com.android.vending",
        );
      }

      if (releaseResult.status === "rejected") {
        setError(
          releaseResult.reason instanceof Error
            ? releaseResult.reason.message
            : "بررسی نسخه Native ناموفق بود.",
        );
        setStatus("error");

        return;
      }

      const latest = releaseResult.value;

      if (!latest) {
        setStatus("up-to-date");

        return;
      }

      setPendingVersion(latest.pendingReleaseVersion ?? null);

      const order = compareSemVer(currentVersion, latest.version);

      if (order === null) {
        setError("نسخه Native نصب‌شده قابل تشخیص نیست؛ امکان مقایسه امن نسخه‌ها وجود ندارد.");
        setStatus("error");

        return;
      }

      if (order >= 0) {
        setStatus("up-to-date");

        return;
      }

      if (deviceResult.status !== "fulfilled") {
        setError(
          "امکان تشخیص معماری پردازنده دستگاه وجود ندارد؛ برای جلوگیری از دانلود APK نامتناسب، دریافت متوقف شد.",
        );
        setStatus("error");

        return;
      }

      const supportedAbis = deviceResult.value.supportedAbis ?? [];

      const selectedRelease = selectNativeReleaseDownload(
        latest,
        supportedAbis,
        deviceResult.value.processAbi,
        currentVersion,
      );

      if (!selectedRelease) {
        setError(
          `برای معماری‌های این دستگاه (${supportedAbis.join(", ") || "نامشخص"}) فایل APK اختصاصی در این انتشار وجود ندارد. نسخه عمومی به‌صورت خودکار دانلود نمی‌شود.`,
        );
        setStatus("error");

        return;
      }

      setRelease(selectedRelease);
      setStatus("available");
    };

    void check().catch((cause: unknown) => {
      if (!mounted) return;

      setError(cause instanceof Error ? cause.message : "بررسی نسخه Native ناموفق بود.");
      setStatus("error");
    });

    return () => {
      mounted = false;
      activeTimeoutCleanup?.();
    };
  }, [currentVersion]);

  const packageVariantLabel =
    release?.selectedAbi === "arm64-v8a"
      ? "ARM64"
      : release?.selectedAbi === "armeabi-v7a"
        ? "ARMv7"
        : release?.selectedAbi === "x86"
          ? "x86"
          : release?.selectedAbi === "x86_64"
            ? "x86_64"
            : "عمومی";

  const openDownload = async () => {
    if (!release || isOpening) return;

    setIsOpening(true);
    setError(null);

    try {
      await AndroidRuntimePermissions.openExternalUrl({ url: release.downloadUrl });
      setOpened(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "باز کردن دریافت APK ناموفق بود.");
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4" dir="rtl">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Smartphone className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 className="heading-panel">به‌روزرسانی نسخه Native</h2>
          <p className="text-xs leading-6 text-text-secondary">
            نسخه بومی اپلیکیشن مستقل از نسخه داشبورد بررسی می‌شود.
          </p>
        </div>
      </div>

      {status === "checking" && (
        <div role="status" className="flex items-center gap-2 text-xs text-text-secondary">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          <TextShimmer duration={1.6}>در حال بررسی نسخه Native...</TextShimmer>
        </div>
      )}
      {status === "error" && error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs leading-6 text-red-500"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {pendingVersion && status !== "error" && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-600"
        >
          نسخه جدید Native (
          <span className="font-semibold" dir="ltr">
            {pendingVersion}
          </span>
          ) در حال ساخت و انتشار رسمی است و پس از تکمیل قابل دریافت خواهد بود.
        </div>
      )}
      {status === "up-to-date" && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-text-secondary">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
          نسخه Native اپلیکیشن به‌روز است.
        </div>
      )}
      {status === "available" && release && (
        <div className="space-y-3 rounded-xl border border-accent3/35 bg-accent3/5 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <span className="text-xs text-text-secondary">نسخه جدید Native</span>
              <p className="text-sm font-bold text-text-primary" dir="ltr">
                {release.version}
              </p>
            </div>
            <span className="shrink-0 rounded-lg bg-accent3/10 px-2.5 py-1 text-xs font-semibold text-accent3">
              {formatBytes(release.size)}
            </span>
          </div>
          <p className="text-xs leading-6 text-text-secondary">
            {summarizeReleaseNotes(release.notes)}
          </p>
          {isPlayStoreInstall ? (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-700">
              این اپلیکیشن از Google Play نصب شده است. برای حفظ امضای فروشگاه و سازگاری با سیاست‌های
              آن، نسخه Native را باید از همان فروشگاه به‌روزرسانی کنید.
            </p>
          ) : canDownloadDirectly ? (
            <>
              <button
                type="button"
                onClick={() => void openDownload()}
                disabled={isOpening}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isOpening ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                دریافت APK {packageVariantLabel} نسخه {release.version}
                <ExternalLink className="size-3.5 opacity-70" aria-hidden="true" />
              </button>
              <p className="text-[11px] leading-5 text-text-muted">
                {release.selectedAbi
                  ? `نسخه اختصاصی معماری ${release.selectedAbi} انتخاب شده است.`
                  : "نسخه عمومی برای سازگاری با Native نصب‌شده انتخاب شده است."}{" "}
                فایل در مرورگر سیستم دریافت می‌شود؛ پس از دانلود، APK را باز کن و نصب را در Android
                تأیید کن. برنامه را حذف نکن.
              </p>
              {opened && (
                <p role="status" className="text-xs text-emerald-600">
                  مرورگر باز شد؛ پس از پایان دانلود، نصب را از اعلان دانلودها ادامه بده.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-2">
              <a
                href={release.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg"
              >
                مشاهده انتشار و دریافت اولیه APK
                <ExternalLink className="size-3.5 opacity-70" aria-hidden="true" />
              </a>
              <p className="text-[11px] leading-5 text-text-muted">
                برای نسخه‌های Native قدیمی‌تر از ۱.۱.۸، دریافت اولیه از صفحه انتشار انجام می‌شود. پس از
                نصب نسخه ۱.۱.۸، دریافت نسخه‌های بعدی مستقیماً از این بخش انجام خواهد شد.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
