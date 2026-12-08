const MAX_SOURCE_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_STORED_IMAGE_BYTES = 220 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("پردازش تصویر انجام نشد."))),
      type,
      quality,
    );
  });
}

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

/** Validates and downsizes a user-selected photo before saving it in local preferences. */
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
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");

    if (!context) throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    let output = await canvasToBlob(canvas, "image/webp", 0.82);

    if (output.type !== "image/webp") {
      output = await canvasToBlob(canvas, "image/jpeg", 0.82);
    }

    if (output.size > MAX_STORED_IMAGE_BYTES) {
      const reducedCanvas = document.createElement("canvas");
      const reducedScale = Math.min(1, 384 / longestSide);
      reducedCanvas.width = Math.max(1, Math.round(bitmap.width * reducedScale));
      reducedCanvas.height = Math.max(1, Math.round(bitmap.height * reducedScale));
      const reducedContext = reducedCanvas.getContext("2d");

      if (!reducedContext) throw new Error("فشرده‌سازی تصویر انجام نشد.");

      reducedContext.drawImage(bitmap, 0, 0, reducedCanvas.width, reducedCanvas.height);
      output = await canvasToBlob(reducedCanvas, "image/webp", 0.68);

      if (output.type !== "image/webp") {
        output = await canvasToBlob(reducedCanvas, "image/jpeg", 0.68);
      }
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
