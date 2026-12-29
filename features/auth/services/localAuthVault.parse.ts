import * as v from "valibot";
import type { PasswordHashRecord } from "../core/crypto";
import { normalizeUsername, normalizeUserPermissions } from "../core/permissions";
import type {
  AuditLogEntry,
  AuthUser,
  UserAccountProfile,
  UserAccountStatus,
  UserPermissions,
  UserPreferencesSnapshot,
  UserRole,
  WorkspaceAccessView,
} from "../types";

export const MAX_AUDIT_ENTRIES = 250;
export const MAX_SESSIONS_PER_USER = 16;

const FiniteNumberSchema = v.pipe(v.number(), v.finite());
const JsonObjectSchema = v.record(v.string(), v.unknown());
const StringArraySchema = v.array(v.string());

const UserRoleSchema = v.picklist(["owner", "manager", "member"]);
const UserAccountStatusSchema = v.picklist(["active", "suspended"]);
const UserProfileGenderSchema = v.picklist(["female", "male", "non-binary", "prefer-not-to-say"]);

const WorkspaceAccessViewSchema = v.picklist([
  "home",
  "easy_setup",
  "analytics",
  "modules",
  "lighting",
  "automations",
  "settings",
]);

const DeviceAccessModeSchema = v.picklist(["all", "allowlist", "denylist"]);

const AuditEventActionSchema = v.picklist([
  "auth.bootstrap",
  "auth.login_success",
  "auth.login_failed",
  "auth.logout",
  "auth.password_changed",
  "user.created",
  "user.updated",
  "user.deleted",
  "user.password_reset",
  "device.pin_updated",
  "device.macro_executed",
  "access.denied",
]);

const PasswordHashRecordSchema = v.object({
  algorithm: v.literal("PBKDF2-SHA256"),
  iterations: FiniteNumberSchema,
  saltHex: v.string(),
  hashHex: v.string(),
});

const LocalSessionSchema = v.object({
  tokenHash: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  expiresAt: FiniteNumberSchema,
});

const StoredFailedAttemptSchema = v.object({
  count: FiniteNumberSchema,
  lockedUntil: FiniteNumberSchema,
});

const RawStoredUserSchema = v.looseObject({
  id: v.string(),
  username: v.string(),
  role: UserRoleSchema,
  status: UserAccountStatusSchema,
  profile: JsonObjectSchema,
  passwordHash: PasswordHashRecordSchema,
  createdAt: FiniteNumberSchema,
  updatedAt: FiniteNumberSchema,
});

const RawAuditLogEntrySchema = v.looseObject({
  id: v.string(),
  timestamp: FiniteNumberSchema,
  actorUsername: v.string(),
  actorDisplayName: v.string(),
  action: AuditEventActionSchema,
  target: v.string(),
  allowed: v.boolean(),
  detail: v.string(),
});

const VersionOneEnvelopeSchema = v.looseObject({
  version: v.literal(1),
});

export interface StoredVaultUser {
  id: string;
  username: string;
  role: UserRole;
  status: UserAccountStatus;
  profile: UserAccountProfile;
  permissions: UserPermissions;
  passwordHash: PasswordHashRecord;
  sessions?: StoredLocalSession[];
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
  quickLocalStart?: boolean;
}

interface StoredFailedAttempt {
  count: number;
  lockedUntil: number;
}

export interface LocalAuthVaultDocument {
  version: 1;
  workspaceName: string;
  users: StoredVaultUser[];
  auditLogs: AuditLogEntry[];
  preferencesByUserId: Record<string, UserPreferencesSnapshot>;
  failedAttempts: Record<string, StoredFailedAttempt>;
  /** Device-local workspace choice; it never grants or implies a Cloudflare identity. */
  localOnly?: boolean;
}

export interface StoredLocalSession {
  tokenHash: string;
  expiresAt: number;
}

function createEmptyVaultDocument(): LocalAuthVaultDocument {
  return {
    version: 1,
    workspaceName: "خانه هوشمند",
    users: [],
    auditLogs: [],
    preferencesByUserId: {},
    failedAttempts: {},
    localOnly: false,
  };
}

export function toPublicUser(user: StoredVaultUser): AuthUser {
  const publicUser: AuthUser = {
    id: user.id,
    username: user.username,
    role: user.role,
    status: user.status,
    profile: { ...user.profile },
    permissions: normalizeUserPermissions(user.permissions, user.role),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };

  if (user.quickLocalStart) publicUser.quickLocalStart = true;

  return publicUser;
}

