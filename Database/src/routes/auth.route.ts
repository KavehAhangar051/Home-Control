/**
 * @file routes/auth.route.ts
 * Route handlers for /auth/*, /me*, /users*, /audit plus reusable auth/RBAC helpers.
 */

import type { AuditEventAction, AuthUser } from "../types";
import { constantTimeEqualStrings } from "../utils/auth-crypto";
import { jsonResponse } from "../utils/response";
import { isAllowedWebPushEndpoint } from "../utils/push-notifications";

const AUTH_REGISTRY_NAME = "auth_registry";
const SHARED_PERSONALIZATION_MAX_BYTES = 128 * 1024;
const PUSH_SUBSCRIPTION_MAX_BYTES = 16 * 1024;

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
): Promise<{ user: AuthUser | null; token: string | null; expiresAt: number | null }> {
	const token = extractBearerToken(request);
	if (!token) return { user: null, token: null, expiresAt: null };
	const stub = getAuthStub(env);
	const session = (await (stub as any).authenticateSession(token)) as {
		user: AuthUser;
		expiresAt: number;
	} | null;
	if (!session) return { user: null, token, expiresAt: null };
	return { user: session.user, token, expiresAt: session.expiresAt };
}

export async function requireAuthenticatedUser(
	request: Request,
	env: Env
): Promise<{ user: AuthUser; token: string; expiresAt: number } | { errorResponse: Response }> {
	const { user, token, expiresAt } = await authenticateRequest(request, env);
	if (!user || !token || expiresAt === null) {
		return {
			errorResponse: jsonResponse(
				{ error: "برای دسترسی به این بخش باید وارد سامانه شوید." },
				401
			),
		};
	}
	return { user, token, expiresAt };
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

async function parseBoundedJsonBody(
	request: Request,
	maxBytes: number
): Promise<{ body: Record<string, unknown> | null; tooLarge: boolean }> {
	const contentLength = Number(request.headers.get("Content-Length"));
	if (Number.isFinite(contentLength) && contentLength > maxBytes) {
		return { body: null, tooLarge: true };
	}

	const reader = request.body?.getReader();
	if (!reader) return { body: null, tooLarge: false };

	const chunks: Uint8Array[] = [];
	let totalBytes = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;

			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await reader.cancel();
				return { body: null, tooLarge: true };
			}
			chunks.push(value);
		}
	} catch {
		return { body: null, tooLarge: false };
	} finally {
		reader.releaseLock();
	}

	const bytes = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}

	try {
		const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return { body: null, tooLarge: false };
		}
		return { body: parsed as Record<string, unknown>, tooLarge: false };
	} catch {
		return { body: null, tooLarge: false };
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

		if (path.length === 2 && path[1] === "push-config" && method === "GET") {
			const webEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
			const androidEnabled = Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY);
			return jsonResponse({
				webEnabled,
				webPublicKey: webEnabled ? env.VAPID_PUBLIC_KEY : null,
				androidEnabled,
			}, 200);
		}

		if (path.length === 2 && path[1] === "push-subscriptions" && method === "POST") {
			const parsed = await parseBoundedJsonBody(request, PUSH_SUBSCRIPTION_MAX_BYTES);
			if (parsed.tooLarge) return jsonResponse({ error: "حجم اطلاعات ثبت اعلان بیش از حد مجاز است." }, 413);
			const body = parsed.body;
			if (!body) return jsonResponse({ error: "ساختار ثبت اعلان نامعتبر است." }, 400);

			const platform = body.platform;
			let endpoint = "";
			let subscription: Record<string, unknown> | null = null;
			if (platform === "web") {
				const raw = body.subscription;
				if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
					return jsonResponse({ error: "اشتراک مرورگر نامعتبر است." }, 400);
				}
				const candidate = raw as Record<string, unknown>;
				const keys = candidate.keys;
				if (
					typeof candidate.endpoint !== "string" ||
					!isAllowedWebPushEndpoint(candidate.endpoint) ||
					!keys || typeof keys !== "object" || Array.isArray(keys) ||
					typeof (keys as Record<string, unknown>).p256dh !== "string" ||
					typeof (keys as Record<string, unknown>).auth !== "string" ||
					!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT)
				) {
					return jsonResponse({ error: "اشتراک Web Push معتبر نیست یا سرویس آن پیکربندی نشده است." }, 400);
				}
				endpoint = candidate.endpoint;
				subscription = candidate;
			} else if (platform === "android") {
				const token = typeof body.token === "string" ? body.token.trim() : "";
				if (
					token.length < 20 || token.length > 4096 ||
					token.includes(" ") || token.includes("\n") || token.includes("\r") ||
					!(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY)
				) {
					return jsonResponse({ error: "توکن FCM معتبر نیست یا سرویس اعلان اندروید پیکربندی نشده است." }, 400);
				}
				endpoint = "fcm:" + token;
				subscription = { token };
			} else {
				return jsonResponse({ error: "سکوی اعلان پشتیبانی نمی‌شود." }, 400);
			}

			const result = await (stub as any).upsertPushSubscription(auth.user.id, platform, endpoint, subscription);
			return jsonResponse(result.body, result.status);
		}

		if (path.length === 2 && path[1] === "push-subscriptions" && method === "DELETE") {
			const body = await parseJsonBody(request);
			if (!body || (body.platform !== "web" && body.platform !== "android")) {
				return jsonResponse({ error: "اطلاعات لغو اشتراک اعلان معتبر نیست." }, 400);
			}
			const endpoint = body.platform === "android"
				? "fcm:" + (typeof body.token === "string" ? body.token.trim() : "")
				: (typeof body.endpoint === "string" ? body.endpoint.trim() : "");
			if (endpoint.length < 12 || endpoint.length > 4096) {
				return jsonResponse({ error: "شناسه اشتراک اعلان معتبر نیست." }, 400);
			}
			const result = await (stub as any).removePushSubscription(auth.user.id, body.platform, endpoint);
			return jsonResponse(result.body, result.status);
		}

		if (path.length === 1 && method === "GET") {
			return jsonResponse({ user: auth.user, expiresAt: auth.expiresAt }, 200);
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

		if (path[1] === "shared-personalizations" && path.length === 2) {
			if (method === "GET") {
				const result = await (stub as any).listSharedPersonalizations(auth.user.id);
				return jsonResponse(result.body, result.status);
			}
			if (method === "POST") {
				const parsed = await parseBoundedJsonBody(request, SHARED_PERSONALIZATION_MAX_BYTES);
				if (parsed.tooLarge) {
					return jsonResponse({ error: "حجم تنظیمات اشتراکی بیش از ۱۲۸ کیلوبایت است." }, 413);
				}
				if (!parsed.body) {
					return jsonResponse({ error: "ساختار تنظیمات اشتراکی نامعتبر است." }, 400);
				}
				const result = await (stub as any).createSharedPersonalization(auth.user, parsed.body);
				return jsonResponse(result.body, result.status);
			}
		}

		if (
			path[1] === "shared-personalizations" &&
			path.length === 3 &&
			(method === "GET" || method === "DELETE")
		) {
			let personalizationId: string;
			try {
				personalizationId = decodeURIComponent(path[2]).trim();
			} catch {
				return jsonResponse({ error: "شناسه تنظیمات اشتراکی نامعتبر است." }, 400);
			}
			if (!personalizationId || personalizationId.length > 80) {
				return jsonResponse({ error: "شناسه تنظیمات اشتراکی نامعتبر است." }, 400);
			}

			const result =
				method === "GET"
					? await (stub as any).getSharedPersonalization(auth.user.id, personalizationId)
					: await (stub as any).deleteSharedPersonalization(auth.user, personalizationId);
			return jsonResponse(result.body, result.status);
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
