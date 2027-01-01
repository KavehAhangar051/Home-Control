import { type D2IconPackId, isD2IconPackId, type SolarIconStyle } from "@/lib/d2IconPacks";

/** Available icon packs for the dashboard appearance preference. */
export type DashboardIconStyle =
  | "hugeicons"
  | "lucide"
  | "tabler"
  | "phosphor"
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
    id: "pixelarticons",
    title: "Pixelarticons",
    description: "آیکون‌های پیکسلی متن‌باز Pixelarticons",
  },
  {
    id: "solar",
    title: "Solar",
    description: "آیکون‌های متن‌باز Solar",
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
export type DashboardIconVariant =
  | "auto"
  | "thin"
  | "light"
  | "line"
  | "bold"
  | "fill"
  | "duotone"
  | "broken"
  | "bold-duotone";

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

export const SOLAR_ICON_VARIANT_OPTIONS: readonly DashboardIconVariantOption[] = [
  {
    id: "line",
    title: "خطی",
    description: "آیکون‌های خطی Solar (Linear)",
  },
  {
    id: "duotone",
    title: "خطی دولایه",
    description: "آیکون‌های خطی دولایهٔ Solar (Line Duotone)",
  },
  {
    id: "broken",
    title: "خطی شکسته",
    description: "آیکون‌های خطی شکستهٔ Solar (Broken)",
  },
  {
    id: "bold",
    title: "ضخیم",
    description: "آیکون‌های ضخیم Solar (Bold)",
  },
  {
    id: "bold-duotone",
    title: "ضخیم دولایه",
    description: "آیکون‌های ضخیم دولایهٔ Solar (Bold Duotone)",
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
    value === "duotone" ||
    value === "broken" ||
    value === "bold-duotone"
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
  if (style === "solar") return SOLAR_ICON_VARIANT_OPTIONS;
  return [];
}

/** Maps a stored variant to the choice the selected pack shows as active. */
export function resolveDashboardIconVariantForStyle(
  style: DashboardIconStyle,
  variant: DashboardIconVariant,
): DashboardIconVariant {
  const options = getDashboardIconVariantOptions(style);

  return options.some((option) => option.id === variant)
    ? variant
    : (options[0]?.id ?? DEFAULT_DASHBOARD_ICON_VARIANT);
}

type PhosphorWeight = "thin" | "light" | "regular" | "bold" | "fill" | "duotone";

/** Picks the native Phosphor weight for the selected variant; `auto` fills active controls. */
export function resolvePhosphorIconWeight(
  variant: DashboardIconVariant,
  isActive: boolean,
): PhosphorWeight {
  if (variant === "auto") return isActive ? "fill" : "regular";
  if (
    variant === "thin" ||
    variant === "light" ||
    variant === "bold" ||
    variant === "fill" ||
    variant === "duotone"
  ) {
    return variant;
  }

  return "regular";
}

/** Picks the native Solar style for the selected variant; unknown variants use Linear. */
export function resolveSolarIconStyle(variant: DashboardIconVariant): SolarIconStyle {
  if (variant === "duotone") return "line-duotone";
  if (variant === "broken" || variant === "bold" || variant === "bold-duotone") return variant;

  return "linear";
}

const LEGACY_SOLAR_STYLE_VARIANTS: Readonly<Record<string, DashboardIconVariant>> = {
  "solar-linear": "line",
  "solar-line-duotone": "duotone",
  "solar-broken": "broken",
  "solar-bold": "bold",
  "solar-bold-duotone": "bold-duotone",
};

/** Maps the old per-style Solar pack ids to the variant of the unified Solar pack. */
export function resolveLegacySolarIconVariant(
  value: string | null | undefined,
): DashboardIconVariant | undefined {
  return typeof value === "string" ? LEGACY_SOLAR_STYLE_VARIANTS[value] : undefined;
}

/** Resolves persisted dashboard icon styles safely. */
export function resolveDashboardIconStyle(value: string | null | undefined): DashboardIconStyle {
  if (typeof value === "string" && resolveLegacySolarIconVariant(value) !== undefined) {
    return "solar";
  }

  if (
    value === "hugeicons" ||
    value === "lucide" ||
    value === "tabler" ||
    value === "phosphor" ||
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
