export const PIXEL_FONT_FAMILY = "Press Start 2P";

let fontLoadPromise: Promise<void> | null = null;

export async function ensureDashboardPixelFont(): Promise<void> {
  if (typeof document === "undefined") return;
  if (fontLoadPromise) return fontLoadPromise;
  fontLoadPromise = Promise.resolve();
  return fontLoadPromise;
}
