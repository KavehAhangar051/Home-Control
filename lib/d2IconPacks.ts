/** Icon-pack ids rendered from the @icons-d2/react Solar, Sticker and Vadivam sets. */
export const D2_ICON_PACK_IDS = [
  "solar-linear",
  "solar-line-duotone",
  "solar-line-dual",
  "solar-broken",
  "solar-outline",
  "solar-bold",
  "solar-bold-duotone",
  "sticker",
  "vadivam",
] as const;

export type D2IconPackId = (typeof D2_ICON_PACK_IDS)[number];

export function isD2IconPackId(value: string): value is D2IconPackId {
  return (D2_ICON_PACK_IDS as readonly string[]).includes(value);
}
