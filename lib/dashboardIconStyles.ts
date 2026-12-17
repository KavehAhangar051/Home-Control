/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle = "hugeicons" | "lucide";

export interface DashboardIconStyleOption {
  id: DashboardIconStyle;
  title: string;
  description: string;
  isDefault?: boolean;
}

export const DEFAULT_DASHBOARD_ICON_STYLE: DashboardIconStyle = "hugeicons";

export const DASHBOARD_ICON_STYLE_OPTIONS: readonly DashboardIconStyleOption[] = [
  {
    id: "hugeicons",
    title: "Hugeicons",
    description: "مجموعهٔ فعلی آیکون‌های داشبورد",
    isDefault: true,
  },
  {
    id: "lucide",
    title: "Lucide",
    description: "آیکون‌های متن‌باز Lucide در همهٔ بخش‌های داشبورد",
  },
] as const;

/** Resolves persisted values safely; old preview-only Koboyo choices migrate to Lucide. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (value === "lucide" || value === "blockprint" || value === "inkbrush") return "lucide";
  return DEFAULT_DASHBOARD_ICON_STYLE;
}
