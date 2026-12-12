import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { readKvSync } from "@/lib/localDb/indexedKv";

export type DashboardFontId =
  | "dana"
  | "pinar"
  | "pinar-en"
  | "vazirmatn"
  | "ibm-plex"
  | "noto-sans"
  | "rubik"
  | "readex-pro";

export const DEFAULT_DASHBOARD_FONT: DashboardFontId = "dana";

const DASHBOARD_FONT_STORAGE_KEY = "dashboard_font_family";

export interface DashboardFontFile {
  /**
   * Same-origin asset path under `public/`. It is resolved against the current
   * document base path at runtime so GitHub Pages deployments keep working.
   */
  path: string;
  weight: number;
}

export interface DashboardFontOption {
  id: DashboardFontId;
  name: string;
  englishName: string;
  description: string;
  cssVar: string;
  cssFamily: string;
  googleFontsHref?: string;
  /**
   * Local `public/` files loaded through the FontFace API. Each file is fetched
   * once, stored in Cache Storage, and reused on later visits.
   */
  localFiles?: readonly DashboardFontFile[];
  /** Family name handed to `FontFace`; distinct from `cssFamily`'s quoted form. */
  fontFaceFamily?: string;
  sampleText: string;
  isDefault?: boolean;
}

export const DASHBOARD_FONTS: readonly DashboardFontOption[] = [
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
    id: "pinar",
    name: "پینار",
    englishName: "Pinar",
    description: "هم‌عرض و خوانا با اعداد فارسی؛ فایل روی دستگاه کش می‌شود",
    cssVar: "var(--font-pinar)",
    cssFamily: '"Pinar FD"',
    fontFaceFamily: "Pinar FD",
    localFiles: [
      { path: "/Fonts/Pinar/Pinar-500-FA-NUM.woff2", weight: 500 },
      { path: "/Fonts/Pinar/Pinar-700-FA-NUM.woff2", weight: 700 },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · ۲۴°C — ۱۲:۴۵",
  },
  {
    id: "pinar-en",
    name: "پینار (اعداد لاتین)",
    englishName: "Pinar (Latin digits)",
    description: "هم‌عرض با اعداد لاتین برای داده‌های فنی؛ فایل روی دستگاه کش می‌شود",
    cssVar: "var(--font-pinar-en)",
    cssFamily: '"Pinar"',
    fontFaceFamily: "Pinar",
    localFiles: [
      { path: "/Fonts/Pinar/Pinar-500-EN-NUM.woff2", weight: 500 },
      { path: "/Fonts/Pinar/Pinar-700-EN-NUM.woff2", weight: 700 },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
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

// Bump the cache name whenever a bundled font binary changes so stale bytes are replaced.
const DASHBOARD_FONT_CACHE_NAME = "dashboard-fonts-v1";
const loadedFontIds = new Set<DashboardFontId>([DEFAULT_DASHBOARD_FONT]);
const pendingFontLoads = new Map<DashboardFontId, Promise<void>>();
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
 * Resolves a `public/` asset path against the deployed base path. GitHub Pages
 * serves the dashboard under `/Home-Control-Dashboard`, where a root-absolute
 * `/Fonts/...` URL would otherwise 404.
 */
function resolveDashboardFontAssetUrl(path: string): string {
  if (typeof document === "undefined") return path;

  try {
    const basePath = new URL("./", document.baseURI).pathname.replace(/\/+$/, "");

    return `${basePath}${path}`;
  } catch {
    return path;
  }
}

/**
 * Opens the per-origin font cache. Cache Storage is unavailable in some private
 * browsing modes; those sessions still load fonts normally, just without reuse.
 */
function getDashboardFontCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return Promise.resolve(null);

  return caches.open(DASHBOARD_FONT_CACHE_NAME).catch(() => null);
}

/**
 * Reads a font binary from the per-origin cache, falling back to the network and
 * storing the response so subsequent selections never download the file again.
 */
async function readDashboardFontBytes(url: string): Promise<ArrayBuffer> {
  const cache = await getDashboardFontCache();
  const cached = cache ? await cache.match(url).catch(() => undefined) : undefined;

  if (cached) return cached.arrayBuffer();

  const response = await fetch(url);

  if (!response.ok) throw new Error(`Unable to load dashboard font asset: ${url}`);

  const bytes = await response.arrayBuffer();

  if (cache) {
    await cache
      .put(url, new Response(bytes.slice(0), { headers: { "content-type": "font/woff2" } }))
      .catch(() => undefined);
  }

  return bytes;
}

async function registerDashboardFontFaces(option: DashboardFontOption): Promise<boolean> {
  if (typeof FontFace === "undefined" || !document.fonts) return false;

  const family = option.fontFaceFamily ?? option.cssFamily.replace(/^["']|["']$/g, "");

  await Promise.all(
    (option.localFiles ?? []).map(async (file) => {
      const bytes = await readDashboardFontBytes(resolveDashboardFontAssetUrl(file.path));
      const face = new FontFace(family, bytes, {
        weight: String(file.weight),
        style: "normal",
        display: "swap",
      });

      await face.load();
      document.fonts.add(face);
    }),
  );

  return true;
}

/**
 * Loads an optional secondary webfont stylesheet strictly on demand so default Dana sessions
 * never parse or retain hundreds of unused `@font-face` declarations in memory.
 */
async function ensureGoogleFontsStylesheet(option: DashboardFontOption): Promise<void> {
  if (!option.googleFontsHref) return;

  ensureGoogleFontsPreconnect();

  const existing = document.head.querySelector<HTMLLinkElement>(
    `link[data-dashboard-font="${option.id}"]`,
  );

  if (existing) return;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = option.googleFontsHref;
  link.dataset.dashboardFont = option.id;

  await new Promise<void>((resolve, reject) => {
    link.addEventListener("load", () => resolve(), { once: true });
    link.addEventListener(
      "error",
      () => reject(new Error(`Unable to load dashboard font stylesheet: ${option.id}`)),
      { once: true },
    );
    document.head.appendChild(link);
  });
}

/**
 * Resolves once a font option's faces are registered. Concurrent callers (the
 * store action and the settings picker) share one load instead of racing.
 */
export function ensureDashboardFontLoaded(id?: string | null): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();

  const resolvedId = resolveDashboardFontId(id);

  if (loadedFontIds.has(resolvedId)) return Promise.resolve();

  const pending = pendingFontLoads.get(resolvedId);

  if (pending) return pending;

  const loadPromise = (async () => {
    const option = getDashboardFontOption(resolvedId);

    if (option.localFiles?.length) {
      if (!(await registerDashboardFontFaces(option))) return;
    } else {
      await ensureGoogleFontsStylesheet(option);
    }

    loadedFontIds.add(resolvedId);
  })().finally(() => {
    pendingFontLoads.delete(resolvedId);
  });

  pendingFontLoads.set(resolvedId, loadPromise);

  return loadPromise;
}

export function isDashboardFontLoaded(id?: string | null): boolean {
  return loadedFontIds.has(resolveDashboardFontId(id));
}

export function isDashboardFontPending(id?: string | null): boolean {
  return pendingFontLoads.has(resolveDashboardFontId(id));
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
  void ensureDashboardFontLoaded(option.id).catch(() => undefined);

  const fontCss = getDashboardFontFamilyCss(option.id);

  if (option.id !== DEFAULT_DASHBOARD_FONT) {
    const varName = option.cssVar.slice(4, -1);
    document.documentElement.style.setProperty(varName, option.cssFamily);
  }

  document.documentElement.dataset.font = option.id;
  document.documentElement.style.setProperty("--selected-font", fontCss);
  document.documentElement.style.setProperty("--font-sans", fontCss);
}
