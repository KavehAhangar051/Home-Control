"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";
import { fetchLatestOtaRelease, type OtaRelease } from "./otaReleaseService";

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

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "عملیات ناموفق بود. دوباره تلاش کنید.";
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    operation.then(
      (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (reason: unknown) => {
        window.clearTimeout(timeoutId);
        reject(reason);
      },
    );
  });
}

async function readCurrentBundle(
  CapacitorUpdater: Awaited<ReturnType<typeof getCapacitorUpdater>>,
) {
  return withTimeout(
    CapacitorUpdater.current(),
    6000,
    "پلاگین Native به درخواست دریافت نسخه فعال پاسخ نداد (current).",
  );
}

async function fetchLatestReleaseWithTimeout() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);

  try {
    return await fetchLatestOtaRelease(controller.signal);
  } catch (reason) {
    if (controller.signal.aborted) {
      throw new Error(
        "اتصال به GitHub پس از ۱۵ ثانیه پاسخ نداد. اینترنت یا دسترسی به GitHub را بررسی کنید.",
      );
    }
    throw reason;
  } finally {
    window.clearTimeout(timeoutId);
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

    void withTimeout(
      getCapacitorUpdater(),
      6000,
      "بارگذاری رابط پلاگین CapacitorUpdater بیش از ۶ ثانیه طول کشید.",
    )
      .then(async (CapacitorUpdater) => {
        const [builtinResult, currentResult] = await Promise.allSettled([
          withTimeout(
            CapacitorUpdater.getBuiltinVersion(),
            6000,
            "پلاگین به درخواست getBuiltinVersion پاسخ نداد.",
          ),
          readCurrentBundle(CapacitorUpdater),
        ]);
        if (!isMounted) return;

        const builtin = builtinResult.status === "fulfilled" ? builtinResult.value.version : null;
        const current = currentResult.status === "fulfilled" ? currentResult.value : null;

        setActiveVersion(current?.bundle?.version || current?.bundle?.id || builtin || "نامشخص");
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
      })
      .catch((reason: unknown) => {
        if (!isMounted) return;
        setActiveVersion("نامشخص");
        setNativeVersion("نامشخص");
        setVersionWarning(getErrorMessage(reason));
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
      const [latest, CapacitorUpdater] = await Promise.all([
        fetchLatestReleaseWithTimeout(),
        withTimeout(
          getCapacitorUpdater(),
          6000,
          "بارگذاری پلاگین CapacitorUpdater بیش از ۶ ثانیه طول کشید.",
        ),
      ]);

      if (!latest) {
        setStatus("up-to-date");
        return;
      }

      // Version inspection is useful for presentation and deduplication, but
      // it must not block OTA discovery when the native plugin cannot report it.
      const currentResult = await readCurrentBundle(CapacitorUpdater).catch((reason: unknown) => {
        setVersionWarning(getErrorMessage(reason));
        return null;
      });

      if (currentResult) {
        const currentVersion =
          currentResult.bundle?.version || currentResult.bundle?.id || "نسخه داخلی";
        setActiveVersion(currentVersion);
        setNativeVersion(currentResult.native || "نامشخص");

        if (currentResult.bundle?.version === latest.version) {
          setStatus("up-to-date");
          return;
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
      const CapacitorUpdater = await getCapacitorUpdater();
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

    const confirmed = window.confirm(
      "برای اعمال نسخه جدید، داشبورد یک‌بار راه‌اندازی مجدد می‌شود. پیش از ادامه، فرمان‌ها و عملیات جاری دستگاه‌ها را تمام کنید. ادامه می‌دهید؟",
    );
    if (!confirmed) return;

    try {
      const CapacitorUpdater = await getCapacitorUpdater();
      await CapacitorUpdater.set({ id: downloadedBundleId });
    } catch (reason) {
      setError(getErrorMessage(reason));
      setStatus("error");
    }
  }, [downloadedBundleId]);

  if (!isNative) {
    return (
      <section className="space-y-4" dir="rtl">
        <div className="flex items-center gap-3 rounded-2xl border border-border-color bg-card-bg p-4">
          <Smartphone className="size-5 shrink-0 text-accent3" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-text-primary">به‌روزرسانی اپلیکیشن</h2>
            <p className="text-xs leading-6 text-text-secondary">
              این قابلیت فقط در نسخه Native اندروید در دسترس است. نسخه وب از طریق GitHub Pages
              به‌روزرسانی می‌شود.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4" dir="rtl">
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
          <span className="text-[11px] text-text-muted">نسخه فعال داشبورد</span>
          <p className="break-all text-sm font-semibold text-text-primary" dir="ltr">
            {activeVersion}
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] text-text-muted">نسخه Native نصب‌شده</span>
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
                    <span className="text-[11px] text-text-muted">نسخه جدید در دسترس است</span>
                    <p className="break-all text-sm font-bold text-text-primary" dir="ltr">
                      {release.version}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-accent3/10 px-2.5 py-1 text-[11px] font-semibold text-accent3">
                    {formatBytes(release.size)}
                  </span>
                </div>
                {release.notes && (
                  <p className="whitespace-pre-wrap break-words text-xs leading-6 text-text-secondary">
                    {release.notes.slice(0, 1200)}
                  </p>
                )}
                <a
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-accent3 hover:underline"
                >
                  مشاهده جزئیات انتشار
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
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
                    className="h-full w-full origin-right rounded-full bg-accent3 transition-transform duration-200 will-change-transform transform-gpu"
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
                <button
                  type="button"
                  onClick={applyUpdate}
                  className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  اعمال و راه‌اندازی مجدد
                </button>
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

      <p className="text-[11px] leading-6 text-text-muted">
        فقط فایل‌های HTML، CSS و JavaScript به‌روزرسانی می‌شوند. تغییرات Native، مجوزها و پلاگین‌ها به
        نسخه APK جدید نیاز دارند. صحت فایل پیش از نصب با SHA-256 بررسی می‌شود و در صورت اجرا نشدن
        Bundle، سازوکار بازگشت خودکار فعال است.
      </p>
    </section>
  );
}
