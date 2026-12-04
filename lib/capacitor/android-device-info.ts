import { Capacitor, registerPlugin } from "@capacitor/core";

export interface AndroidDeviceInfo {
  androidApiLevel: number;
  androidVersion: string;
  manufacturer: string;
  model: string;
  supportedAbis: string[];
  totalMemoryBytes: number;
  availableMemoryBytes: number;
  lowMemory: boolean;
  lowRamDevice: boolean;
}

interface AndroidDeviceInfoPlugin {
  getDeviceInfo(): Promise<AndroidDeviceInfo>;
}

const AndroidDeviceInfoBridge = registerPlugin<AndroidDeviceInfoPlugin>("AndroidRuntimePermissions");

export async function getAndroidDeviceInfo(): Promise<AndroidDeviceInfo | null> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return null;

  try {
    return await AndroidDeviceInfoBridge.getDeviceInfo();
  } catch {
    return null;
  }
}
