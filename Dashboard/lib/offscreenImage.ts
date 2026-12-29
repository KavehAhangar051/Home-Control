/**
 * Encodes a resized `ImageBitmap` into a compressed binary `Blob` using `OffscreenCanvas`
 * when available, falling back seamlessly to an off-DOM HTMLCanvasElement on older runtimes.
 */
export async function encodeBitmapToBlob(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));

  if (globalThis.OffscreenCanvas !== undefined) {
    try {
      const offscreen = new OffscreenCanvas(safeWidth, safeHeight);
      const ctx = offscreen.getContext("2d", { alpha: true });

      if (ctx && "convertToBlob" in offscreen && offscreen.convertToBlob instanceof Function) {
        ctx.drawImage(bitmap, 0, 0, safeWidth, safeHeight);

        return await offscreen.convertToBlob(
          quality === undefined ? { type: mimeType } : { type: mimeType, quality },
        );
      }
    } catch {
      // Fall back to DOM canvas when OffscreenCanvas context or mimeType encoding fails.
    }
  }

  if (globalThis.document === undefined) {
    throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = safeWidth;
  canvas.height = safeHeight;
  const ctx = canvas.getContext("2d", { alpha: true });

  if (!ctx) {
    throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");
  }

  ctx.drawImage(bitmap, 0, 0, safeWidth, safeHeight);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("پردازش تصویر انجام نشد."))),
      mimeType,
      quality,
    );
  });
}

/**
 * Encodes binary blob bytes to base64 in bounded slices so mobile WebViews never
 * allocate a giant single string.
 */
export async function encodeBlobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x6000;
  const chunks: string[] = [];

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(bytes.length, offset + chunkSize);
    let binary = "";

    for (let index = offset; index < end; index += 1) {
      binary += String.fromCharCode(bytes[index] ?? 0);
    }

    chunks.push(btoa(binary));
  }

  return chunks.join("");
}
