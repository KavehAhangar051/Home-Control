"use client";

import { encodeBitmapToBlob, encodeBlobToBase64 } from "@/lib/offscreenImage";

export async function blobToPngBase64(blob: Blob): Promise<string> {
  if (globalThis.createImageBitmap !== undefined) {
    const bitmap = await createImageBitmap(blob);

    try {
      const ratio = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));

      const pngBlob = await encodeBitmapToBlob(
        bitmap,
        bitmap.width * ratio,
        bitmap.height * ratio,
        "image/png",
      );

      return await encodeBlobToBase64(pngBlob);
    } finally {
      bitmap.close();
    }
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: true });

  if (!context) throw new Error("Canvas برای تبدیل آیکون Native در دسترس نیست.");

  const objectUrl = URL.createObjectURL(blob);

  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("تصویر برای ویجت Android قابل رمزگشایی نیست."));
      image.src = objectUrl;
    });
    const ratio = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return canvas.toDataURL("image/png").split(",")[1] ?? "";
}

/**
 * Encodes a GIF in bounded chunks so the WebView bridge never creates a
 * second full-size binary string.
 */
export async function blobToBase64(blob: Blob): Promise<string> {
  return encodeBlobToBase64(blob);
}
