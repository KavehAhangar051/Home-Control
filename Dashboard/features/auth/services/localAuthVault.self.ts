import { hashPassword, verifyPassword } from "../core/crypto";
import { validatePasswordStrength } from "../core/permissions";
import type {
  AuthActionResult,
  AuthUser,
  UpdateOwnProfileInput,
  UserPreferencesSnapshot,
} from "../types";
import { appendAuditEntry, authenticateCaller, readVault, writeVault } from "./localAuthVault.core";
import { toPublicUser } from "./localAuthVault.parse";
import type { VaultRuntimeContext } from "./localAuthVault.types";

export async function changeOwnPassword(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  currentPassword: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  const currentMatches = await verifyPassword(currentPassword, caller.user.passwordHash);

  if (!currentMatches) {
    return { ok: false, error: "رمز عبور فعلی نادرست است." };
  }

  const passwordError = validatePasswordStrength(newPassword);

  if (passwordError) return { ok: false, error: passwordError };

  caller.user.passwordHash = await hashPassword(newPassword);
  caller.user.updatedAt = Date.now();

  for (const [hash, session] of ctx.sessions.entries()) {
    if (session.userId === caller.user.id && hash !== caller.tokenHash) {
      ctx.sessions.delete(hash);
    }
  }

  appendAuditEntry(
    doc,
    caller.user,
    "auth.password_changed",
    caller.user.username,
    true,
    "تغییر رمز عبور توسط کاربر",
  );
  writeVault(ctx, doc);

  return { ok: true };
}

export async function updateOwnProfile(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  input: UpdateOwnProfileInput,
): Promise<AuthActionResult<AuthUser>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const displayName =
    [firstName, lastName].filter(Boolean).join(" ").trim() || caller.user.profile.displayName;

  caller.user.profile = {
    firstName,
    lastName,
    displayName,
    age: input.age,
    gender: input.gender,
    avatarDataUrl: input.avatarDataUrl,
  };
  caller.user.updatedAt = Date.now();
  writeVault(ctx, doc);

  return { ok: true, data: toPublicUser(caller.user) };
}

export async function getUserPreferences(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<AuthActionResult<UserPreferencesSnapshot | null>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  return {
    ok: true,
    data: doc.preferencesByUserId[caller.user.id] ?? null,
  };
}

export async function saveUserPreferences(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  snapshot: UserPreferencesSnapshot,
): Promise<AuthActionResult<void>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  doc.preferencesByUserId[caller.user.id] = {
    ...snapshot,
    updatedAt: Date.now(),
  };
  writeVault(ctx, doc);

  return { ok: true };
}
