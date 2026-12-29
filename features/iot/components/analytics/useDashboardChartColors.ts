"use client";

import { useMemo } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface DashboardChartColors {
  accent: string;
  accentSecondary: string;
  success: string;
  /** Theme border, used for chart grid lines. */
  border: string;
  /** Theme muted text, used for axis labels. */
  muted: string;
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

/**
 * Chart strokes are painted by canvas, which never inherits theme classes, so a
 * token sampled before the theme applied — or one that resolves to a CSS variable
 * reference — would leave a white line on a white card. Lightness is checked
 * against the active mode and a readable accent is substituted when it fails.
 */
function ensureSeriesContrast(color: string, isDark: boolean, fallback: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  const hex = match?.[1];
  if (!hex) return fallback;

  const value = Number.parseInt(hex, 16);
  const red = ((value >> 16) & 255) / 255;
  const green = ((value >> 8) & 255) / 255;
  const blue = (value & 255) / 255;
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const hasContrast = isDark ? luminance > 0.45 : luminance < 0.75;

  return hasContrast ? color : fallback;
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

    const accentFallback = isDark ? "#ededed" : "#141415";

    return {
      accent: ensureSeriesContrast(
        readTokenColor("--accent3", accentFallback),
        isDark,
        accentFallback,
      ),
      accentSecondary: readTokenColor("--accent4", "#60a5fa"),
      success: readTokenColor("--success", "#22c55e"),
      border: readTokenColor("--border-color", isDark ? "#262626" : "#e5e5e5"),
      muted: readTokenColor("--text-muted", isDark ? "#8f8f8f" : "#6b6b6b"),
      fontFamily: readActiveFontFamily(),
    };
  }, [accent3, accent4, isDark, selectedFont]);
}
