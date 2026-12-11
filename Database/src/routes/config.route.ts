/**
 * @file routes/config.route.ts
 * مدیریت مسیر /config — تنظیمات اصلی پروژه (Cloudflare KV + DO Alarms)
 *
 * بهینه‌سازی‌های اعمال‌شده:
 * - در POST: KV.put و DO.updateAutomations به‌صورت موازی اجرا می‌شوند
 * - در GET: وضعیت هر پین فیزیکی فقط یک‌بار خوانده و پاسخ فقط هنگام تغییر واقعی بازسازی می‌شود
 * - JSON یک‌بار parse می‌شود و نتیجه در هر دو مسیر استفاده می‌شود
 */

import { jsonResponse } from "../utils/response";
import { buildEspConfigText, isAnalogOutputType, parseManagedPin } from "../utils/esp-config";
import type { DashboardPreferences } from "../types";
import {
	authenticateRequest,
	hasValidEspDeviceToken,
	recordAuditEvent,
	requireAuthenticatedUser,
} from "./auth.route";
import { sanitizeConfigForUser } from "../utils/rbac";
import { parseWorkerConfigBody } from "../schemas/runtimeSchemas";

export { buildEspConfigText };

const CONFIG_KEY = "main_config";
const HEX_COLOR_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function clampThemePercent(raw: unknown, fallback = 70): number {
	const num = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
	if (typeof num !== "number" || !Number.isFinite(num)) return fallback;
	return Math.min(100, Math.max(0, Math.round(num)));
}

