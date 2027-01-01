import type { IconComponent } from "@icons-d2/react";
import { SOLAR_BOLD_DUOTONE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-bold-duotone-icons";
import { SOLAR_BOLD_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-bold-icons";
import { SOLAR_BROKEN_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-broken-icons";
import { SOLAR_LINE_DUOTONE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-line-duotone-icons";
import { SOLAR_LINEAR_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-linear-icons";
import { STICKER_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-sticker-icons";
import { VADIVAM_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-vadivam-icons";
import { type DashboardIconVariant, resolveSolarIconStyle } from "@/lib/dashboardIconStyles";
import type { D2IconPackId, SolarIconStyle } from "@/lib/d2IconPacks";

type D2DashboardIconRegistry = Readonly<Record<string, IconComponent>>;

const SOLAR_DASHBOARD_ICONS_BY_STYLE: Readonly<Record<SolarIconStyle, D2DashboardIconRegistry>> = {
  linear: SOLAR_LINEAR_ICONS_BY_HUGEICON_NAME,
  "line-duotone": SOLAR_LINE_DUOTONE_ICONS_BY_HUGEICON_NAME,
  broken: SOLAR_BROKEN_ICONS_BY_HUGEICON_NAME,
  bold: SOLAR_BOLD_ICONS_BY_HUGEICON_NAME,
  "bold-duotone": SOLAR_BOLD_DUOTONE_ICONS_BY_HUGEICON_NAME,
};

const D2_DASHBOARD_ICONS_BY_STYLE: Readonly<
  Record<Exclude<D2IconPackId, "solar">, D2DashboardIconRegistry>
> = {
  sticker: STICKER_ICONS_BY_HUGEICON_NAME,
  vadivam: VADIVAM_ICONS_BY_HUGEICON_NAME,
};

/** Picks the D2 glyph for a dashboard icon name in the selected D2 pack. */
export function getD2DashboardIcon(
  style: D2IconPackId,
  name: string,
  variant: DashboardIconVariant = "auto",
): IconComponent | undefined {
  const registry =
    style === "solar"
      ? SOLAR_DASHBOARD_ICONS_BY_STYLE[resolveSolarIconStyle(variant)]
      : D2_DASHBOARD_ICONS_BY_STYLE[style];

  return Object.hasOwn(registry, name) ? registry[name] : undefined;
}
