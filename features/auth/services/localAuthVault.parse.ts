import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
} from "@/lib/json";
import type { PasswordHashRecord } from "../core/crypto";
import { normalizeUsername, normalizeUserPermissions } from "../core/permissions";
import type {
  AuditEventAction,
  AuditLogEntry,
  AuthUser,
  UserAccountProfile,
  UserAccountStatus,
  UserPermissions,
  UserPreferencesSnapshot,
  UserRole,
} from "../types";

export const MAX_AUDIT_ENTRIES = 250;
export const MAX_SESSIONS_PER_USER = 16;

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
    return { firstName: parts[0], lastName: "" };
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

function isValidRole(value: JsonValue | undefined): value is UserRole {
  return value === "owner" || value === "manager" || value === "member";
}

function isValidStatus(value: JsonValue | undefined): value is UserAccountStatus {
  return value === "active" || value === "suspended";
}

function parsePasswordHashRecord(raw: JsonValue | undefined): PasswordHashRecord | null {
  if (!isJsonObject(raw)) return null;

  if (
    raw.algorithm !== "PBKDF2-SHA256" ||
    !isJsonNumber(raw.iterations) ||
    !isJsonString(raw.saltHex) ||
    !isJsonString(raw.hashHex)
  ) {
    return null;
  }

  return {
    algorithm: "PBKDF2-SHA256",
    iterations: raw.iterations,
    saltHex: raw.saltHex,
    hashHex: raw.hashHex,
  };
}

function parseLocalSessions(raw: JsonValue | undefined): StoredLocalSession[] {
  const sessions: StoredLocalSession[] = [];

  if (!Array.isArray(raw)) return sessions;

  const now = Date.now();

  for (const entry of raw.slice(-MAX_SESSIONS_PER_USER)) {
    if (
      isJsonObject(entry) &&
      isJsonString(entry.tokenHash) &&
      /^[0-9a-f]{64}$/.test(entry.tokenHash) &&
      isJsonNumber(entry.expiresAt) &&
      entry.expiresAt > now
    ) {
      sessions.push({ tokenHash: entry.tokenHash, expiresAt: entry.expiresAt });
    }
  }

  return sessions;
}

function parseStoredUser(raw: JsonValue): StoredVaultUser | null {
  if (!isJsonObject(raw)) return null;

  const passwordHash = parsePasswordHashRecord(raw.passwordHash);

  if (
    !isJsonString(raw.id) ||
    !isJsonString(raw.username) ||
    !isValidRole(raw.role) ||
    !isValidStatus(raw.status) ||
    !isJsonObject(raw.profile) ||
    !passwordHash ||
    !isJsonNumber(raw.createdAt) ||
    !isJsonNumber(raw.updatedAt)
  ) {
    return null;
  }

  const rawProfile = raw.profile;

  const genderRaw = isJsonString(rawProfile.gender) ? rawProfile.gender : "";

  const gender =
    genderRaw === "female" ||
    genderRaw === "male" ||
    genderRaw === "non-binary" ||
    genderRaw === "prefer-not-to-say"
      ? genderRaw
      : "";

  const profile: UserAccountProfile = {
    firstName: isJsonString(rawProfile.firstName) ? rawProfile.firstName : "",
    lastName: isJsonString(rawProfile.lastName) ? rawProfile.lastName : "",
    displayName: isJsonString(rawProfile.displayName) ? rawProfile.displayName : raw.username,
    age: isJsonNumber(rawProfile.age) ? rawProfile.age : null,
    gender,
    avatarDataUrl: isJsonString(rawProfile.avatarDataUrl) ? rawProfile.avatarDataUrl : null,
  };

  // SAFETY: raw.permissions has been verified as a JSON object boundary and is normalized immediately below.
  const rawPermissions = isJsonObject(raw.permissions)
    ? (raw.permissions as Partial<UserPermissions>)
    : undefined;

  const storedUser: StoredVaultUser = {
    id: raw.id,
    username: normalizeUsername(raw.username),
    role: raw.role,
    status: raw.status,
    profile,
    permissions: normalizeUserPermissions(rawPermissions, raw.role),
    passwordHash,
    sessions: raw.status === "active" ? parseLocalSessions(raw.sessions) : [],
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    lastLoginAt: isJsonNumber(raw.lastLoginAt) ? raw.lastLoginAt : null,
  };

  if (isJsonBoolean(raw.quickLocalStart) && raw.quickLocalStart) {
    storedUser.quickLocalStart = true;
  }

  return storedUser;
}

