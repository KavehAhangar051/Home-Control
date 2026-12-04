"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton, PluckedLink } from "@/components/microinteractions";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";
import { compareSemVer } from "@/lib/versioning/semver";
import {
  fetchLatestOtaRelease,
  normalizeLegacyDashboardVersion,
  type OtaRelease,
} from "./otaReleaseService";
import AndroidDownloadCard from "./AndroidDownloadCard";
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
  const signal = AbortSignal.timeout(15000);

  try {
    return await fetchLatestOtaRelease(signal);
  } catch (reason) {
    if ((reason instanceof DOMException && reason.name === "TimeoutError") || signal.aborted) {
      throw new Error(
        "اتصال به GitHub پس از ۱۵ ثانیه پاسخ نداد. اینترنت یا دسترسی به GitHub را بررسی کنید.",
        { cause: reason },
      );
    }

    throw reason;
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
    setRelease(null);
    setDownloadedBundleId(null);
    setProgress(0);

    try {
      const latest = await fetchLatestReleaseWithTimeout();

      if (!latest) {
        setStatus("up-to-date");

        return;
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

      const existingBundles = await withTimeout(
        CapacitorUpdater.list(),
        6000,
        "پلاگین Native به درخواست فهرست بسته‌های نصب‌شده پاسخ نداد.",
      ).catch(() => ({ bundles: [] }));

      const downloadedBundle = existingBundles.bundles.find(
        (bundle) => bundle.version === latest.version && bundle.status === "success",
      );

      setRelease(latest);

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

      const bundle = await withTimeout(
        CapacitorUpdater.download({
          url: release.downloadUrl,
          version: release.version,
          checksum: release.sha256,
        }),
        5 * 60 * 1000,
        "دریافت بسته OTA بیش از ۵ دقیقه طول کشید. اتصال شبکه را بررسی و دوباره تلاش کنید.",
      );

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
      <div className="space-y-4">
        <AndroidDownloadCard />
        <PwaUpdateManager />
      </div>
    );
  }

  return (
    <section className="space-y-4" dir="rtl">
      <AndroidDownloadCard />
      <div className="flex items-start gap-3 rounded-2xl border border-border-color bg-card-bg p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent3" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm font-bold text-text-primary">به‌روزرسانی اپلیکیشن</h2>
          <p className="text-xs leading-6 text-text-secondary">
            نسخه‌های جدید رابط داشبورد مستقیماً از GitHub Releases دریافت می‌شوند. نصب APK مجدد فقط
            برای تغییرات Native لازم است.
          </p>
        </div>
      </div>

      <div className="grid gap-2 rounded-2xl border border-border-color bg-bg-main p-3 sm:grid-cols-2">
        <div className="space-y-1">
          <span className="text-xs text-text-secondary">نسخه فعال داشبورد</span>
          <p className="break-all text-sm font-semibold text-text-primary" dir="ltr">
            {activeVersion}
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs text-text-secondary">نسخه Native نصب‌شده</span>
          <p className="break-all text-sm font-semibold text-text-primary" dir="ltr">
            {nativeVersion}
          </p>
        </div>
      </div>

      <AutoHeight
        deps={[status, Boolean(error), Boolean(release)]}
        className={
          error ||
          (status === "available" && release) ||
          status === "downloading" ||
          status === "ready" ||
          status === "up-to-date"
            ? "-mx-0.5 px-0.5"
            : "!mt-0"
        }
      >
        <div className="space-y-4">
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
                      {release.version}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-accent3/10 px-2.5 py-1 text-xs font-semibold text-accent3">
                    {formatBytes(release.size)}
                  </span>
                </div>
                {release.notes && (
                  <p className="whitespace-pre-wrap break-words text-xs leading-6 text-text-secondary">
                    {release.notes.slice(0, 1200)}
                  </p>
                )}
                <PluckedLink
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-9 px-1.5 text-xs text-accent3"
                >
                  <span>مشاهده جزئیات انتشار</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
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
                  <span className="font-medium text-text-primary">در حال دریافت فایل‌ها</span>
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
        {status === "checking"
          ? "در حال بررسی ارتباط با GitHub و پلاگین Native..."
          : "بررسی نسخه جدید"}
      </button>

      <p className="text-xs leading-6 text-text-secondary">
        فقط فایل‌های HTML، CSS و JavaScript به‌روزرسانی می‌شوند. تغییرات Native، مجوزها و پلاگین‌ها به
        نسخه APK جدید نیاز دارند. صحت فایل پیش از نصب با SHA-256 بررسی می‌شود و در صورت اجرا نشدن
        Bundle، سازوکار بازگشت خودکار فعال است.
      </p>
    </section>
  );
}
