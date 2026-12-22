"use client";

import { useMemo } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface DashboardChartColors {
  accent: string;
  accentSecondary: string;
  success: string;
}

function readTokenColor(token: string, fallback: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") return fallback;

  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (!raw) return fallback;

  const probe = document.createElement("canvas");
  const ctx = probe.getContext("2d");
  if (!ctx) return raw;

  ctx.fillStyle = fallback;
  ctx.fillStyle = raw;
  return ctx.fillStyle;
}

/**
 * Resolves live dashboard CSS tokens into concrete colors for EvilCharts `ChartConfig`
 * so analytics charts always follow dark/light mode and user-customized accent colors.
 */
export function useDashboardChartColors(): DashboardChartColors {
  const isDark = useIoTStore((state) => state.isDark);
  const accent3 = useIoTStore((state) => state.accent3);
  const accent4 = useIoTStore((state) => state.accent4);

  return useMemo(() => {
    void isDark;
    void accent3;
    void accent4;

    return {
      accent: readTokenColor("--accent3", isDark ? "#ededed" : "#141415"),
      accentSecondary: readTokenColor("--accent4", "#60a5fa"),
      success: readTokenColor("--success", "#22c55e"),
    };
  }, [accent3, accent4, isDark]);
}

