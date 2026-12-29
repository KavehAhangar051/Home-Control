/**
 * Lightweight, dependency-free runtime bridge between `features/auth` and `features/iot`.
 * Keeps the in-memory bearer token and active user permission snapshot accessible to
 * IoT services and selectors without introducing feature-to-feature circular dependencies.
 */

export type BridgeUserRole = "owner" | "manager" | "member" | "guest";

export type BridgeAuthBackend = "cloudflare" | "local";

export type BridgeDeviceAccessMode = "all" | "allowlist" | "denylist";

export interface BridgeDeviceAccessPolicy {
  mode: BridgeDeviceAccessMode;
  groups: string[];
  segmentIds: string[];
  compositeDeviceIds: string[];
}

export interface BridgeUserPermissions {
  allowedViews: string[];
  deviceAccess: BridgeDeviceAccessPolicy;
  canControlOutputs: boolean;
  canExecuteMacros: boolean;
  canUseVoiceCommands: boolean;
  canEditHardwareConfig: boolean;
}

export interface BridgeAuthUserSnapshot {
  expiresAt?: number;
  /** True only for an explicitly device-local account, never a cached Worker account. */
  localOnly?: boolean;
  id: string;
  username: string;
  displayName: string;
  role: BridgeUserRole;
  status: "active" | "suspended";
  permissions: BridgeUserPermissions;
}

export interface BridgeAuditEventInput {
  action: "device.pin_updated" | "device.macro_executed" | "access.denied";
  target: string;
  allowed: boolean;
  detail: string;
}

type AuthSnapshotListener = () => void;

type AuditReporter = (event: BridgeAuditEventInput) => void;

let activeBearerToken: string | null = null;
let activeAuthBackend: BridgeAuthBackend | null = null;
let activeAuthUser: BridgeAuthUserSnapshot | null = null;
let auditReporter: AuditReporter | null = null;
let sessionExpiredHandler: (() => void) | null = null;

const snapshotListeners = new Set<AuthSnapshotListener>();

export function getAuthBearerToken(): string | null {
  return activeBearerToken;
}

export function getActiveAuthBackend(): BridgeAuthBackend | null {
  return activeAuthBackend;
}

export function setActiveAuthBackend(backend: BridgeAuthBackend | null): void {
  activeAuthBackend = backend;
}

export function setAuthBearerToken(token: string | null): void {
  activeBearerToken = token && token.trim() ? token.trim() : null;
}

export function getActiveAuthUserSnapshot(): BridgeAuthUserSnapshot | null {
  return activeAuthUser;
}

export function setActiveAuthUserSnapshot(user: BridgeAuthUserSnapshot | null): void {
  if (activeAuthUser === user) return;

  activeAuthUser = user;

  for (const listener of snapshotListeners) {
    listener();
  }
}

export function subscribeActiveAuthUserSnapshot(listener: AuthSnapshotListener): () => void {
  snapshotListeners.add(listener);

  return () => {
    snapshotListeners.delete(listener);
  };
}

export function registerAuthAuditReporter(reporter: AuditReporter | null): void {
  auditReporter = reporter;
}

export function reportAuthAuditEvent(event: BridgeAuditEventInput): void {
  // Defer the reporter invocation to a microtask so audit reporting never runs
  // synchronously inside the calling dispatch path (pin toggle, macro, rollback).
  queueMicrotask(() => {
    auditReporter?.(event);
  });
}

export function registerAuthSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function notifyAuthSessionExpired(): void {
  sessionExpiredHandler?.();
}

export interface BridgeSegmentLike {
  id: string;
  pin: string;
  group?: string;
  extraGroups?: readonly string[];
}

export interface BridgeCompositeDeviceLike {
  id: string;
  group?: string;
  kind?: string;
  thermostat?: {
    sensorSegmentId: string;
    outputs: ReadonlyArray<{ segmentId: string }>;
  };
  smartDoor?: {
    sensorSegmentId: string;
    controlSegmentId: string;
    lockSegmentId?: string;
  };
  rgbController?: {
    redSegmentId: string;
    greenSegmentId: string;
    blueSegmentId: string;
    whiteSegmentId?: string;
  };
  customBundle?: {
    memberSegmentIds: readonly string[];
  };
  memberSegmentIds?: readonly string[];
}