interface SplitDisplayNameResult {
  firstName: string;
  lastName: string;
}

export function splitDisplayName(displayName: string): SplitDisplayNameResult {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return { firstName: "", lastName: "" };
  }

  if (parts.length === 1) {
    return { firstName: parts[0] ?? "", lastName: "" };
  }

  return {
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
  };
}

function parseLocalSessions(raw: unknown): StoredLocalSession[] {
  const sessions: StoredLocalSession[] = [];

  if (!Array.isArray(raw)) return sessions;

  const now = Date.now();

  for (const entry of raw.slice(-MAX_SESSIONS_PER_USER)) {
    const parsed = v.safeParse(LocalSessionSchema, entry);

    if (parsed.success && parsed.output.expiresAt > now) {
      sessions.push(parsed.output);
    }
  }

  return sessions;
}

function parsePartialPermissions(raw: unknown): Partial<UserPermissions> | undefined {
  const obj = v.safeParse(JsonObjectSchema, raw);

  if (!obj.success) return undefined;

  const parsed: Partial<UserPermissions> = {};

  if (Array.isArray(obj.output["allowedViews"])) {
    parsed.allowedViews = obj.output["allowedViews"].filter((view): view is WorkspaceAccessView =>
      v.safeParse(WorkspaceAccessViewSchema, view).success,
    );
  }

  const deviceAccess = v.safeParse(JsonObjectSchema, obj.output["deviceAccess"]);

  if (deviceAccess.success) {
    const mode = v.safeParse(DeviceAccessModeSchema, deviceAccess.output["mode"]);
    const groups = v.safeParse(StringArraySchema, deviceAccess.output["groups"]);
    const segmentIds = v.safeParse(StringArraySchema, deviceAccess.output["segmentIds"]);
    const compositeDeviceIds = v.safeParse(
      StringArraySchema,
      deviceAccess.output["compositeDeviceIds"],
    );

    parsed.deviceAccess = {
      mode: mode.success ? mode.output : "all",
      groups: groups.success ? groups.output : [],
      segmentIds: segmentIds.success ? segmentIds.output : [],
      compositeDeviceIds: compositeDeviceIds.success ? compositeDeviceIds.output : [],
    };
  }

  const canControlOutputs = v.safeParse(v.boolean(), obj.output["canControlOutputs"]);
  if (canControlOutputs.success) parsed.canControlOutputs = canControlOutputs.output;

  const canExecuteMacros = v.safeParse(v.boolean(), obj.output["canExecuteMacros"]);
  if (canExecuteMacros.success) parsed.canExecuteMacros = canExecuteMacros.output;

  const canUseVoiceCommands = v.safeParse(v.boolean(), obj.output["canUseVoiceCommands"]);
  if (canUseVoiceCommands.success) parsed.canUseVoiceCommands = canUseVoiceCommands.output;

  const canEditHardwareConfig = v.safeParse(v.boolean(), obj.output["canEditHardwareConfig"]);
  if (canEditHardwareConfig.success) parsed.canEditHardwareConfig = canEditHardwareConfig.output;

  return parsed;
}

