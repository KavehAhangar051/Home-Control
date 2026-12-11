import { generateSecureToken, sha256Hex } from "../core/crypto";
import type { AuditEventAction, AuditLogEntry, AuthSession, AuthStatusSnapshot } from "../types";
import { MAX_AUDIT_ENTRIES, SESSION_TTL_MS } from "./localAuthVault.constants";
import { parseVaultDocument, toPublicUser } from "./localAuthVault.parse";
import type {
  LocalAuthVaultDocument,
  StoredVaultUser,
  VaultRuntimeContext,
} from "./localAuthVault.types";

export function readVault(ctx: VaultRuntimeContext): LocalAuthVaultDocument {
  return parseVaultDocument(ctx.storage.getItem(ctx.storageKey));
}

export function writeVault(ctx: VaultRuntimeContext, doc: LocalAuthVaultDocument): void {
  ctx.storage.setItem(ctx.storageKey, JSON.stringify(doc));
}

export function appendAuditEntry(
  doc: LocalAuthVaultDocument,
  actor: StoredVaultUser | null,
  action: AuditEventAction,
  target: string,
  allowed: boolean,
  detail: string,
  fallbackUsername = "ناشناس",
): void {
  const entry: AuditLogEntry = {
    id: `audit-${Date.now()}-${generateSecureToken(4)}`,
    timestamp: Date.now(),
    actorUserId: actor ? actor.id : null,
    actorUsername: actor ? actor.username : fallbackUsername,
    actorDisplayName: actor ? actor.profile.displayName : fallbackUsername,
    actorRole: actor ? actor.role : "anonymous",
    action,
    target,
    allowed,
    detail,
  };

  doc.auditLogs.unshift(entry);

  if (doc.auditLogs.length > MAX_AUDIT_ENTRIES) {
    doc.auditLogs.length = MAX_AUDIT_ENTRIES;
  }
}

export async function createSessionForUser(
  ctx: VaultRuntimeContext,
  user: StoredVaultUser,
): Promise<AuthSession> {
  const accessToken = generateSecureToken(32);
  const tokenHash = await sha256Hex(accessToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;

  ctx.sessions.set(tokenHash, {
    tokenHash,
    userId: user.id,
    expiresAt,
  });

  return {
    accessToken,
    expiresAt,
    user: toPublicUser(user),
    backend: "local",
  };
}

export function revokeSessionsForUser(ctx: VaultRuntimeContext, userId: string): void {
  for (const [tokenHash, session] of ctx.sessions.entries()) {
    if (session.userId === userId) {
      ctx.sessions.delete(tokenHash);
    }
  }
}

export async function authenticateCaller(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  doc: LocalAuthVaultDocument,
): Promise<{ user: StoredVaultUser; tokenHash: string } | null> {
  const cleanToken = token?.trim();

  if (!cleanToken) return null;

  const tokenHash = await sha256Hex(cleanToken);
  const session = ctx.sessions.get(tokenHash);

  if (!session) return null;

  if (session.expiresAt <= Date.now()) {
    ctx.sessions.delete(tokenHash);

    return null;
  }

  const user = doc.users.find((item) => item.id === session.userId);

  if (!user || user.status !== "active") {
    ctx.sessions.delete(tokenHash);

    return null;
  }

  return { user, tokenHash };
}

export function getAuthStatusSnapshot(ctx: VaultRuntimeContext): AuthStatusSnapshot {
  const doc = readVault(ctx);

  return {
    authEnabled: true,
    initialized: doc.users.length > 0,
    workspaceName: doc.workspaceName,
    requiresSetupKey: false,
    backend: "local",
  };
}
