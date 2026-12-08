import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { CapacitorUpdater } from "@capgo/capacitor-updater";

/**
 * Importing the updater package at module scope registers its JavaScript
 * proxy in the main application bundle. Do not lazy-load it: native APKs
 * must not depend on a separately fetched Next.js dynamic-import chunk.
 */
export function isCapacitorNativeRuntime(): boolean {
  return isCapacitorNativePlatform();
}

/**
 * Return the already-registered updater proxy only inside a native runtime.
 *
 * IMPORTANT: This accessor must remain synchronous. Capacitor plugin objects
 * are Proxies whose unknown properties are interpreted as native methods.
 * Returning one from an async function makes Promise resolution probe its
 * synthetic "then" method, dispatching an unsupported native call and hanging.
 */
export function getCapacitorUpdater() {
  if (!isCapacitorNativeRuntime()) {
    throw new Error("پلاگین به‌روزرسانی فقط در نسخه Native اپلیکیشن در دسترس است.");
  }

  return CapacitorUpdater;
}
