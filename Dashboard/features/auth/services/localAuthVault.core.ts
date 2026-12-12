import { generateSecureToken, sha256Hex } from "../core/crypto";
import type { AuditEventAction, AuditLogEntry, AuthSession, AuthStatusSnapshot } from "../types";
import {
  MAX_AUDIT_ENTRIES,
  MAX_SESSIONS_PER_USER,
  SESSION_TTL_MS,
} from "./localAuthVault.constants";
import { parseVaultDocument, toPublicUser } from "./localAuthVault.parse";
import type {
  LocalAuthVaultDocument,
  StoredLocalSession,
  StoredVaultUser,
  VaultRuntimeContext,
} from "./localAuthVault.types";

export function readVault(ctx: VaultRuntimeContext): LocalAuthVaultDocument {
  return parseVaultDocument(ctx.storage.getItem(ctx.storageKey));
}

export function writeVault(ctx: VaultRuntimeContext, doc: LocalAuthVaultDocument) {
  return ctx.storage.setItem(ctx.storageKey, JSON.stringify(doc));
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
  doc: LocalAuthVaultDocument,
  user: StoredVaultUser,
): Promise<AuthSession> {
  const accessToken = generateSecureToken(32);
  const tokenHash = await sha256Hex(accessToken);
  const expiresAt = Date.now() + SESSION_TTL_MS;

  // Only local token digests belong in the vault. User removal also removes all its sessions.
  user.sessions = [...(user.sessions ?? []), { tokenHash, expiresAt }].slice(
    -MAX_SESSIONS_PER_USER,
  );
  await writeVault(ctx, doc);

  return {
    accessToken,
    expiresAt,
    user: toPublicUser(user),
    backend: "local",
  };
}

export async function authenticateCaller(
  token: string | null | undefined,
  doc: LocalAuthVaultDocument,
): Promise<{ user: StoredVaultUser; tokenHash: string; session: StoredLocalSession } | null> {
  const cleanToken = token?.trim();

  if (!cleanToken) return null;

  const tokenHash = await sha256Hex(cleanToken);
  const now = Date.now();

  for (const user of doc.users) {
    if (user.status !== "active" || !user.sessions) continue;

    const matchedSession = user.sessions.find(
      (session) => session.tokenHash === tokenHash && session.expiresAt > now,
    );

    if (matchedSession) {
      return { user, tokenHash, session: matchedSession };
    }
  }

  return null;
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
