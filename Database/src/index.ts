/**
 * @file index.ts
 * Entry point اصلی Worker — فقط routing
 * تمام منطق در ماژول‌های مجزا در src/ قرار دارد.
 */

import { MyDurableObject } from "./durable-object/MyDurableObject";
import { AuthDurableObject } from "./durable-object/AuthDurableObject";
import { withCors, corsPreflightResponse } from "./utils/cors";
import { handleConfig } from "./routes/config.route";
import { handleDashboard } from "./routes/dashboard.route";
import { handlePins } from "./routes/pins.route";
import {
	handleAuthRoutes,
	hasValidEspDeviceToken,
	recordAuditEvent,
	requireAuthenticatedUser,
} from "./routes/auth.route";
import { jsonResponse } from "./utils/response";
import { BINARY_PROTOCOL_OPCODES } from "./utils/binaryProtocol.generated";

export { MyDurableObject, AuthDurableObject };

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname.split("/").filter(Boolean);
		const method = request.method.toUpperCase();

		// CORS preflight
		if (method === "OPTIONS") return corsPreflightResponse();

		// WebSocket upgrade → به DO ارسال می‌شود
		if (path[0] === "ws") {
			if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
				return withCors(new Response("Expected Upgrade: websocket", { status: 426 }));
			}
			if (env.ESP_DEVICE_KEY && env.ESP_DEVICE_KEY.trim().length > 0) {
				if (!hasValidEspDeviceToken(request, env, url)) {
					return withCors(jsonResponse({ error: "توکن دستگاه ESP نامعتبر است." }, 401));
				}
			}
			const stub = env.MY_DURABLE_OBJECT.get(
				env.MY_DURABLE_OBJECT.idFromName("automations_controller")
			);
			return stub.fetch(request);
		}

		// تست broadcast به ESP (فقط owner)
		if (path[0] === "test-ws") {
			const auth = await requireAuthenticatedUser(request, env);
			if ("errorResponse" in auth) return withCors(auth.errorResponse);
			if (auth.user.role !== "owner") {
				await recordAuditEvent(env, {
					actor: auth.user,
					action: "access.denied",
					target: "/test-ws",
					allowed: false,
					detail: "تلاش غیرمجاز برای اجرای تست broadcast روی WebSocket",
				});
				return withCors(jsonResponse({ error: "فقط رئیس سامانه مجاز به اجرای test-ws است." }, 403));
			}

			try {
				const stub = env.MY_DURABLE_OBJECT.get(
					env.MY_DURABLE_OBJECT.idFromName("automations_controller")
				);
				await (stub as any).testBroadcast(new Uint8Array([BINARY_PROTOCOL_OPCODES.AUTOMATION_TOGGLE, 2, 1]));
				return withCors(new Response("WS Broadcast Success", { status: 200 }));
			} catch (e: any) {
				return withCors(new Response(`WS Error: ${e.message}`, { status: 200 }));
			}
		}

		// Auth, user management, profile, preferences, and audit routes
		const authResponse = await handleAuthRoutes(request, env, path, method, url);
		if (authResponse) {
			return withCors(authResponse);
		}

		// Route dispatch
		let response: Response;
		if (path[0] === "config") {
			response = await handleConfig(request, env, path, method);
		} else if (path[0] === "dashboard") {
			response = await handleDashboard(request, env, method);
		} else if (path[0] === "pins") {
			response = await handlePins(request, env, path, method);
		} else {
			response = new Response("Not Found", { status: 404 });
		}

		return withCors(response);
	},
} satisfies ExportedHandler<Env>;