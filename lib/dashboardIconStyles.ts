/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle = "hugeicons" | "blockprint" | "inkbrush";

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
    title: "پیش‌فرض",
    description: "مجموعهٔ فعلی آیکون‌های داشبورد",
    isDefault: true,
  },
  {
    id: "blockprint",
    title: "استایل چاپی",
    description: "نمونهٔ آیکون خانه از مجموعهٔ چاپی",
  },
  {
    id: "inkbrush",
    title: "استایل قلم‌مو",
    description: "نمونهٔ آیکون خانه از مجموعهٔ قلم‌مو",
  },
] as const;

const VALID_DASHBOARD_ICON_STYLES = new Set<string>(
  DASHBOARD_ICON_STYLE_OPTIONS.map((option) => option.id),
);

/** Resolves persisted values safely, falling back to the existing project icon pack. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (value !== null && value !== undefined && VALID_DASHBOARD_ICON_STYLES.has(value)) {
    // SAFETY: membership is verified against DASHBOARD_ICON_STYLE_OPTIONS ids
    return value as DashboardIconStyle;
  }

  return DEFAULT_DASHBOARD_ICON_STYLE;
}
