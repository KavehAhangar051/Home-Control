"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  Globe,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton, PluckedLink } from "@/components/microinteractions";
import { TextCascade } from "@/components/motion/text-cascade";
import { TextScramble } from "@/components/motion/text-scramble";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { isAndroidNativeRuntime } from "@/lib/capacitor/android-permissions";
import { createTimeoutSignal } from "@/lib/resilience";
import { compareSemVer } from "@/lib/versioning/semver";
import AndroidDownloadCard from "./AndroidDownloadCard";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";
import NativeUpdateCard from "./NativeUpdateCard";
import {
  fetchLatestOtaManifest,
  fetchLatestOtaRelease,
  normalizeLegacyDashboardVersion,
  type OtaRelease,
  summarizeReleaseNotes,
} from "./otaReleaseService";
import PwaUpdateManager from "./PwaUpdateManager";

type OtaStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "ready"
  | "error";

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;

  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;

  return `${bytes} بایت`;
}

function getErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "عملیات ناموفق بود. دوباره تلاش کنید.";
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    operation.then(
      (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (cause: unknown) => {
        window.clearTimeout(timeoutId);
        reject(cause);
      },
    );
  });
}

async function readCurrentBundle(CapacitorUpdater: ReturnType<typeof getCapacitorUpdater>) {
  return withTimeout(
    CapacitorUpdater.current(),
    6000,
    "پلاگین Native به درخواست دریافت نسخه فعال پاسخ نداد (current).",
  );
}

async function fetchLatestReleaseWithTimeout() {
  const { signal, cleanup } = createTimeoutSignal(15000);

  try {
    return await fetchLatestOtaRelease(signal);
  } catch (reason) {
    if (
      ((reason instanceof DOMException || reason instanceof Error) &&
        reason.name === "TimeoutError") ||
      signal.aborted
    ) {
      throw new Error(
        "اتصال به GitHub پس از ۱۵ ثانیه پاسخ نداد. اینترنت یا دسترسی به GitHub را بررسی کنید.",
        { cause: reason },
      );
    }

    throw reason;
  } finally {
    cleanup();
  }
}

