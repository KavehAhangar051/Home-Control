/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle = "hugeicons" | "lucide" | "tabler" | "phosphor" | "inkbrush";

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
  {
    id: "tabler",
    title: "Tabler Icons",
    description: "آیکون‌های دورخطی و متن‌باز Tabler",
  },
  {
    id: "phosphor",
    title: "Phosphor",
    description: "مجموعهٔ متن‌باز آیکون‌های Phosphor",
  },
  {
    id: "inkbrush",
    title: "Inkbrush",
    description: "خطوط آزاد با جلوهٔ قلم‌مو از Koboyo",
  },
] as const;

/** Resolves persisted values safely; the retired Blockprint choice migrates to Lucide. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (value === "lucide" || value === "tabler" || value === "phosphor" || value === "inkbrush") {
    return value;
  }
  if (value === "blockprint") return "lucide";
  return DEFAULT_DASHBOARD_ICON_STYLE;
}
