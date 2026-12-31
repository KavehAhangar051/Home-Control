import { type D2IconPackId, isD2IconPackId } from "@/lib/d2IconPacks";

/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle =
  | "hugeicons"
  | "lucide"
  | "tabler"
  | "phosphor"
  | "fontawesome"
  | "pixelarticons"
  | "inkbrush"
  | "blockprint"
  | "original"
  | "geometric"
  | "stick"
  | "cartoon"
  | "solid"
  | D2IconPackId;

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
    id: "fontawesome",
    title: "Font Awesome",
    description: "آیکون‌های رایگان Font Awesome با استایل Solid و Regular",
  },
  {
    id: "pixelarticons",
    title: "Pixelarticons",
    description: "آیکون‌های پیکسلی متن‌باز Pixelarticons",
  },
  {
    id: "solar-linear",
    title: "Solar Linear",
    description: "آیکون‌های خطی Solar",
  },
  {
    id: "solar-line-duotone",
    title: "Solar Line Duotone",
    description: "آیکون‌های خطی دولایهٔ Solar",
  },
  {
    id: "solar-line-dual",
    title: "Solar Line Dual",
    description: "آیکون‌های خطی دورنگ Solar",
  },
  {
    id: "solar-broken",
    title: "Solar Broken",
    description: "آیکون‌های خطی شکستهٔ Solar",
  },
  {
    id: "solar-outline",
    title: "Solar Outline",
    description: "آیکون‌های دورخطی Solar",
  },
  {
    id: "solar-bold",
    title: "Solar Bold",
    description: "آیکون‌های ضخیم Solar",
  },
  {
    id: "solar-bold-duotone",
    title: "Solar Bold Duotone",
    description: "آیکون‌های ضخیم دولایهٔ Solar",
  },
  {
    id: "sticker",
    title: "Sticker",
    description: "آیکون‌های رنگی و برچسبی Sticker",
  },
  {
    id: "vadivam",
    title: "Vadivam",
    description: "آیکون‌های دورخطی و متن‌باز Vadivam",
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
  {
    id: "original",
    title: "Original",
    description: "آیکون‌های اصیل و سادهٔ Koboyo",
  },
  {
    id: "geometric",
    title: "Geometric",
    description: "آیکون‌های هندسی و منظم از Koboyo",
  },
  {
    id: "stick",
    title: "Stick Figure",
    description: "آیکون‌های آدم‌خطی از Koboyo",
  },
  {
    id: "cartoon",
    title: "Cartoon",
    description: "آیکون‌های کارتونی از Koboyo",
  },
  {
    id: "solid",
    title: "Solid",
    description: "آیکون‌های توپر و ساده از Koboyo",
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

/** Picks the rendering choices that the selected pack can actually render. */
export function getDashboardIconVariantOptions(
  style: DashboardIconStyle,
): readonly DashboardIconVariantOption[] {
  if (style === "phosphor") return DASHBOARD_ICON_VARIANT_OPTIONS;
  if (style === "fontawesome") {
    return DASHBOARD_ICON_VARIANT_OPTIONS.filter(
      (option) => option.id === "auto" || option.id === "line" || option.id === "fill",
    );
  }
  return [];
}

/** Maps a stored variant to the choice the selected pack shows as active. */
export function resolveDashboardIconVariantForStyle(
  style: DashboardIconStyle,
  variant: DashboardIconVariant,
): DashboardIconVariant {
  return getDashboardIconVariantOptions(style).some((option) => option.id === variant)
    ? variant
    : DEFAULT_DASHBOARD_ICON_VARIANT;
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

export type FontAwesomeIconStyle = "solid" | "regular";

/** Picks the native Font Awesome Free style; `auto` outlines inactive controls and fills active ones. */
export function resolveFontAwesomeIconStyle(
  variant: DashboardIconVariant,
  isActive: boolean,
  hasRegular: boolean,
): FontAwesomeIconStyle {
  const effectiveVariant =
    variant === "line" || variant === "fill" ? variant : DEFAULT_DASHBOARD_ICON_VARIANT;

  if (!hasRegular || effectiveVariant === "fill") return "solid";
  if (effectiveVariant === "line") return "regular";
  return isActive ? "solid" : "regular";
}

/** Resolves persisted dashboard icon styles safely. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (
    value === "hugeicons" ||
    value === "lucide" ||
    value === "tabler" ||
    value === "phosphor" ||
    value === "fontawesome" ||
    value === "pixelarticons" ||
    value === "inkbrush" ||
    value === "blockprint" ||
    value === "original" ||
    value === "geometric" ||
    value === "stick" ||
    value === "cartoon" ||
    value === "solid" ||
    (typeof value === "string" && isD2IconPackId(value))
  ) {
    return value;
  }

  return DEFAULT_DASHBOARD_ICON_STYLE;
}
