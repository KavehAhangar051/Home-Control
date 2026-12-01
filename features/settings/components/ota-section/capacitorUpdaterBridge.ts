import { Capacitor } from "@capacitor/core";

/**
 * Importing the updater package registers its JavaScript proxy with Capacitor.
 * The native Android implementation is linked separately by `cap sync`.
 */
export function isCapacitorNativeRuntime(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Return the registered updater proxy only inside a native Capacitor runtime.
 * A global window.Capacitor.Plugins lookup is not supported by modern Capacitor.
 */
export async function getCapacitorUpdater() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("پلاگین به‌روزرسانی فقط در نسخه Native اپلیکیشن در دسترس است.");
  }

  const { CapacitorUpdater } = await import("@capgo/capacitor-updater");
  return CapacitorUpdater;
}
