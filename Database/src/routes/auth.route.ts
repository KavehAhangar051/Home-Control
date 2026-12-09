/**
 * @file routes/auth.route.ts
 * Route handlers for /auth/*, /me*, /users*, /audit plus reusable auth/RBAC helpers.
 */

import type { AuditEventAction, AuthUser } from "../types";
import { constantTimeEqualStrings } from "../utils/auth-crypto";
import { jsonResponse } from "../utils/response";

const AUTH_REGISTRY_NAME = "auth_registry";

export function getAuthStub(env: Env) {
	return env.AUTH_DURABLE_OBJECT.getByName(AUTH_REGISTRY_NAME);
}

export function extractBearerToken(request: Request): string | null {
	const authHeader = request.headers.get("Authorization");
	if (!authHeader) return null;
	const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
	return match?.[1]?.trim() || null;
}

export function extractEspDeviceToken(request: Request, url?: URL): string | null {
	const headerToken = request.headers.get("X-Device-Token")?.trim();
	if (headerToken) return headerToken;

	const authHeader = request.headers.get("Authorization")?.trim();
	if (authHeader) {
		const match = /^Device\s+(.+)$/i.exec(authHeader);
		if (match?.[1]?.trim()) return match[1].trim();
	}

	if (url) {
		const queryToken = url.searchParams.get("device_token")?.trim();
		if (queryToken) return queryToken;
	}

	return null;
}

export function hasValidEspDeviceToken(request: Request, env: Env, url?: URL): boolean {
	const expected = env.ESP_DEVICE_KEY?.trim();
	if (!expected) return false;
	const provided = extractEspDeviceToken(request, url);
	if (!provided) return false;
	return constantTimeEqualStrings(provided, expected);
}

export async function authenticateRequest(
	request: Request,
	env: Env
): Promise<{ user: AuthUser | null; token: string | null }> {
	const token = extractBearerToken(request);
	if (!token) return { user: null, token: null };
	const stub = getAuthStub(env);
	const user = await (stub as any).authenticateToken(token);
	return { user: (user as AuthUser | null) ?? null, token };
}

export async function requireAuthenticatedUser(
	request: Request,
	env: Env
): Promise<{ user: AuthUser; token: string } | { errorResponse: Response }> {
	const { user, token } = await authenticateRequest(request, env);
	if (!user || !token) {
		return {
			errorResponse: jsonResponse(
				{ error: "برای دسترسی به این بخش باید وارد سامانه شوید." },
				401
			),
		};
	}
	return { user, token };
}