function compositeIncludesSegment(device: BridgeCompositeDeviceLike, segmentId: string): boolean {
  if (device.memberSegmentIds?.includes(segmentId)) return true;

  if (device.customBundle?.memberSegmentIds.includes(segmentId)) return true;

  if (device.thermostat) {
    if (device.thermostat.sensorSegmentId === segmentId) return true;

    for (let i = 0; i < device.thermostat.outputs.length; i += 1) {
      if (device.thermostat.outputs[i]?.segmentId === segmentId) return true;
    }
  }

  if (device.smartDoor) {
    if (
      device.smartDoor.sensorSegmentId === segmentId ||
      device.smartDoor.controlSegmentId === segmentId ||
      device.smartDoor.lockSegmentId === segmentId
    ) {
      return true;
    }
  }

  if (device.rgbController) {
    if (
      device.rgbController.redSegmentId === segmentId ||
      device.rgbController.greenSegmentId === segmentId ||
      device.rgbController.blueSegmentId === segmentId ||
      device.rgbController.whiteSegmentId === segmentId
    ) {
      return true;
    }
  }

  return false;
}

export interface BridgeMacroLike {
  actions: Array<{
    actionKind?: string;
    targetPin?: string;
  }>;
}

function normalizeBridgeGroup(group?: string): string {
  const trimmed = group?.trim();

  return trimmed || "Test";
}

/**
 * Pure permission check usable directly inside `features/iot` without importing `features/auth`.
 * No active user snapshot always denies access; tests must install an explicit principal.
 */
export function isSegmentVisibleForBridgeUser(
  user: BridgeAuthUserSnapshot | null,
  segmentId: string,
  groupName: string,
): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  const policy = user.permissions.deviceAccess;

  if (policy.mode === "all") return true;

  const resolvedGroup = normalizeBridgeGroup(groupName);
  const matchesSegment = policy.segmentIds.includes(segmentId);
  const matchesGroup = policy.groups.includes(resolvedGroup);

  if (policy.mode === "allowlist") {
    return matchesSegment || matchesGroup;
  }

  return !matchesSegment && !matchesGroup;
}

export function isCompositeVisibleForBridgeUser(
  user: BridgeAuthUserSnapshot | null,
  deviceId: string,
  groupName: string,
): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  const policy = user.permissions.deviceAccess;

  if (policy.mode === "all") return true;

  const resolvedGroup = normalizeBridgeGroup(groupName);
  const matchesDevice = policy.compositeDeviceIds.includes(deviceId);
  const matchesGroup = policy.groups.includes(resolvedGroup);

  if (policy.mode === "allowlist") {
    return matchesDevice || matchesGroup;
  }

  return !matchesDevice && !matchesGroup;
}

export function canBridgeUserView(user: BridgeAuthUserSnapshot | null, view: string): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  if (user.role === "guest") {
    return view !== "profile" && view !== "users" && user.permissions.allowedViews.includes(view);
  }

  if (view === "profile") return true;

  if (view === "users") return false;

  return user.permissions.allowedViews.includes(view);
}

export function canBridgeUserEditHardwareConfig(user: BridgeAuthUserSnapshot | null): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  return user.permissions.canEditHardwareConfig;
}

function canBridgeUserControlOutputs(user: BridgeAuthUserSnapshot | null): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  return user.permissions.canControlOutputs;
}

function canBridgeUserExecuteMacros(user: BridgeAuthUserSnapshot | null): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  return user.permissions.canExecuteMacros && canBridgeUserControlOutputs(user);
}

export function canBridgeUserUseVoice(user: BridgeAuthUserSnapshot | null): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  return user.permissions.canUseVoiceCommands && user.permissions.canControlOutputs;
}