export default function OtaSection() {
  const [isNative, setIsNative] = useState(false);
  const [status, setStatus] = useState<OtaStatus>("idle");
  const [release, setRelease] = useState<OtaRelease | null>(null);
  const [activeVersion, setActiveVersion] = useState("—");
  const [nativeVersion, setNativeVersion] = useState("—");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [versionWarning, setVersionWarning] = useState<string | null>(null);
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);
  const [downloadedBundleId, setDownloadedBundleId] = useState<string | null>(null);

  useEffect(() => {
    const native = isCapacitorNativeRuntime();
    setIsNative(native);

    if (!native) return;

    // Native capability is determined by the Capacitor runtime, not by the
    // optional version-inspection call. A failed current() must never leave
    // the primary update action permanently disabled.
    setActiveVersion("در حال دریافت...");
    setNativeVersion("در حال دریافت...");

    let isMounted = true;

    let CapacitorUpdater: ReturnType<typeof getCapacitorUpdater>;

    try {
      // Never await or Promise-wrap the plugin proxy itself. Only its methods
      // return Promises; the proxy must stay outside Promise resolution.
      CapacitorUpdater = getCapacitorUpdater();
    } catch (cause) {
      setActiveVersion("نامشخص");
      setNativeVersion("نامشخص");
      setVersionWarning(getErrorMessage(cause));

      return () => {
        isMounted = false;
      };
    }

    void Promise.allSettled([
      withTimeout(
        CapacitorUpdater.getBuiltinVersion(),
        6000,
        "پلاگین به درخواست getBuiltinVersion پاسخ نداد.",
      ),
      readCurrentBundle(CapacitorUpdater),
    ]).then(([builtinResult, currentResult]) => {
      if (!isMounted) return;

      const builtin = builtinResult.status === "fulfilled" ? builtinResult.value.version : null;
      const current = currentResult.status === "fulfilled" ? currentResult.value : null;

      const bundleVersion = current?.bundle?.version;

      const activeDashboardVersion =
        bundleVersion && bundleVersion !== "builtin"
          ? bundleVersion
          : (current?.bundle?.id === "builtin" ? builtin : current?.bundle?.id) ||
            builtin ||
            "نامشخص";

      setActiveVersion(activeDashboardVersion);
      setNativeVersion(current?.native || builtin || "نامشخص");

      const versionErrors = [
        ...(builtinResult.status === "rejected"
          ? [`getBuiltinVersion: ${getErrorMessage(builtinResult.reason)}`]
          : []),
        ...(currentResult.status === "rejected"
          ? [`current: ${getErrorMessage(currentResult.reason)}`]
          : []),
      ];

      if (versionErrors.length > 0) {
        setVersionWarning(
          `دریافت اطلاعات نسخه با مشکل مواجه شد؛ بررسی OTA همچنان قابل اجراست. ${versionErrors.join(" | ")}`,
        );
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    setStatus("checking");
    setError(null);
    setVersionWarning(null);
    setPendingVersion(null);
    setRelease(null);
    setDownloadedBundleId(null);
    setProgress(0);

    try {
      const latest = await fetchLatestReleaseWithTimeout();

      if (!latest) {
        setStatus("up-to-date");

        return;
      }

      if (latest.pendingReleaseVersion) {
        setPendingVersion(latest.pendingReleaseVersion);
      }

      // This is a synchronous Proxy accessor, not an asynchronous plugin load.
      const CapacitorUpdater = getCapacitorUpdater();

      // Version inspection is useful for presentation and deduplication, but
      // it must not block OTA discovery when the native plugin cannot report it.
      const currentResult = await readCurrentBundle(CapacitorUpdater).catch((cause: unknown) => {
        setVersionWarning(getErrorMessage(cause));

        return null;
      });

      if (currentResult) {
        const bundleVersion = currentResult.bundle?.version;

        const builtinResult =
          !bundleVersion || bundleVersion === "builtin"
            ? await withTimeout(
                CapacitorUpdater.getBuiltinVersion(),
                6000,
                "پلاگین به درخواست getBuiltinVersion پاسخ نداد.",
              ).catch(() => null)
            : null;

        const currentVersion =
          (currentResult.bundle?.version && currentResult.bundle.version !== "builtin"
            ? currentResult.bundle.version
            : builtinResult?.version) ||
          currentResult.bundle?.id ||
          "نسخه داخلی";

        setActiveVersion(currentVersion);
        setNativeVersion(currentResult.native || "نامشخص");

        const normalizedCurrentVersion = normalizeLegacyDashboardVersion(currentVersion);

        const versionOrder = normalizedCurrentVersion
          ? compareSemVer(normalizedCurrentVersion, latest.version)
          : null;

        if (versionOrder !== null && versionOrder >= 0) {
          setStatus("up-to-date");

          return;
        }

        if (versionOrder === null) {
          setVersionWarning(
            "قالب نسخه فعال قدیمی یا ناشناخته است؛ برای جلوگیری از توقف به‌روزرسانی، نسخه جدید در دسترس نمایش داده می‌شود.",
          );
        }
      }

      let preparedRelease = latest;

      if (latest.manifestBase64 && latest.manifestSha256) {
        try {
          const manifest = await fetchLatestOtaManifest(latest);

          if (manifest) {
            const missing = await withTimeout(
              CapacitorUpdater.getMissingBundleFiles({
                version: latest.version,
                manifest: manifest.files,
              }),
              15000,
              "محاسبه فایل‌های موردنیاز برای به‌روزرسانی افزایشی بیش از حد طول کشید.",
            );

            const missingNames = new Set(
              missing.missing
                .map((entry) => entry.file_name)
                .filter((name): name is string => typeof name === "string"),
            );

            const deltaDownloadSize = manifest.files.reduce(
              (total, file) =>
                missingNames.has(file.file_name) ? total + file.download_size : total,
              0,
            );

            preparedRelease = {
              ...latest,
              manifest,
              deltaDownloadSize,
              deltaFileCount: missing.missingCount,
            };
          }
        } catch (cause) {
          setVersionWarning(
            "فهرست به‌روزرسانی افزایشی قابل استفاده نبود؛ فایل کامل و دارای کنترل SHA-256 در دسترس است.",
          );
          console.warn(
            "[HomeControl:OTA] Delta manifest unavailable; using verified full ZIP.",
            cause,
          );
        }
      }

      const existingBundles = await withTimeout(
        CapacitorUpdater.list(),
        6000,
        "پلاگین Native به درخواست فهرست بسته‌های نصب‌شده پاسخ نداد.",
      ).catch(() => ({ bundles: [] }));

      const downloadedBundle = existingBundles.bundles.find(
        (bundle) => bundle.version === latest.version && bundle.status === "success",
      );

      setRelease(preparedRelease);

      if (downloadedBundle) {
        setDownloadedBundleId(downloadedBundle.id);
        setProgress(100);
        setStatus("ready");

        return;
      }

      setStatus("available");
    } catch (reason) {
      setError(getErrorMessage(reason));
      setStatus("error");
    }
  }, []);

  const downloadUpdate = useCallback(async () => {
    if (!release) return;

    setStatus("downloading");
    setError(null);
    setProgress(0);

    let progressListener: { remove: () => Promise<void> } | null = null;

    try {
      const CapacitorUpdater = getCapacitorUpdater();
      progressListener = await CapacitorUpdater.addListener("download", (event) => {
        setProgress(Math.max(0, Math.min(100, Math.round(event.percent))));
      });

      const download = release.manifest
        ? CapacitorUpdater.download({
            url: release.downloadUrl,
            version: release.version,
            manifest: release.manifest.files.map(({ file_name, file_hash, download_url }) => ({
              file_name,
              file_hash,
              download_url,
            })),
          })
        : CapacitorUpdater.download({
            url: release.downloadUrl,
            version: release.version,
            checksum: release.sha256,
          });

      let bundle: Awaited<ReturnType<typeof CapacitorUpdater.download>>;

      try {
        bundle = await withTimeout(
          download,
          5 * 60 * 1000,
          "دریافت بسته OTA بیش از ۵ دقیقه طول کشید. اتصال شبکه را بررسی و دوباره تلاش کنید.",
        );
      } catch (cause) {
        const timedOut = cause instanceof Error && cause.message.includes("بیش از ۵ دقیقه");

        if (!release.manifest || timedOut) throw cause;

        console.warn(
          "[HomeControl:OTA] Delta transfer failed; retrying with the verified full ZIP.",
          cause,
        );
        bundle = await withTimeout(
          CapacitorUpdater.download({
            url: release.downloadUrl,
            version: release.version,
            checksum: release.sha256,
          }),
          5 * 60 * 1000,
          "دریافت بسته کامل OTA بیش از ۵ دقیقه طول کشید. اتصال شبکه را بررسی و دوباره تلاش کنید.",
        );
      }

      setDownloadedBundleId(bundle.id);
      setProgress(100);
      setStatus("ready");
    } catch (reason) {
      setError(getErrorMessage(reason));
      setStatus("error");
    } finally {
      await progressListener?.remove().catch(() => {});
    }
  }, [release]);

  const applyUpdate = useCallback(async () => {
    if (!downloadedBundleId) return;

    try {
      const CapacitorUpdater = getCapacitorUpdater();
      await CapacitorUpdater.set({ id: downloadedBundleId });
    } catch (reason) {
      setError(getErrorMessage(reason));
      setStatus("error");
    }
  }, [downloadedBundleId]);

  if (!isNative) {
    return (
      <div className="space-y-fluid-md" dir="rtl">
        <section className="flex items-start gap-fluid-sm rounded-2xl border border-border-color bg-card-bg p-fluid-sm">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
            <Globe className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="heading-panel">وضعیت نسخه وب داشبورد</h2>
            <p className="text-xs leading-6 text-text-secondary">
              داشبورد تحت وب همواره آخرین نسخه منتشرشده سرور را نمایش می‌دهد و نیازی به دریافت دستی
              فایل OTA یا APK روی مرورگر دسکتاپ ندارد.
            </p>
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-fluid-sm rounded-2xl border border-border-color bg-card-bg-solid p-fluid-sm">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-accent3">
              <Smartphone className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="heading-panel">نصب اپلیکیشن اختصاصی اندروید</h2>
              <p className="text-xs leading-6 text-text-secondary">
                برای استفاده از آیکون لانچر اختصاصی، ویجت متحرک صفحه اصلی و تشخیص گفتار آفلاین Vosk
                روی گوشی، نسخه APK را از صفحه دریافت نصب کنید.
              </p>
            </div>
          </div>
          <Link
            href="/download"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <Download className="size-4 shrink-0" aria-hidden="true" />
            <span>صفحه دریافت و راهنمای APK</span>
          </Link>
        </section>

        <AndroidDownloadCard />
        <PwaUpdateManager />
      </div>
    );
  }

  return (
    <section className="space-y-fluid-md" dir="rtl">
      <div className="flex items-start gap-fluid-sm rounded-2xl border border-border-color bg-card-bg p-fluid-sm">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent3" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 className="heading-panel">به‌روزرسانی داشبورد</h2>
          <p className="text-xs leading-6 text-text-secondary">
            نسخه جدید داشبورد را دریافت و پس از تأیید شما فعال می‌کند. برای تغییرات اساسی برنامه، نصب
            نسخه جدید اپلیکیشن لازم است.
          </p>
        </div>
      </div>

      <div className="grid gap-fluid-xs rounded-2xl border border-border-color bg-bg-main p-fluid-sm @xl/settings-card:grid-cols-2">
        <div className="space-y-1">
          <span className="text-xs text-text-secondary">نسخه فعال داشبورد</span>
          <p className="break-all text-sm font-semibold text-text-primary" dir="ltr">
            {activeVersion === "در حال دریافت..." ? (
              <TextShimmer duration={1.6}>در حال دریافت...</TextShimmer>
            ) : (
              <TextCascade text={activeVersion} />
            )}
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-text-secondary">نسخه Native نصب‌شده</span>
          <p className="break-all text-sm font-semibold text-text-primary" dir="ltr">
            {nativeVersion === "در حال دریافت..." ? (
              <TextShimmer duration={1.6}>در حال دریافت...</TextShimmer>
            ) : (
              <TextCascade text={nativeVersion} />
            )}
          </p>
        </div>
      </div>

      {isAndroidNativeRuntime() && nativeVersion !== "در حال دریافت..." && (
        <NativeUpdateCard currentVersion={nativeVersion} />
      )}

      <AutoHeight
        deps={[status, Boolean(error), Boolean(release), Boolean(pendingVersion)]}
        className={
          error ||
          pendingVersion ||
          (status === "available" && release) ||
          status === "downloading" ||
          status === "ready" ||
          status === "up-to-date"
            ? "-mx-0.5 px-0.5"
            : "!mt-0"
        }
      >
        <div className="space-y-4">
          {pendingVersion && !error && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-600"
            >
              نسخه جدید{" "}
              <span className="font-semibold" dir="ltr">
                {pendingVersion}
              </span>{" "}
              در حال ساخت و انتشار رسمی است و پس از تکمیل به‌صورت خودکار در دسترس قرار می‌گیرد.
            </div>
          )}

          {versionWarning && !error && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-600"
            >
              {versionWarning}
            </div>
          )}

          {error && (
            <Effect
              key={`ota-error-${error}`}
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs leading-6 text-red-500"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            </Effect>
          )}

          {status === "available" && release && (
            <Effect
              key={`ota-available-${release.version}`}
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="space-y-3 rounded-2xl border border-accent3/40 bg-accent3/5 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <span className="text-xs text-text-secondary">نسخه جدید در دسترس است</span>
                    <p className="break-all text-sm font-bold text-text-primary" dir="ltr">
                      <TextScramble text={release.version} />
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-accent3/10 px-2.5 py-1 text-xs font-semibold text-accent3">
                    {formatBytes(release.deltaDownloadSize ?? release.size)}
                  </span>
                </div>
                <p className="text-xs leading-6 text-text-secondary">
                  {summarizeReleaseNotes(release.notes)}
                </p>
                <p className="text-[11px] leading-5 text-text-muted">
                  {release.manifest
                    ? `دانلود افزایشی؛ فقط ${release.deltaFileCount ?? 0} فایل موردنیاز دریافت می‌شود.`
                    : `دانلود کامل بسته؛ حجم فایل ${formatBytes(release.size)} است.`}
                </p>
                <PluckedLink
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-9 px-1.5 text-xs text-accent3"
                >
                  مشاهده توضیحات تکمیلی نسخه
                </PluckedLink>
                <button
                  type="button"
                  onClick={downloadUpdate}
                  className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="size-4" aria-hidden="true" />
                  دریافت نسخه جدید
                </button>
              </div>
            </Effect>
          )}

          {status === "downloading" && (
            <Effect
              key="ota-downloading"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <TextShimmer duration={1.6} className="font-medium">
                    در حال دریافت فایل‌ها
                  </TextShimmer>
                  <span className="tabular-nums text-text-secondary">{progress}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="درصد دریافت بسته"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  className="h-2 overflow-hidden rounded-full bg-border-color"
                >
                  <div
                    className="h-full w-full origin-right rounded-full bg-accent3 transition-transform duration-200"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})` }}
                  />
                </div>
              </div>
            </Effect>
          )}

          {status === "ready" && (
            <Effect
              key="ota-ready"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                  <CheckCircle2 className="size-5 text-emerald-500" aria-hidden="true" />
                  بسته جدید دریافت و آماده اعمال شد
                </div>
                <p className="text-xs leading-6 text-text-secondary">
                  بسته دریافت شده اما هنوز فعال نشده است. فقط با تأیید شما نسخه جدید جایگزین می‌شود و
                  داشبورد یک‌بار بارگذاری مجدد خواهد شد.
                </p>
                <HoldConfirmButton
                  label="نگه دارید برای اعمال و راه‌اندازی مجدد"
                  holdingLabel="همچنان نگه دارید…"
                  confirmedLabel="در حال راه‌اندازی مجدد"
                  dialog={{
                    label: "تأیید اعمال نسخه جدید",
                    question:
                      "برای اعمال نسخه جدید، داشبورد یک‌بار راه‌اندازی مجدد می‌شود. پیش از ادامه، فرمان‌ها و عملیات جاری دستگاه‌ها را تمام کنید. ادامه می‌دهید؟",
                    cancel: "انصراف",
                    confirm: "اعمال و راه‌اندازی مجدد",
                  }}
                  onConfirm={() => {
                    void applyUpdate();
                  }}
                  className="w-full"
                  buttonClassName="w-full"
                />
              </div>
            </Effect>
          )}

          {status === "up-to-date" && (
            <Effect
              key="ota-up-to-date"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-text-secondary">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
                اپلیکیشن از آخرین نسخه داشبورد استفاده می‌کند.
              </div>
            </Effect>
          )}
        </div>
      </AutoHeight>

      <button
        type="button"
        onClick={checkForUpdates}
        disabled={status === "checking" || status === "downloading"}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === "checking" ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4" aria-hidden="true" />
        )}
        {status === "checking" ? (
          <TextShimmer duration={1.6}>در حال بررسی ارتباط با GitHub و پلاگین Native...</TextShimmer>
        ) : (
          "بررسی نسخه جدید"
        )}
      </button>

      <p className="text-xs leading-6 text-text-secondary">
        پیش از فعال‌سازی، نسخه سالم قبلی برای بازگشت نگه داشته می‌شود. اگر نسخه جدید به‌درستی اجرا
        نشود، برنامه به نسخه سالم قبلی بازمی‌گردد.
      </p>
    </section>
  );
}
