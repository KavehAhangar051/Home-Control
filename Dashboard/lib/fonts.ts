import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { readKvSync } from "@/lib/localDb/indexedKv";

export type DashboardFontId =
  | "dana"
  | "vazirmatn"
  | "ibm-plex"
  | "noto-sans"
  | "rubik"
  | "readex-pro";

export const DEFAULT_DASHBOARD_FONT: DashboardFontId = "dana";

const DASHBOARD_FONT_STORAGE_KEY = "dashboard_font_family";

export interface DashboardFontOption {
  id: DashboardFontId;
  name: string;
  englishName: string;
  description: string;
  cssVar: string;
  cssFamily: string;
  googleFontsHref?: string;
  sampleText: string;
  isDefault?: boolean;
}

const DASHBOARD_FONTS: readonly DashboardFontOption[] = [
  {
    id: "dana",
    name: "دانا",
    englishName: "Dana",
    description: "فونت پیش‌فرض داشبورد، متعادل با ارقام فارسی یکپارچه",
    cssVar: "var(--font-dana)",
    cssFamily: "var(--font-dana)",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
    isDefault: true,
  },
  {
    id: "vazirmatn",
    name: "وزیرمتن",
    englishName: "Vazirmatn",
    description: "مدرن، خوانا و استاندارد برای رابط‌های کاربری فارسی",
    cssVar: "var(--font-vazirmatn)",
    cssFamily: '"Vazirmatn"',
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
  },
  {
    id: "ibm-plex",
    name: "آی‌بی‌ام پلکس",
    englishName: "IBM Plex Sans Arabic",
    description: "دقیق، مهندسی‌شده و مناسب پنل‌های کنترل و وضعیت",
    cssVar: "var(--font-ibm-plex-sans-arabic)",
    cssFamily: '"IBM Plex Sans Arabic"',
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
  },
  {
    id: "noto-sans",
    name: "نوتو سنس",
    englishName: "Noto Sans Arabic",
    description: "کلاسیک، شفاف و خوانا در اندازه‌های کوچک و متوسط",
    cssVar: "var(--font-noto-sans-arabic)",
    cssFamily: '"Noto Sans Arabic"',
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;600;700&display=swap",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
  },
  {
    id: "rubik",
    name: "روبیک",
    englishName: "Rubik",
    description: "هندسی با گوشه‌های نرم و ظاهر امروزی",
    cssVar: "var(--font-rubik)",
    cssFamily: '"Rubik"',
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=swap",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
  },
  {
    id: "readex-pro",
    name: "ریدکس پرو",
    englishName: "Readex Pro",
    description: "فشرده، منظم و خوش‌فرم برای کارت‌ها و برچسب‌های کوتاه",
    cssVar: "var(--font-readex-pro)",
    cssFamily: '"Readex Pro"',
    googleFontsHref:
      "https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap",
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — 12:45",
  },
] as const;

const loadedFontIds = new Set<DashboardFontId>([DEFAULT_DASHBOARD_FONT]);
let hasGoogleFontsPreconnect = false;

function ensureGoogleFontsPreconnect(): void {
  if (hasGoogleFontsPreconnect || typeof document === "undefined") return;
  hasGoogleFontsPreconnect = true;

  const head = document.head;

  if (!head.querySelector('link[data-dashboard-font-preconnect="googleapis"]')) {
    const apiLink = document.createElement("link");
    apiLink.rel = "preconnect";
    apiLink.href = "https://fonts.googleapis.com";
    apiLink.dataset.dashboardFontPreconnect = "googleapis";
    head.appendChild(apiLink);
  }

  if (!head.querySelector('link[data-dashboard-font-preconnect="gstatic"]')) {
    const staticLink = document.createElement("link");
    staticLink.rel = "preconnect";
    staticLink.href = "https://fonts.gstatic.com";
    staticLink.crossOrigin = "anonymous";
    staticLink.dataset.dashboardFontPreconnect = "gstatic";
    head.appendChild(staticLink);
  }
}

/**
 * Loads an optional secondary webfont stylesheet strictly on demand so default Dana sessions
 * never parse or retain hundreds of unused `@font-face` declarations in memory.
 */
function ensureDashboardFontLoaded(id?: string | null): void {
  if (typeof document === "undefined") return;

  const option = getDashboardFontOption(id);

  if (!option.googleFontsHref || loadedFontIds.has(option.id)) return;
  loadedFontIds.add(option.id);

  ensureGoogleFontsPreconnect();

  const existing = document.head.querySelector<HTMLLinkElement>(
    `link[data-dashboard-font="${option.id}"]`,
  );

  if (existing) return;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = option.googleFontsHref;
  link.dataset.dashboardFont = option.id;
  document.head.appendChild(link);
}

export function resolveDashboardFontId(value?: string | null): DashboardFontId {
  if (!value) return DEFAULT_DASHBOARD_FONT;

  const normalized = value.trim().toLowerCase();
  const matched = DASHBOARD_FONTS.find((font) => font.id === normalized);

  return matched ? matched.id : DEFAULT_DASHBOARD_FONT;
}

/**
 * Returns the full metadata definition for a dashboard font identifier.
 */
function getDashboardFontOption(id?: string | null): DashboardFontOption {
  const resolvedId = resolveDashboardFontId(id);

  return DASHBOARD_FONTS.find((font) => font.id === resolvedId) ?? DASHBOARD_FONTS[0];
}

/**
 * Builds the CSS font-family stack for a given dashboard font identifier.
 */
export function getDashboardFontFamilyCss(id?: string | null): string {
  const option = getDashboardFontOption(id);

  if (option.id === DEFAULT_DASHBOARD_FONT) {
    return `${option.cssFamily}, system-ui, -apple-system, sans-serif`;
  }

  return `${option.cssFamily}, var(--font-dana), system-ui, -apple-system, sans-serif`;
}

/**
 * Reads the persisted dashboard font selection from IndexedDB/OPFS cache when available.
 */
export function getStoredDashboardFont(): DashboardFontId {
  if (typeof window === "undefined") return DEFAULT_DASHBOARD_FONT;

  try {
    const saved = readKvSync(DASHBOARD_FONT_STORAGE_KEY);

    return resolveDashboardFontId(saved);
  } catch {
    return DEFAULT_DASHBOARD_FONT;
  }
}

/**
 * Persists the selected dashboard font identifier in IndexedDB + OPFS.
 */
export function persistDashboardFont(fontId: DashboardFontId): void {
  scheduleIdleStorageWrite(DASHBOARD_FONT_STORAGE_KEY, () => fontId);
}

/**
 * Applies the selected font CSS variables directly to the document root
 * and triggers on-demand stylesheet loading for non-default fonts.
 */
export function applyDashboardFontToDocument(fontId: DashboardFontId): void {
  if (typeof document === "undefined") return;

  const option = getDashboardFontOption(fontId);
  ensureDashboardFontLoaded(option.id);

  const fontCss = getDashboardFontFamilyCss(option.id);

  if (option.id !== DEFAULT_DASHBOARD_FONT) {
    const varName = option.cssVar.slice(4, -1);
    document.documentElement.style.setProperty(varName, option.cssFamily);
  }

  document.documentElement.dataset.font = option.id;
  document.documentElement.style.setProperty("--selected-font", fontCss);
  document.documentElement.style.setProperty("--font-sans", fontCss);
}
