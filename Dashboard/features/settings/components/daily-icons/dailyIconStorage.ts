"use client";

import type { DailyIconAssignment } from "@/features/iot/hooks/store/dailyIcons";
import { getDailyIconPresetUrl } from "./dailyIconAssets";

const DATABASE_NAME = "home-control-daily-icons";
const DATABASE_VERSION = 1;
const ASSET_STORE = "assets";
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 4096;
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

interface StoredDailyIcon {
  key: string;
  profileId: string;
  assetId: string;
  blob: Blob;
  mimeType: DailyIconAssignment["mimeType"];
  fileName: string;
  createdAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("حافظه فایل‌های مرورگر در دسترس نیست."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(ASSET_STORE)) {
        database.createObjectStore(ASSET_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("بازکردن حافظه آیکون‌ها ناموفق بود."));
    request.onblocked = () => reject(new Error("حافظه آیکون‌ها توسط زبانه دیگری مشغول است."));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("ذخیره‌سازی فایل ناموفق بود."));
    transaction.onabort = () => reject(transaction.error ?? new Error("ذخیره‌سازی فایل لغو شد."));
  });
}

function makeAssetId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `icon-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
}

function getMimeType(file: File): DailyIconAssignment["mimeType"] {
  const mime = file.type.toLowerCase();
  if (ALLOWED_MIME_TYPES.has(mime)) return mime as DailyIconAssignment["mimeType"];

  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "gif") return "image/gif";
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";

  throw new Error("فقط تصویر PNG، JPG، WebP و GIF پشتیبانی می‌شود.");
}

async function validateImage(file: File): Promise<void> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        if (
          bitmap.width < 1 ||
          bitmap.height < 1 ||
          bitmap.width > MAX_IMAGE_DIMENSION ||
          bitmap.height > MAX_IMAGE_DIMENSION
        ) {
          throw new Error("ابعاد تصویر باید حداکثر ۴۰۹۶ در ۴۰۹۶ پیکسل باشد.");
        }
      } finally {
        bitmap.close();
      }
      return;
    } catch (error) {
      if (error instanceof Error && error.message.includes("۴۰۹۶")) throw error;
      // Some WebViews cannot decode GIF/WebP using createImageBitmap.
      // Let the HTML image decoder handle the fallback.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        if (
          image.naturalWidth < 1 ||
          image.naturalHeight < 1 ||
          image.naturalWidth > MAX_IMAGE_DIMENSION ||
          image.naturalHeight > MAX_IMAGE_DIMENSION
        ) {
          reject(new Error("ابعاد تصویر باید حداکثر ۴۰۹۶ در ۴۰۹۶ پیکسل باشد."));
          return;
        }
        resolve();
      };
      image.onerror = () => reject(new Error("فایل انتخاب‌شده تصویر معتبر نیست."));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function saveDailyIconUpload(
  profileId: string,
  file: File,
): Promise<DailyIconAssignment> {
  if (!profileId) throw new Error("شناسه پروفایل آماده نیست.");
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("حجم فایل باید بیشتر از صفر و حداکثر ۸ مگابایت باشد.");
  }

  const mimeType = getMimeType(file);
  await validateImage(file);

  const assetId = makeAssetId();
  const safeName = file.name.trim().slice(0, 100) || "icon";
  const database = await openDatabase();

  try {
    const transaction = database.transaction(ASSET_STORE, "readwrite");
    transaction.objectStore(ASSET_STORE).put({
      key: `${profileId}:${assetId}`,
      profileId,
      assetId,
      blob: new Blob([file], { type: mimeType }),
      mimeType,
      fileName: safeName,
      createdAt: Date.now(),
    } satisfies StoredDailyIcon);
    await transactionDone(transaction);
  } finally {
    database.close();
  }

  return { assetId, source: "upload", mimeType, name: safeName };
}

export async function getDailyIconBlob(
  profileId: string,
  assignment: DailyIconAssignment,
): Promise<Blob> {
  if (assignment.source === "preset") {
    const url = getDailyIconPresetUrl(assignment.assetId);
    if (!url) throw new Error("تصویر پیش‌فرض پیدا نشد.");
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) throw new Error("بارگذاری تصویر پیش‌فرض ناموفق بود.");
    return response.blob();
  }

  if (!profileId) throw new Error("شناسه پروفایل آماده نیست.");
  const database = await openDatabase();

  try {
    const transaction = database.transaction(ASSET_STORE, "readonly");
    const request = transaction.objectStore(ASSET_STORE).get(`${profileId}:${assignment.assetId}`);
    const record = await new Promise<StoredDailyIcon | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as StoredDailyIcon | undefined);
      request.onerror = () => reject(request.error ?? new Error("خواندن فایل ناموفق بود."));
    });

    if (!record || record.profileId !== profileId) {
      throw new Error("فایل آیکون در حافظه محلی پیدا نشد؛ دوباره آن را بارگذاری کنید.");
    }

    return record.blob;
  } finally {
    database.close();
  }
}

export async function deleteDailyIconUpload(profileId: string, assetId: string): Promise<void> {
  if (!profileId || !assetId || typeof indexedDB === "undefined") return;
  const database = await openDatabase();

  try {
    const transaction = database.transaction(ASSET_STORE, "readwrite");
    transaction.objectStore(ASSET_STORE).delete(`${profileId}:${assetId}`);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export const DAILY_ICON_MAX_UPLOAD_BYTES = MAX_UPLOAD_BYTES;
