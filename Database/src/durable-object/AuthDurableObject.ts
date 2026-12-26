/**
 * @file durable-object/AuthDurableObject.ts
 * SQLite-backed Durable Object for multi-user authentication, sessions,
 * per-user dashboard preferences, brute-force protection, and audit logs.
 */

import { DurableObject } from "cloudflare:workers";
import type {
	AuditEventAction,
	AuditLogEntry,
	AuthUser,
	UserAccountProfile,
	UserAccountStatus,
	UserPermissions,
	UserPreferencesSnapshot,
	SharedPersonalizationSummary,
	SharedPersonalizationRecord,
	UserProfileGender,
	UserRole,
} from "../types";
import {
	constantTimeEqualStrings,
	generateAccessToken,
	hashPassword,
	normalizeUsername,
	SESSION_TTL_MS,
	sha256Hex,
	type StoredPasswordHash,
	validatePasswordStrength,
	validateUsername,
	verifyPassword,
} from "../utils/auth-crypto";
import { createOwnerPermissions, normalizeUserPermissions } from "../utils/rbac";

const MAX_AUDIT_LOGS = 1000;

const SHARED_PERSONALIZATION_MAX_BYTES = 128 * 1024;
const SHARED_PERSONALIZATION_KEYS = [
	"groupsOrder",
	"segmentOrderByGroup",
	"groupConfigs",
	"groupsCols",
	"workspaceDisplayMode",
	"themePreset",
	"themeOverrides",
	"isDark",
	"accent3",
	"accent4",
	"accent4Secondary",
	"accent4CycleEnabled",
	"darkBlackness",
	"lightWhiteness",
	"animationsEnabled",
	"showSegmentSettingsMenus",
	"segmentPersonalizations",
	"groupPersonalizations",
	"themeTransitionVariant",
	"headerTitle",
	"selectedFont",
	"isSidebarCollapsed",
	"manualSaveMode",
	"sliderStyle",
	"savedTrellisLayouts",
] as const;

function normalizeSharedPersonalizationSnapshot(raw: unknown): UserPreferencesSnapshot | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

	const source = raw as Record<string, unknown>;
	if (source.version !== 1) return null;

	const snapshot: UserPreferencesSnapshot = { version: 1, updatedAt: Date.now() };
	let includedKeys = 0;

	for (const key of SHARED_PERSONALIZATION_KEYS) {
		if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
		snapshot[key] = source[key];
		includedKeys += 1;
	}

	return includedKeys > 0 ? snapshot : null;
}
const VALID_GENDERS = new Set<string>([
	"",
	"female",
	"male",
	"non-binary",
	"prefer-not-to-say",
]);

export interface RpcActionResult<T = unknown> {
	status: number;
	body: T;
}

interface SqlUserRow extends Record<string, SqlStorageValue> {
	id: string;
	username: string;
	role: string;
	status: string;
	profile_json: string;
	permissions_json: string;
	password_hash_json: string;
	created_at: number;
	updated_at: number;
	last_login_at: number | null;
}

interface SqlAuditRow extends Record<string, SqlStorageValue> {
	id: string;
	timestamp: number;
	actor_user_id: string | null;
	actor_username: string;
	actor_display_name: string;
	actor_role: string;
	action: string;
	target: string;
	allowed: number;
	detail: string;
}

interface SqlSharedPersonalizationRow extends Record<string, SqlStorageValue> {
	id: string;
	title: string;
	owner_user_id: string;
	owner_username: string;
	owner_profile_json: string;
	snapshot_json: string;
	created_at: number;
	updated_at: number;
	is_owner: number;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

function normalizeProfile(
	raw: Partial<UserAccountProfile> | undefined,
	fallbackDisplayName: string
): UserAccountProfile {
	const firstName = typeof raw?.firstName === "string" ? raw.firstName.trim().slice(0, 64) : "";
	const lastName = typeof raw?.lastName === "string" ? raw.lastName.trim().slice(0, 64) : "";
	const explicitDisplay =
		typeof raw?.displayName === "string" ? raw.displayName.trim().slice(0, 80) : "";
	const combinedName = [firstName, lastName].filter(Boolean).join(" ").trim();
	const displayName = explicitDisplay || combinedName || fallbackDisplayName;
	const age =
		typeof raw?.age === "number" && Number.isInteger(raw.age) && raw.age >= 1 && raw.age <= 150
			? raw.age
			: null;
	const gender: UserProfileGender =
		typeof raw?.gender === "string" && VALID_GENDERS.has(raw.gender)
			? (raw.gender as UserProfileGender)
			: "";
	const avatarDataUrl =
		typeof raw?.avatarDataUrl === "string" && raw.avatarDataUrl.length <= 512_000
			? raw.avatarDataUrl
			: null;

	return {
		firstName,
		lastName,
		displayName,
		age,
		gender,
		avatarDataUrl,
	};
}

function rowToAuthUser(row: SqlUserRow): AuthUser {
	const role = (row.role === "owner" || row.role === "manager" ? row.role : "member") as UserRole;
	const status = (row.status === "suspended" ? "suspended" : "active") as UserAccountStatus;
	const rawProfile = safeJsonParse<Partial<UserAccountProfile>>(row.profile_json, {});
	const rawPerms = safeJsonParse<Partial<UserPermissions>>(row.permissions_json, {});

	return {
		id: row.id,
		username: row.username,
		role,
		status,
		profile: normalizeProfile(rawProfile, row.username),
		permissions: normalizeUserPermissions(rawPerms, role),
		createdAt: Number(row.created_at),
		updatedAt: Number(row.updated_at),
		lastLoginAt: row.last_login_at === null ? null : Number(row.last_login_at),
	};
}

function rowToAuditEntry(row: SqlAuditRow): AuditLogEntry {
	const actorRole =
		row.actor_role === "owner" || row.actor_role === "manager" || row.actor_role === "member"
			? row.actor_role
			: "anonymous";
	return {
		id: row.id,
		timestamp: Number(row.timestamp),
		actorUserId: row.actor_user_id ?? null,
		actorUsername: row.actor_username,
		actorDisplayName: row.actor_display_name,
		actorRole,
		action: row.action as AuditEventAction,
		target: row.target,
		allowed: Number(row.allowed) === 1,
		detail: row.detail,
	};
}

function rowToSharedPersonalizationSummary(
	row: SqlSharedPersonalizationRow
): SharedPersonalizationSummary {
	const rawProfile = safeJsonParse<Partial<UserAccountProfile>>(row.owner_profile_json, {});
	const profile = normalizeProfile(rawProfile, row.owner_username);

	return {
		id: row.id,
		title: row.title,
		authorDisplayName: profile.displayName,
		createdAt: Number(row.created_at),
		updatedAt: Number(row.updated_at),
		isOwner: Number(row.is_owner) === 1,
	};
}

export class AuthDurableObject extends DurableObject {
	private readonly sql: SqlStorage;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.sql = ctx.storage.sql;

