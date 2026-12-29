/**
 * Dashboard theme engine: persona-aware dashboard themes.
 *
 * Single source of truth for the supported dashboard themes and the persona
 * (place) inputs that drive the engine. This module is deliberately free of
 * React/browser dependencies so it can be unit tested and reused by both the
 * settings UI and the runtime style engine.
 *
 * Layering note: dashboard themes are structural (shapes, type stack,
 * shadows, canvas texture). The color palette (dashboard presets, overrides,
 * blackness/whiteness) is a separate, orthogonal layer — switching the theme
 * never touches those values.
 */
export const DASHBOARD_THEME_IDS = ["normal", "pixel"] as const;

export type DashboardThemeId = (typeof DASHBOARD_THEME_IDS)[number];

export const DEFAULT_DASHBOARD_THEME: DashboardThemeId = "normal";

export interface DashboardThemeOption {
  id: DashboardThemeId;
  title: string;
  description: string;
  /** Short badges shown on the card, kept short to fit small screens. */
  tags: readonly string[];
  isDefault?: boolean;
}

export const DASHBOARD_THEME_OPTIONS: readonly DashboardThemeOption[] = [
  {
    id: "normal",
    title: "عادی",
    description: "تم عمومی و خنثی؛ مناسب هوشمند‌سازی هر نوع محلی",
    tags: ["عمومی", "خنثی"],
    isDefault: true,
  },
  {
    id: "pixel",
    title: "گیمینگ (پیکسلی)",
    description: "استایل کلاسیک بازی: کادرهای زاویه‌دار، فونت پیکسل و سایه سخت",
    tags: ["گیمینگ", "پیکسلی"],
  },
] as const;

const DEFAULT_PERSONA_PLACE = "";

export interface PersonaPlaceOption {
  id: string;
  title: string;
  description: string;
  recommendedTheme: DashboardThemeId;
}

/**
 * Places a user might automate. Selecting one is an engine input: the engine
 * applies the recommended theme automatically, and the user remains free to
 * override the theme afterwards.
 */
export const PERSONA_PLACE_OPTIONS: readonly PersonaPlaceOption[] = [
  {
    id: "home",
    title: "خانه",
    description: "اتاق‌ها و فضاهای خانوادگی",
    recommendedTheme: "normal",
  },
  {
    id: "gaming-room",
    title: "اتاق گیم",
    description: "اتاق گیمینگ یا سرگرمی",
    recommendedTheme: "pixel",
  },
  {
    id: "game-net",
    title: "گیم‌نت / مغازه بازی",
    description: "مغازه یا مرکز گیم و سرگرمی",
    recommendedTheme: "pixel",
  },
  {
    id: "workshop",
    title: "کارگاه",
    description: "کارگاه و محیط صنعتی",
    recommendedTheme: "normal",
  },
  {
    id: "greenhouse",
    title: "گلخانه",
    description: "گلخانه و محیط کشاورزی",
    recommendedTheme: "normal",
  },
  {
    id: "office",
    title: "دفتر کار",
    description: "دفتر و محیط کاری",
    recommendedTheme: "normal",
  },
  {
    id: "other",
    title: "سایر",
    description: "محلی که در گزینه‌ها نیست",
    recommendedTheme: "normal",
  },
] as const;

/** Narrows a normalized id to a theme this build actually ships. */
function isDashboardThemeId(value: string): value is DashboardThemeId {
  return DASHBOARD_THEME_OPTIONS.some((theme) => theme.id === value);
}

export function resolveDashboardThemeId(value: string | null | undefined): DashboardThemeId {
  const normalized = (value ?? "").trim().toLowerCase();

  return isDashboardThemeId(normalized) ? normalized : DEFAULT_DASHBOARD_THEME;
}

export function resolvePersonaPlace(value: string | null | undefined): string {
  const normalized = (value ?? "").trim().toLowerCase();

  if (!normalized) return DEFAULT_PERSONA_PLACE;

  return PERSONA_PLACE_OPTIONS.some((place) => place.id === normalized) ? normalized : "";
}

export function getPersonaRecommendation(
  placeId: string | null | undefined,
): DashboardThemeId | null {
  const resolved = resolvePersonaPlace(placeId);

  if (!resolved) return null;

  const place = PERSONA_PLACE_OPTIONS.find((item) => item.id === resolved);

  return place ? place.recommendedTheme : null;
}

export function getDashboardThemeOption(id: DashboardThemeId): DashboardThemeOption {
  return DASHBOARD_THEME_OPTIONS.find((theme) => theme.id === id) ?? DASHBOARD_THEME_OPTIONS[0]!;
}
