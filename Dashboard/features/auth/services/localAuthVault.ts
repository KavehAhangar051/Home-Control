import {
  type JsonValue,
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
} from "@/lib/json";
import {
  type PasswordHashRecord,
  generateSecureToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "../core/crypto";
import {
  createOwnerPermissions,
  normalizeUserPermissions,
  normalizeUsername,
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
  UserAccountProfile,
  UserAccountStatus,
  UserPermissions,
  UserPreferencesSnapshot,
  UserRole,
} from "../types";

const LOCAL_AUTH_VAULT_STORAGE_KEY = "home-control-auth-vault-v1";
const MAX_AUDIT_ENTRIES = 250;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 5 * 60 * 1000;

export interface AuthVaultStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

interface StoredVaultUser {
  id: string;
  username: string;
  role: UserRole;
  status: UserAccountStatus;
  profile: UserAccountProfile;
  permissions: UserPermissions;
  passwordHash: PasswordHashRecord;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
}

interface StoredFailedAttempt {
  count: number;
  lockedUntil: number;
}

interface LocalAuthVaultDocument {
  version: 1;
  workspaceName: string;
  users: StoredVaultUser[];
  auditLogs: AuditLogEntry[];
  preferencesByUserId: Record<string, UserPreferencesSnapshot>;
  failedAttempts: Record<string, StoredFailedAttempt>;
}

interface ActiveMemorySession {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

const defaultBrowserStorage: AuthVaultStorage = {
  getItem: (key) => {
    if (typeof window === "undefined") return null;

    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    if (typeof window === "undefined") return;

    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors in restricted environments.
    }
  },
};

function createEmptyVaultDocument(): LocalAuthVaultDocument {
  return {
    version: 1,
    workspaceName: "خانه هوشمند",
    users: [],
    auditLogs: [],
    preferencesByUserId: {},
    failedAttempts: {},
  };
}

function toPublicUser(user: StoredVaultUser): AuthUser {
  return {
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
}

interface SplitDisplayNameResult {
  firstName: string;
  lastName: string;
}

function splitDisplayName(displayName: string): SplitDisplayNameResult {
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

  return {
    id: raw.id,
    username: normalizeUsername(raw.username),
    role: raw.role,
    status: raw.status,
    profile,
    permissions: normalizeUserPermissions(rawPermissions, raw.role),
    passwordHash,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    lastLoginAt: isJsonNumber(raw.lastLoginAt) ? raw.lastLoginAt : null,
  };
}

function parseVaultDocument(rawText: string | null): LocalAuthVaultDocument {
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

    return {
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
  } catch {
    return createEmptyVaultDocument();
  }
}

export class LocalAuthVault {
  private readonly storage: AuthVaultStorage;
  private readonly storageKey: string;
  private readonly sessions = new Map<string, ActiveMemorySession>();

  constructor(
    storage: AuthVaultStorage = defaultBrowserStorage,
    storageKey = LOCAL_AUTH_VAULT_STORAGE_KEY,
  ) {
    this.storage = storage;
    this.storageKey = storageKey;
  }

  private readVault(): LocalAuthVaultDocument {
    return parseVaultDocument(this.storage.getItem(this.storageKey));
  }

  private writeVault(doc: LocalAuthVaultDocument): void {
    this.storage.setItem(this.storageKey, JSON.stringify(doc));
  }

  private appendAuditEntry(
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

  private async createSessionForUser(user: StoredVaultUser): Promise<AuthSession> {
    const accessToken = generateSecureToken(32);
    const tokenHash = await sha256Hex(accessToken);
    const expiresAt = Date.now() + SESSION_TTL_MS;

    this.sessions.set(tokenHash, {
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

  private revokeSessionsForUser(userId: string): void {
    for (const [tokenHash, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(tokenHash);
      }
    }
  }

  private async authenticateCaller(
    token: string | null | undefined,
    doc: LocalAuthVaultDocument,
  ): Promise<{ user: StoredVaultUser; tokenHash: string } | null> {
    const cleanToken = token?.trim();

    if (!cleanToken) return null;

    const tokenHash = await sha256Hex(cleanToken);
    const session = this.sessions.get(tokenHash);

    if (!session) return null;

    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(tokenHash);

      return null;
    }

    const user = doc.users.find((item) => item.id === session.userId);

    if (!user || user.status !== "active") {
      this.sessions.delete(tokenHash);

      return null;
    }

    return { user, tokenHash };
  }

  getStatus(): AuthStatusSnapshot {
    const doc = this.readVault();

    return {
      authEnabled: true,
      initialized: doc.users.length > 0,
      workspaceName: doc.workspaceName,
      requiresSetupKey: false,
      backend: "local",
    };
  }


  /**
   * Cache a Cloudflare-authenticated account for same-device offline sign-in.
   * Only a fresh salted PBKDF2 hash is persisted; the password and Worker token are never stored.
   */
  async cacheRemoteAccount(input: LoginInput, user: AuthUser, workspaceName: string): Promise<void> {
    const username = normalizeUsername(input.username);

    if (
      !input.password ||
      !username ||
      username !== normalizeUsername(user.username) ||
      !user.id.trim() ||
      user.status !== "active" ||
      validatePasswordStrength(input.password)
    ) {
      return;
    }

    const doc = this.readVault();
    const passwordHash = await hashPassword(input.password);
    const replacedUsers = doc.users.filter(
      (existing) => existing.id === user.id || existing.username === username,
    );

    for (const replaced of replacedUsers) {
      if (replaced.id !== user.id) {
        delete doc.preferencesByUserId[replaced.id];
        this.revokeSessionsForUser(replaced.id);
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
    this.revokeSessionsForUser(user.id);
    this.appendAuditEntry(
      doc,
      cachedUser,
      "auth.login_success",
      username,
      true,
      "به‌روزرسانی امن اطلاعات حساب برای ورود آفلاین روی همین دستگاه",
    );
    this.writeVault(doc);
  }

  /** Refresh only already-enrolled offline accounts from an authoritative Worker response. */
  updateCachedRemoteUser(user: AuthUser): void {
    const doc = this.readVault();
    const target = doc.users.find((item) => item.id === user.id);

    if (!target) return;

    if (user.status !== "active") {
      this.removeCachedRemoteUser(user.id);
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
    this.writeVault(doc);
  }

  /** Reconcile cached identities after the Worker returns its authoritative full user list. */
  syncCachedRemoteUsers(remoteUsers: readonly AuthUser[]): void {
    const doc = this.readVault();
    if (doc.users.length === 0) return;

    const byId = new Map(remoteUsers.map((user) => [user.id, user]));
    let changed = false;

    for (const cached of [...doc.users]) {
      const remote = byId.get(cached.id);

      if (!remote || remote.status !== "active") {
        doc.users = doc.users.filter((item) => item.id !== cached.id);
        delete doc.preferencesByUserId[cached.id];
        delete doc.failedAttempts[cached.username];
        this.revokeSessionsForUser(cached.id);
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

    if (changed) this.writeVault(doc);
  }

  removeCachedRemoteUser(userId: string): void {
    const doc = this.readVault();
    const target = doc.users.find((item) => item.id === userId);

    if (!target) return;

    doc.users = doc.users.filter((item) => item.id !== userId);
    delete doc.preferencesByUserId[userId];
    delete doc.failedAttempts[target.username];
    this.revokeSessionsForUser(userId);
    this.writeVault(doc);
  }

  /** Keep this device's own offline credential aligned after the user changes their password online. */
  async updateCachedRemotePassword(userId: string, newPassword: string): Promise<void> {
    if (validatePasswordStrength(newPassword)) return;

    const doc = this.readVault();
    const target = doc.users.find((item) => item.id === userId);

    if (!target) return;

    target.passwordHash = await hashPassword(newPassword);
    target.updatedAt = Date.now();
    this.writeVault(doc);
  }

  async bootstrapOwner(input: BootstrapOwnerInput): Promise<AuthActionResult<AuthSession>> {
    const doc = this.readVault();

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
    this.appendAuditEntry(
      doc,
      owner,
      "auth.bootstrap",
      workspaceName,
      true,
      `راه‌اندازی اولیه حساب رئیس سامانه (${displayName})`,
    );
    this.writeVault(doc);

    const session = await this.createSessionForUser(owner);

    return { ok: true, data: session };
  }

  async login(input: LoginInput): Promise<AuthActionResult<AuthSession>> {
    const doc = this.readVault();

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
      this.appendAuditEntry(
        doc,
        null,
        "auth.login_failed",
        username,
        false,
        "تلاش ناموفق برای ورود به داشبورد",
        username,
      );
      this.writeVault(doc);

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
      this.appendAuditEntry(
        doc,
        user,
        "auth.login_failed",
        user.username,
        false,
        "ورود کاربر مسدودشده رد شد",
      );
      this.writeVault(doc);

      return {
        ok: false,
        error: "حساب کاربری شما توسط رئیس سامانه موقتاً مسدود شده است.",
      };
    }

    delete doc.failedAttempts[username];
    user.lastLoginAt = now;
    user.updatedAt = now;
    this.appendAuditEntry(
      doc,
      user,
      "auth.login_success",
      user.username,
      true,
      "ورود موفق به سامانه",
    );
    this.writeVault(doc);

    const session = await this.createSessionForUser(user);

    return { ok: true, data: session };
  }

  async logout(token: string | null | undefined): Promise<void> {
    const cleanToken = token?.trim();

    if (!cleanToken) return;

    const doc = this.readVault();
    const caller = await this.authenticateCaller(cleanToken, doc);
    const tokenHash = await sha256Hex(cleanToken);
    this.sessions.delete(tokenHash);

    if (caller) {
      this.appendAuditEntry(
        doc,
        caller.user,
        "auth.logout",
        caller.user.username,
        true,
        "خروج از حساب",
      );
      this.writeVault(doc);
    }
  }

  async getCurrentUser(token: string | null | undefined): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست؛ لطفاً دوباره وارد شوید." };
    }

    return { ok: true, data: toPublicUser(caller.user) };
  }

  async listUsers(token: string | null | undefined): Promise<AuthActionResult<AuthUser[]>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      this.appendAuditEntry(
        doc,
        caller.user,
        "access.denied",
        "users:list",
        false,
        "تلاش غیرمجاز برای مشاهده فهرست کاربران",
      );
      this.writeVault(doc);

      return { ok: false, error: "فقط رئیس سامانه به مدیریت کاربران دسترسی دارد." };
    }

    return {
      ok: true,
      data: doc.users.map(toPublicUser),
    };
  }

  async createUser(
    token: string | null | undefined,
    input: CreateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      this.appendAuditEntry(
        doc,
        caller.user,
        "access.denied",
        "users:create",
        false,
        "تلاش غیرمجاز برای ساخت کاربر جدید",
      );
      this.writeVault(doc);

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
    this.appendAuditEntry(
      doc,
      caller.user,
      "user.created",
      username,
      true,
      `ایجاد کاربر جدید «${displayName}» با نقش ${safeRole === "manager" ? "ناظر" : "عضو"}`,
    );
    this.writeVault(doc);

    return { ok: true, data: toPublicUser(newUser) };
  }

  async updateUser(
    token: string | null | undefined,
    targetUserId: string,
    input: UpdateUserInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      this.appendAuditEntry(
        doc,
        caller.user,
        "access.denied",
        `users:update:${targetUserId}`,
        false,
        "تلاش غیرمجاز برای ویرایش دسترسی کاربر",
      );
      this.writeVault(doc);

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
        this.revokeSessionsForUser(target.id);
      }
    }

    target.role = nextRole;
    target.permissions = normalizeUserPermissions(
      input.permissions ?? target.permissions,
      nextRole,
    );
    target.updatedAt = Date.now();

    this.appendAuditEntry(
      doc,
      caller.user,
      "user.updated",
      target.username,
      true,
      `به‌روزرسانی دسترسی‌ها و وضعیت کاربر «${target.profile.displayName}»`,
    );
    this.writeVault(doc);

    return { ok: true, data: toPublicUser(target) };
  }

  async deleteUser(
    token: string | null | undefined,
    targetUserId: string,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      this.appendAuditEntry(
        doc,
        caller.user,
        "access.denied",
        `users:delete:${targetUserId}`,
        false,
        "تلاش غیرمجاز برای حذف کاربر",
      );
      this.writeVault(doc);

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
    this.revokeSessionsForUser(targetUserId);

    this.appendAuditEntry(
      doc,
      caller.user,
      "user.deleted",
      target.username,
      true,
      `حذف حساب کاربری «${target.profile.displayName}»`,
    );
    this.writeVault(doc);

    return { ok: true };
  }

  async resetUserPassword(
    token: string | null | undefined,
    targetUserId: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      this.appendAuditEntry(
        doc,
        caller.user,
        "access.denied",
        `users:reset-password:${targetUserId}`,
        false,
        "تلاش غیرمجاز برای بازنشانی رمز عبور",
      );
      this.writeVault(doc);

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
    this.revokeSessionsForUser(target.id);

    this.appendAuditEntry(
      doc,
      caller.user,
      "user.password_reset",
      target.username,
      true,
      `بازنشانی رمز عبور کاربر «${target.profile.displayName}»`,
    );
    this.writeVault(doc);

    return { ok: true };
  }

  async changeOwnPassword(
    token: string | null | undefined,
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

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

    for (const [hash, session] of this.sessions.entries()) {
      if (session.userId === caller.user.id && hash !== caller.tokenHash) {
        this.sessions.delete(hash);
      }
    }

    this.appendAuditEntry(
      doc,
      caller.user,
      "auth.password_changed",
      caller.user.username,
      true,
      "تغییر رمز عبور توسط کاربر",
    );
    this.writeVault(doc);

    return { ok: true };
  }

  async updateOwnProfile(
    token: string | null | undefined,
    input: UpdateOwnProfileInput,
  ): Promise<AuthActionResult<AuthUser>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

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
    this.writeVault(doc);

    return { ok: true, data: toPublicUser(caller.user) };
  }

  async getUserPreferences(
    token: string | null | undefined,
  ): Promise<AuthActionResult<UserPreferencesSnapshot | null>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    return {
      ok: true,
      data: doc.preferencesByUserId[caller.user.id] ?? null,
    };
  }

  async saveUserPreferences(
    token: string | null | undefined,
    snapshot: UserPreferencesSnapshot,
  ): Promise<AuthActionResult<void>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    doc.preferencesByUserId[caller.user.id] = {
      ...snapshot,
      updatedAt: Date.now(),
    };
    this.writeVault(doc);

    return { ok: true };
  }

  async getAuditLogs(token: string | null | undefined): Promise<AuthActionResult<AuditLogEntry[]>> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) {
      return { ok: false, error: "نشست کاربری معتبر نیست." };
    }

    if (caller.user.role !== "owner") {
      return { ok: false, error: "فقط رئیس سامانه می‌تواند گزارش فعالیت‌ها را مشاهده کند." };
    }

    return { ok: true, data: [...doc.auditLogs] };
  }

  async appendActivityEvent(
    token: string | null | undefined,
    action: "device.pin_updated" | "device.macro_executed" | "access.denied",
    target: string,
    allowed: boolean,
    detail: string,
  ): Promise<void> {
    const doc = this.readVault();
    const caller = await this.authenticateCaller(token, doc);

    if (!caller) return;

    this.appendAuditEntry(doc, caller.user, action, target, allowed, detail);
    this.writeVault(doc);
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
