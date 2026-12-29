export type DashboardPermissionId = "storage" | "audio" | "notifications" | "wakeLock";

export type PermissionStateStatus = "granted" | "denied" | "prompt" | "unsupported";

export interface DashboardPermissionSnapshot {
  id: DashboardPermissionId;
  status: PermissionStateStatus;
  detail?: string;
}

export type PermissionSelectionMap = Record<DashboardPermissionId, boolean>;

export interface DashboardConsentRecord {
  mode: "all" | "essential" | "custom";
  permissions: PermissionSelectionMap;
  updatedAt: number;
}

export const DEFAULT_PERMISSION_SELECTION: PermissionSelectionMap = {
  storage: true,
  audio: true,
  notifications: false,
  wakeLock: false,
};

const CONSENT_STORAGE_KEY = "dashboard_permissions_consent_v1";
const modalListeners = new Set<(open: boolean) => void>();

export function subscribePermissionsModal(listener: (open: boolean) => void): () => void {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}

export function openPermissionsSetupModal(): void {
  for (const listener of modalListeners) listener(true);
}

export function readDashboardConsent(): DashboardConsentRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DashboardConsentRecord>;
    if (!parsed || typeof parsed !== "object" || !parsed.permissions) return null;
    return {
      mode: parsed.mode === "all" || parsed.mode === "custom" ? parsed.mode : "essential",
      permissions: {
        storage: true,
        audio: Boolean(parsed.permissions.audio),
        notifications: Boolean(parsed.permissions.notifications),
        wakeLock: Boolean(parsed.permissions.wakeLock),
      },
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function hasDashboardConsent(): boolean {
  return readDashboardConsent() !== null;
}

export function clearDashboardConsent(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export async function probeAllDashboardPermissions(): Promise<
  Record<DashboardPermissionId, DashboardPermissionSnapshot>
> {
  const notifSupported = typeof window !== "undefined" && "Notification" in window;
  const notifStatus: PermissionStateStatus = !notifSupported
    ? "unsupported"
    : Notification.permission === "granted"
      ? "granted"
      : Notification.permission === "denied"
        ? "denied"
        : "prompt";

  const wakeLockSupported =
    typeof navigator !== "undefined" && "wakeLock" in navigator;

  return {
    storage: { id: "storage", status: "granted" },
    audio: { id: "audio", status: "granted" },
    notifications: { id: "notifications", status: notifStatus },
    wakeLock: { id: "wakeLock", status: wakeLockSupported ? "prompt" : "unsupported" },
  };
}

export async function requestSelectedDashboardPermissions(
  selection: PermissionSelectionMap,
  mode: DashboardConsentRecord["mode"] = "custom",
): Promise<Record<DashboardPermissionId, DashboardPermissionSnapshot>> {
  if (selection.notifications && typeof window !== "undefined" && "Notification" in window) {
    try {
      if (Notification.permission === "default") {
        await Notification.requestPermission();
      }
    } catch {
      // Ignore permission rejection or unsupported API.
    }
  }

  if (typeof window !== "undefined") {
    try {
      const record: DashboardConsentRecord = {
        mode,
        permissions: { ...selection, storage: true },
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage errors.
    }
  }

  return probeAllDashboardPermissions();
}

export function notifyWhenBackgrounded(title: string, body?: string): void {
  if (typeof document === "undefined" || !document.hidden) return;
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, body ? { body } : undefined);
  } catch {
    // Ignore notification delivery errors.
  }
}
