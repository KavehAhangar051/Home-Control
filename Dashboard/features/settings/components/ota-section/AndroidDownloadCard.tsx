"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Download, Smartphone } from "@/components/ui/hugeicons-groups/media";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { LtrTerm } from "@/components/ui/ltr-term";
import { Select } from "@/components/ui/select";
import {
  detectBrowserAndroidAbi,
  fetchLatestNativeRelease,
  type NativeAbi,
  type NativeApkDownload,
  type NativeRelease,
} from "@/features/settings/services/ota/otaReleaseService";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { createTimeoutSignal } from "@/lib/resilience";
import { cn } from "@/lib/utils";
import {
  PlatformHeading,
  PlatformIcon,
  primaryAction,
  secondaryAction,
  UpdateNotice,
} from "../PlatformSettingsUI";
import { formatPackageSize } from "./formatPackageSize";

const RELEASES_PAGE_URL = "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases";

type ApkPackageVariant = NativeAbi | "universal";

interface AndroidDownloadCardProps {
  surface?: "settings" | "download";
}

const ABI_DISPLAY_META: ReadonlyArray<{
  abi: NativeAbi;
  shortLabel: string;
  optionTitle: string;
}> = [
  {
    abi: "arm64-v8a",
    shortLabel: "ARM64",
    optionTitle: "ARM64 (arm64-v8a) — اکثر گوشی‌های ۶۴ بیتی مدرن",
  },
  {
    abi: "armeabi-v7a",
    shortLabel: "ARMv7",
    optionTitle: "ARMv7 (armeabi-v7a) — گوشی‌های ۳۲ بیتی قدیمی‌تر",
  },
  {
    abi: "x86_64",
    shortLabel: "x86_64",
    optionTitle: "x86_64 — شبیه‌سازها و دستگاه‌های ۶۴ بیتی اینتل",
  },
  {
    abi: "x86",
    shortLabel: "x86",
    optionTitle: "x86 — شبیه‌سازهای ۳۲ بیتی",
  },
];

function isApkPackageVariant(value: string): value is ApkPackageVariant {
  return (
    value === "arm64-v8a" ||
    value === "armeabi-v7a" ||
    value === "x86_64" ||
    value === "x86" ||
    value === "universal"
  );
}

function getShortVariantLabel(variant: ApkPackageVariant): string {
  if (variant === "universal") return "عمومی";

  const matched = ABI_DISPLAY_META.find((item) => item.abi === variant);

  return matched ? matched.shortLabel : variant;
}

function resolveVariantAsset(
  release: NativeRelease,
  variant: ApkPackageVariant,
): NativeApkDownload {
  if (variant !== "universal") {
    const abiAsset = release.abiDownloads[variant];

    if (abiAsset) return abiAsset;
  }

  return {
    downloadUrl: release.downloadUrl,
    size: release.size,
    sha256: release.sha256,
  };
}

