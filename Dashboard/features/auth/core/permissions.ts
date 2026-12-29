import {
  type CompositeDevice,
  getCompositeDeviceMemberIds,
  type Macro,
  resolveSegmentGroup,
  type Segment,
  type WorkspaceView,
} from "@/features/iot";
import type {
  AuthUser,
  DeviceAccessMode,
  DeviceAccessPolicy,
  UserPermissions,
  UserRole,
  WorkspaceAccessView,
} from "../types";

export const ALL_WORKSPACE_ACCESS_VIEWS: readonly WorkspaceAccessView[] = [
  "home",
  "easy_setup",
  "analytics",
  "modules",
  "lighting",
  "automations",
  "settings",
] as const;

const VALID_VIEWS_SET = new Set<string>(ALL_WORKSPACE_ACCESS_VIEWS);

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const normalized = normalizeUsername(raw);

  if (!normalized) {
    return "نام کاربری را وارد کن.";
  }

  if (!USERNAME_PATTERN.test(normalized)) {
    return "نام کاربری باید 3 تا 32 کاراکتر شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.";
  }

  return null;
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "رمز عبور باید حداقل 8 کاراکتر باشد.";
  }

  if (password.length > 128) {
    return "رمز عبور نباید بیشتر از 128 کاراکتر باشد.";
  }

  const hasLetter = /[A-Za-z\u0600-\u06FF]/.test(password);
  const hasDigit = /\d/.test(password);

  if (!hasLetter || !hasDigit) {
    return "رمز عبور باید حداقل شامل یک حرف و یک عدد باشد.";
  }

  return null;
}

export function createOwnerPermissions(): UserPermissions {
  return {
    allowedViews: [...ALL_WORKSPACE_ACCESS_VIEWS],
    deviceAccess: {
      mode: "all",
      groups: [],
      segmentIds: [],
      compositeDeviceIds: [],
    },
    canControlOutputs: true,
    canExecuteMacros: true,
    canUseVoiceCommands: true,
    canEditHardwareConfig: true,
  };
}

export function createDefaultPermissionsForRole(role: UserRole): UserPermissions {
  if (role === "owner") {
    return createOwnerPermissions();
  }

  if (role === "manager") {
    return {
      allowedViews: ["home", "easy_setup", "analytics", "lighting", "automations"],
      deviceAccess: {
        mode: "all",
        groups: [],
        segmentIds: [],
        compositeDeviceIds: [],
      },
      canControlOutputs: true,
      canExecuteMacros: true,
      canUseVoiceCommands: true,
      canEditHardwareConfig: false,
    };
  }

  return {
    allowedViews: ["home", "lighting"],
    deviceAccess: {
      mode: "all",
      groups: [],
      segmentIds: [],
      compositeDeviceIds: [],
    },
    canControlOutputs: true,
    canExecuteMacros: true,
    canUseVoiceCommands: false,
    canEditHardwareConfig: false,
  };
}

function dedupeTrimmedStrings(values?: readonly string[]): string[] {
  if (!Array.isArray(values) || values.length === 0) return [];

  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < values.length; i += 1) {
    const clean = values[i].trim();

    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }

  return out;
}

function normalizeDeviceAccessMode(mode?: string): DeviceAccessMode {
  if (mode === "allowlist" || mode === "denylist") return mode;

  return "all";
}

function normalizeDeviceAccessPolicy(raw?: Partial<DeviceAccessPolicy>): DeviceAccessPolicy {
  const mode = normalizeDeviceAccessMode(raw?.mode);

  if (mode === "all") {
    return {
      mode: "all",
      groups: [],
      segmentIds: [],
      compositeDeviceIds: [],
    };
  }

  return {
    mode,
    groups: dedupeTrimmedStrings(raw?.groups),
    segmentIds: dedupeTrimmedStrings(raw?.segmentIds),
    compositeDeviceIds: dedupeTrimmedStrings(raw?.compositeDeviceIds),
  };
}

