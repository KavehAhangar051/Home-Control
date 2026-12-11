import { generateSecureToken, hashPassword } from "../core/crypto";
import {
  normalizeUsername,
  normalizeUserPermissions,
  validatePasswordStrength,
  validateUsername,
} from "../core/permissions";
import type {
  AuthActionResult,
  AuthUser,
  CreateUserInput,
  UpdateUserInput,
  UserRole,
} from "../types";
import {
  appendAuditEntry,
  authenticateCaller,
  readVault,
  revokeSessionsForUser,
  writeVault,
} from "./localAuthVault.core";
import { splitDisplayName, toPublicUser } from "./localAuthVault.parse";
import type { StoredVaultUser, VaultRuntimeContext } from "./localAuthVault.types";

export async function listUsers(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<AuthActionResult<AuthUser[]>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    appendAuditEntry(
      doc,
      caller.user,
      "access.denied",
      "users:list",
      false,
      "تلاش غیرمجاز برای مشاهده فهرست کاربران",
    );
    writeVault(ctx, doc);

    return { ok: false, error: "فقط رئیس سامانه به مدیریت کاربران دسترسی دارد." };
  }

  return {
    ok: true,
    data: doc.users.map(toPublicUser),
  };
}

export async function createUser(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  input: CreateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    appendAuditEntry(
      doc,
      caller.user,
      "access.denied",
      "users:create",
      false,
      "تلاش غیرمجاز برای ساخت کاربر جدید",
    );
    writeVault(ctx, doc);

    return { ok: false, error: "فقط رئیس سامانه مجاز به افزودن کاربر است." };
  }

  if (input.role === "owner") {
    return {
      ok: false,
      error: "تنها یک رئیس سامانه در هر محیط مجاز است و نمی‌توان نقش رئیس جدید ساخت.",
    };
  }

  const usernameError = validateUsername(input.username);

  if (usernameError) return { ok: false, error: usernameError };

  const passwordError = validatePasswordStrength(input.password);

  if (passwordError) return { ok: false, error: passwordError };

  const displayName = input.displayName.trim();

  if (!displayName) {
    return { ok: false, error: "نام نمایشی کاربر را وارد کنید." };
  }

  const username = normalizeUsername(input.username);

  if (doc.users.some((item) => item.username === username)) {
    return { ok: false, error: "این نام کاربری قبلاً ثبت شده است." };
  }

  const now = Date.now();
  const { firstName, lastName } = splitDisplayName(displayName);
  const passwordHash = await hashPassword(input.password);
  const safeRole: UserRole = input.role === "manager" ? "manager" : "member";

  const newUser: StoredVaultUser = {
    id: `usr-${now}-${generateSecureToken(4)}`,
    username,
    role: safeRole,
    status: "active",
    profile: {
      firstName,
      lastName,
      displayName,
      age: null,
      gender: "",
      avatarDataUrl: null,
    },
    permissions: normalizeUserPermissions(input.permissions, safeRole),
    passwordHash,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  };

  doc.users.push(newUser);
  appendAuditEntry(
    doc,
    caller.user,
    "user.created",
    username,
    true,
    `ایجاد کاربر جدید «${displayName}» با نقش ${safeRole === "manager" ? "ناظر" : "عضو"}`,
  );
  writeVault(ctx, doc);

  return { ok: true, data: toPublicUser(newUser) };
}

