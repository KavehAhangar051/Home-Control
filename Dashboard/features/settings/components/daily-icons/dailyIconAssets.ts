import type { DailyIconAssignment } from "@/features/iot/hooks/store/dailyIcons";

export const DAILY_ICON_PRESETS = [
  { id: "mandala", name: "ماندالای زرین", path: "/icons/daily-defaults/mandala.webp" },
  { id: "lion-compass", name: "شیر و خورشید", path: "/icons/daily-defaults/lion-compass.webp" },
  { id: "lion-sun", name: "شیر و چهره خورشید", path: "/icons/daily-defaults/lion-sun.webp" },
  { id: "faravahar", name: "فروهر", path: "/icons/daily-defaults/faravahar.webp" },
] as const;

export type DailyIconPresetId = (typeof DAILY_ICON_PRESETS)[number]["id"];

export function getDailyIconPreset(id: string) {
  return DAILY_ICON_PRESETS.find((preset) => preset.id === id);
}

export function getDailyIconPresetUrl(id: string): string | null {
  const preset = getDailyIconPreset(id);
  if (!preset) return null;

  const basePath =
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/Home-Control-Dashboard")
      ? "/Home-Control-Dashboard"
      : "";

  return basePath + preset.path;
}

export function createPresetAssignment(id: DailyIconPresetId): DailyIconAssignment {
  const preset = getDailyIconPreset(id);
  if (!preset) throw new Error("تصویر پیش‌فرض معتبر نیست.");

  return {
    assetId: id,
    source: "preset",
    mimeType: "image/webp",
    name: preset.name,
  };
}
