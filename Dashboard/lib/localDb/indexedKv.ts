export interface HydrationSummary {
  hydratedCount: number;
  recoveredFromOpfsCount: number;
}

export async function hydrateLocalStorageVault(): Promise<HydrationSummary> {
  return { hydratedCount: 0, recoveredFromOpfsCount: 0 };
}

export function readKvSync(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeKvSync(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

export async function removeKv(key: string): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function subscribeKvHydration(_cb: () => void): () => void {
  return () => {};
}