export async function updateUser(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  targetUserId: string,
  input: UpdateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    appendAuditEntry(
      doc,
      caller.user,
      "access.denied",
      `users:update:${targetUserId}`,
      false,
      "تلاش غیرمجاز برای ویرایش دسترسی کاربر",
    );
    writeVault(ctx, doc);

    return { ok: false, error: "فقط رئیس سامانه مجاز به ویرایش دسترسی‌ها است." };
  }

  const target = doc.users.find((item) => item.id === targetUserId);

  if (!target) {
    return { ok: false, error: "کاربر موردنظر پیدا نشد." };
  }

  if (target.role === "owner") {
    if (input.role && input.role !== "owner") {
      return { ok: false, error: "نقش رئیس سامانه قابل کاهش نیست." };
    }

    if (input.status === "suspended") {
      return { ok: false, error: "حساب رئیس سامانه قابل مسدود کردن نیست." };
    }
  }

  if (input.role === "owner" && target.role !== "owner") {
    return { ok: false, error: "ارتقاء به نقش رئیس سامانه مجاز نیست." };
  }

  const nextRole: UserRole =
    target.role === "owner"
      ? "owner"
      : input.role === "manager"
        ? "manager"
        : input.role === "member"
          ? "member"
          : target.role;

  if (input.displayName !== undefined) {
    const cleanName = input.displayName.trim();

    if (cleanName) {
      const split = splitDisplayName(cleanName);
      target.profile = {
        ...target.profile,
        displayName: cleanName,
        firstName: target.profile.firstName || split.firstName,
        lastName: target.profile.lastName || split.lastName,
      };
    }
  }

  if (input.status !== undefined && target.role !== "owner") {
    target.status = input.status;

    if (input.status === "suspended") {
      revokeSessionsForUser(ctx, target.id);
    }
  }

  target.role = nextRole;
  target.permissions = normalizeUserPermissions(input.permissions ?? target.permissions, nextRole);
  target.updatedAt = Date.now();

  appendAuditEntry(
    doc,
    caller.user,
    "user.updated",
    target.username,
    true,
    `به‌روزرسانی دسترسی‌ها و وضعیت کاربر «${target.profile.displayName}»`,
  );
  writeVault(ctx, doc);

  return { ok: true, data: toPublicUser(target) };
}

export async function deleteUser(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  targetUserId: string,
): Promise<AuthActionResult<void>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    appendAuditEntry(
      doc,
      caller.user,
      "access.denied",
      `users:delete:${targetUserId}`,
      false,
      "تلاش غیرمجاز برای حذف کاربر",
    );
    writeVault(ctx, doc);

    return { ok: false, error: "فقط رئیس سامانه مجاز به حذف کاربر است." };
  }

  const target = doc.users.find((item) => item.id === targetUserId);

  if (!target) {
    return { ok: false, error: "کاربر موردنظر پیدا نشد." };
  }

  if (target.id === caller.user.id || target.role === "owner") {
    return { ok: false, error: "حساب رئیس سامانه قابل حذف نیست." };
  }

  doc.users = doc.users.filter((item) => item.id !== targetUserId);
  delete doc.preferencesByUserId[targetUserId];
  revokeSessionsForUser(ctx, targetUserId);

  appendAuditEntry(
    doc,
    caller.user,
    "user.deleted",
    target.username,
    true,
    `حذف حساب کاربری «${target.profile.displayName}»`,
  );
  writeVault(ctx, doc);

  return { ok: true };
}

export async function resetUserPassword(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  targetUserId: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    appendAuditEntry(
      doc,
      caller.user,
      "access.denied",
      `users:reset-password:${targetUserId}`,
      false,
      "تلاش غیرمجاز برای بازنشانی رمز عبور",
    );
    writeVault(ctx, doc);

    return { ok: false, error: "فقط رئیس سامانه مجاز به بازنشانی رمز عبور کاربران است." };
  }

  const passwordError = validatePasswordStrength(newPassword);

  if (passwordError) return { ok: false, error: passwordError };

  const target = doc.users.find((item) => item.id === targetUserId);

  if (!target) {
    return { ok: false, error: "کاربر موردنظر پیدا نشد." };
  }

  target.passwordHash = await hashPassword(newPassword);
  target.updatedAt = Date.now();
  revokeSessionsForUser(ctx, target.id);

  appendAuditEntry(
    doc,
    caller.user,
    "user.password_reset",
    target.username,
    true,
    `بازنشانی رمز عبور کاربر «${target.profile.displayName}»`,
  );
  writeVault(ctx, doc);

  return { ok: true };
}
