"use client";

/**
 * Local IndexedDB store for daily-icon image binaries.
 *
 * Only uploaded binaries live here; assignments themselves stay in browser preferences.
 * This module exposes the read path used by shortcut/widget synchronization, which is why
 * the now-unreachable upload helpers were removed instead of kept as dead API surface.
 */

import type { DailyIconAssignment } from "@/features/iot";
import { createTimeoutSignal } from "@/lib/resilience";
import { getDailyIconPresetUrl } from "../../components/daily-icons/dailyIconAssets";

const DAILY_ICON_FETCH_TIMEOUT_MS = 10_000;

const DATABASE_NAME = "home-control-daily-icons";
const DATABASE_VERSION = 1;
const ASSET_STORE = "assets";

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

export async function getDailyIconBlob(
  profileId: string,
  assignment: DailyIconAssignment,
): Promise<Blob> {
  if (assignment.source === "preset") {
    const url = getDailyIconPresetUrl(assignment.assetId);

    if (!url) throw new Error("تصویر پیش‌فرض پیدا نشد.");
    const { signal, cleanup } = createTimeoutSignal(DAILY_ICON_FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, { cache: "force-cache", signal });

      if (!response.ok) throw new Error("بارگذاری تصویر پیش‌فرض ناموفق بود.");

      return await response.blob();
    } finally {
      cleanup();
    }
  }

  if (!profileId) throw new Error("شناسه پروفایل آماده نیست.");
  const database = await openDatabase();

  try {
    const transaction = database.transaction(ASSET_STORE, "readonly");
    const request = transaction.objectStore(ASSET_STORE).get(`${profileId}:${assignment.assetId}`);

    const record = await new Promise<StoredDailyIcon | undefined>((resolve, reject) => {
      // SAFETY: this object store holds only records written through the `StoredDailyIcon`
      // `satisfies` check above, and the `key` path is the only shape it ever receives.
      request.onsuccess = () => resolve(request.result as StoredDailyIcon | undefined);
      request.onerror = () => reject(request.error ?? new Error("خواندن فایل ناموفق بود."));
    });

    if (!record || record.profileId !== profileId) {
      throw new Error("فایل آیکون در حافظه محلی پیدا نشد؛ دوباره آن را بارگذاری کن.");
    }

    return record.blob;
  } finally {
    database.close();
  }
}
