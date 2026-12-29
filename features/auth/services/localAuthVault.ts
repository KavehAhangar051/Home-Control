import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync, writeKvSync } from "@/lib/localDb/indexedKv";
import { generateSecureToken, hashPassword, sha256Hex, verifyPassword } from "../core/crypto";
import {
  createOwnerPermissions,
  normalizeUsername,
  normalizeUserPermissions,
  validatePasswordStrength,
  validateUsername,
} from "../core/permissions";
import type {
  AuditEventAction,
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
  UserRole,
} from "../types";
import {
  MAX_AUDIT_ENTRIES,
  MAX_SESSIONS_PER_USER,
  parseVaultDocument,
  splitDisplayName,
  toPublicUser,
  type LocalAuthVaultDocument,
  type StoredLocalSession,
  type StoredVaultUser,
} from "./localAuthVault.parse";

interface AuthVaultStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => boolean | undefined | Promise<boolean>;
}

const LOCAL_AUTH_VAULT_STORAGE_KEY: string = STORAGE_KEYS.AUTH_VAULT;
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 5 * 60 * 1000;

const INVALID_SESSION = { ok: false, error: "نشست کاربری معتبر نیست." } as const;
const SESSION_EXPIRED = "نشست کاربری معتبر نیست؛ دوباره وارد شو.";

/** A caller resolved from a bearer token: the stored user plus the matched session record. */
interface VaultCaller {
  user: StoredVaultUser;
  tokenHash: string;
  session: StoredLocalSession;
}

/** The single denial path shared by every owner-only operation. */
interface OwnerDenial {
  /** Audit target, e.g. `users:update:usr-1`. */
  target: string;
  /** Audit detail shown in the activity report. */
  detail: string;
  /** Message returned to the caller. */
  error: string;
}

const defaultBrowserStorage: AuthVaultStorage = {
  getItem: (key) => (typeof window === "undefined" ? null : readKvSync(key)),
  setItem: (key, value) => {
    if (typeof window === "undefined") return undefined;

    return writeKvSync(key, value);
  },
};

/**
 * Offline-first identity vault.
 *
 * Contract of the public methods:
 * - `token` is the raw bearer token; only its SHA-256 digest is ever persisted.
 * - Every result is `AuthActionResult`, `{ ok: false, error }` describing the reason
 *   in user-facing Persian. An invalid/expired token always yields `INVALID_SESSION`.
 * - Successful mutations are persisted before resolving; failed *authorization*
 *   attempts are recorded in the audit log, while failed validation is not.
 *
 * Internal invariants (hidden from callers):
 * - Storage holds exactly one JSON document per vault key; it is parsed into a
 *   fresh object on each operation so a malformed or stale document can never be
 *   mutated in place.
 * - All document writes go through {@link commit}; no operation writes twice.
 * - Owner-only operations share one denial path, so "audit the attempt, persist
 *   it, return the same style of error" cannot drift between operations.
 */
export class LocalAuthVault {
  private readonly storage: AuthVaultStorage;
  private readonly storageKey: string;
  private readonly defaultLocalOnly: boolean;

  constructor(
    storage: AuthVaultStorage = defaultBrowserStorage,
    storageKey = LOCAL_AUTH_VAULT_STORAGE_KEY,
    defaultLocalOnly = false,
  ) {
    this.storage = storage;
    this.storageKey = storageKey;
    this.defaultLocalOnly = defaultLocalOnly;
  }

  // ---------------------------------------------------------------------------
  // Document access
  // ---------------------------------------------------------------------------

  private readDocument(): LocalAuthVaultDocument {
    return parseVaultDocument(this.storage.getItem(this.storageKey));
  }

  private async commit(doc: LocalAuthVaultDocument): Promise<void> {
    const persisted = await this.storage.setItem(this.storageKey, JSON.stringify(doc));

    if (persisted === false) {
      throw new Error("Local authentication storage rejected the write.");
    }
  }

