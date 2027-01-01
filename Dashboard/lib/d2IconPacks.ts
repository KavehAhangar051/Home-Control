/** Icon-pack ids rendered from the @icons-d2/react Solar, Sticker and Vadivam sets. */
export const D2_ICON_PACK_IDS = ["solar", "sticker", "vadivam"] as const;

export type D2IconPackId = (typeof D2_ICON_PACK_IDS)[number];

/** Native @icons-d2/react Solar styles; the Solar pack switches between them by variant. */
export const SOLAR_ICON_STYLES = [
  "linear",
  "line-duotone",
  "broken",
  "bold",
  "bold-duotone",
] as const;

export type SolarIconStyle = (typeof SOLAR_ICON_STYLES)[number];

export function isD2IconPackId(value: string): value is D2IconPackId {
  return (D2_ICON_PACK_IDS as readonly string[]).includes(value);
}
