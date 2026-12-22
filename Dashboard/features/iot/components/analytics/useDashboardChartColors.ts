"use client";

import { useMemo } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface DashboardChartColors {
  accent: string;
  accentSecondary: string;
  success: string;
  fontFamily: string;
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

function readActiveFontFamily(): string {
  if (typeof window === "undefined" || typeof document === "undefined") return "inherit";

  return getComputedStyle(document.body).fontFamily || "inherit";
}

/**
 * Resolves live dashboard CSS tokens and selected font family for EvilCharts
 * so analytics charts follow theme changes and user font selection automatically.
 */
export function useDashboardChartColors(): DashboardChartColors {
  const isDark = useIoTStore((state) => state.isDark);
  const accent3 = useIoTStore((state) => state.accent3);
  const accent4 = useIoTStore((state) => state.accent4);
  const selectedFont = useIoTStore((state) => state.selectedFont);

  return useMemo(() => {
    void isDark;
    void accent3;
    void accent4;
    void selectedFont;

    return {
      accent: readTokenColor("--accent3", isDark ? "#ededed" : "#141415"),
      accentSecondary: readTokenColor("--accent4", "#60a5fa"),
      success: readTokenColor("--success", "#22c55e"),
      fontFamily: readActiveFontFamily(),
    };
  }, [accent3, accent4, isDark, selectedFont]);
}
