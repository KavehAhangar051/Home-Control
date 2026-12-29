import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { readKvSync } from "@/lib/localDb/indexedKv";
import { isJsonNumber, type JsonValue } from "@/lib/json";
import { createTimeoutSignal } from "@/lib/resilience";

const DASHBOARD_FONT_FETCH_TIMEOUT_MS = 15_000;

export type DashboardFontId = "dana" | "kalameh" | "pinar" | "shabnam" | "vazir";

export const DEFAULT_DASHBOARD_FONT: DashboardFontId = "dana";

export const DEFAULT_DASHBOARD_HEADING_SCALE = 1;
export const MIN_DASHBOARD_HEADING_SCALE = 0.88;
export const MAX_DASHBOARD_HEADING_SCALE = 1.22;
export const DASHBOARD_HEADING_SCALE_STEP = 0.02;

export const DEFAULT_DASHBOARD_BODY_SCALE = 1;
export const MIN_DASHBOARD_BODY_SCALE = 0.9;
export const MAX_DASHBOARD_BODY_SCALE = 1.18;
export const DASHBOARD_BODY_SCALE_STEP = 0.02;

const DASHBOARD_FONT_STORAGE_KEY = "dashboard_font_family";

function clampScale(
  value: JsonValue | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (value === undefined || !isJsonNumber(value)) return fallback;

  const clamped = Math.min(max, Math.max(min, value));

  return Math.round(clamped * 100) / 100;
}

export function resolveDashboardHeadingScale(value: JsonValue | undefined): number {
  return clampScale(
    value,
    MIN_DASHBOARD_HEADING_SCALE,
    MAX_DASHBOARD_HEADING_SCALE,
    DEFAULT_DASHBOARD_HEADING_SCALE,
  );
}

export function resolveDashboardBodyScale(value: JsonValue | undefined): number {
  return clampScale(
    value,
    MIN_DASHBOARD_BODY_SCALE,
    MAX_DASHBOARD_BODY_SCALE,
    DEFAULT_DASHBOARD_BODY_SCALE,
  );
}

export interface DashboardFontFile {
  /**
   * Same-origin asset path under `public/`. It is resolved against the current
   * document base path at runtime so GitHub Pages deployments keep working.
   */
  path: string;
  weight: number;
  /**
   * Optional `FontFace` family override. Pinar's Latin companion files are
   * registered under a separate family so the Persian variant can stay first in
   * the stack while Latin glyphs resolve from the Latin build.
   */
  family?: string;
}

export interface DashboardFontOption {
  id: DashboardFontId;
  name: string;
  englishName: string;
  description: string;
  cssVar: string;
  /** Quoted CSS family stack, including any companion family. */
  cssFamily: string;
  /**
   * Local `public/` files loaded through the FontFace API. Each file is fetched
   * once, stored in Cache Storage, and reused on later visits.
   */
  localFiles?: readonly DashboardFontFile[];
  /** Default family name handed to `FontFace`; distinct from `cssFamily`'s quoted form. */
  fontFaceFamily?: string;
  sampleText: string;
  isDefault?: boolean;
}

const PINAR_FAMILY = "Pinar FD";
const PINAR_LATIN_FAMILY = "Pinar";

