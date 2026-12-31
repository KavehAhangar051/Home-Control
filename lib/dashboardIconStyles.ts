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

/** Rendering choices for the selected icon pack. */
export type DashboardIconVariant = "auto" | "thin" | "light" | "line" | "bold" | "fill" | "duotone";

export interface DashboardIconVariantOption {
  id: DashboardIconVariant;
  title: string;
  description: string;
}

export const DEFAULT_DASHBOARD_ICON_VARIANT: DashboardIconVariant = "auto";

export const DASHBOARD_ICON_VARIANT_OPTIONS: readonly DashboardIconVariantOption[] = [
  {
    id: "auto",
    title: "خودکار",
    description: "معمولی خطی، انتخاب‌شده توپر",
  },
  {
    id: "thin",
    title: "نازک",
    description: "همهٔ آیکون‌ها با خط نازک",
  },
  {
    id: "light",
    title: "سبک",
    description: "همهٔ آیکون‌ها با خط سبک‌تر",
  },
  {
    id: "line",
    title: "خطی",
    description: "همهٔ آیکون‌ها خطی",
  },
  {
    id: "bold",
    title: "ضخیم",
    description: "همهٔ آیکون‌ها با خط ضخیم‌تر",
  },
  {
    id: "fill",
    title: "توپر",
    description: "همهٔ آیکون‌ها توپر",
  },
  {
    id: "duotone",
    title: "دو رنگ",
    description: "همهٔ آیکون‌ها دو رنگ",
  },
] as const;

/** Resolves persisted icon variant values safely. */
export function resolveDashboardIconVariant(
  value: string | null | undefined,
): DashboardIconVariant {
  if (
    value === "auto" ||
    value === "thin" ||
    value === "light" ||
    value === "line" ||
    value === "bold" ||
    value === "fill" ||
    value === "duotone"
  ) {
    return value;
  }

  return DEFAULT_DASHBOARD_ICON_VARIANT;
}

type PhosphorWeight = "thin" | "light" | "regular" | "bold" | "fill" | "duotone";

/** Picks the native Phosphor weight for the selected variant; `auto` fills active controls. */
export function resolvePhosphorIconWeight(
  variant: DashboardIconVariant,
  isActive: boolean,
): PhosphorWeight {
  if (variant === "auto") return isActive ? "fill" : "regular";
  if (variant === "line") return "regular";

  return variant;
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
