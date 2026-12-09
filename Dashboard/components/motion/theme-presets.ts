/**
 * Complete paired light/dark palettes for dashboard appearance presets.
 * Semantic status colors remain shared and are not customized by presets.
 */
export type BuiltInDashboardThemePresetId =
  | "classic"
  | "absolutely"
  | "midnight"
  | "ocean"
  | "forest"
  | "sunset";

export type DashboardThemePresetId = BuiltInDashboardThemePresetId | "custom";

export interface DashboardThemeSurfacePalette {
  readonly deepest: string;
  readonly bg: string;
  readonly card: string;
  readonly cardSolid: string;
  readonly cardHover: string;
  readonly border: string;
}

export interface DashboardThemePreset {
  readonly id: BuiltInDashboardThemePresetId;
  readonly title: string;
  readonly description: string;
  readonly accent3: string;
  readonly accent4: string;
  readonly dark: DashboardThemeSurfacePalette;
  readonly light: DashboardThemeSurfacePalette;
}

export interface DashboardThemeOverrides {
  primaryAccent?: string;
  secondaryAccent?: string;
  darkBackground?: string;
  lightBackground?: string;
}

export const DEFAULT_THEME_PRESET_ID: DashboardThemePresetId = "classic";

export const DASHBOARD_THEME_PRESETS: readonly DashboardThemePreset[] = [
  {
    id: "classic",
    title: "Classic",
    description: "خنثی و مینیمال",
    accent3: "#E5E7EB",
    accent4: "#3B82F6",
    dark: {
      deepest: "#0F0F10",
      bg: "#141415",
      card: "#19191B",
      cardSolid: "#19191B",
      cardHover: "#232325",
      border: "#27272A",
    },
    light: {
      deepest: "#ECECF0",
      bg: "#F4F4F6",
      card: "#F9F9F9",
      cardSolid: "#F9F9F9",
      cardHover: "#EAEAEC",
      border: "#DADAE0",
    },
  },
  {
    id: "absolutely",
    title: "Absolutely",
    description: "ذغالی با ته‌رنگ رز",
    accent3: "#D96D85",
    accent4: "#F0A35E",
    dark: {
      deepest: "#130E10",
      bg: "#191315",
      card: "#21191D",
      cardSolid: "#21191D",
      cardHover: "#2B2025",
      border: "#443139",
    },
    light: {
      deepest: "#F1E8EB",
      bg: "#FAF5F6",
      card: "#FFFAFB",
      cardSolid: "#FFFAFB",
      cardHover: "#F4E9ED",
      border: "#E5D4DA",
    },
  },
  {
    id: "midnight",
    title: "Midnight",
    description: "سرمه‌ای عمیق و آرام",
    accent3: "#8B9DFF",
    accent4: "#56C5EE",
    dark: {
      deepest: "#0D111C",
      bg: "#121827",
      card: "#1A2133",
      cardSolid: "#1A2133",
      cardHover: "#252F46",
      border: "#34415D",
    },
    light: {
      deepest: "#E9EEF8",
      bg: "#F5F7FC",
      card: "#FFFFFF",
      cardSolid: "#FFFFFF",
      cardHover: "#EAF0FA",
      border: "#D7E0EF",
    },
  },
  {
    id: "ocean",
    title: "Ocean",
    description: "سبزآبی و خنک",
    accent3: "#36B7B2",
    accent4: "#55BBD8",
    dark: {
      deepest: "#0C171B",
      bg: "#101E23",
      card: "#182A30",
      cardSolid: "#182A30",
      cardHover: "#213840",
      border: "#304E57",
    },
    light: {
      deepest: "#E6F0F1",
      bg: "#F2F8F9",
      card: "#FFFFFF",
      cardSolid: "#FFFFFF",
      cardHover: "#E7F2F3",
      border: "#CDDFE2",
    },
  },
  {
    id: "forest",
    title: "Forest",
    description: "سبز طبیعی و متعادل",
    accent3: "#78B879",
    accent4: "#D0A65C",
    dark: {
      deepest: "#0E1711",
      bg: "#131E17",
      card: "#1C2B20",
      cardSolid: "#1C2B20",
      cardHover: "#293D2D",
      border: "#3A5741",
    },
    light: {
      deepest: "#E8F0E5",
      bg: "#F4F8F3",
      card: "#FFFFFF",
      cardSolid: "#FFFFFF",
      cardHover: "#E9F1E6",
      border: "#D3E2CF",
    },
  },
  {
    id: "sunset",
    title: "Sunset",
    description: "گرم و کهربایی",
    accent3: "#FA9460",
    accent4: "#F1C16C",
    dark: {
      deepest: "#1D1410",
      bg: "#241813",
      card: "#30211A",
      cardSolid: "#30211A",
      cardHover: "#3C2A20",
      border: "#5A3B2C",
    },
    light: {
      deepest: "#F7E8DB",
      bg: "#FFF7F0",
      card: "#FFFFFF",
      cardSolid: "#FFFFFF",
      cardHover: "#FBE9DB",
      border: "#ECD7C5",
    },
  },
];

export function resolveDashboardThemePresetId(value: string | undefined): DashboardThemePresetId {
  if (value === "custom") return "custom";

  return (
    DASHBOARD_THEME_PRESETS.find((preset) => preset.id === value)?.id ?? DEFAULT_THEME_PRESET_ID
  );
}

export function getDashboardThemePreset(id: DashboardThemePresetId): DashboardThemePreset {
  return DASHBOARD_THEME_PRESETS.find((preset) => preset.id === id) ?? DASHBOARD_THEME_PRESETS[0];
}
