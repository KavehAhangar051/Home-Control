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
    title: "HugeIcons",
    description: "پک فعلی پروژه",
    isDefault: true,
  },
  {
    id: "blockprint",
    title: "Blockprint",
    description: "سبک آیکون Blockprint",
  },
  {
    id: "inkbrush",
    title: "Inkbrush",
    description: "سبک آیکون Inkbrush",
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