export async function recordAuditEvent(
	env: Env,
	params: {
		actor: AuthUser | null;
		actorUsernameFallback?: string;
		action: AuditEventAction;
		target: string;
		allowed: boolean;
		detail: string;
	}
): Promise<void> {
	try {
		const stub = getAuthStub(env);
		await (stub as any).recordAuditEvent(params);
	} catch (err) {
		console.warn("[Auth] Failed to record audit log:", err);
	}
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown> | null> {
	try {
		const parsed = await request.json();
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
		return parsed as Record<string, unknown>;
	} catch {
		return null;
	}
}

export async function handleAuthRoutes(
	request: Request,
	env: Env,
	path: string[],
	method: string,
	url: URL
): Promise<Response | null> {
	const root = path[0];
	const stub = getAuthStub(env);

	if (root === "auth") {
		const sub = path[1];

		if (sub === "status" && method === "GET" && path.length === 2) {
			const hasSetupKey = Boolean(env.ADMIN_SETUP_KEY && env.ADMIN_SETUP_KEY.trim().length > 0);
			const status = await (stub as any).getStatus(hasSetupKey);
			return jsonResponse(status, 200);
		}

		if (sub === "bootstrap" && method === "POST" && path.length === 2) {
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).bootstrapOwner(body, env.ADMIN_SETUP_KEY?.trim() || "");
			return jsonResponse(result.body, result.status);
		}

		if (sub === "login" && method === "POST" && path.length === 2) {
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).login(body);
			return jsonResponse(result.body, result.status);
		}

		if (sub === "logout" && method === "POST" && path.length === 2) {
			const token = extractBearerToken(request);
			const result = await (stub as any).logout(token);
			return jsonResponse(result.body, result.status);
		}

		if (sub === "password" && method === "POST" && path.length === 2) {
			const auth = await requireAuthenticatedUser(request, env);
			if ("errorResponse" in auth) return auth.errorResponse;
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).changeOwnPassword(auth.user, auth.token, body);
			return jsonResponse(result.body, result.status);
		}

		return new Response("Not Found", { status: 404 });
	}

	if (root === "me") {
		const auth = await requireAuthenticatedUser(request, env);
		if ("errorResponse" in auth) return auth.errorResponse;

		if (path.length === 1 && method === "GET") {
			return jsonResponse({ user: auth.user }, 200);
		}

		if (path.length === 2 && path[1] === "profile" && method === "PUT") {
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).updateOwnProfile(auth.user, body);
			return jsonResponse(result.body, result.status);
		}

		if (path.length === 2 && path[1] === "preferences") {
			if (method === "GET") {
				const result = await (stub as any).getOwnPreferences(auth.user.id);
				return jsonResponse(result.body, result.status);
			}
			if (method === "PUT") {
				const body = await parseJsonBody(request);
				if (!body) {
					return jsonResponse({ error: "ساختار تنظیمات شخصی نامعتبر است." }, 400);
				}
				const result = await (stub as any).putOwnPreferences(auth.user.id, body);
				return jsonResponse(result.body, result.status);
			}
		}

		return new Response("Not Found", { status: 404 });
	}

	if (root === "users") {
		const auth = await requireAuthenticatedUser(request, env);
		if ("errorResponse" in auth) return auth.errorResponse;

		if (auth.user.role !== "owner") {
			await recordAuditEvent(env, {
				actor: auth.user,
				action: "access.denied",
				target: `/${path.join("/")}`,
				allowed: false,
				detail: "تلاش غیرمجاز برای دسترسی به بخش مدیریت کاربران",
			});
			return jsonResponse({ error: "فقط رئیس سامانه به مدیریت کاربران دسترسی دارد." }, 403);
		}

		if (path.length === 1 && method === "GET") {
			const result = await (stub as any).listUsers();
			return jsonResponse(result.body, result.status);
		}

		if (path.length === 1 && method === "POST") {
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).createUser(auth.user, body);
			return jsonResponse(result.body, result.status);
		}

		if (path.length === 2) {
			const targetUserId = decodeURIComponent(path[1]);
			if (method === "PATCH") {
				const body = await parseJsonBody(request);
				if (!body) {
					return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
				}
				const result = await (stub as any).updateUser(auth.user, targetUserId, body);
				return jsonResponse(result.body, result.status);
			}
			if (method === "DELETE") {
				const result = await (stub as any).deleteUser(auth.user, targetUserId);
				return jsonResponse(result.body, result.status);
			}
		}

		if (path.length === 3 && path[2] === "reset-password" && method === "POST") {
			const targetUserId = decodeURIComponent(path[1]);
			const body = await parseJsonBody(request);
			if (!body) {
				return jsonResponse({ error: "بدنه درخواست نامعتبر است." }, 400);
			}
			const result = await (stub as any).resetUserPassword(auth.user, targetUserId, body);
			return jsonResponse(result.body, result.status);
		}

		return new Response("Not Found", { status: 404 });
	}

	if (root === "audit") {
		const auth = await requireAuthenticatedUser(request, env);
		if ("errorResponse" in auth) return auth.errorResponse;

		if (auth.user.role !== "owner") {
			await recordAuditEvent(env, {
				actor: auth.user,
				action: "access.denied",
				target: "/audit",
				allowed: false,
				detail: "تلاش غیرمجاز برای مشاهده گزارش نظارتی سامانه",
			});
			return jsonResponse({ error: "فقط رئیس سامانه به گزارش نظارتی دسترسی دارد." }, 403);
		}

		if (path.length === 1 && method === "GET") {
			const rawLimit = Number(url.searchParams.get("limit") ?? 150);
			const limit = Number.isFinite(rawLimit) ? rawLimit : 150;
			const result = await (stub as any).listAuditLogs(limit);
			return jsonResponse(result.body, result.status);
		}

		return new Response("Not Found", { status: 404 });
	}

	return null;
}