		void ctx.blockConcurrencyWhile(async () => {
			this.initializeSchema();
		});
	}

	private initializeSchema(): void {
		this.sql.exec("PRAGMA foreign_keys = ON;");
		this.sql.exec(`
			CREATE TABLE IF NOT EXISTS workspace_meta (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL
			);
			CREATE TABLE IF NOT EXISTS users (
				id TEXT PRIMARY KEY,
				username TEXT NOT NULL UNIQUE,
				role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'member')),
				status TEXT NOT NULL CHECK (status IN ('active', 'suspended')),
				profile_json TEXT NOT NULL,
				permissions_json TEXT NOT NULL,
				password_hash_json TEXT NOT NULL,
				created_at INTEGER NOT NULL,
				updated_at INTEGER NOT NULL,
				last_login_at INTEGER
			);
			CREATE TABLE IF NOT EXISTS sessions (
				token_hash TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				expires_at INTEGER NOT NULL,
				created_at INTEGER NOT NULL,
				FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
			);
			CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
			CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
			CREATE TABLE IF NOT EXISTS user_preferences (
				user_id TEXT PRIMARY KEY,
				preferences_json TEXT NOT NULL,
				updated_at INTEGER NOT NULL,
				FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
			);
			CREATE TABLE IF NOT EXISTS push_subscriptions (
				id TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				platform TEXT NOT NULL CHECK (platform IN ('web', 'android')),
				endpoint TEXT NOT NULL,
				subscription_json TEXT NOT NULL,
				created_at INTEGER NOT NULL,
				updated_at INTEGER NOT NULL,
				FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
				UNIQUE(platform, endpoint)
			);
			CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
			CREATE TABLE IF NOT EXISTS shared_personalizations (
				id TEXT PRIMARY KEY,
				owner_user_id TEXT NOT NULL,
				title TEXT NOT NULL,
				snapshot_json TEXT NOT NULL,
				created_at INTEGER NOT NULL,
				updated_at INTEGER NOT NULL,
				FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE,
				UNIQUE(owner_user_id, title)
			);
			CREATE INDEX IF NOT EXISTS idx_shared_personalizations_owner
				ON shared_personalizations(owner_user_id);
			CREATE INDEX IF NOT EXISTS idx_shared_personalizations_updated
				ON shared_personalizations(updated_at DESC);
			CREATE TABLE IF NOT EXISTS failed_login_attempts (
				username TEXT PRIMARY KEY,
				count INTEGER NOT NULL,
				locked_until INTEGER NOT NULL
			);
			CREATE TABLE IF NOT EXISTS audit_logs (
				id TEXT PRIMARY KEY,
				timestamp INTEGER NOT NULL,
				actor_user_id TEXT,
				actor_username TEXT NOT NULL,
				actor_display_name TEXT NOT NULL,
				actor_role TEXT NOT NULL,
				action TEXT NOT NULL,
				target TEXT NOT NULL,
				allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
				detail TEXT NOT NULL
			);
			CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
		`);
	}

	private pruneExpiredSessions(now = Date.now()): void {
		this.sql.exec("DELETE FROM sessions WHERE expires_at <= ?", now);
	}

