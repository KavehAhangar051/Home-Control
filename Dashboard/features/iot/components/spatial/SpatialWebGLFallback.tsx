"use client";

/**
 * @file features/iot/components/spatial/SpatialWebGLFallback.tsx
 * @description Graceful, non-crashing fallback panel rendered when WebGL is unavailable,
 * fails initialization, or loses its GPU context in 3D Spatial View.
 */

import {
  AlertTriangle,
  LayoutGrid,
  Network,
  RefreshCw,
} from "@/components/ui/dashboard-direct-icons";
import React from "react";
import type { WorkspaceDisplayMode } from "@/features/iot/hooks/store/types";

export type SpatialWebGLFailureReason = "unsupported" | "context-lost" | "init-error";

interface SpatialWebGLFallbackProps {
  reason: SpatialWebGLFailureReason;
  onRetry: () => void;
  onSwitchMode: (mode: WorkspaceDisplayMode) => void;
}

const REASON_COPY: Record<SpatialWebGLFailureReason, { title: string; description: string }> = {
  unsupported: {
    title: "شتاب‌دهنده سه‌بعدی (WebGL) در این مرورگر در دسترس نیست",
    description:
      "مرورگر یا دستگاه فعلی از WebGL پشتیبانی نمی‌کند یا شتاب‌دهی سخت‌افزاری خاموش است. برای ادامه بدون از دست رفتن اطلاعات، نمای بوم آزاد دوبعدی یا شبکه‌ای را انتخاب کن.",
  },
  "context-lost": {
    title: "ارتباط گرافیکی سه‌بعدی موقتاً قطع شد",
    description:
      "ارتباط مرورگر با GPU قطع شد (WebGL Context Lost). فضای سه‌بعدی را دوباره بارگذاری کن یا به نمای بوم آزاد دوبعدی برو.",
  },
  "init-error": {
    title: "خطا در راه‌اندازی موتور فضای سه‌بعدی",
    description:
      "ایجاد صحنه سه‌بعدی با خطا مواجه شد. سایر بخش‌های داشبورد و کنترل دستگاه‌ها کاملاً فعال هستند.",
  },
};

export default React.memo(function SpatialWebGLFallback({
  reason,
  onRetry,
  onSwitchMode,
}: SpatialWebGLFallbackProps) {
  const copy = REASON_COPY[reason];

  return (
    <div
      dir="rtl"
      role="alert"
      className="flex size-full min-h-[320px] flex-1 items-center justify-center bg-bg-main p-4 sm:p-6"
    >
      <div className="w-full max-w-md rounded-2xl border border-border-color bg-card-bg-solid p-6 text-start shadow-lg">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-warning/35 bg-warning-soft text-warning">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <h2 className="heading-panel font-sans">{copy.title}</h2>
        </div>

        <p className="mb-6 text-xs leading-6 text-text-secondary sm:text-sm">{copy.description}</p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-accent3 px-3.5 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90"
          >
            <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
            <span>تلاش مجدد سه‌بعدی</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchMode("canvas")}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border-color bg-secondary px-3 text-xs font-medium text-text-primary transition-colors hover:border-accent3"
          >
            <Network className="size-3.5 shrink-0" aria-hidden="true" />
            <span>بوم آزاد دوبعدی</span>
          </button>

          <button
            type="button"
            onClick={() => onSwitchMode("grid")}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-border-color bg-secondary px-3 text-xs font-medium text-text-primary transition-colors hover:border-accent3"
          >
            <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
            <span>نمای شبکه‌ای</span>
          </button>
        </div>
      </div>
    </div>
  );
});
