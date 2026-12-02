import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";

/**
 * Importing the updater package at module scope registers its JavaScript
 * proxy in the main application bundle. Do not lazy-load it: native APKs
 * must not depend on a separately fetched Next.js dynamic-import chunk.
 */
export function isCapacitorNativeRuntime(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Return the already-registered updater proxy only inside a native runtime.
 */
export async function getCapacitorUpdater() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("پلاگین به‌روزرسانی فقط در نسخه Native اپلیکیشن در دسترس است.");
  }

  return CapacitorUpdater;
}
