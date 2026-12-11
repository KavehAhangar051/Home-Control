import type { PasswordHashRecord } from "../core/crypto";
import type {
  AuditLogEntry,
  UserAccountProfile,
  UserAccountStatus,
  UserPermissions,
  UserPreferencesSnapshot,
  UserRole,
} from "../types";

export interface AuthVaultStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => boolean | undefined | Promise<boolean>;
}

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
}

export interface StoredFailedAttempt {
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
}

export interface StoredLocalSession {
  tokenHash: string;
  expiresAt: number;
}

/** Shared per-vault runtime state threaded through the domain operation modules. */
export interface VaultRuntimeContext {
  readonly storage: AuthVaultStorage;
  readonly storageKey: string;
}
