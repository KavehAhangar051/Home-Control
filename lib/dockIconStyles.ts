/** Available icon packs for the mobile dock appearance preference. */
export type DockIconStyle = "hugeicons" | "blockprint" | "inkbrush";

export interface DockIconStyleOption {
  id: DockIconStyle;
  title: string;
  description: string;
  isDefault?: boolean;
}

export const DEFAULT_DOCK_ICON_STYLE: DockIconStyle = "hugeicons";

export const DOCK_ICON_STYLE_OPTIONS: readonly DockIconStyleOption[] = [
  {
    id: "hugeicons",
    title: "HugeIcons",
    description: "پک فعلی پروژه",
    isDefault: true,
  },
  {
    id: "blockprint",
    title: "Blockprint",
    description: "سبک آیکون Blockprint",
  },
  {
    id: "inkbrush",
    title: "Inkbrush",
    description: "سبک آیکون Inkbrush",
  },
] as const;

const VALID_DOCK_ICON_STYLES = new Set<string>(DOCK_ICON_STYLE_OPTIONS.map((option) => option.id));

/** Resolves persisted values safely, falling back to the existing project icon pack. */
export function resolveDockIconStyle(value: string | null | undefined): DockIconStyle {
  if (value !== null && value !== undefined && VALID_DOCK_ICON_STYLES.has(value)) {
    // SAFETY: membership is verified against DOCK_ICON_STYLE_OPTIONS ids
    return value as DockIconStyle;
  }

  return DEFAULT_DOCK_ICON_STYLE;
}