/**
 * Normalizes a permission object for a given role.
 * Owners always retain full unrestricted authority regardless of payload overrides.
 */
export function normalizeUserPermissions(
  raw: Partial<UserPermissions> | undefined,
  role: UserRole,
): UserPermissions {
  if (role === "owner") {
    return createOwnerPermissions();
  }

  const defaults = createDefaultPermissionsForRole(role);
  const rawViews = Array.isArray(raw?.allowedViews) ? raw.allowedViews : defaults.allowedViews;
  const viewsSet = new Set<WorkspaceAccessView>(["home"]);

  for (let i = 0; i < rawViews.length; i += 1) {
    const candidate = rawViews[i];

    if (candidate !== undefined && VALID_VIEWS_SET.has(candidate)) {
      viewsSet.add(candidate);
    }
  }

  const allowedViews: WorkspaceAccessView[] = [];

  for (let i = 0; i < ALL_WORKSPACE_ACCESS_VIEWS.length; i += 1) {
    const view = ALL_WORKSPACE_ACCESS_VIEWS[i];

    if (view !== undefined && viewsSet.has(view)) {
      allowedViews.push(view);
    }
  }

  return {
    allowedViews,
    deviceAccess: normalizeDeviceAccessPolicy(raw?.deviceAccess ?? defaults.deviceAccess),
    canControlOutputs: raw?.canControlOutputs ?? defaults.canControlOutputs,
    canExecuteMacros: raw?.canExecuteMacros ?? defaults.canExecuteMacros,
    canUseVoiceCommands: raw?.canUseVoiceCommands ?? defaults.canUseVoiceCommands,
    canEditHardwareConfig: raw?.canEditHardwareConfig ?? defaults.canEditHardwareConfig,
  };
}

export function isOwnerUser(user: AuthUser | null | undefined): boolean {
  return Boolean(user && user.status === "active" && user.role === "owner");
}

export function canAccessWorkspaceView(
  user: AuthUser | null | undefined,
  view: WorkspaceView,
): boolean {
  if (!user || user.status !== "active") return false;

  if (user.role === "owner") return true;

  if (view === "profile") return true;

  if (view === "users") return false;

  return user.permissions.allowedViews.includes(view);
}

function getPermissionSegmentGroups(segment: Pick<Segment, "group" | "extraGroups">): string[] {
  const primary = resolveSegmentGroup(segment.group);
  const groups = [primary];

  if (Array.isArray(segment.extraGroups)) {
    for (let i = 0; i < segment.extraGroups.length; i += 1) {
      const candidate = segment.extraGroups[i]?.trim();

      if (candidate && !groups.includes(candidate)) {
        groups.push(candidate);
      }
    }
  }

  return groups;
}

function canViewSegment(
  user: AuthUser | null | undefined,
  segment: Pick<Segment, "id" | "group" | "extraGroups">,
): boolean {
  if (!user || user.status !== "active") return false;

  if (user.role === "owner") return true;

  const policy = user.permissions.deviceAccess;

  if (policy.mode === "all") return true;

  const groupNames = getPermissionSegmentGroups(segment);
  const matchesSegment = policy.segmentIds.includes(segment.id);
  const matchesGroup = groupNames.some((g) => policy.groups.includes(g));

  if (policy.mode === "allowlist") {
    return matchesSegment || matchesGroup;
  }

  return !matchesSegment && !matchesGroup;
}

function canControlSegment(
  user: AuthUser | null | undefined,
  segment: Pick<Segment, "id" | "group" | "extraGroups">,
): boolean {
  if (!canViewSegment(user, segment)) return false;

  if (!user) return false;

  if (user.role === "owner") return true;

  return user.permissions.canControlOutputs;
}

