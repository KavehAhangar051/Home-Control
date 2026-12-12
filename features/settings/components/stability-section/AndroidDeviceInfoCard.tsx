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
import { PlatformIcon } from "../PlatformSettingsUI";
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
          label: "نسخه اندروید",
          value: `${device.androidVersion} (API ${device.androidApiLevel})`,
          Icon: Smartphone,
        },
        {
          label: "سازنده و مدل",
          value: [device.manufacturer, device.model].filter(Boolean).join(" ") || "نامشخص",
          Icon: Smartphone,
        },
        {
          label: "معماری‌های پردازنده",
          value: device.supportedAbis.join("، ") || "نامشخص",
          Icon: Cpu,
        },
        ...(device.is64BitRuntime !== undefined
          ? [
              {
                label: "معماری اجرای برنامه",
                value: device.is64BitRuntime ? "۶۴ بیتی" : "۳۲ بیتی",
                Icon: Cpu,
              },
            ]
          : []),
        ...(device.processAbi
          ? [
              {
                label: "ABI اجرای برنامه",
                value: device.processAbi,
                Icon: Cpu,
              },
            ]
          : []),
        ...(device.webViewVersion || device.webViewPackageName
          ? [
              {
                label: "موتور WebView",
                value: [device.webViewVersion, device.webViewPackageName]
                  .filter(Boolean)
                  .join(" · "),
                Icon: Smartphone,
              },
            ]
          : []),
        {
          label: "هسته‌های منطقی پردازنده",
          value:
            logicalCpuCores > 0
              ? `${new Intl.NumberFormat("fa-IR").format(logicalCpuCores)} هسته`
              : "نامشخص",
          Icon: Cpu,
        },
        {
          label: "حافظه RAM",
          value: `${formatMemory(device.availableMemoryBytes)} در دسترس از ${formatMemory(device.totalMemoryBytes)}`,
          Icon: HardDrive,
        },
        {
          label: "حالت جلوه‌های بصری",
          value: isLitePerformanceTier ? "کم‌مصرف" : "کامل",
          Icon: Activity,
        },
      ]
    : [];

  return (
    <div className="min-w-0 space-y-3 border-t border-border-color pt-fluid-sm">
      <div className="flex items-center justify-between gap-2 @max-[14rem]/settings-card:flex-wrap">
        <h3 className="heading-item">مشخصات دستگاه</h3>
        <Button
          size="icon"
          variant="outline"
          type="button"
          onClick={() => void refresh()}
          disabled={isLoading}
          aria-label="به‌روزرسانی مشخصات دستگاه"
          className="size-11 shrink-0"
        >
          <PlatformIcon icon={RefreshCw} />
        </Button>
      </div>
      {isLoading ? (
        <p className="text-xs text-text-muted">
          <TextShimmer duration={1.8}>در حال دریافت مشخصات دستگاه…</TextShimmer>
        </p>
      ) : device ? (
        <>
          <StatusList rows={rows} />
          {device?.lowMemory || device?.lowRamDevice ? (
            <p className="text-xs leading-relaxed text-warning">
              {device?.lowMemory
                ? "اندروید در حال حاضر وضعیت کمبود حافظه را گزارش می‌کند."
                : "این دستگاه در گروه دستگاه‌های کم‌حافظه اندروید قرار دارد."}
            </p>
          ) : null}
        </>
      ) : null}
      <p className="text-xs leading-relaxed text-text-muted">
        این اطلاعات فقط روی دستگاه خوانده می‌شود و برای تشخیص سازگاری و عیب‌یابی نمایش داده می‌شود.
      </p>
    </div>
  );
}