  private appendAudit(
    doc: LocalAuthVaultDocument,
    actor: StoredVaultUser | null,
    action: AuditEventAction,
    target: string,
    allowed: boolean,
    detail: string,
    fallbackUsername = "ناشناس",
  ): void {
    doc.auditLogs.unshift({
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
    });

    if (doc.auditLogs.length > MAX_AUDIT_ENTRIES) {
      doc.auditLogs.length = MAX_AUDIT_ENTRIES;
    }
  }

  /** Resolves the active session behind `token`, or `null` when it is missing/expired/revoked. */
  private async authenticate(
    doc: LocalAuthVaultDocument,
    token: string | null | undefined,
  ): Promise<VaultCaller | null> {
    const cleanToken = token?.trim();

    if (!cleanToken) return null;

    const tokenHash = await sha256Hex(cleanToken);
    const now = Date.now();

    for (const user of doc.users) {
      if (user.status !== "active" || !user.sessions) continue;

      const session = user.sessions.find(
        (candidate) => candidate.tokenHash === tokenHash && candidate.expiresAt > now,
      );

      if (session) return { user, tokenHash, session };
    }

    return null;
  }

  /** Issues a local session, keeps at most `MAX_SESSIONS_PER_USER` digests, and persists. */
  private async issueSession(
    doc: LocalAuthVaultDocument,
    user: StoredVaultUser,
  ): Promise<AuthSession> {
    const accessToken = generateSecureToken(32);
    const tokenHash = await sha256Hex(accessToken);
    const expiresAt = Date.now() + SESSION_TTL_MS;

    user.sessions = [...(user.sessions ?? []), { tokenHash, expiresAt }].slice(
      -MAX_SESSIONS_PER_USER,
    );
    await this.commit(doc);

    const session: AuthSession = {
      accessToken,
      expiresAt,
      user: toPublicUser(user),
      backend: "local",
    };

    if (doc.localOnly) session.localOnly = true;

    return session;
  }

  /** Runs an owner-only operation after authentication, recording denied attempts. */
  private async asOwner<T>(
    doc: LocalAuthVaultDocument,
    token: string | null | undefined,
    denial: OwnerDenial,
    operation: (caller: VaultCaller) => Promise<AuthActionResult<T>> | AuthActionResult<T>,
  ): Promise<AuthActionResult<T>> {
    const caller = await this.authenticate(doc, token);

    if (!caller) return { ...INVALID_SESSION };

    if (caller.user.role !== "owner") {
      this.appendAudit(doc, caller.user, "access.denied", denial.target, false, denial.detail);
      await this.commit(doc);

      return { ok: false, error: denial.error };
    }

    return operation(caller);
  }

  /**
   * Runs an authenticated operation against a freshly parsed document. Resolving the
   * caller, parsing storage and rejecting revoked/expired tokens happen in one place,
   * so no operation can forget the check or duplicate its error message.
   */
  private async withCaller<T>(
    token: string | null | undefined,
    operation: (
      doc: LocalAuthVaultDocument,
      caller: VaultCaller,
    ) => Promise<AuthActionResult<T>> | AuthActionResult<T>,
  ): Promise<AuthActionResult<T>> {
    const doc = this.readDocument();
    const caller = await this.authenticate(doc, token);

    if (!caller) return { ...INVALID_SESSION };

    return operation(doc, caller);
  }

  // ---------------------------------------------------------------------------
  // Session lifecycle
  // ---------------------------------------------------------------------------

  getStatus(): AuthStatusSnapshot {
    const doc = this.readDocument();

    return {
      authEnabled: true,
      initialized: doc.users.length > 0,
      workspaceName: doc.workspaceName,
      requiresSetupKey: false,
      backend: "local",
      localOnly: doc.localOnly ?? (this.defaultLocalOnly && doc.users.length > 0),
    };
  }

  async setLocalOnlyMode(localOnly: boolean): Promise<void> {
    const doc = this.readDocument();

    if (doc.localOnly === localOnly) return;

    // The local-first choice must survive first-run before any owner account exists.
    doc.localOnly = localOnly;
    await this.commit(doc);
  }