export default function AndroidDownloadCard({ surface = "settings" }: AndroidDownloadCardProps) {
  const downloadPage = surface === "download";
  const id = useId();

  const [display, setDisplay] = useState<"hidden" | "guide" | "form">(
    downloadPage ? "form" : "guide",
  );

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [release, setRelease] = useState<NativeRelease | null>(null);
  const [detectedAbi, setDetectedAbi] = useState<NativeAbi | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ApkPackageVariant>("arm64-v8a");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const isNative = isCapacitorNativePlatform();

    if (isNative) {
      setDisplay("hidden");

      return;
    }

    const mobileBrowser = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const shouldShow = downloadPage || mobileBrowser;
    setDisplay(shouldShow ? "form" : "guide");

    if (!shouldShow) return;

    let mounted = true;
    let activeTimeoutCleanup: (() => void) | null = null;

    const loadReleaseAndAbi = async () => {
      const timeoutHandle = createTimeoutSignal(15000);
      activeTimeoutCleanup = timeoutHandle.cleanup;

      const [releaseResult, abiResult] = await (async () => {
        try {
          return await Promise.allSettled([
            fetchLatestNativeRelease(timeoutHandle.signal),
            detectBrowserAndroidAbi(),
          ]);
        } finally {
          timeoutHandle.cleanup();
          activeTimeoutCleanup = null;
        }
      })();

      if (!mounted) return;

      const resolvedAbi = abiResult.status === "fulfilled" ? abiResult.value : null;
      setDetectedAbi(resolvedAbi);

      if (releaseResult.status === "rejected") {
        setErrorMessage(
          releaseResult.reason instanceof Error
            ? releaseResult.reason.message
            : "دریافت اطلاعات آخرین انتشار اندروید از GitHub ناموفق بود.",
        );
        setStatus("error");

        return;
      }

      const latest = releaseResult.value;

      if (!latest) {
        setErrorMessage("هنوز انتشار پایداری برای نسخه اندروید ثبت نشده است.");
        setStatus("error");

        return;
      }

      setRelease(latest);

      if (resolvedAbi && latest.abiDownloads[resolvedAbi]) {
        setSelectedVariant(resolvedAbi);
      } else if (latest.abiDownloads["arm64-v8a"]) {
        setSelectedVariant("arm64-v8a");
      } else {
        setSelectedVariant("universal");
      }

      setStatus("ready");
    };

    void loadReleaseAndAbi();

    return () => {
      mounted = false;
      activeTimeoutCleanup?.();
    };
  }, [downloadPage]);

  if (display === "hidden") return null;

  const activeAsset = release ? resolveVariantAsset(release, selectedVariant) : null;
  const activeLabel = getShortVariantLabel(selectedVariant);

  const universalSavingsPercent =
    release &&
    activeAsset &&
    selectedVariant !== "universal" &&
    release.size > 0 &&
    activeAsset.size < release.size
      ? Math.round((1 - activeAsset.size / release.size) * 100)
      : null;

  const form = (
    <AutoHeight>
      {status === "loading" && (
        <div role="status">
          <button type="button" disabled aria-busy="true" className={secondaryAction}>
            <PlatformIcon icon={RefreshCw} className="animate-spin text-accent3" />
            {downloadPage ? "در حال بررسی آخرین نسخه…" : "در حال بررسی…"}
          </button>
        </div>
      )}
      {status === "error" && (
        <div className="space-y-2">
          <UpdateNotice tone="error">{errorMessage}</UpdateNotice>
          <Link
            href={RELEASES_PAGE_URL}
            target="_blank"
            rel="noreferrer"
            className={secondaryAction}
          >
            <PlatformIcon icon={Download} />
            مشاهدهٔ انتشارها در GitHub
          </Link>
        </div>
      )}
      {status === "ready" && release && activeAsset && (
        <div className="min-w-0 space-y-3">
          <div className="space-y-1.5">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <label
                htmlFor={`${id}-abi`}
                id={`${id}-label`}
                className="text-sm font-semibold text-text-primary"
              >
                معماری پردازنده
              </label>
              <span className="text-xs text-text-secondary">
                نسخهٔ{" "}
                <bdi dir="ltr" className="wrap-anywhere tabular-nums">
                  {release.version}
                </bdi>
              </span>
            </div>
            <Select
              id={`${id}-abi`}
              aria-labelledby={`${id}-label`}
              dir="rtl"
              className="min-h-11 min-w-0 w-full"
              contentClassName="[&_[data-morph-option]]:min-h-11"
              value={selectedVariant}
              onChange={(event) => {
                const nextValue = event.target.value;

                if (isApkPackageVariant(nextValue)) setSelectedVariant(nextValue);
              }}
            >
              {ABI_DISPLAY_META.map((item) => {
                const asset = release.abiDownloads[item.abi];

                if (!asset) return null;

                const label = downloadPage ? item.optionTitle : item.shortLabel;
                const deviceHint = !downloadPage && detectedAbi === item.abi ? " · این گوشی" : "";

                return (
                  <option key={item.abi} value={item.abi}>
                    {`${label}${deviceHint} (${formatPackageSize(asset.size)})`}
                  </option>
                );
              })}
              <option value="universal">{`نسخه عمومی (${formatPackageSize(release.size)})`}</option>
            </Select>
            {detectedAbi && release.abiDownloads[detectedAbi] ? (
              downloadPage && (
                <p className="text-xs leading-5 text-text-secondary">
                  معماری این دستگاه: <LtrTerm>{detectedAbi}</LtrTerm>
                </p>
              )
            ) : (
              <p className="text-xs leading-5 text-text-secondary">
                اگر معماری گوشی را نمی‌دانید، نسخهٔ عمومی را انتخاب کنید.
              </p>
            )}
            {!downloadPage && (
              <p id={`${id}-compatibility`} className="text-xs text-text-secondary">
                برای اندروید ۷ به بالا
              </p>
            )}
          </div>
          <Link
            href={activeAsset.downloadUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`دریافت فایل APK ${activeLabel} نسخه ${release.version} از GitHub`}
            aria-describedby={`${id}-compatibility`}
            className={cn(primaryAction, TEXT_SWAP_HOST_CLASSES, "overflow-hidden")}
          >
            <PlatformIcon icon={Download} />
            <TextSwapLabel label="دریافت فایل APK" nextLabel="دریافت از GitHub" />
          </Link>
          {downloadPage && (
            <div className="space-y-2 rounded-xl bg-bg-main/60 px-3 py-2 text-xs leading-5 text-text-primary/85">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>حجم فایل: {formatPackageSize(activeAsset.size)}</span>
                {universalSavingsPercent !== null && universalSavingsPercent > 0 && (
                  <span className="rounded-md border border-success/40 bg-success-soft px-2 py-0.5 text-success">
                    {universalSavingsPercent}٪ کم‌حجم‌تر از نسخه عمومی
                  </span>
                )}
              </div>
              <span className="block">
                <LtrTerm>SHA-256</LtrTerm> فایل انتخاب‌شده:
              </span>
              <code dir="ltr" className="block break-all text-start font-mono select-all">
                {activeAsset.sha256}
              </code>
            </div>
          )}
        </div>
      )}
    </AutoHeight>
  );

  if (!downloadPage) {
    return (
      <section
        aria-labelledby={`${id}-title`}
        className="grid min-w-0 items-center gap-3 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto]"
      >
        <div className="min-w-0 space-y-3">
          <PlatformHeading as="h2" id={`${id}-title`} icon={Smartphone}>
            اپلیکیشن اندروید
          </PlatformHeading>
          {display === "form" && form}
        </div>
        <Link href="/download" className={`${secondaryAction} @xl/settings-card:w-fit`}>
          <PlatformIcon icon={display === "form" ? Info : Download} />
          {display === "form" ? "راهنمای نصب و بررسی فایل" : "صفحه دریافت و راهنمای APK"}
        </Link>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="min-w-0 space-y-3.5 rounded-2xl border border-border-color bg-card-bg p-(--surface-padding-lg) text-start"
      dir="rtl"
    >
      <PlatformHeading as="h2" id={`${id}-title`} icon={Smartphone}>
        اپلیکیشن اندروید
      </PlatformHeading>
      {form}
      <p id={`${id}-compatibility`} className="text-xs leading-6 text-text-primary/85">
        حداقل سیستم‌عامل موردنیاز <LtrTerm>Android 7</LtrTerm> (<LtrTerm>API 24</LtrTerm>) است؛ برای{" "}
        <LtrTerm>Android 9</LtrTerm> و <LtrTerm>Android 10</LtrTerm> نیز همین فایل مناسب است.
      </p>
      <p className="text-xs leading-6 text-text-primary/85">
        فایل <LtrTerm>AAB</LtrTerm> مخصوص انتشار در <LtrTerm>Google Play</LtrTerm> است و مستقیماً نصب
        نمی‌شود. تمام بسته‌های معماری با کلید امضای پایدار پروژه امضا شده‌اند و بدون حذف نسخه قبلی روی
        هم نصب می‌شوند.
      </p>
    </section>
  );
}
