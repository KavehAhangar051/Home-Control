import {
	buildPushPayload,
	type PushSubscription,
	type VapidKeys,
} from "@block65/webcrypto-web-push";

export type PushTone = "info" | "success" | "warning" | "error";
export interface HomeControlNotification {
	title: string;
	body: string;
	tone?: PushTone;
	source?: string;
}
interface StoredPushSubscription {
	id: string;
	platform: "web" | "android";
	endpoint: string;
	subscription: Record<string, unknown>;
}
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const FCM_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_BASE_URL = "https://fcm.googleapis.com/v1/projects/";
const ALLOWED_PUSH_HOSTS = [
	"fcm.googleapis.com",
	"updates.push.services.mozilla.com",
	"push.services.mozilla.com",
	"web.push.apple.com",
	"push.apple.com",
	"notify.windows.com",
];
let cachedFcmAccessToken: { value: string; expiresAt: number; cacheKey: string } | null = null;

export function isAllowedWebPushEndpoint(raw: string): boolean {
	try {
		const url = new URL(raw);
		if (url.protocol !== "https:" || url.username || url.password ||
			(url.port && url.port !== "443") || url.hostname.length > 253) return false;
		const hostname = url.hostname.toLowerCase();
		return ALLOWED_PUSH_HOSTS.some((host) => hostname === host || hostname.endsWith("." + host));
	} catch {
		return false;
	}
}

export function normalizeHomeControlNotification(raw: HomeControlNotification): HomeControlNotification | null {
	const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 80) : "";
	const body = typeof raw?.body === "string" ? raw.body.trim().slice(0, 200) : "";
	if (!title || !body) return null;
	const tone: PushTone = raw.tone === "success" || raw.tone === "warning" || raw.tone === "error" ? raw.tone : "info";
	const source = typeof raw.source === "string" ? raw.source.trim().slice(0, 80) : "";
	return { title, body, tone, ...(source ? { source } : {}) };
}

function base64UrlEncode(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).split("+").join("-").split("/").join("_").replace(/=+$/, "");
}
function base64Decode(value: string): Uint8Array {
	const normalized = value.split("-").join("+").split("_").join("/");
	const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}
function jwtPart(value: Record<string, string | number>): string {
	return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

async function getFcmAccessToken(env: Env): Promise<string | null> {
	const projectId = env.FCM_PROJECT_ID?.trim();
	const clientEmail = env.FCM_CLIENT_EMAIL?.trim();
	const privateKeyPem = env.FCM_PRIVATE_KEY?.split("\\n").join("\n").trim();
	if (!projectId || !clientEmail || !privateKeyPem) return null;
	const keyFingerprint = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(projectId + "\n" + clientEmail + "\n" + privateKeyPem),
	);
	const cacheKey = base64UrlEncode(new Uint8Array(keyFingerprint));
	const now = Math.floor(Date.now() / 1000);
	if (cachedFcmAccessToken?.cacheKey === cacheKey && cachedFcmAccessToken.expiresAt > now + 60) {
		return cachedFcmAccessToken.value;
	}

	const privateKeyBase64 = privateKeyPem
		.replace("-----BEGIN PRIVATE KEY-----", "")
		.replace("-----END PRIVATE KEY-----", "")
		.replaceAll("\n", "")
		.replaceAll("\r", "")
		.replaceAll(" ", "")
		.replaceAll("\t", "");
	const signingKey = await crypto.subtle.importKey(
		"pkcs8",
		base64Decode(privateKeyBase64),
		{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
		false,
		["sign"],
	);
	const unsigned = [
		jwtPart({ alg: "RS256", typ: "JWT" }),
		jwtPart({ iss: clientEmail, scope: FCM_SCOPE, aud: FCM_TOKEN_URL, iat: now, exp: now + 3600 }),
	].join(".");
	const signature = await crypto.subtle.sign(
		"RSASSA-PKCS1-v1_5",
		signingKey,
		new TextEncoder().encode(unsigned),
	);
	const tokenResponse = await fetch(FCM_TOKEN_URL, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion: unsigned + "." + base64UrlEncode(new Uint8Array(signature)),
		}),
	});
	if (!tokenResponse.ok) {
		console.warn("[Push] FCM OAuth token request failed:", tokenResponse.status);
		return null;
	}
	const tokenData = await tokenResponse.json() as { access_token?: string; expires_in?: number };
	if (!tokenData.access_token) return null;
	cachedFcmAccessToken = {
		value: tokenData.access_token,
		expiresAt: now + Math.max(60, Math.min(3600, Number(tokenData.expires_in) || 3600)),
		cacheKey,
	};
	return tokenData.access_token;
}

