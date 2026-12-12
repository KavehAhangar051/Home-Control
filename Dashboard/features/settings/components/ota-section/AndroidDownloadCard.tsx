"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  LoaderCircle,
  Smartphone,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { LtrTerm } from "@/components/ui/ltr-term";
import { Select } from "@/components/ui/select";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { createTimeoutSignal } from "@/lib/resilience";
import { cn, focusRing } from "@/lib/utils";
import {
  detectBrowserAndroidAbi,
  fetchLatestNativeRelease,
  type NativeAbi,
  type NativeApkDownload,
  type NativeRelease,
} from "./otaReleaseService";

const RELEASES_PAGE_URL = "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases";

type ApkPackageVariant = NativeAbi | "universal";

interface AndroidDownloadCardProps {
  alwaysVisible?: boolean;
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

function formatPackageSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
  }

  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  }

  return `${bytes} بایت`;
}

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

export default function AndroidDownloadCard({ alwaysVisible = false }: AndroidDownloadCardProps) {
  const [visible, setVisible] = useState(alwaysVisible);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [release, setRelease] = useState<NativeRelease | null>(null);
  const [detectedAbi, setDetectedAbi] = useState<NativeAbi | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ApkPackageVariant>("arm64-v8a");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const isNative = isCapacitorNativePlatform();

    if (isNative) {
      setVisible(false);

      return;
    }

    const mobileBrowser = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const shouldShow = alwaysVisible || mobileBrowser;
    setVisible(shouldShow);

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
  }, [alwaysVisible]);

  if (!visible) return null;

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

  const isDetectedMatch = detectedAbi !== null && selectedVariant === detectedAbi;

  return (
    <section
      aria-labelledby="android-download-title"
      className="space-y-3.5 rounded-2xl border border-border-color bg-card-bg p-4"
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
            <Smartphone className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 id="android-download-title" className="heading-panel">
              اپلیکیشن اندروید
            </h2>
            <p className="text-xs leading-6 text-text-primary/85">
              نسخه کم‌حجم متناسب با پردازنده گوشی را دریافت کنید تا نیازی به دانلود بسته سنگین عمومی
              نباشد.
            </p>
          </div>
        </div>
        {release && (
          <span
            dir="ltr"
            className="shrink-0 rounded-lg border border-accent3/25 bg-accent3/10 px-2.5 py-1 text-xs font-semibold text-accent3"
          >
            v{release.version}
          </span>
        )}
      </div>

      <AutoHeight>
        <div>
          {status === "loading" && (
            <div role="status" aria-live="polite">
              <button
                type="button"
                disabled
                aria-busy="true"
                className={cn(
                  focusRing,
                  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-color bg-bg-main px-4 text-sm font-semibold text-text-primary disabled:cursor-not-allowed disabled:opacity-80",
                )}
              >
                <LoaderCircle
                  className="size-4 shrink-0 animate-spin text-accent3"
                  aria-hidden="true"
                />
                <span>در حال بررسی آخرین نسخه...</span>
              </button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-3">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs leading-6 text-red-500"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <Link
                href={RELEASES_PAGE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-color bg-bg-main px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg"
              >
                <span>
                  مشاهده صفحه انتشارها در <LtrTerm>GitHub</LtrTerm>
                </span>
                <ExternalLink className="size-4 shrink-0 opacity-75" aria-hidden="true" />
              </Link>
            </div>
          )}

          {status === "ready" && release && activeAsset && (
            <div className="space-y-3">
              {detectedAbi && release.abiDownloads[detectedAbi] ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-text-primary/85">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>
                    معماری دستگاه شما (
                    <strong>
                      <LtrTerm>{detectedAbi}</LtrTerm>
                    </strong>
                    ) به‌صورت خودکار انتخاب شد.
                  </span>
                </div>
              ) : (
                <p className="rounded-xl border border-border-color/70 bg-bg-main/50 px-3 py-2 text-xs leading-6 text-text-primary/85">
                  معماری دقیق از مرورگر گزارش نشد؛ نسخه پیشنهادی{" "}
                  <strong>
                    <LtrTerm>ARM64</LtrTerm>
                  </strong>{" "}
                  برای اکثر گوشی‌های اندرویدی مناسب است. در صورت نیاز می‌توانید معماری دیگر یا نسخه
                  عمومی را انتخاب کنید.
                </p>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="android-abi-variant-select"
                  id="android-abi-variant-label"
                  className="block text-xs font-semibold text-text-primary sm:text-[13px]"
                >
                  معماری پردازنده (<LtrTerm>ABI</LtrTerm>)
                </label>
                <Select
                  id="android-abi-variant-select"
                  aria-labelledby="android-abi-variant-label"
                  value={selectedVariant}
                  onChange={(event) => {
                    const nextValue = event.target.value;

                    if (isApkPackageVariant(nextValue)) {
                      setSelectedVariant(nextValue);
                    }
                  }}
                >
                  {ABI_DISPLAY_META.map((item) => {
                    const asset = release.abiDownloads[item.abi];

                    if (!asset) return null;

                    return (
                      <option key={item.abi} value={item.abi}>
                        {`${item.optionTitle} (${formatPackageSize(asset.size)})`}
                      </option>
                    );
                  })}
                  <option value="universal">
                    {`نسخه عمومی همه پردازنده‌ها — Universal (${formatPackageSize(release.size)})`}
                  </option>
                </Select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-color/70 bg-bg-main/50 px-3 py-2 text-xs">
                <span className="text-text-secondary">
                  حجم دانلود:{" "}
                  <strong className="font-semibold text-text-primary">
                    {formatPackageSize(activeAsset.size)}
                  </strong>
                </span>
                {universalSavingsPercent !== null && universalSavingsPercent > 0 && (
                  <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-600">
                    {universalSavingsPercent}٪ کم‌حجم‌تر از نسخه عمومی
                  </span>
                )}
              </div>

              {/* Source: https://microinteractions.dev/text-swap/ */}
              <Link
                href={activeAsset.downloadUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`دانلود APK ${activeLabel} نسخه ${release.version} از GitHub`}
                aria-describedby="android-download-compatibility"
                className={cn(
                  TEXT_SWAP_HOST_CLASSES,
                  "inline-flex min-h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-[opacity,transform] hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3",
                )}
              >
                <TextSwapLabel
                  label={
                    isDetectedMatch
                      ? `دانلود نسخه مخصوص این گوشی (${activeLabel})`
                      : `دانلود APK رسمی (${activeLabel})`
                  }
                  nextLabel={`دریافت از GitHub (${formatPackageSize(activeAsset.size)})`}
                />
                <Download className="size-4 shrink-0" aria-hidden="true" />
              </Link>

              <div className="space-y-1 rounded-xl border border-border-color/60 bg-bg-main/40 px-3 py-2">
                <span className="block text-xs font-medium text-text-primary/85">
                  <LtrTerm>SHA-256</LtrTerm> فایل انتخاب‌شده:
                </span>
                <code
                  dir="ltr"
                  className="block break-all font-mono text-xs leading-5 text-text-primary/90 select-all"
                >
                  {activeAsset.sha256}
                </code>
              </div>
            </div>
          )}
        </div>
      </AutoHeight>

      <p id="android-download-compatibility" className="text-xs leading-6 text-text-primary/85">
        حداقل سیستم‌عامل موردنیاز <LtrTerm>Android 7</LtrTerm> (<LtrTerm>API 24</LtrTerm>) است؛ برای{" "}
        <LtrTerm>Android 9</LtrTerm> و <LtrTerm>10</LtrTerm> نیز همین فایل مناسب است.
      </p>
      <p className="text-xs leading-6 text-text-primary/85">
        فایل <LtrTerm>AAB</LtrTerm> مخصوص انتشار در <LtrTerm>Google Play</LtrTerm> است و مستقیماً نصب
        نمی‌شود. تمام بسته‌های معماری با کلید امضای پایدار پروژه امضا شده‌اند و بدون حذف نسخه قبلی روی
        هم نصب می‌شوند.
      </p>
    </section>
  );
}
