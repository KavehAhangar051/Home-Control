"use client";

import type { DashboardPerfSnapshot } from "@/lib/perfObserver";
import type {
  WebVitalName,
  WebVitalRating,
  WebVitalRecord,
  WebVitalsSnapshot,
} from "@/lib/webVitalsMonitor";

interface OptimizationVitalsPanelProps {
  vitals: WebVitalsSnapshot;
  perfReport: DashboardPerfSnapshot | null;
}

const VITAL_ORDER: readonly {
  name: WebVitalName;
  label: string;
  unit: "ms" | "";
}[] = [
  { name: "LCP", label: "بزرگ‌ترین رندر محتوا", unit: "ms" },
  { name: "INP", label: "پاسخ به تعامل", unit: "ms" },
  { name: "CLS", label: "پایداری چیدمان", unit: "" },
  { name: "FCP", label: "نخستین رندر محتوا", unit: "ms" },
  { name: "TTFB", label: "زمان اولین بایت", unit: "ms" },
];

function getRatingMeta(rating: WebVitalRating): { label: string; className: string } {
  if (rating === "good") {
    return {
      label: "مطلوب",
      className: "border-success/40 bg-success/10 text-success",
    };
  }

  if (rating === "needs-improvement") {
    return {
      label: "قابل بهبود",
      className: "border-warning/40 bg-warning/10 text-warning",
    };
  }

  return {
    label: "ضعیف",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
  };
}

function formatVitalValue(record: WebVitalRecord | null, unit: "ms" | ""): string {
  if (!record) return "—";

  if (unit === "ms") return `${Math.round(record.value)} ms`;

  return record.value.toFixed(3);
}

export default function OptimizationVitalsPanel({
  vitals,
  perfReport,
}: OptimizationVitalsPanelProps) {
  const frameBudget = perfReport?.frameBudget;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {VITAL_ORDER.map(({ name, label, unit }) => {
          const record = vitals.metrics[name];
          const ratingMeta = record ? getRatingMeta(record.rating) : null;

          return (
            <div
              key={name}
              className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2.5 text-right"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold text-text-primary">{label}</span>
                  <span className="font-mono text-[10px] text-text-muted" dir="ltr">
                    {name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {ratingMeta ? (
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${ratingMeta.className}`}
                    >
                      {ratingMeta.label}
                    </span>
                  ) : null}
                  <span
                    className="font-mono text-xs font-semibold tabular-nums text-text-primary"
                    dir="ltr"
                  >
                    {formatVitalValue(record, unit)}
                  </span>
                </div>
              </div>
              {record?.detail || record?.target ? (
                <div
                  className="mt-1.5 space-y-0.5 border-t border-border-color/50 pt-1.5 font-mono text-[10px] text-text-muted"
                  dir="ltr"
                >
                  {record.detail ? <p className="truncate">{record.detail}</p> : null}
                  {record.target ? <p className="truncate opacity-80">{record.target}</p> : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {frameBudget ? (
        <div className="divide-y divide-border-color/70 rounded-lg border border-border-color/80 bg-bg-main/70 px-3">
          <div className="flex items-center justify-between gap-2 py-2 text-xs">
            <span className="text-text-secondary">نرخ تازه‌سازی / میانگین فریم</span>
            <span className="font-mono font-medium tabular-nums text-text-primary" dir="ltr">
              {frameBudget.refreshRateHz !== null
                ? `${Math.round(frameBudget.refreshRateHz)} Hz`
                : "—"}
              {" · "}
              {frameBudget.averageFrameMs !== null
                ? `${frameBudget.averageFrameMs.toFixed(1)} ms`
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-2 text-xs">
            <span className="text-text-secondary">فریم P95 / افت فریم</span>
            <span className="font-mono font-medium tabular-nums text-text-primary" dir="ltr">
              {frameBudget.p95FrameMs !== null ? `${frameBudget.p95FrameMs.toFixed(1)} ms` : "—"}
              {" · "}
              {frameBudget.droppedFrameCount}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-2 text-xs">
            <span className="text-text-secondary">فریم‌های طولانی (LoAF)</span>
            <span className="font-mono font-medium tabular-nums text-text-primary" dir="ltr">
              {perfReport?.loafCount ?? 0}
              {perfReport?.loafWorstMs !== null && perfReport?.loafWorstMs !== undefined
                ? ` · max ${Math.round(perfReport.loafWorstMs)} ms`
                : ""}
            </span>
          </div>
        </div>
      ) : null}

      <p className="text-[11px] leading-5 text-text-muted">
        شاخص‌های INP و CLS پس از نخستین تعامل یا تغییر چیدمان در همین نشست ثبت می‌شوند.
      </p>
    </div>
  );
}