async function sendWebPush(
	env: Env, stored: StoredPushSubscription, notification: HomeControlNotification,
	removeInvalid: (id: string) => Promise<void>,
): Promise<void> {
	if (!isAllowedWebPushEndpoint(stored.endpoint)) {
		await removeInvalid(stored.id);
		return;
	}
	const rawKeys = stored.subscription.keys;
	if (!rawKeys || typeof rawKeys !== "object") {
		await removeInvalid(stored.id);
		return;
	}
	const keys = rawKeys as Record<string, unknown>;
	if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string") {
		await removeInvalid(stored.id);
		return;
	}
	const subscription: PushSubscription = {
		endpoint: stored.endpoint,
		expirationTime: typeof stored.subscription.expirationTime === "number"
			? stored.subscription.expirationTime : null,
		keys: { p256dh: keys.p256dh, auth: keys.auth },
	};
	const vapid: VapidKeys = {
		subject: env.VAPID_SUBJECT!,
		publicKey: env.VAPID_PUBLIC_KEY!,
		privateKey: env.VAPID_PRIVATE_KEY!,
	};
	const payload = await buildPushPayload({
		data: {
			title: notification.title,
			body: notification.body,
			...(notification.tone ? { tone: notification.tone } : {}),
			...(notification.source ? { source: notification.source } : {}),
		},
		options: { ttl: 3600, urgency: "high" },
	}, subscription, vapid);
	const response = await fetch(stored.endpoint, { ...payload, redirect: "error" });
	if (response.status === 404 || response.status === 410) await removeInvalid(stored.id);
	else if (!response.ok) console.warn("[Push] Web Push delivery failed:", response.status);
}

async function sendFcm(
	env: Env, stored: StoredPushSubscription, notification: HomeControlNotification,
	removeInvalid: (id: string) => Promise<void>,
): Promise<void> {
	const token = typeof stored.subscription.token === "string" ? stored.subscription.token : "";
	if (!token || token.length > 4096) {
		await removeInvalid(stored.id);
		return;
	}
	const accessToken = await getFcmAccessToken(env);
	if (!accessToken || !env.FCM_PROJECT_ID) return;
	const response = await fetch(
		FCM_BASE_URL + encodeURIComponent(env.FCM_PROJECT_ID) + "/messages:send",
		{
			method: "POST",
			headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
			body: JSON.stringify({
				message: {
					token,
					notification: { title: notification.title, body: notification.body },
					data: { tone: notification.tone ?? "info", source: notification.source ?? "" },
					android: { priority: "HIGH", notification: { channel_id: "home-control-alerts" } },
				},
			}),
		},
	);
	if (!response.ok) {
		const detail = await response.text();
		if (response.status === 404 || detail.includes("UNREGISTERED")) await removeInvalid(stored.id);
		else console.warn("[Push] FCM delivery failed:", response.status, detail.slice(0, 250));
	}
}

export async function sendNotificationToSubscribers(env: Env, raw: HomeControlNotification): Promise<void> {
	const notification = normalizeHomeControlNotification(raw);
	if (!notification || !env?.AUTH_DURABLE_OBJECT) return;
	const webEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
	const androidEnabled = Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY);
	if (!webEnabled && !androidEnabled) return;

	try {
		const authStub = env.AUTH_DURABLE_OBJECT.getByName("auth_registry");
		const subscriptions = await (authStub as any).listPushSubscriptions() as StoredPushSubscription[];
		if (!Array.isArray(subscriptions) || subscriptions.length === 0) return;
		const removeInvalid = (id: string) => (authStub as any).removePushSubscriptionById(id);
		await Promise.allSettled(subscriptions.map(async (stored) => {
			if (stored.platform === "web" && webEnabled) await sendWebPush(env, stored, notification, removeInvalid);
			else if (stored.platform === "android" && androidEnabled) await sendFcm(env, stored, notification, removeInvalid);
		}));
	} catch (error) {
		console.warn("[Push] Could not deliver to registered subscribers:", error);
	}
}