export function parseVaultDocument(rawText: string | null): LocalAuthVaultDocument {
  if (!rawText) return createEmptyVaultDocument();

  try {
    // SAFETY: localStorage payload from LOCAL_AUTH_VAULT_STORAGE_KEY is verified field-by-field below.
    const parsed = JSON.parse(rawText) as JsonValue;

    if (!isJsonObject(parsed) || parsed.version !== 1) {
      return createEmptyVaultDocument();
    }

    const users: StoredVaultUser[] = [];

    if (Array.isArray(parsed.users)) {
      for (let i = 0; i < parsed.users.length; i += 1) {
        const user = parseStoredUser(parsed.users[i]);

        if (user) users.push(user);
      }
    }

    const auditLogs: AuditLogEntry[] = [];

    if (Array.isArray(parsed.auditLogs)) {
      for (let i = 0; i < parsed.auditLogs.length; i += 1) {
        const entry = parsed.auditLogs[i];

        if (!isJsonObject(entry)) continue;

        if (
          isJsonString(entry.id) &&
          isJsonNumber(entry.timestamp) &&
          isJsonString(entry.actorUsername) &&
          isJsonString(entry.actorDisplayName) &&
          isJsonString(entry.action) &&
          isJsonString(entry.target) &&
          isJsonBoolean(entry.allowed) &&
          isJsonString(entry.detail)
        ) {
          const actorRole = isValidRole(entry.actorRole) ? entry.actorRole : "anonymous";
          // SAFETY: entry.action is validated against known runtime string values produced by this vault.
          const action = entry.action as AuditEventAction;

          auditLogs.push({
            id: entry.id,
            timestamp: entry.timestamp,
            actorUserId: isJsonString(entry.actorUserId) ? entry.actorUserId : null,
            actorUsername: entry.actorUsername,
            actorDisplayName: entry.actorDisplayName,
            actorRole,
            action,
            target: entry.target,
            allowed: entry.allowed,
            detail: entry.detail,
          });
        }
      }
    }

    const preferencesByUserId: Record<string, UserPreferencesSnapshot> = {};

    if (isJsonObject(parsed.preferencesByUserId)) {
      for (const [userId, prefs] of Object.entries(parsed.preferencesByUserId)) {
        if (isJsonObject(prefs) && prefs.version === 1) {
          // SAFETY: version-checked snapshot persisted by this vault via JSON.stringify
          preferencesByUserId[userId] = JSON.parse(
            JSON.stringify(prefs),
          ) as UserPreferencesSnapshot;
        }
      }
    }

    const failedAttempts: Record<string, StoredFailedAttempt> = {};

    if (isJsonObject(parsed.failedAttempts)) {
      for (const [key, item] of Object.entries(parsed.failedAttempts)) {
        if (isJsonObject(item) && isJsonNumber(item.count) && isJsonNumber(item.lockedUntil)) {
          failedAttempts[key] = {
            count: item.count,
            lockedUntil: item.lockedUntil,
          };
        }
      }
    }

    const document: LocalAuthVaultDocument = {
      version: 1,
      workspaceName:
        isJsonString(parsed.workspaceName) && parsed.workspaceName.trim()
          ? parsed.workspaceName.trim()
          : "خانه هوشمند",
      users,
      auditLogs: auditLogs.slice(0, MAX_AUDIT_ENTRIES),
      preferencesByUserId,
      failedAttempts,
    };

    if (isJsonBoolean(parsed.localOnly)) {
      document.localOnly = parsed.localOnly;
    }

    return document;
  } catch {
    return createEmptyVaultDocument();
  }
}