	private insertAuditLog(params: {
		actor: AuthUser | null;
		actorUsernameFallback?: string;
		action: AuditEventAction;
		target: string;
		allowed: boolean;
		detail: string;
	}): void {
		const id = crypto.randomUUID();
		const now = Date.now();
		const actorUserId = params.actor?.id ?? null;
		const actorUsername =
			params.actor?.username ?? params.actorUsernameFallback ?? "anonymous";
		const actorDisplayName =
			params.actor?.profile.displayName ?? params.actorUsernameFallback ?? "ناشناس";
		const actorRole = params.actor?.role ?? "anonymous";

		this.sql.exec(
			`INSERT INTO audit_logs (
				id, timestamp, actor_user_id, actor_username, actor_display_name, actor_role, action, target, allowed, detail
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id,
			now,
			actorUserId,
			actorUsername,
			actorDisplayName,
			actorRole,
			params.action,
			params.target,
			params.allowed ? 1 : 0,
			params.detail
		);

		this.sql.exec(
			`DELETE FROM audit_logs
			 WHERE id NOT IN (
				SELECT id FROM audit_logs ORDER BY timestamp DESC LIMIT ?
			 )`,
			MAX_AUDIT_LOGS
		);
	}

	private getUserRowById(userId: string): SqlUserRow | null {
		const rows = this.sql
			.exec<SqlUserRow>("SELECT * FROM users WHERE id = ? LIMIT 1", userId)
			.toArray();
		return rows[0] ?? null;
	}

	private getUserRowByUsername(username: string): SqlUserRow | null {
		const rows = this.sql
			.exec<SqlUserRow>("SELECT * FROM users WHERE username = ? LIMIT 1", username)
			.toArray();
		return rows[0] ?? null;
	}

	private getUserCount(): number {
		const row = this.sql
			.exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM users")
			.one();
		return Number(row.cnt ?? 0);
	}

	private getWorkspaceName(): string {
		const rows = this.sql
			.exec<{ value: string }>(
				"SELECT value FROM workspace_meta WHERE key = 'workspace_name' LIMIT 1"
			)
			.toArray();
		return rows[0]?.value?.trim() || "خانه هوشمند";
	}

	async fetch(): Promise<Response> {
		return new Response("Not Found", { status: 404 });
	}

	async recordAuditEvent(params: {
		actor: AuthUser | null;
		actorUsernameFallback?: string;
		action: AuditEventAction;
		target: string;
		allowed: boolean;
		detail: string;
	}): Promise<void> {
		this.insertAuditLog(params);
	}

	async getStatus(hasSetupKey: boolean): Promise<{
		authEnabled: true;
		initialized: boolean;
		workspaceName: string;
		requiresSetupKey: boolean;
	}> {
		const initialized = this.getUserCount() > 0;
		return {
			authEnabled: true,
			initialized,
			workspaceName: this.getWorkspaceName(),
			requiresSetupKey: hasSetupKey,
		};
	}

	async authenticateSession(
		rawToken: string
	): Promise<{ user: AuthUser; expiresAt: number } | null> {
		if (!rawToken || typeof rawToken !== "string") return null;
		const now = Date.now();
		this.pruneExpiredSessions(now);

		const tokenHash = await sha256Hex(rawToken);
		const rows = this.sql
			.exec<SqlUserRow & { expires_at: number }>(
				`SELECT u.*, s.expires_at
				 FROM sessions s
				 JOIN users u ON u.id = s.user_id
				 WHERE s.token_hash = ?
				 LIMIT 1`,
				tokenHash
			)
			.toArray();

		const row = rows[0];
		if (!row) return null;
		let expiresAt = Number(row.expires_at);
		if (expiresAt <= now) {
			this.sql.exec("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
			return null;
		}

		const user = rowToAuthUser(row);
		if (user.status !== "active") {
			this.sql.exec("DELETE FROM sessions WHERE user_id = ?", user.id);
			return null;
		}

		if (expiresAt - now < SESSION_TTL_MS / 2) {
			const renewedExpiresAt = now + SESSION_TTL_MS;
			this.sql.exec(
				"UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
				renewedExpiresAt,
				tokenHash
			);
			expiresAt = renewedExpiresAt;
		}

		return { user, expiresAt };
	}

	async authenticateToken(rawToken: string): Promise<AuthUser | null> {
		const session = await this.authenticateSession(rawToken);
		return session?.user ?? null;
	}

	async bootstrapOwner(
		input: {
			workspaceName?: unknown;
			displayName?: unknown;
			username?: unknown;
			password?: unknown;
			setupKey?: unknown;
		},
		expectedSetupKey?: string
	): Promise<RpcActionResult> {
		return this.ctx.blockConcurrencyWhile(async () => {
			if (this.getUserCount() > 0) {
				return {
					status: 409,
					body: { error: "سامانه قبلاً راه‌اندازی شده است." },
				};
			}

			if (expectedSetupKey && expectedSetupKey.length > 0) {
				const providedKey = typeof input.setupKey === "string" ? input.setupKey : "";
				if (!providedKey || !constantTimeEqualStrings(providedKey, expectedSetupKey)) {
					return {
						status: 403,
						body: { error: "کلید راه‌اندازی سامانه نامعتبر است." },
					};
				}
			}

			const workspaceName =
				typeof input.workspaceName === "string" ? input.workspaceName.trim().slice(0, 80) : "";
			if (!workspaceName) {
				return {
					status: 400,
					body: { error: "نام فضا یا خانه هوشمند را وارد کنید." },
				};
			}

			const displayName =
				typeof input.displayName === "string" ? input.displayName.trim().slice(0, 80) : "";
			if (!displayName) {
				return {
					status: 400,
					body: { error: "نام نمایشی رئیس سامانه را وارد کنید." },
				};
			}

			const usernameErr = validateUsername(input.username);
			if (usernameErr) {
				return { status: 400, body: { error: usernameErr } };
			}
			const passwordErr = validatePasswordStrength(input.password);
			if (passwordErr) {
				return { status: 400, body: { error: passwordErr } };
			}

			const username = normalizeUsername(input.username);
			const passwordHash = await hashPassword(input.password as string);
			const now = Date.now();
			const userId = crypto.randomUUID();
			const profile: UserAccountProfile = {
				firstName: "",
				lastName: "",
				displayName,
				age: null,
				gender: "",
				avatarDataUrl: null,
			};
			const permissions = createOwnerPermissions();

			const accessToken = generateAccessToken();
			const tokenHash = await sha256Hex(accessToken);
			const expiresAt = now + SESSION_TTL_MS;

			this.sql.exec(
				`INSERT INTO workspace_meta (key, value) VALUES ('workspace_name', ?)
				 ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
				workspaceName
			);

			this.sql.exec(
				`INSERT INTO users (
					id, username, role, status, profile_json, permissions_json, password_hash_json, created_at, updated_at, last_login_at
				) VALUES (?, ?, 'owner', 'active', ?, ?, ?, ?, ?, ?)`,
				userId,
				username,
				JSON.stringify(profile),
				JSON.stringify(permissions),
				JSON.stringify(passwordHash),
				now,
				now,
				now
			);

			this.sql.exec(
				`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
				tokenHash,
				userId,
				expiresAt,
				now
			);

			const user: AuthUser = {
				id: userId,
				username,
				role: "owner",
				status: "active",
				profile,
				permissions,
				createdAt: now,
				updatedAt: now,
				lastLoginAt: now,
			};

			this.insertAuditLog({
				actor: user,
				action: "auth.bootstrap",
				target: `workspace:${workspaceName}`,
				allowed: true,
				detail: `راه‌اندازی اولیه سامانه توسط ${displayName} (${username})`,
			});

			return {
				status: 201,
				body: { accessToken, expiresAt, user },
			};
		});
	}

	async login(input: { username?: unknown; password?: unknown }): Promise<RpcActionResult> {
		const username = normalizeUsername(input.username);
		const password = typeof input.password === "string" ? input.password : "";
		if (!username || !password) {
			return {
				status: 400,
				body: { error: "نام کاربری و رمز عبور الزامی است." },
			};
		}

		const now = Date.now();
		this.pruneExpiredSessions(now);

		const attemptRow = this.sql
			.exec<{ username: string; count: number; locked_until: number }>(
				"SELECT username, count, locked_until FROM failed_login_attempts WHERE username = ? LIMIT 1",
				username
			)
			.toArray()[0];

		if (attemptRow && Number(attemptRow.locked_until) > now) {
			const retryAfterSeconds = Math.max(
				1,
				Math.ceil((Number(attemptRow.locked_until) - now) / 1000)
			);
			return {
				status: 429,
				body: {
					error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${retryAfterSeconds} ثانیه دیگر تلاش کنید.`,
					retryAfterSeconds,
				},
			};
		}

		const userRow = this.getUserRowByUsername(username);
		const parsedHash = userRow
			? safeJsonParse<StoredPasswordHash | null>(userRow.password_hash_json, null)
			: null;
		const passwordValid =
			userRow && parsedHash ? await verifyPassword(password, parsedHash) : false;

		if (!userRow || !passwordValid) {
			const nextCount = attemptRow ? Number(attemptRow.count) + 1 : 1;
			let lockedUntil = 0;
			let lockSeconds = 0;
			if (nextCount >= 5) {
				lockSeconds = Math.min(300, 30 * 2 ** (nextCount - 5));
				lockedUntil = now + lockSeconds * 1000;
			}

			this.sql.exec(
				`INSERT INTO failed_login_attempts (username, count, locked_until)
				 VALUES (?, ?, ?)
				 ON CONFLICT(username) DO UPDATE SET count = excluded.count, locked_until = excluded.locked_until`,
				username,
				nextCount,
				lockedUntil
			);

			const targetUser = userRow ? rowToAuthUser(userRow) : null;
			this.insertAuditLog({
				actor: targetUser,
				actorUsernameFallback: username,
				action: "auth.login_failed",
				target: `user:${username}`,
				allowed: false,
				detail: lockSeconds > 0
					? `ورود ناموفق و قفل موقت (${lockSeconds} ثانیه)`
					: "نام کاربری یا رمز عبور نادرست",
			});

			if (lockSeconds > 0) {
				return {
					status: 429,
					body: {
						error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${lockSeconds} ثانیه دیگر تلاش کنید.`,
						retryAfterSeconds: lockSeconds,
					},
				};
			}

			return {
				status: 401,
				body: { error: "نام کاربری یا رمز عبور نادرست است." },
			};
		}

		if (userRow.status === "suspended") {
			const suspendedUser = rowToAuthUser(userRow);
			this.insertAuditLog({
				actor: suspendedUser,
				action: "auth.login_failed",
				target: `user:${username}`,
				allowed: false,
				detail: "تلاش برای ورود با حساب کاربری مسدودشده",
			});
			return {
				status: 403,
				body: { error: "این حساب کاربری مسدود شده است." },
			};
		}

		this.sql.exec("DELETE FROM failed_login_attempts WHERE username = ?", username);

		const accessToken = generateAccessToken();
		const tokenHash = await sha256Hex(accessToken);
		const expiresAt = now + SESSION_TTL_MS;

		this.sql.exec(
			"INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
			tokenHash,
			userRow.id,
			expiresAt,
			now
		);
		this.sql.exec("UPDATE users SET last_login_at = ? WHERE id = ?", now, userRow.id);

		const updatedUser = rowToAuthUser({ ...userRow, last_login_at: now });
		this.insertAuditLog({
			actor: updatedUser,
			action: "auth.login_success",
			target: `user:${updatedUser.username}`,
			allowed: true,
			detail: "ورود موفق به سامانه",
		});

		return {
			status: 200,
			body: { accessToken, expiresAt, user: updatedUser },
		};
	}

	async logout(rawToken: string | null): Promise<RpcActionResult<{ ok: true }>> {
		if (rawToken) {
			const tokenHash = await sha256Hex(rawToken);
			const actor = await this.authenticateToken(rawToken);
			this.sql.exec("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
			if (actor) {
				this.insertAuditLog({
					actor,
					action: "auth.logout",
					target: `user:${actor.username}`,
					allowed: true,
					detail: "خروج کاربر از سامانه",
				});
			}
		}
		return { status: 200, body: { ok: true } };
	}

	async changeOwnPassword(
		actor: AuthUser,
		currentToken: string,
		input: { currentPassword?: unknown; newPassword?: unknown }
	): Promise<RpcActionResult> {
		const currentPassword = typeof input.currentPassword === "string" ? input.currentPassword : "";
		const newPassword = typeof input.newPassword === "string" ? input.newPassword : "";

		if (!currentPassword) {
			return { status: 400, body: { error: "رمز عبور فعلی را وارد کنید." } };
		}

		const userRow = this.getUserRowById(actor.id);
		if (!userRow) {
			return { status: 401, body: { error: "نشست کاربری معتبر نیست." } };
		}

		const storedHash = safeJsonParse<StoredPasswordHash | null>(userRow.password_hash_json, null);
		if (!storedHash || !(await verifyPassword(currentPassword, storedHash))) {
			return { status: 401, body: { error: "رمز عبور فعلی نادرست است." } };
		}

		const pwErr = validatePasswordStrength(newPassword);
		if (pwErr) {
			return { status: 400, body: { error: pwErr } };
		}

		const nextHash = await hashPassword(newPassword);
		const now = Date.now();
		this.sql.exec(
			"UPDATE users SET password_hash_json = ?, updated_at = ? WHERE id = ?",
			JSON.stringify(nextHash),
			now,
			actor.id
		);

		const currentTokenHash = await sha256Hex(currentToken);
		this.sql.exec(
			"DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
			actor.id,
			currentTokenHash
		);

		this.insertAuditLog({
			actor,
			action: "auth.password_changed",
			target: `user:${actor.username}`,
			allowed: true,
			detail: "تغییر رمز عبور حساب شخصی و باطل‌سازی سایر نشست‌ها",
		});

		return { status: 200, body: { ok: true } };
	}

	async updateOwnProfile(
		actor: AuthUser,
		input: {
			firstName?: unknown;
			lastName?: unknown;
			age?: unknown;
			gender?: unknown;
			avatarDataUrl?: unknown;
		}
	): Promise<RpcActionResult> {
		const userRow = this.getUserRowById(actor.id);
		if (!userRow) {
			return { status: 401, body: { error: "نشست کاربری معتبر نیست." } };
		}

		if (
			input.age !== undefined &&
			input.age !== null &&
			(typeof input.age !== "number" || !Number.isInteger(input.age) || input.age < 1 || input.age > 150)
		) {
			return { status: 400, body: { error: "سن واردشده معتبر نیست." } };
		}

		if (
			input.gender !== undefined &&
			(typeof input.gender !== "string" || !VALID_GENDERS.has(input.gender))
		) {
			return { status: 400, body: { error: "مقدار جنسیت نامعتبر است." } };
		}

		if (
			input.avatarDataUrl !== undefined &&
			input.avatarDataUrl !== null &&
			(typeof input.avatarDataUrl !== "string" || input.avatarDataUrl.length > 512_000)
		) {
			return { status: 400, body: { error: "تصویر پروفایل نامعتبر یا بیش از حد بزرگ است." } };
		}

		const currentProfile = safeJsonParse<Partial<UserAccountProfile>>(userRow.profile_json, {});
		const firstName =
			typeof input.firstName === "string"
				? input.firstName.trim().slice(0, 64)
				: (currentProfile.firstName ?? "");
		const lastName =
			typeof input.lastName === "string"
				? input.lastName.trim().slice(0, 64)
				: (currentProfile.lastName ?? "");
		const combined = [firstName, lastName].filter(Boolean).join(" ").trim();

		const nextProfile: UserAccountProfile = {
			firstName,
			lastName,
			displayName: combined || currentProfile.displayName || userRow.username,
			age: input.age === undefined ? (currentProfile.age ?? null) : (input.age as number | null),
			gender:
				input.gender === undefined
					? ((currentProfile.gender as UserProfileGender) ?? "")
					: (input.gender as UserProfileGender),
			avatarDataUrl:
				input.avatarDataUrl === undefined
					? (currentProfile.avatarDataUrl ?? null)
					: (input.avatarDataUrl as string | null),
		};

		const now = Date.now();
		this.sql.exec(
			"UPDATE users SET profile_json = ?, updated_at = ? WHERE id = ?",
			JSON.stringify(nextProfile),
			now,
			actor.id
		);

		const updatedRow = this.getUserRowById(actor.id);
		return {
			status: 200,
			body: { user: updatedRow ? rowToAuthUser(updatedRow) : { ...actor, profile: nextProfile, updatedAt: now } },
		};
	}

	async getOwnPreferences(userId: string): Promise<RpcActionResult<{ preferences: UserPreferencesSnapshot | null }>> {
		const row = this.sql
			.exec<{ preferences_json: string }>(
				"SELECT preferences_json FROM user_preferences WHERE user_id = ? LIMIT 1",
				userId
			)
			.toArray()[0];

		if (!row) {
			return { status: 200, body: { preferences: null } };
		}

		const parsed = safeJsonParse<UserPreferencesSnapshot | null>(row.preferences_json, null);
		return { status: 200, body: { preferences: parsed } };
	}

	async putOwnPreferences(
		userId: string,
		snapshot: unknown
	): Promise<RpcActionResult> {
		if (
			!snapshot ||
			typeof snapshot !== "object" ||
			Array.isArray(snapshot) ||
			(snapshot as { version?: unknown }).version !== 1
		) {
			return {
				status: 400,
				body: { error: "ساختار تنظیمات شخصی نامعتبر است." },
			};
		}

		const now = Date.now();
		this.sql.exec(
			`INSERT INTO user_preferences (user_id, preferences_json, updated_at)
			 VALUES (?, ?, ?)
			 ON CONFLICT(user_id) DO UPDATE SET preferences_json = excluded.preferences_json, updated_at = excluded.updated_at`,
			userId,
			JSON.stringify(snapshot),
			now
		);
		return { status: 200, body: { ok: true } };
	}


	async listSharedPersonalizations(
		viewerUserId: string
	): Promise<RpcActionResult<{ personalizations: SharedPersonalizationSummary[] }>> {
		const rows = this.sql
			.exec<SqlSharedPersonalizationRow>(
				`SELECT p.id, p.title, p.owner_user_id, p.created_at, p.updated_at,
				        u.username AS owner_username, u.profile_json AS owner_profile_json,
				        CASE WHEN p.owner_user_id = ? THEN 1 ELSE 0 END AS is_owner
				 FROM shared_personalizations p
				 INNER JOIN users u ON u.id = p.owner_user_id
				 ORDER BY p.updated_at DESC, p.created_at DESC
				 LIMIT 100`,
				viewerUserId
			)
			.toArray();

		return {
			status: 200,
			body: { personalizations: rows.map(rowToSharedPersonalizationSummary) },
		};
	}

	async createSharedPersonalization(
		actor: AuthUser,
		input: { title?: unknown; snapshot?: unknown }
	): Promise<RpcActionResult<{ personalization: SharedPersonalizationSummary } | { error: string }>> {
		const title = typeof input.title === "string" ? input.title.trim().normalize("NFC") : "";
		if (title.length < 2 || title.length > 80) {
			return {
				status: 400,
				body: { error: "عنوان تنظیمات باید بین 2 تا 80 نویسه باشد." },
			};
		}

		const snapshot = normalizeSharedPersonalizationSnapshot(input.snapshot);
		if (!snapshot) {
			return { status: 400, body: { error: "ساختار تنظیمات قابل اشتراک معتبر نیست." } };
		}

		const snapshotJson = JSON.stringify(snapshot);
		if (new TextEncoder().encode(snapshotJson).byteLength > SHARED_PERSONALIZATION_MAX_BYTES) {
			return {
				status: 413,
				body: { error: "حجم تنظیمات اشتراکی بیش از 128 کیلوبایت است." },
			};
		}

		const id = crypto.randomUUID();
		const now = Date.now();

		try {
			this.sql.exec(
				`INSERT INTO shared_personalizations
					(id, owner_user_id, title, snapshot_json, created_at, updated_at)
					VALUES (?, ?, ?, ?, ?, ?)`,
				id,
				actor.id,
				title,
				snapshotJson,
				now,
				now
			);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (/UNIQUE constraint failed: shared_personalizations\.owner_user_id, shared_personalizations\.title/i.test(message)) {
				return {
					status: 409,
					body: { error: "شما قبلاً تنظیماتی با این عنوان منتشر کرده‌اید." },
				};
			}
			throw error;
		}

		return {
			status: 201,
			body: {
				personalization: {
					id,
					title,
					authorDisplayName: actor.profile.displayName || actor.username,
					createdAt: now,
					updatedAt: now,
					isOwner: true,
				},
			},
		};
	}

	async getSharedPersonalization(
		viewerUserId: string,
		personalizationId: string
	): Promise<RpcActionResult<{ personalization: SharedPersonalizationRecord } | { error: string }>> {
		const row = this.sql
			.exec<SqlSharedPersonalizationRow>(
				`SELECT p.id, p.title, p.owner_user_id, p.snapshot_json, p.created_at, p.updated_at,
				        u.username AS owner_username, u.profile_json AS owner_profile_json,
				        CASE WHEN p.owner_user_id = ? THEN 1 ELSE 0 END AS is_owner
				 FROM shared_personalizations p
				 INNER JOIN users u ON u.id = p.owner_user_id
				 WHERE p.id = ?
				 LIMIT 1`,
				viewerUserId,
				personalizationId
			)
			.toArray()[0];

		if (!row?.snapshot_json) {
			return { status: 404, body: { error: "تنظیمات اشتراکی موردنظر پیدا نشد." } };
		}

		const snapshot = safeJsonParse<UserPreferencesSnapshot | null>(row.snapshot_json, null);
		if (!snapshot || snapshot.version !== 1) {
			return { status: 500, body: { error: "اطلاعات این تنظیمات قابل بازیابی نیست." } };
		}

		return {
			status: 200,
			body: {
				personalization: {
					...rowToSharedPersonalizationSummary(row),
					snapshot,
				},
			},
		};
	}

	async deleteSharedPersonalization(
		actor: AuthUser,
		personalizationId: string
	): Promise<RpcActionResult<{ ok: true } | { error: string }>> {
		const row = this.sql
			.exec<{ owner_user_id: string }>(
				"SELECT owner_user_id FROM shared_personalizations WHERE id = ? LIMIT 1",
				personalizationId
			)
			.toArray()[0];

		if (!row || row.owner_user_id !== actor.id) {
			return { status: 404, body: { error: "تنظیمات اشتراکی موردنظر پیدا نشد." } };
		}

		this.sql.exec("DELETE FROM shared_personalizations WHERE id = ?", personalizationId);
		return { status: 200, body: { ok: true } };
	}

	async listUsers(): Promise<RpcActionResult<{ users: AuthUser[] }>> {
		const rows = this.sql
			.exec<SqlUserRow>("SELECT * FROM users ORDER BY created_at ASC")
			.toArray();
		return {
			status: 200,
			body: { users: rows.map(rowToAuthUser) },
		};
	}

	async createUser(
		actor: AuthUser,
		input: {
			displayName?: unknown;
			username?: unknown;
			password?: unknown;
			role?: unknown;
			permissions?: Partial<UserPermissions>;
		}
	): Promise<RpcActionResult> {
		if (input.role === "owner") {
			this.insertAuditLog({
				actor,
				action: "access.denied",
				target: "users:create",
				allowed: false,
				detail: "تلاش غیرمجاز برای ایجاد حساب رئیس سامانه (owner)",
			});
			return {
				status: 403,
				body: { error: "امکان ایجاد کاربر با نقش رئیس سامانه وجود ندارد." },
			};
		}

		if (input.role !== "manager" && input.role !== "member") {
			return {
				status: 400,
				body: { error: "نقش کاربری باید manager یا member باشد." },
			};
		}

		const displayName =
			typeof input.displayName === "string" ? input.displayName.trim().slice(0, 80) : "";
		if (!displayName) {
			return { status: 400, body: { error: "نام نمایشی کاربر را وارد کنید." } };
		}

		const usernameErr = validateUsername(input.username);
		if (usernameErr) {
			return { status: 400, body: { error: usernameErr } };
		}

		const passwordErr = validatePasswordStrength(input.password);
		if (passwordErr) {
			return { status: 400, body: { error: passwordErr } };
		}

		const username = normalizeUsername(input.username);
		if (this.getUserRowByUsername(username)) {
			return {
				status: 409,
				body: { error: "این نام کاربری قبلاً ثبت شده است." },
			};
		}

		const role: UserRole = input.role;
		const permissions = normalizeUserPermissions(input.permissions, role);
		const profile: UserAccountProfile = {
			firstName: "",
			lastName: "",
			displayName,
			age: null,
			gender: "",
			avatarDataUrl: null,
		};
		const passwordHash = await hashPassword(input.password as string);
		const now = Date.now();
		const userId = crypto.randomUUID();

		this.sql.exec(
			`INSERT INTO users (
				id, username, role, status, profile_json, permissions_json, password_hash_json, created_at, updated_at, last_login_at
			) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, NULL)`,
			userId,
			username,
			role,
			JSON.stringify(profile),
			JSON.stringify(permissions),
			JSON.stringify(passwordHash),
			now,
			now
		);

		const created: AuthUser = {
			id: userId,
			username,
			role,
			status: "active",
			profile,
			permissions,
			createdAt: now,
			updatedAt: now,
			lastLoginAt: null,
		};

		this.insertAuditLog({
			actor,
			action: "user.created",
			target: `user:${username}`,
			allowed: true,
			detail: `ایجاد کاربر ${displayName} با نقش ${role}`,
		});

		return { status: 201, body: { user: created } };
	}

	async updateUser(
		actor: AuthUser,
		targetUserId: string,
		input: {
			displayName?: unknown;
			role?: unknown;
			status?: unknown;
			permissions?: Partial<UserPermissions>;
		}
	): Promise<RpcActionResult> {
		const targetRow = this.getUserRowById(targetUserId);
		if (!targetRow) {
			return { status: 404, body: { error: "کاربر مورد نظر یافت نشد." } };
		}

		const currentTarget = rowToAuthUser(targetRow);

		if (currentTarget.role === "owner") {
			if (
				(input.role !== undefined && input.role !== "owner") ||
				(input.status !== undefined && input.status !== "active")
			) {
				this.insertAuditLog({
					actor,
					action: "access.denied",
					target: `user:${currentTarget.username}`,
					allowed: false,
					detail: "تلاش برای تغییر نقش یا مسدودسازی رئیس سامانه",
				});
				return {
					status: 403,
					body: { error: "نقش یا وضعیت رئیس سامانه قابل تغییر یا تعلیق نیست." },
				};
			}
		} else if (input.role === "owner") {
			this.insertAuditLog({
				actor,
				action: "access.denied",
				target: `user:${currentTarget.username}`,
				allowed: false,
				detail: "تلاش غیرمجاز برای ارتقای کاربر به نقش رئیس سامانه",
			});
			return {
				status: 403,
				body: { error: "امکان ارتقای کاربر به نقش رئیس سامانه وجود ندارد." },
			};
		}

		let nextRole: UserRole = currentTarget.role;
		if (input.role !== undefined) {
			if (input.role !== "owner" && input.role !== "manager" && input.role !== "member") {
				return { status: 400, body: { error: "نقش کاربری نامعتبر است." } };
			}
			nextRole = input.role;
		}

		let nextStatus: UserAccountStatus = currentTarget.status;
		if (input.status !== undefined) {
			if (input.status !== "active" && input.status !== "suspended") {
				return { status: 400, body: { error: "وضعیت کاربر نامعتبر است." } };
			}
			nextStatus = input.status;
		}

		const nextProfile: UserAccountProfile = { ...currentTarget.profile };
		if (input.displayName !== undefined) {
			const clean =
				typeof input.displayName === "string" ? input.displayName.trim().slice(0, 80) : "";
			if (!clean) {
				return { status: 400, body: { error: "نام نمایشی نمی‌تواند خالی باشد." } };
			}
			nextProfile.displayName = clean;
		}

		const nextPermissions = normalizeUserPermissions(
			input.permissions !== undefined ? input.permissions : currentTarget.permissions,
			nextRole
		);

		const now = Date.now();
		this.sql.exec(
			`UPDATE users
			 SET role = ?, status = ?, profile_json = ?, permissions_json = ?, updated_at = ?
			 WHERE id = ?`,
			nextRole,
			nextStatus,
			JSON.stringify(nextProfile),
			JSON.stringify(nextPermissions),
			now,
			targetUserId
		);

		if (nextStatus === "suspended") {
			this.sql.exec("DELETE FROM sessions WHERE user_id = ?", targetUserId);
		}

		const updatedUser = rowToAuthUser(this.getUserRowById(targetUserId)!);
		this.insertAuditLog({
			actor,
			action: "user.updated",
			target: `user:${updatedUser.username}`,
			allowed: true,
			detail: `به‌روزرسانی اطلاعات کاربر (نقش: ${nextRole}، وضعیت: ${nextStatus})`,
		});

		return { status: 200, body: { user: updatedUser } };
	}

	async deleteUser(actor: AuthUser, targetUserId: string): Promise<RpcActionResult> {
		const targetRow = this.getUserRowById(targetUserId);
		if (!targetRow) {
			return { status: 404, body: { error: "کاربر مورد نظر یافت نشد." } };
		}

		const target = rowToAuthUser(targetRow);
		if (target.id === actor.id || target.role === "owner") {
			this.insertAuditLog({
				actor,
				action: "access.denied",
				target: `user:${target.username}`,
				allowed: false,
				detail: "تلاش برای حذف حساب خود یا رئیس سامانه",
			});
			return {
				status: 403,
				body: { error: "حذف حساب رئیس سامانه یا حساب خود مجاز نیست." },
			};
		}

		this.sql.exec("DELETE FROM users WHERE id = ?", targetUserId);
		this.insertAuditLog({
			actor,
			action: "user.deleted",
			target: `user:${target.username}`,
			allowed: true,
			detail: `حذف حساب کاربری ${target.profile.displayName} (${target.username})`,
		});

		return { status: 200, body: { ok: true } };
	}

	async resetUserPassword(
		actor: AuthUser,
		targetUserId: string,
		input: { newPassword?: unknown }
	): Promise<RpcActionResult> {
		const targetRow = this.getUserRowById(targetUserId);
		if (!targetRow) {
			return { status: 404, body: { error: "کاربر مورد نظر یافت نشد." } };
		}

		const pwErr = validatePasswordStrength(input.newPassword);
		if (pwErr) {
			return { status: 400, body: { error: pwErr } };
		}

		const nextHash = await hashPassword(input.newPassword as string);
		const now = Date.now();

		this.sql.exec(
			"UPDATE users SET password_hash_json = ?, updated_at = ? WHERE id = ?",
			JSON.stringify(nextHash),
			now,
			targetUserId
		);
		this.sql.exec("DELETE FROM sessions WHERE user_id = ?", targetUserId);

		this.insertAuditLog({
			actor,
			action: "user.password_reset",
			target: `user:${targetRow.username}`,
			allowed: true,
			detail: "بازنشانی رمز عبور توسط رئیس سامانه و باطل‌سازی نشست‌ها",
		});

		return { status: 200, body: { ok: true } };
	}

	async listAuditLogs(limit = 150): Promise<RpcActionResult<{ entries: AuditLogEntry[] }>> {
		const safeLimit = Math.min(500, Math.max(1, Math.round(limit)));
		const rows = this.sql
			.exec<SqlAuditRow>(
				"SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?",
				safeLimit
			)
			.toArray();
		return {
			status: 200,
			body: { entries: rows.map(rowToAuditEntry) },
		};
	}
	/** Save an authenticated browser or Android push endpoint for this account. */
	async upsertPushSubscription(
		userId: string,
		platform: "web" | "android",
		endpoint: string,
		subscription: Record<string, unknown>
	): Promise<RpcActionResult<{ id: string } | { error: string }>> {
		const user = this.getUserRowById(userId);
		const cleanEndpoint = typeof endpoint === "string" ? endpoint.trim() : "";
		const serialized = JSON.stringify(subscription);
		if (!user || user.status !== "active") {
			return { status: 404, body: { error: "حساب کاربری فعال پیدا نشد." } };
		}
		if (
			(platform !== "web" && platform !== "android") ||
			cleanEndpoint.length < 12 ||
			cleanEndpoint.length > 4096 ||
			serialized.length > 16_384
		) {
			return { status: 400, body: { error: "اطلاعات اشتراک اعلان معتبر نیست." } };
		}

		const existing = this.sql.exec<{ id: string }>(
			"SELECT id FROM push_subscriptions WHERE platform = ? AND endpoint = ? LIMIT 1",
			platform,
			cleanEndpoint
		).toArray()[0];
		const now = Date.now();
		const id = existing?.id ?? crypto.randomUUID();
		if (!existing) {
			const count = this.sql.exec<{ count: number }>(
				"SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?",
				userId
			).one();
			if (Number(count.count ?? 0) >= 20) {
				this.sql.exec(
					"DELETE FROM push_subscriptions WHERE id = (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at ASC LIMIT 1)",
					userId
				);
			}
		}
		this.sql.exec(
			`INSERT INTO push_subscriptions (id, user_id, platform, endpoint, subscription_json, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(platform, endpoint) DO UPDATE SET
				 user_id = excluded.user_id,
				 subscription_json = excluded.subscription_json,
				 updated_at = excluded.updated_at`,
			id, userId, platform, cleanEndpoint, serialized, now, now
		);
		return { status: 200, body: { id } };
	}

	/** Remove only the subscription owned by the authenticated account. */
	async removePushSubscription(
		userId: string,
		platform: "web" | "android",
		endpoint: string
	): Promise<RpcActionResult<{ removed: boolean }>> {
		const result = this.sql.exec(
			"DELETE FROM push_subscriptions WHERE user_id = ? AND platform = ? AND endpoint = ?",
			userId, platform, endpoint
		);
		return { status: 200, body: { removed: result.rowsWritten > 0 } };
	}

	/** Internal Worker-only subscription lookup; inactive accounts are never sent notifications. */
	async listPushSubscriptions(): Promise<Array<{
		id: string;
		platform: "web" | "android";
		endpoint: string;
		subscription: Record<string, unknown>;
	}>> {
		const rows = this.sql.exec<{
			id: string;
			platform: string;
			endpoint: string;
			subscription_json: string;
		}>(
			`SELECT p.id, p.platform, p.endpoint, p.subscription_json
			 FROM push_subscriptions p
			 JOIN users u ON u.id = p.user_id
			 WHERE u.status = 'active'`
		).toArray();
		return rows.flatMap((row) => {
			if (row.platform !== "web" && row.platform !== "android") return [];
			const subscription = safeJsonParse<Record<string, unknown> | null>(row.subscription_json, null);
			return subscription ? [{ id: row.id, platform: row.platform, endpoint: row.endpoint, subscription }] : [];
		});
	}

	async removePushSubscriptionById(id: string): Promise<void> {
		if (id) this.sql.exec("DELETE FROM push_subscriptions WHERE id = ?", id);
	}

}