export const DASHBOARD_FONTS: readonly DashboardFontOption[] = [
  {
    id: "dana",
    name: "دانا",
    englishName: "Dana",
    description: "فونت پیش‌فرض داشبورد؛ متعادل با ارقام فارسی یکپارچه",
    cssVar: "var(--font-dana)",
    cssFamily: "var(--font-dana)",
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
    isDefault: true,
  },
  {
    id: "kalameh",
    name: "کلامه",
    englishName: "Kalameh",
    description: "شفاف و خوانا با اعداد فارسی؛ مناسب متن‌های طولانی",
    cssVar: "var(--font-kalameh)",
    cssFamily: '"Dashboard Kalameh"',
    fontFaceFamily: "Dashboard Kalameh",
    localFiles: [
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-Light.woff", weight: 300 },
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-Regular.woff", weight: 400 },
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-Medium.woff", weight: 500 },
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-SemiBold.woff", weight: 600 },
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-Bold.woff", weight: 700 },
      { path: "/Fonts/Kalameh/KalamehWeb(FaNum)-Black.woff", weight: 900 },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
  },
  {
    id: "pinar",
    name: "پینار",
    englishName: "Pinar",
    description: "هم‌عرض و منظم با اعداد فارسی؛ نسخه لاتین مکمل کاراکترهای انگلیسی",
    cssVar: "var(--font-pinar)",
    cssFamily: `"${PINAR_FAMILY}", "${PINAR_LATIN_FAMILY}"`,
    fontFaceFamily: PINAR_FAMILY,
    localFiles: [
      { path: "/Fonts/Pinar/FA/Pinar-500-FA-NUM.woff2", weight: 500 },
      { path: "/Fonts/Pinar/FA/Pinar-700-FA-NUM.woff2", weight: 700 },
      { path: "/Fonts/Pinar/EN/Pinar-300-EN-NUM.woff2", weight: 300, family: PINAR_LATIN_FAMILY },
      { path: "/Fonts/Pinar/EN/Pinar-400-EN-NUM.woff2", weight: 400, family: PINAR_LATIN_FAMILY },
      { path: "/Fonts/Pinar/EN/Pinar-500-EN-NUM.woff2", weight: 500, family: PINAR_LATIN_FAMILY },
      { path: "/Fonts/Pinar/EN/Pinar-600-EN-NUM.woff2", weight: 600, family: PINAR_LATIN_FAMILY },
      { path: "/Fonts/Pinar/EN/Pinar-700-EN-NUM.woff2", weight: 700, family: PINAR_LATIN_FAMILY },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
  },
  {
    id: "shabnam",
    name: "شبنام",
    englishName: "Shabnam",
    description: "نرم و خوانا با اعداد فارسی؛ رفتار آرام در تیترها",
    cssVar: "var(--font-shabnam)",
    cssFamily: '"Dashboard Shabnam"',
    fontFaceFamily: "Dashboard Shabnam",
    localFiles: [
      { path: "/Fonts/Shabnam/Shabnam-Thin.woff2", weight: 100 },
      { path: "/Fonts/Shabnam/Shabnam-Light.woff2", weight: 300 },
      { path: "/Fonts/Shabnam/Shabnam.woff2", weight: 400 },
      { path: "/Fonts/Shabnam/Shabnam-Medium.woff2", weight: 500 },
      { path: "/Fonts/Shabnam/Shabnam-Bold.woff2", weight: 700 },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
  },
  {
    id: "vazir",
    name: "وزیرمتن",
    englishName: "Vazirmatn",
    description: "مدرن و خوانا با اعداد فارسی؛ تعادل خوب در اندازه‌های کوچک",
    cssVar: "var(--font-vazir)",
    cssFamily: '"Dashboard Vazir"',
    fontFaceFamily: "Dashboard Vazir",
    localFiles: [
      { path: "/Fonts/Vazir/Vazir-Thin.woff2", weight: 100 },
      { path: "/Fonts/Vazir/Vazir-Light.woff2", weight: 300 },
      { path: "/Fonts/Vazir/Vazir.woff2", weight: 400 },
      { path: "/Fonts/Vazir/Vazir-Medium.woff2", weight: 500 },
      { path: "/Fonts/Vazir/Vazir-Bold.woff2", weight: 700 },
    ],
    sampleText: "کنترل هوشمند روشنایی و دما · 24°C — 12:45",
  },
] as const;

// Bump the cache name whenever a bundled font binary changes so stale bytes are replaced.
const DASHBOARD_FONT_CACHE_NAME = "dashboard-fonts-v1";
const loadedFontIds = new Set<DashboardFontId>([DEFAULT_DASHBOARD_FONT]);
const pendingFontLoads = new Map<DashboardFontId, Promise<void>>();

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

function getDashboardFontContentType(path: string): string {
  if (path.endsWith(".woff2")) return "font/woff2";

  if (path.endsWith(".woff")) return "font/woff";

  return "font/octet-stream";
}

/**
 * Reads a font binary from the per-origin cache, falling back to the network and
 * storing the response so subsequent selections never download the file again.
 */
async function readDashboardFontBytes(url: string, contentType: string): Promise<ArrayBuffer> {
  const cache = await getDashboardFontCache();
  const cached = cache ? await cache.match(url).catch(() => undefined) : undefined;

  if (cached) return cached.arrayBuffer();

  const { signal, cleanup } = createTimeoutSignal(DASHBOARD_FONT_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal });

    if (!response.ok) throw new Error(`Unable to load dashboard font asset: ${url}`);

    const bytes = await response.arrayBuffer();

    if (cache) {
      await cache
        .put(url, new Response(bytes.slice(0), { headers: { "content-type": contentType } }))
        .catch(() => undefined);
    }

    return bytes;
  } finally {
    cleanup();
  }
}

async function registerDashboardFontFaces(option: DashboardFontOption): Promise<boolean> {
  if (typeof FontFace === "undefined" || !document.fonts) return false;

  const defaultFamily = option.fontFaceFamily ?? option.cssFamily.replace(/^["']|["']$/g, "");

  await Promise.all(
    (option.localFiles ?? []).map(async (file) => {
      const url = resolveDashboardFontAssetUrl(file.path);

      const bytes = await readDashboardFontBytes(url, getDashboardFontContentType(file.path));

      const face = new FontFace(file.family ?? defaultFamily, bytes, {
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

    if (!(await registerDashboardFontFaces(option))) return;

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
  const normalized = (value ?? "").trim().toLowerCase();

  return DASHBOARD_FONTS.find((font) => font.id === normalized)?.id ?? DEFAULT_DASHBOARD_FONT;
}

/**
 * Returns the full metadata definition for a dashboard font identifier.
 */
function getDashboardFontOption(id?: string | null): DashboardFontOption {
  const resolvedId = resolveDashboardFontId(id);

  return DASHBOARD_FONTS.find((font) => font.id === resolvedId) ?? DASHBOARD_FONTS[0]!;
}

/**
 * Builds the effective CSS font-family stack for the chosen dashboard font,
 * always falling back to the locally bundled Dana font.
 */
export function getDashboardFontFamilyCss(id?: string | null): string {
  const option = getDashboardFontOption(id);

  if (option.id === DEFAULT_DASHBOARD_FONT) {
    return option.cssFamily;
  }

  return `${option.cssFamily}, var(--font-dana), sans-serif`;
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
 * Applies the selected font CSS variables directly to the document root and
 * starts loading the selected family's local faces in the background.
 */
export function applyDashboardFontToDocument(fontId: DashboardFontId): void {
  if (typeof document === "undefined") return;

  const option = getDashboardFontOption(fontId);
  void ensureDashboardFontLoaded(option.id).catch(() => undefined);

  const fontCss = getDashboardFontFamilyCss(option.id);
  const root = document.documentElement;
  root.dataset["font"] = option.id;
  root.style.setProperty("--selected-font", fontCss);
  root.style.setProperty("--font-sans", fontCss);
}
