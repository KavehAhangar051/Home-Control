"use client";

import { useCallback, useEffect, useState } from "react";
import { isAndroidNativeRuntime } from "@/lib/capacitor/android-permissions";
import { createTimeoutSignal } from "@/lib/resilience";
import { compareSemVer } from "@/lib/versioning/semver";
import AndroidDownloadCard from "./AndroidDownloadCard";
import { getCapacitorUpdater, isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";
import DashboardUpdatePanel, { type OtaStatus } from "./DashboardUpdatePanel";
import FirmwareOtaCard from "./FirmwareOtaCard";
import NativeUpdateCard from "./NativeUpdateCard";
import {
  fetchLatestOtaManifest,
  fetchLatestOtaRelease,
  normalizeLegacyDashboardVersion,
  type OtaRelease,
} from "@/features/settings/services/ota/otaReleaseService";
import PwaInstallAction from "./PwaInstallAction";
import PwaUpdateManager from "./PwaUpdateManager";
import VersionSummary from "./VersionSummary";

function getErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "عملیات ناموفق بود. دوباره تلاش کن.";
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
        "اتصال به GitHub پس از ۱۵ ثانیه پاسخ نداد. اینترنت یا دسترسی به GitHub را بررسی کن.",
        { cause: reason },
      );
    }

    throw reason;
  } finally {
    cleanup();
  }
}

export default function OtaSection() {
  const [isNative, setIsNative] = useState<boolean | null>(null);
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
    setActiveVersion("در حال دریافت…");
    setNativeVersion("در حال دریافت…");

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
          "دریافت بسته OTA بیش از ۵ دقیقه طول کشید. اتصال شبکه را بررسی و دوباره تلاش کن.",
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
          "دریافت بسته کامل OTA بیش از ۵ دقیقه طول کشید. اتصال شبکه را بررسی و دوباره تلاش کن.",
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

  if (isNative === null) return null;

  if (!isNative) {
    return (
      <div className="min-w-0 space-y-fluid-md text-start" dir="rtl">
        <FirmwareOtaCard />
        <AndroidDownloadCard />
        <PwaUpdateManager />
        <PwaInstallAction />
      </div>
    );
  }

  const android = isAndroidNativeRuntime();

  return (
    <div className="min-w-0 space-y-fluid-sm text-start" dir="rtl">
      {android && nativeVersion !== "در حال دریافت…" ? (
        <NativeUpdateCard
          key={nativeVersion}
          currentVersion={nativeVersion}
          dashboardVersion={activeVersion}
        />
      ) : (
        <VersionSummary dashboard={activeVersion} native={nativeVersion} />
      )}
      <DashboardUpdatePanel
        nested={android}
        status={status}
        release={release}
        pendingVersion={pendingVersion}
        versionWarning={versionWarning}
        error={error}
        progress={progress}
        onCheck={checkForUpdates}
        onDownload={downloadUpdate}
        onApply={applyUpdate}
      />
      <FirmwareOtaCard />
    </div>
  );
}
