import { encodeBitmapToBlob } from "@/lib/offscreenImage";

const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_STORED_IMAGE_BYTES = 220 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;

      if (result === null || result instanceof ArrayBuffer) {
        reject(new Error("خواندن تصویر انجام نشد."));

        return;
      }

      resolve(result);
    };

    reader.onerror = () => reject(new Error("خواندن تصویر انجام نشد."));

    reader.readAsDataURL(blob);
  });
}

async function encodeScaledBitmap(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  quality: number,
): Promise<Blob> {
  const webp = await encodeBitmapToBlob(bitmap, width, height, "image/webp", quality);

  if (webp.type === "image/webp") {
    return webp;
  }

  return encodeBitmapToBlob(bitmap, width, height, "image/jpeg", quality);
}

/** Validates and downsizes a user-selected photo via OffscreenCanvas before saving. */
export async function prepareProfileImage(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("فقط تصویرهای JPG، PNG یا WebP قابل استفاده هستند.");
  }

  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error("حجم تصویر انتخاب‌شده نباید بیشتر از ۸ مگابایت باشد.");
  }

  let bitmap: ImageBitmap | null = null;

  try {
    bitmap = await createImageBitmap(file);
    const longestSide = Math.max(bitmap.width, bitmap.height);

    if (!longestSide) throw new Error("ابعاد تصویر معتبر نیست.");

    const scale = Math.min(1, 512 / longestSide);

    let output = await encodeScaledBitmap(
      bitmap,
      bitmap.width * scale,
      bitmap.height * scale,
      0.82,
    );

    if (output.size > MAX_STORED_IMAGE_BYTES) {
      const reducedScale = Math.min(1, 384 / longestSide);
      output = await encodeScaledBitmap(
        bitmap,
        bitmap.width * reducedScale,
        bitmap.height * reducedScale,
        0.68,
      );
    }

    if (output.size > MAX_STORED_IMAGE_BYTES) {
      throw new Error("حجم تصویر پس از فشرده‌سازی هنوز زیاد است؛ تصویر دیگری انتخاب کنید.");
    }

    return await blobToDataUrl(output);
  } catch (error) {
    if (error instanceof Error && error.message) throw error;
    throw new Error("پردازش تصویر انتخاب‌شده ناموفق بود.");
  } finally {
    bitmap?.close();
  }
}
