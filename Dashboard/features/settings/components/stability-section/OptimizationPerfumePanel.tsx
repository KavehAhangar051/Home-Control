"use client";

import { useState } from "react";
import { Play } from "@/components/ui/hugeicons-groups/shell";
import { type PerfumeSnapshot, runPerfumeSelfProbe } from "@/lib/perfumeMonitor";

interface OptimizationPerfumePanelProps {
  perfume: PerfumeSnapshot;
  onRefresh: () => void;
}

function formatMsValue(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";

  return `${Math.round(value * 10) / 10} ms`;
}

function getServiceWorkerLabel(status: string | undefined): string {
  if (status === "controlled") return "فعال و کنترل‌شده";

  if (status === "supported") return "پشتیبانی‌شده";

  if (status === "unsupported") return "پشتیبانی‌نشده";

  return "نامشخص";
}

export default function OptimizationPerfumePanel({
  perfume,
  onRefresh,
}: OptimizationPerfumePanelProps) {
  const [probing, setProbing] = useState(false);

  const handleRunProbe = async () => {
    setProbing(true);

    try {
      await runPerfumeSelfProbe();
      onRefresh();
    } finally {
      setProbing(false);
    }
  };

  const nav = perfume.navigationTiming;
  const info = perfume.navigatorInfo;
  const net = perfume.networkInfo;

  const profileRows = [
    {
      label: "هسته‌های پردازنده / حافظه دستگاه",
      value: `${info?.hardwareConcurrency ?? "—"} core · ${
        info?.deviceMemory ? `${info.deviceMemory} GB` : "—"
      }`,
    },
    {
      label: "وضعیت شبکه",
      value: net?.effectiveType
        ? `${net.effectiveType.toUpperCase()}${
            typeof net.rtt === "number" ? ` · RTT ${net.rtt} ms` : ""
          }`
        : "نامشخص",
    },
    {
      label: "وضعیت Service Worker",
      value: getServiceWorkerLabel(info?.serviceWorkerStatus),
      rtl: true,
    },
    {
      label: "رده سخت‌افزاری تشخیص‌داده‌شده",
      value: info?.isLowEndDevice ? "کم‌مصرف / محدود" : "استاندارد",
      rtl: true,
    },
    ...(perfume.storageEstimate?.usageMb !== null && perfume.storageEstimate?.usageMb !== undefined
      ? [
          {
            label: "فضای ذخیره‌سازی مرورگر",
            value: `${perfume.storageEstimate.usageMb} MB${
              perfume.storageEstimate.quotaMb ? ` / ${perfume.storageEstimate.quotaMb} MB` : ""
            }`,
          },
        ]
      : []),
  ];

  const timingRows = [
    { label: "زمان کل بارگذاری", value: formatMsValue(nav?.totalTime) },
    { label: "TTFB شبکه", value: formatMsValue(nav?.timeToFirstByte) },
    { label: "زمان دریافت (Fetch)", value: formatMsValue(nav?.fetchTime) },
    { label: "دانلود سند", value: formatMsValue(nav?.downloadTime) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">
          پایش بلادرنگ زمان‌بندی و مارک‌های Perfume.js
        </span>
        <button
          type="button"
          onClick={() => void handleRunProbe()}
          disabled={probing}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent3 bg-accent3/10 px-2.5 text-xs font-medium text-accent3 transition-colors hover:bg-accent3/20 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer"
        >
          <Play aria-hidden="true" className="size-3.5" />
          <span>{probing ? "در حال سنجش…" : "ثبت سنجش لحظه‌ای"}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {timingRows.map((row) => (
          <div
            key={row.label}
            className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2.5 text-right"
          >
            <span className="block text-[11px] text-text-secondary">{row.label}</span>
            <span
              className="mt-1 block font-mono text-xs font-semibold tabular-nums text-text-primary"
              dir="ltr"
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      <div className="divide-y divide-border-color/70 rounded-lg border border-border-color/80 bg-bg-main/70 px-3">
        {profileRows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 py-2 text-xs">
            <span className="text-text-secondary">{row.label}</span>
            <span
              className={`font-medium text-text-primary ${row.rtl ? "" : "font-mono tabular-nums"}`}
              dir={row.rtl ? "rtl" : "ltr"}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      {perfume.customMeasures.length > 0 || perfume.metrics.length > 0 ? (
        <div className="space-y-1.5 rounded-lg border border-border-color/80 bg-bg-main/70 p-2.5">
          <span className="block text-[11px] font-medium text-text-secondary">
            آخرین مارک‌ها و رویدادهای ثبت‌شده
          </span>
          <div className="divide-y divide-border-color/50">
            {perfume.customMeasures.slice(0, 4).map((measure) => (
              <div
                key={`${measure.name}-${measure.timestamp}`}
                className="flex items-center justify-between gap-2 py-1.5 font-mono text-[11px]"
                dir="ltr"
              >
                <span className="truncate text-text-secondary">{measure.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-accent3">
                  {measure.durationMs} ms
                </span>
              </div>
            ))}
            {perfume.metrics.slice(0, 5).map((entry) => (
              <div
                key={`${entry.name}-${entry.timestamp}`}
                className="flex items-center justify-between gap-2 py-1.5 font-mono text-[11px]"
                dir="ltr"
              >
                <span className="truncate text-text-secondary">{entry.name}</span>
                <span className="shrink-0 font-medium tabular-nums text-text-primary">
                  {entry.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