function canViewCompositeDevice(
  user: AuthUser | null | undefined,
  device: Pick<CompositeDevice, "id" | "group">,
): boolean {
  if (!user || user.status !== "active") return false;

  if (user.role === "owner") return true;

  const policy = user.permissions.deviceAccess;

  if (policy.mode === "all") return true;

  const groupName = resolveSegmentGroup(device.group);
  const matchesDevice = policy.compositeDeviceIds.includes(device.id);
  const matchesGroup = policy.groups.includes(groupName);

  if (policy.mode === "allowlist") {
    return matchesDevice || matchesGroup;
  }

  return !matchesDevice && !matchesGroup;
}

function canControlCompositeDevice(
  user: AuthUser | null | undefined,
  device: Pick<CompositeDevice, "id" | "group">,
): boolean {
  if (!canViewCompositeDevice(user, device)) return false;

  if (!user) return false;

  if (user.role === "owner") return true;

  return user.permissions.canControlOutputs;
}

export function canControlPinForUser(
  user: AuthUser | null | undefined,
  pin: string,
  segments: readonly Segment[],
  compositeDevices: readonly CompositeDevice[],
): boolean {
  if (!user || user.status !== "active") return false;

  if (user.role === "owner") return true;

  if (!user.permissions.canControlOutputs) return false;

  let matchedAnySegment = false;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];

    if (!seg || seg.pin !== pin) continue;

    matchedAnySegment = true;

    if (!canControlSegment(user, seg)) {
      return false;
    }

    for (let j = 0; j < compositeDevices.length; j += 1) {
      const device = compositeDevices[j];
      if (!device) continue;
      const bindings = getCompositeDeviceMemberIds(device);

      if (bindings.includes(seg.id) && !canControlCompositeDevice(user, device)) {
        return false;
      }
    }
  }

  return matchedAnySegment || user.permissions.deviceAccess.mode === "all";
}

export function canExecuteMacroForUser(
  user: AuthUser | null | undefined,
  macro: Macro,
  segments: readonly Segment[],
  compositeDevices: readonly CompositeDevice[],
): boolean {
  if (!user || user.status !== "active") return false;

  if (user.role === "owner") return true;

  if (!user.permissions.canExecuteMacros || !user.permissions.canControlOutputs) return false;

  for (let i = 0; i < macro.actions.length; i += 1) {
    const action = macro.actions[i];
    if (!action) continue;

    if (action.actionKind === "http") {
      if (!user.permissions.canEditHardwareConfig) return false;
      continue;
    }

    if (
      action.targetPin &&
      !canControlPinForUser(user, action.targetPin, segments, compositeDevices)
    ) {
      return false;
    }
  }

  return true;
}

export function filterVisibleGroupsForUser(
  user: AuthUser | null | undefined,
  groupsOrder: readonly string[],
  segments: readonly Segment[],
  compositeDevices: readonly CompositeDevice[],
): string[] {
  if (!user || user.status !== "active") return [];

  if (user.role === "owner" || user.permissions.deviceAccess.mode === "all") {
    return [...groupsOrder];
  }

  const visibleGroups = new Set<string>();

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (seg && canViewSegment(user, seg)) {
      const segGroups = getPermissionSegmentGroups(seg);

      for (let g = 0; g < segGroups.length; g += 1) {
        const groupName = segGroups[g];
        if (groupName !== undefined) visibleGroups.add(groupName);
      }
    }
  }

  for (let i = 0; i < compositeDevices.length; i += 1) {
    const device = compositeDevices[i];
    if (device && canViewCompositeDevice(user, device)) {
      visibleGroups.add(resolveSegmentGroup(device.group));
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

export function getRoleDisplayLabel(role: UserRole): string {
  switch (role) {
    case "owner":
      return "رئیس سامانه";
    case "manager":
      return "ناظر";
    default:
      return "عضو";
  }
}

export function getUserDisplayName(user: AuthUser | null | undefined): string {
  if (!user) return "";

  const fullName = [user.profile.firstName, user.profile.lastName].filter(Boolean).join(" ").trim();

  return fullName || user.profile.displayName || user.username;
}
