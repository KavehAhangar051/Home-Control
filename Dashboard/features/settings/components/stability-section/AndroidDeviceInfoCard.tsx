"use client";

import { Capacitor } from "@capacitor/core";
import { Cpu, Gauge, MemoryStick, RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { type AndroidDeviceInfo, getAndroidDeviceInfo } from "@/lib/capacitor/android-device-info";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";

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
          Icon: MemoryStick,
        },
        {
          label: "حالت جلوه‌های بصری",
          value: isLitePerformanceTier ? "کم‌مصرف" : "کامل",
          Icon: Gauge,
        },
      ]
    : [];

  return (
    <div className="border-b border-border-color pb-3.5 sm:pb-4">
      <div className="space-y-3 rounded-xl border border-border-color bg-card-bg p-3 text-right sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-text-primary">مشخصات سخت‌افزار دستگاه</span>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={isLoading}
            aria-label="به‌روزرسانی مشخصات دستگاه"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
          </button>
        </div>
        {isLoading ? (
          <p className="text-xs text-text-muted">
            <TextShimmer duration={1.8}>در حال دریافت مشخصات دستگاه…</TextShimmer>
          </p>
        ) : device ? (
          <>
            <div className="divide-y divide-border-color/70 border-y border-border-color/70">
              {rows.map(({ label, value, Icon }) => (
                <div key={label} className="flex items-start justify-between gap-3 py-2 text-xs">
                  <span className="flex shrink-0 items-center gap-2 text-text-secondary">
                    <Icon aria-hidden="true" className="size-3.5" />
                    {label}
                  </span>
                  <span className="min-w-0 text-left font-medium text-text-primary" dir="ltr">
                    {value}
                  </span>
                </div>
              ))}
            </div>
            {device?.lowMemory || device?.lowRamDevice ? (
              <p className="text-xs leading-5 text-warning">
                {device?.lowMemory
                  ? "اندروید در حال حاضر وضعیت کمبود حافظه را گزارش می‌کند."
                  : "این دستگاه در گروه دستگاه‌های کم‌حافظه اندروید قرار دارد."}
              </p>
            ) : null}
          </>
        ) : null}
        <p className="text-[11px] leading-5 text-text-muted">
          این اطلاعات فقط روی دستگاه خوانده می‌شود و برای تشخیص سازگاری و عیب‌یابی نمایش داده می‌شود.
        </p>
      </div>
    </div>
  );
}
