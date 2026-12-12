import { hashPassword } from "../core/crypto";
import { normalizeUsername, normalizeUserPermissions } from "../core/permissions";
import type { AuthSession, AuthUser, LoginInput } from "../types";
import {
  appendAuditEntry,
  createSessionForUser,
  readVault,
  writeVault,
} from "./localAuthVault.core";
import type { StoredVaultUser, VaultRuntimeContext } from "./localAuthVault.types";

/**
 * Cache a Cloudflare-authenticated account for same-device offline sign-in.
 * Only a fresh salted PBKDF2 hash is persisted; the password and Worker token are never stored.
 */
export async function cacheRemoteAccount(
  ctx: VaultRuntimeContext,
  input: LoginInput,
  user: AuthUser,
  workspaceName: string,
): Promise<void> {
  const username = normalizeUsername(input.username);

  if (
    !input.password ||
    !username ||
    username !== normalizeUsername(user.username) ||
    !user.id.trim() ||
    user.status !== "active"
  ) {
    return;
  }

  const doc = readVault(ctx);
  const passwordHash = await hashPassword(input.password);
  const replacedUsers = doc.users.filter(
    (existing) => existing.id === user.id || existing.username === username,
  );

  for (const replaced of replacedUsers) {
    if (replaced.id !== user.id) {
      delete doc.preferencesByUserId[replaced.id];
    }
  }

  const cachedUser: StoredVaultUser = {
    id: user.id,
    username,
    role: user.role,
    status: user.status,
    profile: { ...user.profile },
    permissions: normalizeUserPermissions(user.permissions, user.role),
    passwordHash,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: Date.now(),
  };

  doc.users = doc.users.filter(
    (existing) => existing.id !== user.id && existing.username !== username,
  );
  doc.users.push(cachedUser);
  doc.workspaceName = workspaceName.trim() || doc.workspaceName;
  delete doc.failedAttempts[username];
  appendAuditEntry(
    doc,
    cachedUser,
    "auth.login_success",
    username,
    true,
    "به‌روزرسانی امن اطلاعات حساب برای ورود آفلاین روی همین دستگاه",
  );
  writeVault(ctx, doc);
}

/** Refresh only already-enrolled offline accounts from an authoritative Worker response. */
export function updateCachedRemoteUser(ctx: VaultRuntimeContext, user: AuthUser): void {
  const doc = readVault(ctx);
  const target = doc.users.find((item) => item.id === user.id);

  if (!target) return;

  if (user.status !== "active") {
    removeCachedRemoteUser(ctx, user.id);
    return;
  }

  target.username = normalizeUsername(user.username);
  target.role = user.role;
  target.status = user.status;
  target.profile = { ...user.profile };
  target.permissions = normalizeUserPermissions(user.permissions, user.role);
  target.createdAt = user.createdAt;
  target.updatedAt = user.updatedAt;
  target.lastLoginAt = user.lastLoginAt;
  writeVault(ctx, doc);
}

/** Reconcile cached identities after the Worker returns its authoritative full user list. */
export function syncCachedRemoteUsers(
  ctx: VaultRuntimeContext,
  remoteUsers: readonly AuthUser[],
): void {
  const doc = readVault(ctx);
  if (doc.users.length === 0) return;

  const byId = new Map(remoteUsers.map((user) => [user.id, user]));
  let changed = false;

  for (let index = doc.users.length - 1; index >= 0; index -= 1) {
    const cached = doc.users[index];
    if (!cached) continue;

    const remote = byId.get(cached.id);

    if (!remote || remote.status !== "active") {
      doc.users.splice(index, 1);
      delete doc.preferencesByUserId[cached.id];
      delete doc.failedAttempts[cached.username];
      changed = true;
      continue;
    }

    cached.username = normalizeUsername(remote.username);
    cached.role = remote.role;
    cached.status = remote.status;
    cached.profile = { ...remote.profile };
    cached.permissions = normalizeUserPermissions(remote.permissions, remote.role);
    cached.createdAt = remote.createdAt;
    cached.updatedAt = remote.updatedAt;
    cached.lastLoginAt = remote.lastLoginAt;
    changed = true;
  }

  if (changed) writeVault(ctx, doc);
}

export function removeCachedRemoteUser(ctx: VaultRuntimeContext, userId: string): void {
  const doc = readVault(ctx);
  const target = doc.users.find((item) => item.id === userId);

  if (!target) return;

  doc.users = doc.users.filter((item) => item.id !== userId);
  delete doc.preferencesByUserId[userId];
  delete doc.failedAttempts[target.username];
  writeVault(ctx, doc);
}

/**
 * Keep this device's own offline credential aligned after an accepted online password change.
 */
export async function updateCachedRemotePassword(
  ctx: VaultRuntimeContext,
  userId: string,
  newPassword: string,
): Promise<void> {
  if (!newPassword) return;

  const doc = readVault(ctx);
  const target = doc.users.find((item) => item.id === userId);

  if (!target) return;

  target.passwordHash = await hashPassword(newPassword);
  target.sessions = [];
  target.updatedAt = Date.now();
  writeVault(ctx, doc);
}

/**
 * Issue a local offline session for an already-cached active user when the caller holds
 * a valid unexpired device session ticket and the Worker is unreachable.
 */
export async function restoreCachedSession(
  ctx: VaultRuntimeContext,
  userId: string,
): Promise<AuthSession | null> {
  const cleanUserId = userId.trim();

  if (!cleanUserId) return null;

  const doc = readVault(ctx);
  const target = doc.users.find((item) => item.id === cleanUserId && item.status === "active");

  if (!target) return null;

  return createSessionForUser(ctx, doc, target);
}
