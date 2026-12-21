export type DashboardPermissionId = "microphone" | "notifications" | "bluetooth" | "location";
export type PermissionStateStatus = "granted" | "denied" | "prompt" | "unsupported";
export type PermissionSelectionMap = Record<DashboardPermissionId, boolean>;

export interface DashboardPermissionSnapshot {
  id: DashboardPermissionId;
  status: PermissionStateStatus;
}

export const DEFAULT_PERMISSION_SELECTION: PermissionSelectionMap = {
  microphone: false,
  notifications: false,
  bluetooth: false,
  location: false,
};

export function hasDashboardConsent(): boolean {
  return true;
}
export function readDashboardConsent(): PermissionSelectionMap {
  return { ...DEFAULT_PERMISSION_SELECTION };
}
export function openDashboardAppSettings(): void {}
export async function probeAllDashboardPermissions(): Promise<DashboardPermissionSnapshot[]> {
  return [
    { id: "microphone", status: "prompt" },
    { id: "notifications", status: "prompt" },
    { id: "bluetooth", status: "unsupported" },
    { id: "location", status: "prompt" },
  ];
}
export async function requestSelectedDashboardPermissions(
  selection: PermissionSelectionMap,
): Promise<PermissionSelectionMap> {
  return selection;
}
export function notifyWhenBackgrounded(_title?: string, _body?: string): void {}
export function subscribePermissionsModal(_cb: (open: boolean) => void): () => void {
  return () => {};
}