  async bootstrapOwner(
    input: BootstrapOwnerInput,
    options?: { localOnly?: boolean },
  ): Promise<AuthActionResult<AuthSession>> {
    const doc = this.readDocument();

    if (doc.users.length > 0) {
      return {
        ok: false,
        error: "رئیس سامانه قبلاً ثبت شده است. برای ورود از نام کاربری و رمز عبور استفاده کن.",
      };
    }

    const usernameError = validateUsername(input.username);

    if (usernameError) return { ok: false, error: usernameError };

    const passwordError = validatePasswordStrength(input.password);

    if (passwordError) return { ok: false, error: passwordError };

    const displayName = input.displayName.trim();

    if (!displayName) {
      return { ok: false, error: "نام نمایشی رئیس سامانه را وارد کن." };
    }

    const workspaceName = input.workspaceName.trim() || "خانه هوشمند";
    const now = Date.now();
    const { firstName, lastName } = splitDisplayName(displayName);

    const owner: StoredVaultUser = {
      id: `usr-${now}-${generateSecureToken(4)}`,
      username: normalizeUsername(input.username),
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
      passwordHash: await hashPassword(input.password),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    doc.workspaceName = workspaceName;
    doc.users = [owner];
    doc.localOnly = options?.localOnly === true;
    this.appendAudit(
      doc,
      owner,
      "auth.bootstrap",
      workspaceName,
      true,
      `راه‌اندازی اولیه حساب رئیس سامانه (${displayName})`,
    );

    return { ok: true, data: await this.issueSession(doc, owner) };
  }

  /**
   * One-tap device-local owner bootstrap for offline first-launch setup.
   * Uses a CSPRNG internal password (never empty or hardcoded) and flags `quickLocalStart: true`.
   * It never runs against a Cloudflare Worker or overwrites an existing vault.
   */
  async bootstrapQuickLocalOwner(
    workspaceNameInput?: string,
  ): Promise<AuthActionResult<AuthSession>> {
    const doc = this.readDocument();

    if (doc.users.length > 0) {
      return {
        ok: false,
        error: "حساب محلی قبلاً ساخته شده است. برای ورود از نام کاربری و رمز عبور استفاده کن.",
      };
    }

    const now = Date.now();
    const workspaceName = workspaceNameInput?.trim() || "خانه هوشمند";
    const displayName = "رئیس سامانه";
    const username = `local-owner-${generateSecureToken(4)}`;
    const randomInternalSecret = generateSecureToken(24);
    const { firstName, lastName } = splitDisplayName(displayName);

    const owner: StoredVaultUser = {
      id: `usr-${now}-${generateSecureToken(4)}`,
      username: normalizeUsername(username),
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
      passwordHash: await hashPassword(randomInternalSecret),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      quickLocalStart: true,
    };

    doc.workspaceName = workspaceName;
    doc.users = [owner];
    doc.localOnly = true;
    this.appendAudit(
      doc,
      owner,
      "auth.bootstrap",
      workspaceName,
      true,
      "شروع سریع محلی (بدون نیاز به اینترنت)",
    );

    return { ok: true, data: await this.issueSession(doc, owner) };
  }

  async login(input: LoginInput): Promise<AuthActionResult<AuthSession>> {
    const doc = this.readDocument();

    if (doc.users.length === 0) {
      return {
        ok: false,
        error: "هنوز حسابی ایجاد نشده است. ابتدا رئیس سامانه را تعریف کن.",
      };
    }

    const username = normalizeUsername(input.username);

    if (!username || !input.password) {
      return { ok: false, error: "نام کاربری و رمز عبور را وارد کن." };
    }

    const now = Date.now();
    const attempt = doc.failedAttempts[username];

    if (attempt && attempt.lockedUntil > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((attempt.lockedUntil - now) / 1000));

      return {
        ok: false,
        error: `تلاش‌های ناموفق زیاد بود. ${retryAfterSeconds} ثانیه دیگر دوباره امتحان کن.`,
        retryAfterSeconds,
      };
    }

    const user = doc.users.find((item) => item.username === username);
    const passwordMatches = user ? await verifyPassword(input.password, user.passwordHash) : false;

    if (!user || !passwordMatches) {
      const nextCount = (attempt?.count ?? 0) + 1;

      const lockedUntil =
        nextCount >= MAX_FAILED_ATTEMPTS
          ? now + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** (nextCount - MAX_FAILED_ATTEMPTS))
          : 0;

      doc.failedAttempts[username] = { count: nextCount, lockedUntil };
      this.appendAudit(
        doc,
        null,
        "auth.login_failed",
        username,
        false,
        "تلاش ناموفق برای ورود به داشبورد",
        username,
      );
      await this.commit(doc);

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
      this.appendAudit(
        doc,
        user,
        "auth.login_failed",
        user.username,
        false,
        "ورود کاربر مسدودشده رد شد",
      );
      await this.commit(doc);

      return { ok: false, error: "رئیس سامانه موقتاً حسابت را مسدود کرده است." };
    }