function isSegmentVisibleInAnyGroup(
  user: BridgeAuthUserSnapshot | null,
  seg: BridgeSegmentLike,
): boolean {
  const primaryGroup = normalizeBridgeGroup(seg.group);

  if (isSegmentVisibleForBridgeUser(user, seg.id, primaryGroup)) {
    return true;
  }

  if (Array.isArray(seg.extraGroups)) {
    for (let i = 0; i < seg.extraGroups.length; i += 1) {
      const extra = seg.extraGroups[i]?.trim();

      if (extra && isSegmentVisibleForBridgeUser(user, seg.id, extra)) {
        return true;
      }
    }
  }

  return false;
}

export function canBridgeUserControlPin(
  user: BridgeAuthUserSnapshot | null,
  pin: string,
  segments: readonly BridgeSegmentLike[],
  compositeDevices: readonly BridgeCompositeDeviceLike[],
): boolean {
  if (!user) return false;

  if (user.status !== "active") return false;

  if (user.role === "owner") return true;

  if (!user.permissions.canControlOutputs) return false;

  let matchedAnySegment = false;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg) continue;

    if (seg.pin !== pin) continue;

    matchedAnySegment = true;

    if (!isSegmentVisibleInAnyGroup(user, seg)) {
      return false;
    }

    for (let j = 0; j < compositeDevices.length; j += 1) {
      const device = compositeDevices[j];
      if (!device) continue;

      if (
        compositeIncludesSegment(device, seg.id) &&
        !isCompositeVisibleForBridgeUser(user, device.id, normalizeBridgeGroup(device.group))
      ) {
        return false;
      }
    }
  }

  return matchedAnySegment || user.permissions.deviceAccess.mode === "all";
}

export function canBridgeUserExecuteMacro(
  user: BridgeAuthUserSnapshot | null,
  macro: BridgeMacroLike,
  segments: readonly BridgeSegmentLike[],
  compositeDevices: readonly BridgeCompositeDeviceLike[],
): boolean {
  if (!canBridgeUserExecuteMacros(user)) return false;

  if (!user) return false;

  if (user.role === "owner") return true;

  for (let i = 0; i < macro.actions.length; i += 1) {
    const action = macro.actions[i];
    if (!action) continue;

    // Guest sessions can run local pin actions and dashboard notifications, but not HTTP actions.
    if (user.role === "guest") {
      if (action.actionKind === "http") return false;

      if (action.actionKind !== "notify" && !action.targetPin) return false;
    }

    if (action.actionKind === "http") {
      if (!user.permissions.canEditHardwareConfig) return false;
      continue;
    }

    if (
      action.targetPin &&
      !canBridgeUserControlPin(user, action.targetPin, segments, compositeDevices)
    ) {
      return false;
    }
  }

  return true;
}

export function filterVisibleBridgeGroups(
  user: BridgeAuthUserSnapshot | null,
  groupsOrder: readonly string[],
  segments: readonly BridgeSegmentLike[],
  compositeDevices: readonly BridgeCompositeDeviceLike[],
): string[] {
  if (!user) return [];

  if (user.status !== "active") return [];

  if (user.role === "owner" || user.permissions.deviceAccess.mode === "all") {
    return [...groupsOrder];
  }

  const visibleGroups = new Set<string>();

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (!seg) continue;
    const groupName = normalizeBridgeGroup(seg.group);

    if (isSegmentVisibleForBridgeUser(user, seg.id, groupName)) {
      visibleGroups.add(groupName);
    }

    if (Array.isArray(seg.extraGroups)) {
      for (let e = 0; e < seg.extraGroups.length; e += 1) {
        const extra = seg.extraGroups[e]?.trim();

        if (extra && isSegmentVisibleForBridgeUser(user, seg.id, extra)) {
          visibleGroups.add(extra);
        }
      }
    }
  }

  for (let i = 0; i < compositeDevices.length; i += 1) {
    const device = compositeDevices[i];
    if (!device) continue;
    const groupName = normalizeBridgeGroup(device.group);

    if (isCompositeVisibleForBridgeUser(user, device.id, groupName)) {
      visibleGroups.add(groupName);
    }
  }

  const out: string[] = [];

  for (let i = 0; i < groupsOrder.length; i += 1) {
    const groupName = groupsOrder[i];
    if (groupName !== undefined && visibleGroups.has(groupName)) {
      out.push(groupName);
    }
  }

  return out;
}
