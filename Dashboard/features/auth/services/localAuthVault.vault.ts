import type {
  AuditLogEntry,
  AuthActionResult,
  AuthSession,
  AuthStatusSnapshot,
  AuthUser,
  BootstrapOwnerInput,
  CreateUserInput,
  LoginInput,
  UpdateOwnProfileInput,
  UpdateUserInput,
  UserPreferencesSnapshot,
} from "../types";
import { appendActivityEvent, getAuditLogs } from "./localAuthVault.audit";
import {
  bootstrapOwner,
  getCurrentUser,
  login,
  logout,
  restoreSession,
} from "./localAuthVault.auth";
import { LOCAL_AUTH_VAULT_STORAGE_KEY } from "./localAuthVault.constants";
import { getAuthStatusSnapshot } from "./localAuthVault.core";
import {
  cacheRemoteAccount,
  removeCachedRemoteUser,
  restoreCachedSession,
  syncCachedRemoteUsers,
  updateCachedRemotePassword,
  updateCachedRemoteUser,
} from "./localAuthVault.remote";
import {
  changeOwnPassword,
  getUserPreferences,
  saveUserPreferences,
  updateOwnProfile,
} from "./localAuthVault.self";
import { defaultBrowserStorage } from "./localAuthVault.storage";
import type { AuthVaultStorage, VaultRuntimeContext } from "./localAuthVault.types";
import {
  createUser,
  deleteUser,
  listUsers,
  resetUserPassword,
  updateUser,
} from "./localAuthVault.users";

export class LocalAuthVault {
  private readonly ctx: VaultRuntimeContext;

  constructor(
    storage: AuthVaultStorage = defaultBrowserStorage,
    storageKey = LOCAL_AUTH_VAULT_STORAGE_KEY,
  ) {
    this.ctx = { storage, storageKey };
  }

  getStatus(): AuthStatusSnapshot {
    return getAuthStatusSnapshot(this.ctx);
  }

  /**
   * Cache a Cloudflare-authenticated account for same-device offline sign-in.
   * Only a fresh salted PBKDF2 hash is persisted; the password and Worker token are never stored.
   */
  async cacheRemoteAccount(
    input: LoginInput,
    user: AuthUser,
    workspaceName: string,
  ): Promise<void> {
    return cacheRemoteAccount(this.ctx, input, user, workspaceName);
  }

  /** Refresh only already-enrolled offline accounts from an authoritative Worker response. */
  updateCachedRemoteUser(user: AuthUser): void {
    updateCachedRemoteUser(this.ctx, user);
  }

  /** Reconcile cached identities after the Worker returns its authoritative full user list. */
  syncCachedRemoteUsers(remoteUsers: readonly AuthUser[]): void {
    syncCachedRemoteUsers(this.ctx, remoteUsers);
  }

  removeCachedRemoteUser(userId: string): void {
    removeCachedRemoteUser(this.ctx, userId);
  }

  /**
   * Keep this device's own offline credential aligned after an accepted online password change.
   */
  async updateCachedRemotePassword(userId: string, newPassword: string): Promise<void> {
    return updateCachedRemotePassword(this.ctx, userId, newPassword);
  }

  async bootstrapOwner(input: BootstrapOwnerInput): Promise<AuthActionResult<AuthSession>> {
    return bootstrapOwner(this.ctx, input);
  }

  async login(input: LoginInput): Promise<AuthActionResult<AuthSession>> {
    return login(this.ctx, input);
  }

  async logout(token: string | null | undefined): Promise<void> {
    return logout(this.ctx, token);
  }

  async getCurrentUser(token: string | null | undefined): Promise<AuthActionResult<AuthUser>> {
    return getCurrentUser(this.ctx, token);
  }

  async restoreSession(
    token: string | null | undefined,
  ): Promise<AuthActionResult<{ user: AuthUser; expiresAt: number }>> {
    return restoreSession(this.ctx, token);
  }

  async restoreCachedSession(userId: string): Promise<AuthSession | null> {
    return restoreCachedSession(this.ctx, userId);
  }

  async listUsers(token: string | null | undefined): Promise<AuthActionResult<AuthUser[]>> {
    return listUsers(this.ctx, token);
  }

  async createUser(
    token: string | null | undefined,
    input: CreateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    return createUser(this.ctx, token, input);
  }

  async updateUser(
    token: string | null | undefined,
    targetUserId: string,
    input: UpdateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    return updateUser(this.ctx, token, targetUserId, input);
  }

  async deleteUser(
    token: string | null | undefined,
    targetUserId: string,
  ): Promise<AuthActionResult<void>> {
    return deleteUser(this.ctx, token, targetUserId);
  }

  async resetUserPassword(
    token: string | null | undefined,
    targetUserId: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    return resetUserPassword(this.ctx, token, targetUserId, newPassword);
  }

  async changeOwnPassword(
    token: string | null | undefined,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    return changeOwnPassword(this.ctx, token, currentPassword, newPassword);
  }

  async updateOwnProfile(
    token: string | null | undefined,
    input: UpdateOwnProfileInput,
  ): Promise<AuthActionResult<AuthUser>> {
    return updateOwnProfile(this.ctx, token, input);
  }

  async getUserPreferences(
    token: string | null | undefined,
  ): Promise<AuthActionResult<UserPreferencesSnapshot | null>> {
    return getUserPreferences(this.ctx, token);
  }

  async saveUserPreferences(
    token: string | null | undefined,
    snapshot: UserPreferencesSnapshot,
  ): Promise<AuthActionResult<void>> {
    return saveUserPreferences(this.ctx, token, snapshot);
  }

  async getAuditLogs(token: string | null | undefined): Promise<AuthActionResult<AuditLogEntry[]>> {
    return getAuditLogs(this.ctx, token);
  }

  async appendActivityEvent(
    token: string | null | undefined,
    action: "device.pin_updated" | "device.macro_executed" | "access.denied",
    target: string,
    allowed: boolean,
    detail: string,
  ): Promise<void> {
    return appendActivityEvent(this.ctx, token, action, target, allowed, detail);
  }
}

const remoteOfflineVaults = new Map<string, LocalAuthVault>();

/** Keep offline identities isolated by their exact Cloudflare Worker endpoint. */
export function getRemoteOfflineAuthVault(workerUrl: string): LocalAuthVault {
  const normalizedUrl = workerUrl.trim().replace(/\/+$/, "");
  const existing = remoteOfflineVaults.get(normalizedUrl);

  if (existing) return existing;

  const vault = new LocalAuthVault(
    defaultBrowserStorage,
    `${LOCAL_AUTH_VAULT_STORAGE_KEY}:worker:${encodeURIComponent(normalizedUrl)}`,
  );
  remoteOfflineVaults.set(normalizedUrl, vault);

  return vault;
}

export const defaultLocalAuthVault = new LocalAuthVault();
