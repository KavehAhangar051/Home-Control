import { generateSecureToken, hashPassword, verifyPassword } from "../core/crypto";
import {
  createOwnerPermissions,
  normalizeUsername,
  validatePasswordStrength,
  validateUsername,
} from "../core/permissions";
import type {
  AuthActionResult,
  AuthSession,
  AuthUser,
  BootstrapOwnerInput,
  LoginInput,
} from "../types";
import {
  BASE_LOCKOUT_MS,
  MAX_FAILED_ATTEMPTS,
  MAX_LOCKOUT_MS,
  SESSION_TTL_MS,
} from "./localAuthVault.constants";
import {
  appendAuditEntry,
  authenticateCaller,
  createSessionForUser,
  readVault,
  writeVault,
} from "./localAuthVault.core";
import { splitDisplayName, toPublicUser } from "./localAuthVault.parse";
import type { StoredVaultUser, VaultRuntimeContext } from "./localAuthVault.types";

export async function bootstrapOwner(
  ctx: VaultRuntimeContext,
  input: BootstrapOwnerInput,
): Promise<AuthActionResult<AuthSession>> {
  const doc = readVault(ctx);

  if (doc.users.length > 0) {
    return {
      ok: false,
      error: "رئیس سامانه قبلاً ثبت شده است. برای ورود از نام کاربری و رمز عبور استفاده کنید.",
    };
  }

  const usernameError = validateUsername(input.username);

  if (usernameError) {
    return { ok: false, error: usernameError };
  }

  const passwordError = validatePasswordStrength(input.password);

  if (passwordError) {
    return { ok: false, error: passwordError };
  }

  const displayName = input.displayName.trim();

  if (!displayName) {
    return { ok: false, error: "نام نمایشی رئیس سامانه را وارد کنید." };
  }

  const workspaceName = input.workspaceName.trim() || "خانه هوشمند";
  const username = normalizeUsername(input.username);
  const now = Date.now();
  const { firstName, lastName } = splitDisplayName(displayName);
  const passwordHash = await hashPassword(input.password);

  const owner: StoredVaultUser = {
    id: `usr-${now}-${generateSecureToken(4)}`,
    username,
    role: "owner",
    status: "active",
    profile: {
      firstName,
      lastName,
      displayName,
      age: null,
      gender: "",
      avatarDataUrl: null,
    },
    permissions: createOwnerPermissions(),
    passwordHash,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  doc.workspaceName = workspaceName;
  doc.users = [owner];
  appendAuditEntry(
    doc,
    owner,
    "auth.bootstrap",
    workspaceName,
    true,
    `راه‌اندازی اولیه حساب رئیس سامانه (${displayName})`,
  );
  const session = await createSessionForUser(ctx, doc, owner);

  return { ok: true, data: session };
}

export async function login(
  ctx: VaultRuntimeContext,
  input: LoginInput,
): Promise<AuthActionResult<AuthSession>> {
  const doc = readVault(ctx);

  if (doc.users.length === 0) {
    return {
      ok: false,
      error: "هنوز حسابی ایجاد نشده است. ابتدا رئیس سامانه را تعریف کنید.",
    };
  }

  const username = normalizeUsername(input.username);

  if (!username || !input.password) {
    return { ok: false, error: "نام کاربری و رمز عبور را وارد کنید." };
  }

  const now = Date.now();
  const attemptState = doc.failedAttempts[username];

  if (attemptState && attemptState.lockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((attemptState.lockedUntil - now) / 1000));

    return {
      ok: false,
      error: `تلاش‌های ناموفق زیاد بود. لطفاً ${retryAfterSeconds} ثانیه دیگر دوباره امتحان کنید.`,
      retryAfterSeconds,
    };
  }

  const user = doc.users.find((item) => item.username === username);
  const passwordMatches = user ? await verifyPassword(input.password, user.passwordHash) : false;

  if (!user || !passwordMatches) {
    const nextCount = (attemptState?.count ?? 0) + 1;
    let lockedUntil = 0;

    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      const multiplier = 2 ** (nextCount - MAX_FAILED_ATTEMPTS);
      lockedUntil = now + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * multiplier);
    }

    doc.failedAttempts[username] = { count: nextCount, lockedUntil };
    appendAuditEntry(
      doc,
      null,
      "auth.login_failed",
      username,
      false,
      "تلاش ناموفق برای ورود به داشبورد",
      username,
    );
    writeVault(ctx, doc);

    if (lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((lockedUntil - now) / 1000);

      return {
        ok: false,
        error: `تعداد خطای رمز عبور بیش از حد مجاز شد. ورود تا ${retryAfterSeconds} ثانیه محدود شد.`,
        retryAfterSeconds,
      };
    }

    return { ok: false, error: "نام کاربری یا رمز عبور نادرست است." };
  }

  if (user.status === "suspended") {
    appendAuditEntry(
      doc,
      user,
      "auth.login_failed",
      user.username,
      false,
      "ورود کاربر مسدودشده رد شد",
    );
    writeVault(ctx, doc);

    return {
      ok: false,
      error: "حساب کاربری شما توسط رئیس سامانه موقتاً مسدود شده است.",
    };
  }

  delete doc.failedAttempts[username];
  user.lastLoginAt = now;
  user.updatedAt = now;
  appendAuditEntry(doc, user, "auth.login_success", user.username, true, "ورود موفق به سامانه");
  const session = await createSessionForUser(ctx, doc, user);

  return { ok: true, data: session };
}

export async function logout(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<void> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(token, doc);

  if (caller) {
    caller.user.sessions = caller.user.sessions?.filter((s) => s.tokenHash !== caller.tokenHash);
    appendAuditEntry(doc, caller.user, "auth.logout", caller.user.username, true, "خروج از حساب");
    await writeVault(ctx, doc);
  }
}

export async function restoreSession(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<AuthActionResult<{ user: AuthUser; expiresAt: number }>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست؛ لطفاً دوباره وارد شوید." };
  }

  const now = Date.now();

  if (caller.session.expiresAt - now < SESSION_TTL_MS / 2) {
    caller.session.expiresAt = now + SESSION_TTL_MS;
    await writeVault(ctx, doc);
  }

  return {
    ok: true,
    data: {
      user: toPublicUser(caller.user),
      expiresAt: caller.session.expiresAt,
    },
  };
}

export async function getCurrentUser(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<AuthActionResult<AuthUser>> {
  const result = await restoreSession(ctx, token);

  if (!result.ok || !result.data) {
    return { ok: false, error: result.error };
  }

  return { ok: true, data: result.data.user };
}
