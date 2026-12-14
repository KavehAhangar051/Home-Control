"use client";

import { useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { Download, Smartphone } from "@/components/ui/hugeicons-groups/media";
import { ChevronDown, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  fetchLatestNativeRelease,
  type NativeRelease,
  selectNativeReleaseDownload,
  summarizeReleaseNotes,
} from "@/features/settings/services/ota/otaReleaseService";
import { AndroidRuntimePermissions } from "@/lib/capacitor/android-permissions";
import { createTimeoutSignal } from "@/lib/resilience";
import { compareSemVer } from "@/lib/versioning/semver";
import {
  PlatformHeading,
  PlatformIcon,
  primaryAction,
  secondaryAction,
  UpdateNotice,
} from "../PlatformSettingsUI";
import { formatPackageSize } from "./formatPackageSize";
import VersionSummary from "./VersionSummary";

type NativeUpdateStatus = "checking" | "available" | "up-to-date" | "error";

export default function NativeUpdateCard({
  currentVersion,
  dashboardVersion,
}: {
  currentVersion: string;
  dashboardVersion: string;
}) {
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
            : "بررسی نسخهٔ بومی ناموفق بود.",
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
        setError("نسخهٔ بومی نصب‌شده تشخیص داده نشد؛ مقایسهٔ نسخه‌ها ممکن نیست.");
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

      setError(cause instanceof Error ? cause.message : "بررسی نسخهٔ بومی ناموفق بود.");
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

  const showDetails = status === "available" || status === "error";

  return (
    <div className="min-w-0">
      <VersionSummary
        dashboard={dashboardVersion}
        native={currentVersion}
        nativeStatus={
          <span role="status" className="text-xs text-text-secondary">
            {status === "checking" ? (
              <TextShimmer duration={1.6}>در حال بررسی…</TextShimmer>
            ) : status === "up-to-date" ? (
              "به‌روز"
            ) : null}
          </span>
        }
      />
      <AutoHeight>
        {pendingVersion && status !== "error" && (
          <p
            role="status"
            className="mt-2 wrap-anywhere rounded-md border border-warning/40 bg-warning-soft px-2 py-1.5 text-xs leading-5 text-warning"
          >
            نسخهٔ بومی <bdi dir="ltr">{pendingVersion}</bdi> در انتظار انتشار است.
          </p>
        )}
        {showDetails && (
          <Effect
            key="native-update-details"
            fade
            slide={{ direction: "up", offset: 8 }}
            blur={{ initialBlur: 4 }}
          >
            <section className="min-w-0 space-y-2 pt-fluid-sm">
              <PlatformHeading as="h3" icon={Smartphone}>
                نسخه بومی
              </PlatformHeading>
              {error && <UpdateNotice tone="error">{error}</UpdateNotice>}
              {status === "available" && release && (
                <>
                  <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-text-secondary">
                    <span>
                      نسخهٔ جدید{" "}
                      <bdi dir="ltr" className="wrap-anywhere font-semibold text-text-primary">
                        {release.version}
                      </bdi>
                    </span>
                    <bdi>{packageVariantLabel}</bdi>
                    <span>{formatPackageSize(release.size)}</span>
                  </p>
                  {isPlayStoreInstall ? (
                    <UpdateNotice tone="warning">
                      برنامه را از همان فروشگاه Google Play به‌روز کنید.
                    </UpdateNotice>
                  ) : canDownloadDirectly ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void openDownload()}
                        disabled={isOpening}
                        className={primaryAction}
                      >
                        <PlatformIcon
                          icon={isOpening ? RefreshCw : Download}
                          className={isOpening ? "animate-spin" : undefined}
                        />
                        {isOpening ? "در حال باز کردن…" : "دریافت فایل APK"}
                      </button>
                      {opened ? (
                        <UpdateNotice tone="success">
                          پس از دریافت، فایل را از اعلان دانلودها باز کنید. برنامهٔ قبلی را حذف
                          نکنید.
                        </UpdateNotice>
                      ) : (
                        <p className="text-xs leading-5 text-text-secondary">
                          فایل را پس از دریافت، بدون حذف برنامه نصب کنید.
                        </p>
                      )}
                    </>
                  ) : (
                    <a
                      href={release.releaseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={secondaryAction}
                    >
                      <PlatformIcon icon={Download} />
                      دریافت از صفحهٔ انتشار
                    </a>
                  )}
                  <details className="group/notes text-xs text-text-secondary">
                    <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-center gap-2 rounded-lg text-accent3 hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-accent3 sm:w-fit sm:px-2 [&::-webkit-details-marker]:hidden">
                      تغییرات نسخه بومی
                      <PlatformIcon
                        icon={ChevronDown}
                        className="transition-transform group-open/notes:rotate-180"
                      />
                    </summary>
                    <p className="wrap-anywhere leading-5">
                      {summarizeReleaseNotes(release.notes)}
                    </p>
                  </details>
                </>
              )}
            </section>
          </Effect>
        )}
      </AutoHeight>
    </div>
  );
}
