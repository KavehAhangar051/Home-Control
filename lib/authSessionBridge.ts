export interface BridgeAuthUserSnapshot {
  id: string;
  username: string;
  displayName?: string;
  role: string;
  permissions?: Record<string, boolean>;
  allowedGroupIds?: string[];
  allowedSegmentIds?: string[];
  [key: string]: unknown;
}

let activeBackend: string = "local";
let activeUser: BridgeAuthUserSnapshot | null = null;
let bearerToken: string | null = null;
let auditReporter: ((event: unknown) => void) | null = null;
let expiredHandler: (() => void) | null = null;

export function getActiveAuthBackend(): string {
  return activeBackend;
}
export function setActiveAuthBackend(backend: string): void {
  activeBackend = backend;
}
export function getActiveAuthUserSnapshot(): BridgeAuthUserSnapshot | null {
  return activeUser;
}
export function setActiveAuthUserSnapshot(user: BridgeAuthUserSnapshot | null): void {
  activeUser = user;
}
export function getAuthBearerToken(): string | null {
  return bearerToken;
}
export function setAuthBearerToken(token: string | null): void {
  bearerToken = token;
}
export function registerAuthAuditReporter(fn: ((event: unknown) => void) | null): void {
  auditReporter = fn;
}
export function reportAuthAuditEvent(event: unknown): void {
  auditReporter?.(event);
}
export function registerAuthSessionExpiredHandler(fn: (() => void) | null): void {
  expiredHandler = fn;
}
export function notifyAuthSessionExpired(): void {
  expiredHandler?.();
}
export function canBridgeUserControlPin(_pin?: number | string): boolean {
  return true;
}
export function canBridgeUserEditHardwareConfig(): boolean {
  return true;
}
export function canBridgeUserExecuteMacro(_macroId?: string): boolean {
  return true;
}
export function canBridgeUserUseVoice(): boolean {
  return true;
}
export function canBridgeUserView(_view?: string): boolean {
  return true;
}
export function filterVisibleBridgeGroups<T>(groups: T[]): T[] {
  return groups;
}
export function isSegmentVisibleForBridgeUser(_segment?: unknown): boolean {
  return true;
}