    delete doc.failedAttempts[username];
    user.lastLoginAt = now;
    user.updatedAt = now;
    this.appendAudit(doc, user, "auth.login_success", user.username, true, "ورود موفق به سامانه");

    return { ok: true, data: await this.issueSession(doc, user) };
  }

  async logout(token: string | null | undefined): Promise<void> {
    const doc = this.readDocument();
    const caller = await this.authenticate(doc, token);

    if (!caller) return;

    if (caller.user.sessions !== undefined) {
      caller.user.sessions = caller.user.sessions.filter((s) => s.tokenHash !== caller.tokenHash);
    }
    this.appendAudit(doc, caller.user, "auth.logout", caller.user.username, true, "خروج از حساب");
    await this.commit(doc);
  }

  async restoreSession(
    token: string | null | undefined,
  ): Promise<AuthActionResult<{ user: AuthUser; expiresAt: number }>> {
    const doc = this.readDocument();
    const caller = await this.authenticate(doc, token);

    if (!caller) return { ok: false, error: SESSION_EXPIRED };

    const now = Date.now();

    if (caller.session.expiresAt - now < SESSION_TTL_MS / 2) {
      caller.session.expiresAt = now + SESSION_TTL_MS;
      await this.commit(doc);
    }

    return {
      ok: true,
      data: { user: toPublicUser(caller.user), expiresAt: caller.session.expiresAt },
    };
  }

  async getCurrentUser(token: string | null | undefined): Promise<AuthActionResult<AuthUser>> {
    const result = await this.restoreSession(token);

    if (!result.ok || !result.data) {
      return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
    }

    return { ok: true, data: result.data.user };
  }

  // ---------------------------------------------------------------------------
  // Account administration (owner only)
  // ---------------------------------------------------------------------------

  async listUsers(token: string | null | undefined): Promise<AuthActionResult<AuthUser[]>> {
    const doc = this.readDocument();

    return this.asOwner(
      doc,
      token,
      {
        target: "users:list",
        detail: "تلاش غیرمجاز برای مشاهده فهرست کاربران",
        error: "فقط رئیس سامانه به مدیریت کاربران دسترسی دارد.",
      },
      () => ({ ok: true, data: doc.users.map(toPublicUser) }),
    );
  }

  async createUser(
    token: string | null | undefined,
    input: CreateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readDocument();

    return this.asOwner(
      doc,
      token,
      {
        target: "users:create",
        detail: "تلاش غیرمجاز برای ساخت کاربر جدید",
        error: "فقط رئیس سامانه مجاز به افزودن کاربر است.",
      },
      async (caller) => {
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
          return { ok: false, error: "نام نمایشی کاربر را وارد کن." };
        }

        const username = normalizeUsername(input.username);

        if (doc.users.some((item) => item.username === username)) {
          return { ok: false, error: "این نام کاربری قبلاً ثبت شده است." };
        }

        const now = Date.now();
        const { firstName, lastName } = splitDisplayName(displayName);
        const role: UserRole = input.role === "manager" ? "manager" : "member";

        const newUser: StoredVaultUser = {
          id: `usr-${now}-${generateSecureToken(4)}`,
          username,
          role,
          status: "active",
          profile: {
            firstName,
            lastName,
            displayName,
            age: null,
            gender: "",
            avatarDataUrl: null,
          },
          permissions: normalizeUserPermissions(input.permissions, role),
          passwordHash: await hashPassword(input.password),
          createdAt: now,
          updatedAt: now,
          lastLoginAt: null,
        };

        doc.users.push(newUser);
        this.appendAudit(
          doc,
          caller.user,
          "user.created",
          username,
          true,
          `ایجاد کاربر جدید «${displayName}» با نقش ${role === "manager" ? "ناظر" : "عضو"}`,
        );
        await this.commit(doc);

        return { ok: true, data: toPublicUser(newUser) };
      },
    );
  }

  async updateUser(
    token: string | null | undefined,
    targetUserId: string,
    input: UpdateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readDocument();

    return this.asOwner(
      doc,
      token,
      {
        target: `users:update:${targetUserId}`,
        detail: "تلاش غیرمجاز برای ویرایش دسترسی کاربر",
        error: "فقط رئیس سامانه مجاز به ویرایش دسترسی‌ها است.",
      },
      async (caller) => {
        const target = doc.users.find((item) => item.id === targetUserId);

        if (!target) return { ok: false, error: "کاربر موردنظر پیدا نشد." };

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

          if (input.status === "suspended") target.sessions = [];
        }

        target.role = nextRole;
        target.permissions = normalizeUserPermissions(
          input.permissions ?? target.permissions,
          nextRole,
        );
        target.updatedAt = Date.now();
        this.appendAudit(
          doc,
          caller.user,
          "user.updated",
          target.username,
          true,
          `به‌روزرسانی دسترسی‌ها و وضعیت کاربر «${target.profile.displayName}»`,
        );
        await this.commit(doc);

        return { ok: true, data: toPublicUser(target) };
      },
    );
  }

  async deleteUser(
    token: string | null | undefined,
    targetUserId: string,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readDocument();

    return this.asOwner(
      doc,
      token,
      {
        target: `users:delete:${targetUserId}`,
        detail: "تلاش غیرمجاز برای حذف کاربر",
        error: "فقط رئیس سامانه مجاز به حذف کاربر است.",
      },
      async (caller) => {
        const target = doc.users.find((item) => item.id === targetUserId);

        if (!target) return { ok: false, error: "کاربر موردنظر پیدا نشد." };

        if (target.id === caller.user.id || target.role === "owner") {
          return { ok: false, error: "حساب رئیس سامانه قابل حذف نیست." };
        }

        doc.users = doc.users.filter((item) => item.id !== targetUserId);
        delete doc.preferencesByUserId[targetUserId];
        this.appendAudit(
          doc,
          caller.user,
          "user.deleted",
          target.username,
          true,
          `حذف حساب کاربری «${target.profile.displayName}»`,
        );
        await this.commit(doc);

        return { ok: true };
      },
    );
  }

  async resetUserPassword(
    token: string | null | undefined,
    targetUserId: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readDocument();

    return this.asOwner(
      doc,
      token,
      {
        target: `users:reset-password:${targetUserId}`,
        detail: "تلاش غیرمجاز برای بازنشانی رمز عبور",
        error: "فقط رئیس سامانه مجاز به بازنشانی رمز عبور کاربران است.",
      },
      async (caller) => {
        const passwordError = validatePasswordStrength(newPassword);

        if (passwordError) return { ok: false, error: passwordError };

        const target = doc.users.find((item) => item.id === targetUserId);

        if (!target) return { ok: false, error: "کاربر موردنظر پیدا نشد." };

        target.passwordHash = await hashPassword(newPassword);
        target.updatedAt = Date.now();
        target.sessions = [];
        this.appendAudit(
          doc,
          caller.user,
          "user.password_reset",
          target.username,
          true,
          `بازنشانی رمز عبور کاربر «${target.profile.displayName}»`,
        );
        await this.commit(doc);

        return { ok: true };
      },
    );
  }

  // ---------------------------------------------------------------------------
  // Self-service (authenticated caller)
  // ---------------------------------------------------------------------------

  async changeOwnPassword(
    token: string | null | undefined,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    return this.withCaller(token, async (doc, caller) => {
      if (!(await verifyPassword(currentPassword, caller.user.passwordHash))) {
        return { ok: false, error: "رمز عبور فعلی نادرست است." };
      }

      const passwordError = validatePasswordStrength(newPassword);

      if (passwordError) return { ok: false, error: passwordError };

      caller.user.passwordHash = await hashPassword(newPassword);
      caller.user.updatedAt = Date.now();
      // Revoke every other device/session; the caller keeps the session they are using.
      if (caller.user.sessions !== undefined) {
        caller.user.sessions = caller.user.sessions.filter((s) => s.tokenHash === caller.tokenHash);
      }
      this.appendAudit(
        doc,
        caller.user,
        "auth.password_changed",
        caller.user.username,
        true,
        "تغییر رمز عبور توسط کاربر",
      );
      await this.commit(doc);

      return { ok: true };
    });
  }

  async updateOwnProfile(
    token: string | null | undefined,
    input: UpdateOwnProfileInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readDocument();
    const caller = await this.authenticate(doc, token);

    if (!caller) return { ...INVALID_SESSION };

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();

    caller.user.profile = {
      firstName,
      lastName,
      displayName:
        [firstName, lastName].filter(Boolean).join(" ").trim() || caller.user.profile.displayName,
      age: input.age,
      gender: input.gender,
      avatarDataUrl: input.avatarDataUrl,
    };
    caller.user.updatedAt = Date.now();
    await this.commit(doc);

    return { ok: true, data: toPublicUser(caller.user) };
  }

  async getUserPreferences(
    token: string | null | undefined,
  ): Promise<AuthActionResult<UserPreferencesSnapshot | null>> {
    return this.withCaller(token, (doc, caller) => ({
      ok: true,
      data: doc.preferencesByUserId[caller.user.id] ?? null,
    }));
  }

  async saveUserPreferences(
    token: string | null | undefined,
    snapshot: UserPreferencesSnapshot,
  ): Promise<AuthActionResult<void>> {
    return this.withCaller(token, async (doc, caller) => {
      doc.preferencesByUserId[caller.user.id] = { ...snapshot, updatedAt: Date.now() };
      await this.commit(doc);

      return { ok: true };
    });
  }

  // ---------------------------------------------------------------------------
  // Audit log
  // ---------------------------------------------------------------------------

  async getAuditLogs(token: string | null | undefined): Promise<AuthActionResult<AuditLogEntry[]>> {
    return this.withCaller(token, (doc, caller) =>
      caller.user.role === "owner"
        ? { ok: true, data: [...doc.auditLogs] }
        : { ok: false, error: "فقط رئیس سامانه می‌تواند گزارش فعالیت‌ها را مشاهده کند." },
    );
  }

  async appendActivityEvent(
    token: string | null | undefined,
    action: "device.pin_updated" | "device.macro_executed" | "access.denied",
    target: string,
    allowed: boolean,
    detail: string,
  ): Promise<void> {
    await this.withCaller(token, async (doc, caller) => {
      this.appendAudit(doc, caller.user, action, target, allowed, detail);
      await this.commit(doc);

      return { ok: true };
    });
  }

  // ---------------------------------------------------------------------------
  // Offline cache of Cloudflare-authenticated accounts
  // ---------------------------------------------------------------------------

  /**
   * Cache a Cloudflare-authenticated account for same-device offline sign-in.
   * Only a fresh salted PBKDF2 hash is persisted; the password and Worker token are never stored.
   */
  async cacheRemoteAccount(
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

    const doc = this.readDocument();
    const passwordHash = await hashPassword(input.password);

    // A renamed identity may collide with an older cached record: keep the Worker id authoritative.
    for (const replaced of doc.users) {
      if (replaced.id !== user.id && replaced.username === username) {
        delete doc.preferencesByUserId[replaced.id];
      }
    }

    doc.users = doc.users.filter(
      (existing) => existing.id !== user.id && existing.username !== username,
    );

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

    doc.users.push(cachedUser);
    doc.workspaceName = workspaceName.trim() || doc.workspaceName;
    delete doc.failedAttempts[username];
    this.appendAudit(
      doc,
      cachedUser,
      "auth.login_success",
      username,
      true,
      "به‌روزرسانی امن اطلاعات حساب برای ورود آفلاین روی همین دستگاه",
    );
    await this.commit(doc);
  }

  /** Refresh only already-enrolled offline accounts from an authoritative Worker response. */
  updateCachedRemoteUser(user: AuthUser): void {
    const doc = this.readDocument();
    const target = doc.users.find((item) => item.id === user.id);

    if (!target) return;

    if (user.status !== "active") {
      this.removeCachedRemoteUser(user.id);

      return;
    }

    Object.assign(target, {
      username: normalizeUsername(user.username),
      role: user.role,
      status: user.status,
      profile: { ...user.profile },
      permissions: normalizeUserPermissions(user.permissions, user.role),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt,
    });
    void this.commit(doc);
  }

  /** Reconcile cached identities after the Worker returns its authoritative full user list. */
  syncCachedRemoteUsers(remoteUsers: readonly AuthUser[]): void {
    const doc = this.readDocument();

    if (doc.users.length === 0) return;

    const byId = new Map(remoteUsers.map((user) => [user.id, user]));
    let changed = false;

    for (let index = doc.users.length - 1; index >= 0; index -= 1) {
      const cached = doc.users[index];

      if (!cached) continue;

      const remote = byId.get(cached.id);

      if (remote?.status !== "active") {
        doc.users.splice(index, 1);
        delete doc.preferencesByUserId[cached.id];
        delete doc.failedAttempts[cached.username];
        changed = true;
        continue;
      }

      Object.assign(cached, {
        username: normalizeUsername(remote.username),
        role: remote.role,
        status: remote.status,
        profile: { ...remote.profile },
        permissions: normalizeUserPermissions(remote.permissions, remote.role),
        createdAt: remote.createdAt,
        updatedAt: remote.updatedAt,
        lastLoginAt: remote.lastLoginAt,
      });
      changed = true;
    }

    if (changed) void this.commit(doc);
  }

  removeCachedRemoteUser(userId: string): void {
    const doc = this.readDocument();
    const target = doc.users.find((item) => item.id === userId);

    if (!target) return;

    doc.users = doc.users.filter((item) => item.id !== userId);
    delete doc.preferencesByUserId[userId];
    delete doc.failedAttempts[target.username];
    void this.commit(doc);
  }

  /** Keep this device's own offline credential aligned after an accepted online password change. */
  async updateCachedRemotePassword(userId: string, newPassword: string): Promise<void> {
    if (!newPassword) return;

    const doc = this.readDocument();
    const target = doc.users.find((item) => item.id === userId);

    if (!target) return;

    target.passwordHash = await hashPassword(newPassword);
    target.sessions = [];
    target.updatedAt = Date.now();
    await this.commit(doc);
  }

  /**
   * Issue a local offline session for an already-cached active user when the caller holds
   * a valid unexpired device session ticket and the Worker is unreachable.
   */
  async restoreCachedSession(userId: string): Promise<AuthSession | null> {
    const cleanUserId = userId.trim();

    if (!cleanUserId) return null;

    const doc = this.readDocument();
    const target = doc.users.find((item) => item.id === cleanUserId && item.status === "active");

    if (!target) return null;

    return this.issueSession(doc, target);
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

export const defaultLocalAuthVault = new LocalAuthVault(
  defaultBrowserStorage,
  LOCAL_AUTH_VAULT_STORAGE_KEY,
  true,
);
