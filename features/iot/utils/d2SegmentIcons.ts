import type { IconComponent } from "@icons-d2/react";
import type { D2IconPackId, SolarIconStyle } from "@/lib/d2IconPacks";

export type D2SegmentIconComponent = IconComponent;

type D2SegmentIconRegistry = Readonly<Record<string, IconComponent>>;

const SOLAR_SEGMENT_LOADERS: Record<SolarIconStyle, () => Promise<D2SegmentIconRegistry>> = {
  linear: () =>
    import("./solarLinearSegmentIcons").then((module) => module.SOLAR_LINEAR_SEGMENT_ICONS),
  "line-duotone": () =>
    import("./solarLineDuotoneSegmentIcons").then(
      (module) => module.SOLAR_LINE_DUOTONE_SEGMENT_ICONS,
    ),
  broken: () =>
    import("./solarBrokenSegmentIcons").then((module) => module.SOLAR_BROKEN_SEGMENT_ICONS),
  bold: () => import("./solarBoldSegmentIcons").then((module) => module.SOLAR_BOLD_SEGMENT_ICONS),
  "bold-duotone": () =>
    import("./solarBoldDuotoneSegmentIcons").then(
      (module) => module.SOLAR_BOLD_DUOTONE_SEGMENT_ICONS,
    ),
};

const D2_SEGMENT_LOADERS: Record<
  Exclude<D2IconPackId, "solar">,
  () => Promise<D2SegmentIconRegistry>
> = {
  sticker: () => import("./stickerSegmentIcons").then((module) => module.STICKER_SEGMENT_ICONS),
  vadivam: () => import("./vadivamSegmentIcons").then((module) => module.VADIVAM_SEGMENT_ICONS),
};

const d2SegmentIconPromises = new Map<string, Promise<D2SegmentIconRegistry>>();

function resolveRegistryKey(style: D2IconPackId, solarStyle: SolarIconStyle): string {
  return style === "solar" ? `solar:${solarStyle}` : style;
}

function loadD2SegmentIconRegistry(
  style: D2IconPackId,
  solarStyle: SolarIconStyle,
): Promise<D2SegmentIconRegistry> {
  const key = resolveRegistryKey(style, solarStyle);
  let promise = d2SegmentIconPromises.get(key);

  if (!promise) {
    const load = style === "solar" ? SOLAR_SEGMENT_LOADERS[solarStyle] : D2_SEGMENT_LOADERS[style];

    promise = load().catch((cause: unknown) => {
      d2SegmentIconPromises.delete(key);

      if (cause instanceof Error) throw cause;
      throw new Error("بارگذاری آیکون‌های D2 ناموفق بود.");
    });
    d2SegmentIconPromises.set(key, promise);
  }

  return promise;
}

/** Loads one glyph from the selected D2 segment pack; returns null when it has no match. */
export async function loadD2SegmentIcon(
  style: D2IconPackId,
  name: string,
  solarStyle: SolarIconStyle = "linear",
): Promise<D2SegmentIconComponent | null> {
  const registry = await loadD2SegmentIconRegistry(style, solarStyle);

  return Object.hasOwn(registry, name) ? (registry[name] ?? null) : null;
}

/** Warms the selected D2 segment pack before segment cards mount. */
export function preloadD2SegmentIconPack(
  style: D2IconPackId,
  solarStyle: SolarIconStyle = "linear",
): void {
  void loadD2SegmentIconRegistry(style, solarStyle).catch(() => undefined);
}
