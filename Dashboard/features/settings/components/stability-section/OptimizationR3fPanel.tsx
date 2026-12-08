"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { Play, X } from "@/components/ui/hugeicons-groups/shell";
import {
  probeWebglCapability,
  type WebglCapabilityProfile,
} from "@/features/iot/components/spatial/spatialWebglProbe";
import type { R3fRendererStats } from "./SpatialR3fDiagnosticsCanvas";

const SpatialR3fDiagnosticsCanvas = dynamic(() => import("./SpatialR3fDiagnosticsCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-52 items-center justify-center rounded-xl border border-border-color bg-bg-main text-xs text-text-muted sm:h-56">
      در حال آماده‌سازی موتور سه‌بعدی React Three Fiber…
    </div>
  ),
});

interface OptimizationR3fPanelProps {
  isDark: boolean;
  animationsEnabled: boolean;
}

export default function OptimizationR3fPanel({
  isDark,
  animationsEnabled,
}: OptimizationR3fPanelProps) {
  const [capability, setCapability] = useState<WebglCapabilityProfile | null>(null);
  const [canvasActive, setCanvasActive] = useState(false);
  const [stats, setStats] = useState<R3fRendererStats | null>(null);

  useEffect(() => {
    setCapability(probeWebglCapability());
  }, []);

  const handleStats = useCallback((nextStats: R3fRendererStats) => {
    setStats(nextStats);
  }, []);

  const handleToggleCanvas = () => {
    setCanvasActive((prev) => {
      if (prev) setStats(null);

      return !prev;
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">
          آزمون گرافیک سه‌بعدی و رندر WebGL با React Three Fiber
        </span>
        {capability?.supported ? (
          <button
            type="button"
            onClick={handleToggleCanvas}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-pointer ${
              canvasActive
                ? "border-border-color bg-bg-main text-text-primary hover:bg-card-hover-bg"
                : "border-accent3 bg-accent3/10 text-accent3 hover:bg-accent3/20"
            }`}
          >
            {canvasActive ? (
              <>
                <X aria-hidden="true" className="size-3.5" />
                <span>بستن صحنه سه‌بعدی</span>
              </>
            ) : (
              <>
                <Play aria-hidden="true" className="size-3.5" />
                <span>اجرای آزمون سه‌بعدی</span>
              </>
            )}
          </button>
        ) : null}
      </div>

      {capability ? (
        <div className="divide-y divide-border-color/70 rounded-lg border border-border-color/80 bg-bg-main/70 px-3">
          <div className="flex items-center justify-between gap-3 py-2 text-xs">
            <span className="text-text-secondary">نسخه WebGL / شتاب‌دهی</span>
            <span className="font-medium text-text-primary">
              {capability.supported
                ? `${capability.webglVersion} · ${
                    capability.isSoftwareGl ? "رندر نرم‌افزاری" : "شتاب سخت‌افزاری"
                  }`
                : "پشتیبانی‌نشده"}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3 py-2 text-xs">
            <span className="shrink-0 text-text-secondary">پردازنده گرافیکی</span>
            <span
              className="min-w-0 truncate text-left font-mono text-[11px] font-medium text-text-primary"
              dir="ltr"
            >
              {capability.renderer}
            </span>
          </div>
          {capability.maxTextureSize ? (
            <div className="flex items-center justify-between gap-3 py-2 text-xs">
              <span className="text-text-secondary">حداکثر ابعاد بافت (Texture)</span>
              <span className="font-mono font-medium tabular-nums text-text-primary" dir="ltr">
                {capability.maxTextureSize} px
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {canvasActive && capability?.supported ? (
        <div className="space-y-2.5">
          <SpatialR3fDiagnosticsCanvas
            isDark={isDark}
            animationsEnabled={animationsEnabled}
            capability={capability}
            onStats={handleStats}
          />
          {stats ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2 text-right">
                <span className="block text-[10px] text-text-muted">نرخ فریم / زمان</span>
                <span
                  className="mt-0.5 block font-mono text-xs font-semibold tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {stats.fps !== null
                    ? `${stats.fps} FPS`
                    : stats.frameloop === "demand"
                      ? "Demand"
                      : "—"}
                </span>
              </div>
              <div className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2 text-right">
                <span className="block text-[10px] text-text-muted">Draw Calls / مثلث</span>
                <span
                  className="mt-0.5 block font-mono text-xs font-semibold tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {stats.drawCalls} / {stats.triangles}
                </span>
              </div>
              <div className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2 text-right">
                <span className="block text-[10px] text-text-muted">حافظه هندسه / بافت</span>
                <span
                  className="mt-0.5 block font-mono text-xs font-semibold tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {stats.geometries}G · {stats.textures}T
                </span>
              </div>
              <div className="rounded-lg border border-border-color/80 bg-bg-main/70 p-2 text-right">
                <span className="block text-[10px] text-text-muted">نسبت پیکسل (DPR)</span>
                <span
                  className="mt-0.5 block font-mono text-xs font-semibold tabular-nums text-text-primary"
                  dir="ltr"
                >
                  {stats.dpr}x
                </span>
              </div>
            </div>
          ) : null}
          <p className="text-[11px] leading-5 text-text-muted">
            برای بررسی پاسخ‌دهی دوربین می‌توانید مدل را بکشید؛ این ماژول فقط هنگام اجرا بارگذاری
            می‌شود.
          </p>
        </div>
      ) : null}
    </div>
  );
}
