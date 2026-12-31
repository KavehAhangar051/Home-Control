import type { IconComponent } from "@icons-d2/react";
import type { D2IconPackId } from "@/lib/d2IconPacks";

export type D2SegmentIconComponent = IconComponent;

type D2SegmentIconRegistry = Readonly<Record<string, IconComponent>>;

const D2_SEGMENT_LOADERS: Record<D2IconPackId, () => Promise<D2SegmentIconRegistry>> = {
  "solar-linear": () =>
    import("./solarLinearSegmentIcons").then((module) => module.SOLAR_LINEAR_SEGMENT_ICONS),
  "solar-line-duotone": () =>
    import("./solarLineDuotoneSegmentIcons").then(
      (module) => module.SOLAR_LINE_DUOTONE_SEGMENT_ICONS,
    ),
  "solar-line-dual": () =>
    import("./solarLineDualSegmentIcons").then((module) => module.SOLAR_LINE_DUAL_SEGMENT_ICONS),
  "solar-broken": () =>
    import("./solarBrokenSegmentIcons").then((module) => module.SOLAR_BROKEN_SEGMENT_ICONS),
  "solar-outline": () =>
    import("./solarOutlineSegmentIcons").then((module) => module.SOLAR_OUTLINE_SEGMENT_ICONS),
  "solar-bold": () =>
    import("./solarBoldSegmentIcons").then((module) => module.SOLAR_BOLD_SEGMENT_ICONS),
  "solar-bold-duotone": () =>
    import("./solarBoldDuotoneSegmentIcons").then(
      (module) => module.SOLAR_BOLD_DUOTONE_SEGMENT_ICONS,
    ),
  sticker: () => import("./stickerSegmentIcons").then((module) => module.STICKER_SEGMENT_ICONS),
  vadivam: () => import("./vadivamSegmentIcons").then((module) => module.VADIVAM_SEGMENT_ICONS),
};

const d2SegmentIconPromises = new Map<D2IconPackId, Promise<D2SegmentIconRegistry>>();

function loadD2SegmentIconRegistry(style: D2IconPackId): Promise<D2SegmentIconRegistry> {
  let promise = d2SegmentIconPromises.get(style);

  if (!promise) {
    promise = D2_SEGMENT_LOADERS[style]().catch((cause: unknown) => {
      d2SegmentIconPromises.delete(style);

      if (cause instanceof Error) throw cause;
      throw new Error("بارگذاری آیکون‌های D2 ناموفق بود.");
    });
    d2SegmentIconPromises.set(style, promise);
  }

  return promise;
}

/** Loads one glyph from the selected D2 segment pack; returns null when it has no match. */
export async function loadD2SegmentIcon(
  style: D2IconPackId,
  name: string,
): Promise<D2SegmentIconComponent | null> {
  const registry = await loadD2SegmentIconRegistry(style);

  return Object.hasOwn(registry, name) ? (registry[name] ?? null) : null;
}

/** Warms the selected D2 segment pack before segment cards mount. */
export function preloadD2SegmentIconPack(style: D2IconPackId): void {
  void loadD2SegmentIconRegistry(style).catch(() => undefined);
}
