import {
  AndroidRuntimePermissions,
  isAndroidNativeRuntime,
  type AndroidDeviceInfo,
} from "@/lib/capacitor/android-permissions";

export type { AndroidDeviceInfo };

export async function getAndroidDeviceInfo(): Promise<AndroidDeviceInfo | null> {
  if (!isAndroidNativeRuntime()) return null;

  try {
    return await AndroidRuntimePermissions.getDeviceInfo();
  } catch {
    return null;
  }
}
