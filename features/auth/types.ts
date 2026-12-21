import type {
  DashboardThemeOverrides,
  DashboardThemePresetId,
} from "@/components/motion/theme-presets";
import type { ThemeVariant } from "@/components/motion/theme-toggle-config";
import type {
  GroupPersonalization,
  SavedTrellisLayout,
  SegmentPersonalization,
  UserProfileGender,
  WorkspaceDisplayMode,
} from "@/features/iot";
import type { DailyIconProfileAssignments } from "@/features/iot";
import type { DashboardFontId } from "@/lib/fonts";
import type { SliderStylePreference } from "@/lib/sliderStyles";

export type UserRole = "owner" | "manager" | "member";

export type UserAccountStatus = "active" | "suspended";

export type AuthBackendKind = "cloudflare" | "local";

export type WorkspaceAccessView =
  | "home"
  | "easy_setup"
  | "analytics"
  | "modules"
  | "lighting"
  | "automations"
  | "settings";

export type DeviceAccessMode = "all" | "allowlist" | "denylist";

export interface DeviceAccessPolicy {
  mode: DeviceAccessMode;
  groups: string[];
  segmentIds: string[];
  compositeDeviceIds: string[];
}

export interface UserPermissions {
  allowedViews: WorkspaceAccessView[];
  deviceAccess: DeviceAccessPolicy;
  canControlOutputs: boolean;
  canExecuteMacros: boolean;
  canUseVoiceCommands: boolean;
  canEditHardwareConfig: boolean;
}

export interface UserAccountProfile {
  firstName: string;
  lastName: string;
  displayName: string;
  age: number | null;
  gender: UserProfileGender;
  avatarDataUrl: string | null;
}

export type AuthOfflineReason = "offline" | "timeout" | "captive_portal" | "server_unavailable";

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
  status: UserAccountStatus;
  profile: UserAccountProfile;
  permissions: UserPermissions;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
  /** True when created via one-tap local offline start without a user-chosen password. */
  quickLocalStart?: boolean;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: number;
  user: AuthUser;
  backend: AuthBackendKind;
  /** True for a device-only account; it is not a Cloudflare Worker identity. */
  localOnly?: boolean;
  /** Ephemeral device guest: no user record, password, bearer token, or cloud identity. */
  deviceGuest?: boolean;
}

export interface AuthStatusSnapshot {
  authEnabled: boolean;
  initialized: boolean;
  workspaceName: string;
  requiresSetupKey: boolean;
  backend: AuthBackendKind;
  /** True when a Cloudflare-backed account is being authenticated from this device’s offline cache. */
  offlineFallback?: boolean;
  /** True when this device's local workspace is the selected identity source. */
  localOnly?: boolean;
  /** Optional diagnostic hint explaining why offline/local fallback was selected. */
  offlineReason?: AuthOfflineReason;
}

export type AuditEventAction =
  | "auth.bootstrap"
  | "auth.login_success"
  | "auth.login_failed"
  | "auth.logout"
  | "auth.password_changed"
  | "user.created"
  | "user.updated"
  | "user.deleted"
  | "user.password_reset"
  | "device.pin_updated"
  | "device.macro_executed"
  | "access.denied";

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actorUserId: string | null;
  actorUsername: string;
  actorDisplayName: string;
  actorRole: UserRole | "anonymous";
  action: AuditEventAction;
  target: string;
  allowed: boolean;
  detail: string;
}

export interface BootstrapOwnerInput {
  workspaceName: string;
  displayName: string;
  username: string;
  password: string;
  setupKey?: string;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface CreateUserInput {
  displayName: string;
  username: string;
  password: string;
  role: UserRole;
  permissions?: Partial<UserPermissions>;
}

export interface UpdateUserInput {
  displayName?: string;
  role?: UserRole;
  status?: UserAccountStatus;
  permissions?: UserPermissions;
}

export interface UpdateOwnProfileInput {
  firstName: string;
  lastName: string;
  age: number | null;
  gender: UserProfileGender;
  avatarDataUrl: string | null;
}

export interface UserPreferencesSnapshot {
  version: 1;
  updatedAt: number;
  groupsOrder: string[];
  segmentOrderByGroup: Record<string, string[]>;
  groupConfigs: Record<string, { maxCols: number; icon?: string }>;
  groupsCols: number;
  workspaceDisplayMode: WorkspaceDisplayMode;
  themePreset: DashboardThemePresetId;
  themeOverrides: DashboardThemeOverrides;
  isDark: boolean;
  accent3: string;
  accent4: string;
  accent4Secondary: string;
  accent4CycleEnabled: boolean;
  darkBlackness: number;
  lightWhiteness: number;
  animationsEnabled: boolean;
  showSegmentSettingsMenus: boolean;
  segmentPersonalizations: Record<string, SegmentPersonalization>;
  groupPersonalizations: Record<string, GroupPersonalization>;
  themeTransitionVariant: ThemeVariant;
  headerTitle: string;
  selectedFont: DashboardFontId;
  isSidebarCollapsed: boolean;
  manualSaveMode: boolean;
  hapticsEnabled: boolean;
  wakeLockEnabled: boolean;
  sliderStyle: SliderStylePreference;
  savedTrellisLayouts: SavedTrellisLayout[];
  /** User-scoped weekday icon selections; uploaded bytes remain in local IndexedDB. */
  dailyIconAssignments?: DailyIconProfileAssignments;
  dailyIconsEnabled?: boolean;
  /** Optional, per-user opt-in for the Android animated home-screen widget. */
  animatedHomeWidgetEnabled?: boolean;
}

export interface SharedCanvasWorkspace {
  settings: {
    subMode: "groups" | "segments";
    snapToGrid: boolean;
    cascadeGroupDrag: boolean;
    compactView: boolean;
  };
  nodes: Partial<
    Record<
      "groups" | "segments",
      Record<string, { x: number; y: number; width: number; height: number; zIndex: number }>
    >
  >;
}

/** Portable dashboard appearance and layout fields; excludes profile and device state. */
export type SharedPersonalizationSnapshot = Pick<
  UserPreferencesSnapshot,
  | "version"
  | "updatedAt"
  | "groupsOrder"
  | "segmentOrderByGroup"
  | "groupConfigs"
  | "groupsCols"
  | "workspaceDisplayMode"
  | "themePreset"
  | "themeOverrides"
  | "isDark"
  | "accent3"
  | "accent4"
  | "accent4Secondary"
  | "accent4CycleEnabled"
  | "darkBlackness"
  | "lightWhiteness"
  | "animationsEnabled"
  | "showSegmentSettingsMenus"
  | "segmentPersonalizations"
  | "groupPersonalizations"
  | "themeTransitionVariant"
  | "headerTitle"
  | "selectedFont"
  | "isSidebarCollapsed"
  | "manualSaveMode"
  | "sliderStyle"
  | "savedTrellisLayouts"
> & {
  /** Portable free-canvas geometry; optional for compatibility with previously published presets. */
  canvasWorkspace?: SharedCanvasWorkspace;
};

export interface SharedPersonalizationSummary {
  id: string;
  title: string;
  authorDisplayName: string;
  createdAt: number;
  updatedAt: number;
  isOwner: boolean;
}

export interface SharedPersonalizationRecord extends SharedPersonalizationSummary {
  snapshot: SharedPersonalizationSnapshot;
}

export interface AuthActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  retryAfterSeconds?: number;
}