function parseStoredUser(raw: unknown): StoredVaultUser | null {
  const parsed = v.safeParse(RawStoredUserSchema, raw);

  if (!parsed.success) return null;

  const user = parsed.output;
  const rawProfile = user.profile;

  const firstName = v.safeParse(v.string(), rawProfile["firstName"]);
  const lastName = v.safeParse(v.string(), rawProfile["lastName"]);
  const displayName = v.safeParse(v.string(), rawProfile["displayName"]);
  const age = v.safeParse(FiniteNumberSchema, rawProfile["age"]);
  const gender = v.safeParse(UserProfileGenderSchema, rawProfile["gender"]);
  const avatarDataUrl = v.safeParse(v.string(), rawProfile["avatarDataUrl"]);

  const profile: UserAccountProfile = {
    firstName: firstName.success ? firstName.output : "",
    lastName: lastName.success ? lastName.output : "",
    displayName: displayName.success ? displayName.output : user.username,
    age: age.success ? age.output : null,
    gender: gender.success ? gender.output : "",
    avatarDataUrl: avatarDataUrl.success ? avatarDataUrl.output : null,
  };

  const lastLoginAt = v.safeParse(FiniteNumberSchema, user["lastLoginAt"]);
  const quickLocalStart = v.safeParse(v.boolean(), user["quickLocalStart"]);

  const storedUser: StoredVaultUser = {
    id: user.id,
    username: normalizeUsername(user.username),
    role: user.role,
    status: user.status,
    profile,
    permissions: normalizeUserPermissions(parsePartialPermissions(user["permissions"]), user.role),
    passwordHash: user.passwordHash,
    sessions: user.status === "active" ? parseLocalSessions(user["sessions"]) : [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: lastLoginAt.success ? lastLoginAt.output : null,
  };

  if (quickLocalStart.success && quickLocalStart.output) {
    storedUser.quickLocalStart = true;
  }

  return storedUser;
}

export function parseVaultDocument(rawText: string | null): LocalAuthVaultDocument {
  if (!rawText) return createEmptyVaultDocument();

  try {
    const rawParsed: unknown = JSON.parse(rawText);
    const envelope = v.safeParse(VersionOneEnvelopeSchema, rawParsed);

    if (!envelope.success) {
      return createEmptyVaultDocument();
    }

    const parsed = envelope.output;
    const users: StoredVaultUser[] = [];

    if (Array.isArray(parsed["users"])) {
      for (let i = 0; i < parsed["users"].length; i += 1) {
        const user = parseStoredUser(parsed["users"][i]);

        if (user) users.push(user);
      }
    }

    const auditLogs: AuditLogEntry[] = [];

    if (Array.isArray(parsed["auditLogs"])) {
      for (let i = 0; i < parsed["auditLogs"].length; i += 1) {
        const entryResult = v.safeParse(RawAuditLogEntrySchema, parsed["auditLogs"][i]);

        if (!entryResult.success) continue;

        const entry = entryResult.output;
        const actorRole = v.safeParse(UserRoleSchema, entry["actorRole"]);
        const actorUserId = v.safeParse(v.string(), entry["actorUserId"]);

        auditLogs.push({
          id: entry.id,
          timestamp: entry.timestamp,
          actorUserId: actorUserId.success ? actorUserId.output : null,
          actorUsername: entry.actorUsername,
          actorDisplayName: entry.actorDisplayName,
          actorRole: actorRole.success ? actorRole.output : "anonymous",
          action: entry.action,
          target: entry.target,
          allowed: entry.allowed,
          detail: entry.detail,
        });
      }
    }

    const preferencesByUserId: Record<string, UserPreferencesSnapshot> = {};
    const rawPreferences = v.safeParse(JsonObjectSchema, parsed["preferencesByUserId"]);

    if (rawPreferences.success) {
      for (const [userId, prefs] of Object.entries(rawPreferences.output)) {
        const prefsEnvelope = v.safeParse(VersionOneEnvelopeSchema, prefs);

        if (prefsEnvelope.success) {
          // SAFETY: version-checked snapshot persisted by this vault via JSON.stringify
          preferencesByUserId[userId] = JSON.parse(
            JSON.stringify(prefsEnvelope.output),
          ) as UserPreferencesSnapshot;
        }
      }
    }

    const failedAttempts: Record<string, StoredFailedAttempt> = {};
    const rawFailedAttempts = v.safeParse(JsonObjectSchema, parsed["failedAttempts"]);

    if (rawFailedAttempts.success) {
      for (const [key, item] of Object.entries(rawFailedAttempts.output)) {
        const attempt = v.safeParse(StoredFailedAttemptSchema, item);

        if (attempt.success) {
          failedAttempts[key] = attempt.output;
        }
      }
    }

    const workspaceNameResult = v.safeParse(v.string(), parsed["workspaceName"]);
    const localOnlyResult = v.safeParse(v.boolean(), parsed["localOnly"]);

    const document: LocalAuthVaultDocument = {
      version: 1,
      workspaceName:
        workspaceNameResult.success && workspaceNameResult.output.trim()
          ? workspaceNameResult.output.trim()
          : "خانه هوشمند",
      users,
      auditLogs: auditLogs.slice(0, MAX_AUDIT_ENTRIES),
      preferencesByUserId,
      failedAttempts,
    };

    if (localOnlyResult.success) {
      document.localOnly = localOnlyResult.output;
    }

    return document;
  } catch {
    return createEmptyVaultDocument();
  }
}
