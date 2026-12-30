/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle =
  "hugeicons" | "lucide" | "tabler" | "phosphor" | "inkbrush" | "blockprint";

export interface DashboardIconStyleOption {
  id: DashboardIconStyle;
  title: string;
  description: string;
  isDefault?: boolean;
}

export const DEFAULT_DASHBOARD_ICON_STYLE: DashboardIconStyle = "phosphor";

export const DASHBOARD_ICON_STYLE_OPTIONS: readonly DashboardIconStyleOption[] = [
  {
    id: "hugeicons",
    title: "Hugeicons",
    description: "آیکون‌های متحرک Hugeicons",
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
    isDefault: true,
  },
  {
    id: "inkbrush",
    title: "Inkbrush",
    description: "خطوط آزاد با جلوهٔ قلم‌مو از Koboyo",
  },
  {
    id: "blockprint",
    title: "Blockprint",
    description: "نقوش پرکنتراست با حس چاپ چوبی از Koboyo",
  },
] as const;

/** Line packs render a filled glyph when their control is selected. */
export function isLineDashboardIconStyle(style: DashboardIconStyle): boolean {
  return style === "hugeicons" || style === "lucide" || style === "tabler" || style === "phosphor";
}

/** Resolves persisted dashboard icon styles safely. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (
    value === "hugeicons" ||
    value === "lucide" ||
    value === "tabler" ||
    value === "phosphor" ||
    value === "inkbrush" ||
    value === "blockprint"
  ) {
    return value;
  }

  return DEFAULT_DASHBOARD_ICON_STYLE;
}