function normalizeHexAccent(raw: unknown, fallback: string): string {
	if (typeof raw !== "string") return fallback;
	const trimmed = raw.trim();
	return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function normalizePreferencesObject(raw: Record<string, any> | undefined): DashboardPreferences {
	const prefs = raw && typeof raw === "object" ? raw : {};
	return {
		...prefs,
		theme_mode: prefs.theme_mode === "light" ? "light" : "dark",
		accent_color_3: normalizeHexAccent(prefs.accent_color_3, "#E5E7EB"),
		accent_color_4: normalizeHexAccent(prefs.accent_color_4, "#3B82F6"),
		dark_blackness: clampThemePercent(prefs.dark_blackness ?? prefs.darkBlackness, 70),
		light_whiteness: clampThemePercent(prefs.light_whiteness ?? prefs.lightWhiteness, 70),
	};
}

function normalizeStoredConfigPreferences(configData: Record<string, any>): boolean {
	if (!configData || typeof configData !== "object") return false;
	let changed = false;

	const normalizeIfChanged = (target: Record<string, any>) => {
		const normalized = normalizePreferencesObject(target);
		if (
			target.theme_mode === normalized.theme_mode &&
			target.accent_color_3 === normalized.accent_color_3 &&
			target.accent_color_4 === normalized.accent_color_4 &&
			target.dark_blackness === normalized.dark_blackness &&
			target.light_whiteness === normalized.light_whiteness
		) {
			return;
		}

		Object.assign(target, normalized);
		changed = true;
	};

	if (configData.preferences && typeof configData.preferences === "object") {
		normalizeIfChanged(configData.preferences);
	}

	if (
		configData.payload &&
		typeof configData.payload === "object" &&
		configData.payload.preferences &&
		typeof configData.payload.preferences === "object"
	) {
		normalizeIfChanged(configData.payload.preferences);
	}

	return changed;
}

/**
 * Dashboard config lives in KV, while live output states are owned by each pin Durable Object.
 * Merge the strongly consistent digital/PWM state into the config response so a reload cannot
 * restore an older output state snapshot from KV.
 */
async function hydrateOutputStates(
	env: Env,
	configData: Record<string, any>
): Promise<boolean> {
	const storedConfig =
		configData.payload && typeof configData.payload === "object"
			? configData.payload as Record<string, any>
			: configData;
	const segments = Array.isArray(storedConfig.segments_definition)
		? storedConfig.segments_definition
		: storedConfig.segments;

	if (!Array.isArray(segments)) return false;

	const segmentsByPin = new Map<
		number,
		Array<{ segment: Record<string, any>; isAnalogOutput: boolean }>
	>();

	for (const segment of segments) {
		if (
			!segment ||
			typeof segment !== "object" ||
			(segment.type !== "gpio_toggle" && !isAnalogOutputType(String(segment.type ?? "")))
		) {
			continue;
		}

		const pin = parseManagedPin(segment.pin);
		if (pin === null) continue;

		let pinSegments = segmentsByPin.get(pin);
		if (!pinSegments) {
			pinSegments = [];
			segmentsByPin.set(pin, pinSegments);
		}
		pinSegments.push({
			segment,
			isAnalogOutput: isAnalogOutputType(String(segment.type ?? "")),
		});
	}

	if (segmentsByPin.size === 0) return false;

	const resolvedStates = await Promise.all(
		Array.from(segmentsByPin, async ([pin, pinSegments]) => {
			try {
				const stub = env.MY_DURABLE_OBJECT.get(
					env.MY_DURABLE_OBJECT.idFromName("pin_" + pin)
				);
				const state = (await (stub as any).getState()) as {
					value?: unknown;
					analogValue?: unknown;
					lastNonZeroValue?: unknown;
				};
				return { pinSegments, state };
			} catch (error) {
				console.warn(`Failed to hydrate output state for pin ${pin}:`, error);
				return null;
			}
		})
	);

	let changed = false;

	for (const resolved of resolvedStates) {
		if (!resolved) continue;
		const { pinSegments, state } = resolved;

		for (const { segment, isAnalogOutput } of pinSegments) {
			if (typeof state.value === "boolean" && segment.state !== state.value) {
				segment.state = state.value;
				changed = true;
			}

			if (isAnalogOutput) {
				if (
					typeof state.analogValue === "number" &&
					Number.isFinite(state.analogValue) &&
					segment.analogValue !== state.analogValue
				) {
					segment.analogValue = state.analogValue;
					changed = true;
				}
				if (
					typeof state.lastNonZeroValue === "number" &&
					Number.isFinite(state.lastNonZeroValue) &&
					segment.lastNonZeroValue !== state.lastNonZeroValue
				) {
					segment.lastNonZeroValue = state.lastNonZeroValue;
					changed = true;
				}
			}
		}
	}

	return changed;
}

/**
 * Hydrate automations from the strongly consistent `automations_controller` Durable Object
 * so GET /config immediately reflects decremented or deleted finite-repeat automations
 * without waiting for eventual KV propagation.
 */
async function hydrateAutomationsFromDo(
	env: Env,
	configData: Record<string, any>
): Promise<boolean> {
	try {
		const stub = env.MY_DURABLE_OBJECT.get(
			env.MY_DURABLE_OBJECT.idFromName("automations_controller")
		);
		const doAutomations = await (stub as any).getAutomations();
		if (!Array.isArray(doAutomations)) return false;

		if (configData.payload && typeof configData.payload === "object") {
			configData.payload.automations = doAutomations;
		} else {
			configData.automations = doAutomations;
		}
		return true;
	} catch (error) {
		console.warn("Failed to hydrate automations from DO:", error);
		return false;
	}
}

/**
 * Handler اصلی برای /config
 */
export async function handleConfig(
	request: Request,
	env: Env,
	path: string[],
	method: string
): Promise<Response> {
	if (method === "GET" && path[1] === "esp") {
		const espAuthorized = hasValidEspDeviceToken(request, env);
		if (!espAuthorized) {
			const { user } = await authenticateRequest(request, env);
			if (!user) {
				return jsonResponse({ error: "دسترسی به پیکربندی ESP نیازمند احراز هویت است." }, 401);
			}
			if (user.role !== "owner" && !user.permissions.canEditHardwareConfig) {
				await recordAuditEvent(env, {
					actor: user,
					action: "access.denied",
					target: "/config/esp",
					allowed: false,
					detail: "تلاش غیرمجاز برای دریافت پیکربندی سخت‌افزاری ESP",
				});
				return jsonResponse({ error: "شما مجوز دریافت پیکربندی سخت‌افزار را ندارید." }, 403);
			}
		}

		const value = await env.DASH_KV.get(CONFIG_KEY);
		try {
			const text = await buildEspConfigText(env, value);
			return new Response(text, {
				headers: { "Content-Type": "text/plain", "Cache-Control": "no-store, private" },
			});
		} catch {
			return new Response("ESP_CFG_V2\n", {
				headers: { "Content-Type": "text/plain", "Cache-Control": "no-store, private" },
			});
		}
	}

	if (method === "GET") {
		const auth = await requireAuthenticatedUser(request, env);
		if ("errorResponse" in auth) return auth.errorResponse;
		const { user } = auth;

		const value = await env.DASH_KV.get(CONFIG_KEY);

		// Dashboard configuration is mutable user data and must never be HTTP cached.
		if (!value) {
			return new Response("{}", {
				headers: {
					"Content-Type": "application/json",
					"Cache-Control": "no-store, private",
				},
			});
		}

		try {
			const parsed = JSON.parse(value) as Record<string, any>;
			const preferencesNormalized = normalizeStoredConfigPreferences(parsed);
			const [outputStatesHydrated, automationsHydrated] = await Promise.all([
				hydrateOutputStates(env, parsed),
				hydrateAutomationsFromDo(env, parsed),
			]);

			if (user.role !== "owner") {
				const sanitized = sanitizeConfigForUser(parsed, user);
				return new Response(JSON.stringify(sanitized), {
					headers: {
						"Content-Type": "application/json",
						"Cache-Control": "no-store, private",
					},
				});
			}

			if (preferencesNormalized || outputStatesHydrated || automationsHydrated) {
				return new Response(JSON.stringify(parsed), {
					headers: {
						"Content-Type": "application/json",
						"Cache-Control": "no-store, private",
					},
				});
			}
		} catch {
			// اگر مقدار ذخیره شده JSON معتبر نباشد همان متن برگردانده می‌شود
		}

		return new Response(value, {
			headers: {
				"Content-Type": "application/json",
				"Cache-Control": "no-store, private",
			},
		});
	}

	if (method === "POST" && !path[1]) {
		const auth = await requireAuthenticatedUser(request, env);
		if ("errorResponse" in auth) return auth.errorResponse;
		const { user } = auth;

		if (user.role !== "owner" && !user.permissions.canEditHardwareConfig) {
			await recordAuditEvent(env, {
				actor: user,
				action: "access.denied",
				target: "/config",
				allowed: false,
				detail: "تلاش غیرمجاز برای ذخیره پیکربندی سخت‌افزار",
			});
			return jsonResponse({ ack: false, error: "شما مجوز ویرایش پیکربندی سخت‌افزار را ندارید." }, 403);
		}

		let bodyText: string;
		let rawParsedConfig: unknown;

		try {
			bodyText = await request.text();
			rawParsedConfig = JSON.parse(bodyText);
		} catch {
			return jsonResponse({ ack: false, error: "خطا در پردازش درخواست." }, 400);
		}

		const validatedConfig = parseWorkerConfigBody(rawParsedConfig);
		if (!validatedConfig.ok) {
			return jsonResponse({ ack: false, error: "ساختار پیکربندی ارسالی معتبر نیست." }, 400);
		}

		const configData = validatedConfig.data;

		try {
			if (normalizeStoredConfigPreferences(configData)) {
				bodyText = JSON.stringify(configData);
			}
			const automations = configData.automations ?? configData.payload?.automations ?? [];
			const macros = configData.macros ?? configData.payload?.macros ?? [];
			const stub = env.MY_DURABLE_OBJECT.get(
				env.MY_DURABLE_OBJECT.idFromName("automations_controller")
			);

			// KV write و DO update به‌صورت موازی
			const espConfigText = await buildEspConfigText(env, bodyText);
			await Promise.all([
				env.DASH_KV.put(CONFIG_KEY, bodyText),
				(stub as any).updateAutomations(automations, macros).catch((err: unknown) => {
					console.error("Failed to update DO alarms", err);
				}),
				(stub as any).broadcastConfig(espConfigText).catch((err: unknown) => {
					console.error("Failed to broadcast updated ESP config", err);
				}),
			]);

			return jsonResponse({ ack: true, message: "تنظیمات با موفقیت در سرور ذخیره شد." });
		} catch {
			return jsonResponse({ ack: false, error: "خطا در ذخیره تنظیمات در KV." }, 500);
		}
	}

	return new Response("Method Not Allowed", { status: 405 });
}
