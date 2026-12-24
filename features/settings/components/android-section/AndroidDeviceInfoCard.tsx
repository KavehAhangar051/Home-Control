"use client";

import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useState } from "react";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { Button } from "@/components/ui/button";
import { Activity, HardDrive, Smartphone } from "@/components/ui/hugeicons-groups/media";
import { Cpu } from "@/components/ui/hugeicons-groups/navigation";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { type AndroidDeviceInfo, getAndroidDeviceInfo } from "@/lib/capacitor/android-device-info";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { cn } from "@/lib/utils";
import { PlatformHeading, PlatformIcon, UpdateNotice } from "../PlatformSettingsUI";
import StatusList from "./StatusList";

function formatMemory(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "نامشخص";

  const gigabytes = bytes / 1024 ** 3;

  const formatted = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(gigabytes);

  return `${formatted} گیگابایت`;
}

export default function AndroidDeviceInfoCard() {
  const [device, setDevice] = useState<AndroidDeviceInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const isLitePerformanceTier = useIsLitePerformanceTier();

  const refresh = useCallback(async () => {
    setIsLoading(true);
    const nextDevice = await getAndroidDeviceInfo();
    setDevice(nextDevice);
    setIsLoading(false);
  }, []);

  const isAndroidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

  useEffect(() => {
    if (isAndroidNative) void refresh();
  }, [isAndroidNative, refresh]);

  if (!isAndroidNative) return null;

  if (!device && !isLoading) return null;

  const logicalCpuCores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 0;

  const rows = device
    ? [
        {
          label: "نسخهٔ اندروید",
          value: `${device.androidVersion} (API ${device.androidApiLevel})`,
          Icon: Smartphone,
        },
        {
          label: "برند و مدل",
          value: [device.manufacturer, device.model].filter(Boolean).join(" ") || "نامشخص",
          Icon: Smartphone,
        },
        {
          label: "جلوه‌های بصری",
          value: isLitePerformanceTier ? "ساده" : "کامل",
          Icon: Activity,
        },
        {
          label: "تعداد هسته‌های پردازنده",
          value:
            logicalCpuCores > 0
              ? `${new Intl.NumberFormat("fa-IR").format(logicalCpuCores)} هسته`
              : "نامشخص",
          Icon: Cpu,
        },
        {
          label: "معماری پردازنده",
          value: device.supportedAbis.join("، ") || "نامشخص",
          Icon: Cpu,
        },
        ...(device.is64BitRuntime !== undefined
          ? [
              {
                label: "معماری اجرای برنامه",
                value: device.is64BitRuntime ? "64 بیتی" : "32 بیتی",
                Icon: Cpu,
              },
            ]
          : []),
        ...(device.processAbi
          ? [
              {
                label: "شناسهٔ معماری اجرا",
                value: device.processAbi,
                Icon: Cpu,
              },
            ]
          : []),
        ...(device.webViewVersion || device.webViewPackageName
          ? [
              {
                label: "موتور نمایش صفحات وب",
                value: [device.webViewVersion, device.webViewPackageName]
                  .filter(Boolean)
                  .join(" · "),
                Icon: Smartphone,
              },
            ]
          : []),
        {
          label: "حافظه",
          value: `${formatMemory(device.availableMemoryBytes)} در دسترس از ${formatMemory(device.totalMemoryBytes)}`,
          Icon: HardDrive,
        },
      ]
    : [];

  return (
    <div className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <PlatformHeading as="h3" icon={Smartphone}>
          مشخصات گوشی
        </PlatformHeading>
        <Button
          size="icon"
          variant="outline"
          type="button"
          onClick={() => void refresh()}
          disabled={isLoading}
          aria-label="خواندن دوبارهٔ مشخصات گوشی"
          className="size-11 shrink-0"
        >
          <PlatformIcon icon={RefreshCw} className={cn(isLoading && "motion-safe:animate-spin")} />
        </Button>
      </div>

      {isLoading ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs text-text-muted">
          <TextShimmer duration={1.8}>در حال خواندن مشخصات گوشی…</TextShimmer>
        </p>
      ) : device ? (
        <>
          <StatusList rows={rows} wideColumns={3} />
          {device.lowMemory || device.lowRamDevice ? (
            <UpdateNotice tone="warning">
              {device.lowMemory
                ? "حافظهٔ گوشی کم است و اندروید همین حالا این را گزارش کرده است."
                : "این گوشی جزو دستگاه‌های کم‌حافظه است."}
            </UpdateNotice>
          ) : null}
        </>
      ) : null}

      <p className="text-xs leading-relaxed text-text-muted">
        این اطلاعات فقط روی گوشی تو خوانده می‌شود و برای بررسی سازگاری و رفع مشکل است.
      </p>
    </div>
  );
}
