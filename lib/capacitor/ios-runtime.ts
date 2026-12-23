import { isIosNativePlatform } from "./runtime";

/** True only inside the native iOS shell. */
export function isIosNativeRuntime(): boolean {
  return isIosNativePlatform();
}

/**
 * No native iOS app-settings bridge ships in this repository, so this always reports
 * "not opened" and callers show their manual instructions instead.
 */
export async function openIosAppSettings(): Promise<boolean> {
  return false;
}
