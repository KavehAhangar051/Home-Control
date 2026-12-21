export async function encodeBitmapToBlob(
  bitmap: ImageBitmap | HTMLCanvasElement,
  type = "image/webp",
  quality = 0.85,
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const canvas =
    bitmap instanceof HTMLCanvasElement ? bitmap : document.createElement("canvas");
  if (!(bitmap instanceof HTMLCanvasElement)) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
  }
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}
