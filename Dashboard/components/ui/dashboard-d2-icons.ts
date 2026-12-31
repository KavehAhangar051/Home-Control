import type { IconComponent } from "@icons-d2/react";
import { SOLAR_BOLD_DUOTONE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-bold-duotone-icons";
import { SOLAR_BOLD_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-bold-icons";
import { SOLAR_BROKEN_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-broken-icons";
import { SOLAR_LINE_DUAL_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-line-dual-icons";
import { SOLAR_LINE_DUOTONE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-line-duotone-icons";
import { SOLAR_LINEAR_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-linear-icons";
import { SOLAR_OUTLINE_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-solar-outline-icons";
import { STICKER_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-sticker-icons";
import { VADIVAM_ICONS_BY_HUGEICON_NAME } from "@/components/ui/dashboard-vadivam-icons";
import type { D2IconPackId } from "@/lib/d2IconPacks";

type D2DashboardIconRegistry = Readonly<Record<string, IconComponent>>;

const D2_DASHBOARD_ICONS_BY_STYLE: Readonly<Record<D2IconPackId, D2DashboardIconRegistry>> = {
  "solar-linear": SOLAR_LINEAR_ICONS_BY_HUGEICON_NAME,
  "solar-line-duotone": SOLAR_LINE_DUOTONE_ICONS_BY_HUGEICON_NAME,
  "solar-line-dual": SOLAR_LINE_DUAL_ICONS_BY_HUGEICON_NAME,
  "solar-broken": SOLAR_BROKEN_ICONS_BY_HUGEICON_NAME,
  "solar-outline": SOLAR_OUTLINE_ICONS_BY_HUGEICON_NAME,
  "solar-bold": SOLAR_BOLD_ICONS_BY_HUGEICON_NAME,
  "solar-bold-duotone": SOLAR_BOLD_DUOTONE_ICONS_BY_HUGEICON_NAME,
  sticker: STICKER_ICONS_BY_HUGEICON_NAME,
  vadivam: VADIVAM_ICONS_BY_HUGEICON_NAME,
};

/** Picks the D2 glyph for a dashboard icon name in the selected D2 pack. */
export function getD2DashboardIcon(style: D2IconPackId, name: string): IconComponent | undefined {
  const registry = D2_DASHBOARD_ICONS_BY_STYLE[style];

  return Object.hasOwn(registry, name) ? registry[name] : undefined;
}
