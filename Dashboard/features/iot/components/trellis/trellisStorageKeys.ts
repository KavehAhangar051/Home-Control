export type TrellisLayoutPreset = "groups" | "segments" | "wall-panel";

export const TRELLIS_LAYOUT_VERSION = 1;

export function isTrellisLayoutPreset(value: string | null): value is TrellisLayoutPreset {
  return value === "groups" || value === "segments" || value === "wall-panel";
}

export function getTrellisStorageKey(preset: TrellisLayoutPreset): string {
  return `iot_trellis_workspace_${preset}_v${TRELLIS_LAYOUT_VERSION}`;
}

export function getTrellisPresetStorageKey(): string {
  return "iot_trellis_preset";
}
