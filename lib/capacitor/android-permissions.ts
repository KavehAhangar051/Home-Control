import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

export type AndroidPermissionAlias = "notifications" | "microphone";

export type AndroidPermissionStatus = "granted" | "prompt" | "denied" | "unsupported";

export interface AndroidDeviceInfo {
  androidApiLevel: number;
  androidVersion: string;
  manufacturer: string;
  model: string;
  packageName?: string;
  installerPackageName?: string;
  is64BitRuntime?: boolean;
  processAbi?: string;
  webViewPackageName?: string;
  webViewVersion?: string;
  supportedAbis: string[];
  totalMemoryBytes: number;
  availableMemoryBytes: number;
  lowMemory: boolean;
  lowRamDevice: boolean;
}

export interface AndroidLocalNetworkInfo {
  isWifi: boolean;
  hasInternet: boolean;
  ipv4: string;
  prefixLength: number;
  gateway: string;
}

export interface AndroidDiscoveredEspHost {
  host: string;
  port: number;
  serviceName: string;
}

interface AndroidRuntimePermissionsPlugin {
  getDeviceInfo(): Promise<AndroidDeviceInfo>;
  getLocalNetworkInfo(): Promise<AndroidLocalNetworkInfo>;
  discoverLocalEspHosts(options?: {
    timeoutMs?: number;
  }): Promise<{ hosts: AndroidDiscoveredEspHost[] }>;
  addListener(
    eventName: "networkChanged",
    listenerFunc: (info: AndroidLocalNetworkInfo) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  checkPermissions(): Promise<Record<AndroidPermissionAlias, string>>;
  requestPermission(options: { alias: AndroidPermissionAlias }): Promise<{ status: string }>;
  isIgnoringBatteryOptimizations(): Promise<{ ignored: boolean }>;
  requestBatteryOptimizationExemption(): Promise<{ opened: boolean; ignored: boolean }>;
  openOemBackgroundSettings(): Promise<{ opened: boolean }>;
  showNotification(options: { title: string; body: string }): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  openAppSettings(): Promise<{ opened: boolean }>;
}

export const AndroidRuntimePermissions = registerPlugin<AndroidRuntimePermissionsPlugin>(
  "AndroidRuntimePermissions",
);

export function isAndroidNativeRuntime(): boolean {
  return isAndroidNativePlatform();
}

function normalizePermissionStatus(status?: string): AndroidPermissionStatus {
  const normalized = status?.toLowerCase();

  if (normalized === "granted") return "granted";

  if (normalized === "denied") return "denied";

  if (normalized === "prompt" || normalized === "prompt_with_rationale") return "prompt";

  return "unsupported";
}

const UNSUPPORTED_PERMISSION_STATUSES: Record<AndroidPermissionAlias, AndroidPermissionStatus> = {
  notifications: "unsupported",
  microphone: "unsupported",
};

export async function checkAndroidPermissions(): Promise<
  Record<AndroidPermissionAlias, AndroidPermissionStatus>
> {
  if (!isAndroidNativeRuntime()) return UNSUPPORTED_PERMISSION_STATUSES;

  try {
    const statuses = await AndroidRuntimePermissions.checkPermissions();

    return {
      notifications: normalizePermissionStatus(statuses.notifications),
      microphone: normalizePermissionStatus(statuses.microphone),
    };
  } catch {
    return UNSUPPORTED_PERMISSION_STATUSES;
  }
}

export async function requestAndroidPermission(
  alias: AndroidPermissionAlias,
): Promise<AndroidPermissionStatus> {
  if (!isAndroidNativeRuntime()) return "unsupported";

  try {
    const result = await AndroidRuntimePermissions.requestPermission({ alias });

    return normalizePermissionStatus(result.status);
  } catch {
    return "unsupported";
  }
}

// A granted microphone permission stays granted until the user revokes it in
// system settings. Cache it so a push-to-talk press does not cross the bridge
// for permission on every press; native errors invalidate the cache.
let microphonePermissionGranted = false;

export function invalidateAndroidMicrophonePermission(): void {
  microphonePermissionGranted = false;
}

export async function ensureAndroidMicrophonePermission(): Promise<AndroidPermissionStatus> {
  if (microphonePermissionGranted) return "granted";

  const status = await requestAndroidPermission("microphone");

  if (status === "granted") {
    microphonePermissionGranted = true;
  }

  return status;
}

export async function showAndroidNotification(title: string, body: string): Promise<void> {
  if (!isAndroidNativeRuntime()) return;

  await AndroidRuntimePermissions.showNotification({ title, body });
}

export async function openAndroidAppSettings(): Promise<boolean> {
  if (!isAndroidNativeRuntime()) return false;

  try {
    const result = await AndroidRuntimePermissions.openAppSettings();

    return result.opened;
  } catch {
    return false;
  }
}

export async function requestAndroidBatteryOptimizationExemption(): Promise<{
  opened: boolean;
  ignored: boolean;
}> {
  if (!isAndroidNativeRuntime()) return { opened: false, ignored: true };

  return AndroidRuntimePermissions.requestBatteryOptimizationExemption();
}

export async function openAndroidOemBackgroundSettings(): Promise<boolean> {
  if (!isAndroidNativeRuntime()) return false;

  try {
    const result = await AndroidRuntimePermissions.openOemBackgroundSettings();

    return result.opened;
  } catch {
    return openAndroidAppSettings();
  }
}
