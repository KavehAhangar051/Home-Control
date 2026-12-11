/**
 * @file routes/pins.route.ts
 * مدیریت مسیر /pins/:id — وضعیت پین‌های فیزیکی و مجازی (Durable Object)
 * پشتیبانی از پین‌های دیجیتال، خروجی آنالوگ PWM (analogValue / lastNonZeroValue) و بازه 0..127
 */

import { jsonResponse } from "../utils/response";
import { recordAuditEvent, requireAuthenticatedUser } from "./auth.route";
import {
	canControlPinForUser,
	canViewPinForUser,
	extractConfigSegmentsAndDevices,
} from "../utils/rbac";
import { parsePinBatchRequestBody, parsePinStateUpdateBody } from "../schemas/runtimeSchemas";

async function loadSegmentsAndComposites(env: Env) {
	try {
		const rawConfig = await env.DASH_KV.get("main_config");
		if (!rawConfig) return { segments: [], compositeDevices: [] };
		const parsed = JSON.parse(rawConfig) as Record<string, unknown>;
		return extractConfigSegmentsAndDevices(parsed);
	} catch {
		return { segments: [], compositeDevices: [] };
	}
}

/**
 * Handler برای GET/POST /pins/:id
 */
export async function handlePins(
	request: Request,
	env: Env,
	path: string[],
	method: string
): Promise<Response> {
	const auth = await requireAuthenticatedUser(request, env);
	if ("errorResponse" in auth) return auth.errorResponse;
	const { user } = auth;

	const pinId = path[1];

	if (!pinId) {
		return jsonResponse({ ack: false, error: "Pin ID required" }, 400);
	}

	if (pinId === "batch" && method === "POST") {
		try {
			let rawBody: unknown;
			try {
				rawBody = await request.json();
			} catch {
				return jsonResponse({ ack: false, error: "Invalid JSON body" }, 400);
			}

			const parsedBatch = parsePinBatchRequestBody(rawBody);
			if (!parsedBatch.ok) {
				return jsonResponse({ ack: false, error: parsedBatch.error }, 400);
			}

			const body = parsedBatch.data;
			const { segments, compositeDevices } = await loadSegmentsAndComposites(env);
			const deniedPins: string[] = [];

			if (user.role !== "owner") {
				if (!user.permissions.canControlOutputs) {
					deniedPins.push(...body.actions.map((a) => String(a.pin)));
				} else {
					for (const action of body.actions) {
						const pinKey = String(action.pin);
						if (!canControlPinForUser(user, pinKey, segments, compositeDevices)) {
							deniedPins.push(pinKey);
						}
					}
				}
			}

			if (deniedPins.length > 0) {
				await recordAuditEvent(env, {
					actor: user,
					action: "access.denied",
					target: "pins:batch",
					allowed: false,
					detail: `درخواست گروهی روی پین‌های غیرمجاز (${deniedPins.join(", ")}) رد شد`,
				});
				return jsonResponse(
					{ ack: false, error: "شما مجوز کنترل این تجهیز را ندارید." },
					403
				);
			}

			await Promise.all(
				body.actions.map(async (action) => {
					const stub = env.MY_DURABLE_OBJECT.get(
						env.MY_DURABLE_OBJECT.idFromName("pin_" + action.pin)
					);
					const update = parsePinStateUpdateBody({
						state: action.state,
						analogValue: action.analogValue,
					}) ?? { value: action.state };
					return (stub as any).setState(update);
				})
			);

			const isMacro = body.source === "macro" || body.actions.length > 1;
			await recordAuditEvent(env, {
				actor: user,
				action: isMacro ? "device.macro_executed" : "device.pin_updated",
				target: `pins:batch(${body.actions.map((a) => a.pin).join(",")})`,
				allowed: true,
				detail: `به‌روزرسانی گروهی ${body.actions.length} خروجی`,
			});

			return jsonResponse({
				ack: true,
				message: `وضعیت ${body.actions.length} پین با موفقیت به‌روزرسانی شد.`,
			});
		} catch {
			return jsonResponse({ ack: false, error: "خطا در بروزرسانی گروهی پین‌ها." }, 500);
		}
	}

	const stub = env.MY_DURABLE_OBJECT.get(env.MY_DURABLE_OBJECT.idFromName("pin_" + pinId));

	if (method === "GET") {
		if (user.role !== "owner" && user.permissions.deviceAccess.mode !== "all") {
			const { segments, compositeDevices } = await loadSegmentsAndComposites(env);
			if (!canViewPinForUser(user, pinId, segments, compositeDevices)) {
				await recordAuditEvent(env, {
					actor: user,
					action: "access.denied",
					target: `pin:${pinId}`,
					allowed: false,
					detail: "تلاش غیرمجاز برای خواندن وضعیت پین",
				});
				return jsonResponse(
					{ ack: false, error: "شما مجوز مشاهده این تجهیز را ندارید." },
					403
				);
			}
		}

		const result = await (stub as any).getState();
		return jsonResponse(result);
	}

	if (method === "POST") {
		try {
			const { segments, compositeDevices } = await loadSegmentsAndComposites(env);
			if (!canControlPinForUser(user, pinId, segments, compositeDevices)) {
				await recordAuditEvent(env, {
					actor: user,
					action: "access.denied",
					target: `pin:${pinId}`,
					allowed: false,
					detail: `تلاش غیرمجاز برای کنترل پین ${pinId}`,
				});
				return jsonResponse(
					{ ack: false, error: "شما مجوز کنترل این تجهیز را ندارید." },
					403
				);
			}

			let rawBody: unknown;
			try {
				rawBody = await request.json();
			} catch {
				return jsonResponse({ ack: false, error: "Invalid JSON body" }, 400);
			}

			const update = parsePinStateUpdateBody(rawBody);
			if (!update) {
				return jsonResponse(
					{ ack: false, error: "Invalid body, 'value' (boolean) or 'analogValue' (number) is required" },
					400
				);
			}

			const result = await (stub as any).setState(update);

			await recordAuditEvent(env, {
				actor: user,
				action: "device.pin_updated",
				target: `pin:${pinId}`,
				allowed: true,
				detail: `تغییر وضعیت پین ${pinId}: ${JSON.stringify(update)}`,
			});

			return jsonResponse({
				ack: true,
				message: `وضعیت پین ${pinId} با موفقیت ذخیره شد.`,
				data: result,
			});
		} catch {
			return jsonResponse({ ack: false, error: `خطا در ذخیره وضعیت پین ${pinId}.` }, 500);
		}
	}

	return new Response("Method Not Allowed", { status: 405 });
}
