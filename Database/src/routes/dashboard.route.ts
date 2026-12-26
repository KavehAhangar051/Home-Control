/**
 * @file routes/dashboard.route.ts
 * مدیریت مسیر /dashboard — وضعیت کلی داشبورد (Durable Object)
 */

import { jsonResponse } from "../utils/response";
import { requireAuthenticatedUser } from "./auth.route";
import { parseDashboardStateUpdateBody } from "../schemas/runtimeSchemas";

/**
 * Handler برای GET/POST /dashboard
 */
export async function handleDashboard(
	request: Request,
	env: Env,
	method: string
): Promise<Response> {
	const auth = await requireAuthenticatedUser(request, env);
	if ("errorResponse" in auth) return auth.errorResponse;

	const stub = env.MY_DURABLE_OBJECT.getByName("dashboard_state");

	if (method === "GET") {
		const result = await (stub as any).getState();
		return jsonResponse(result);
	}

	if (method === "POST") {
		let rawBody: unknown;
		try {
			rawBody = await request.json();
		} catch {
			return jsonResponse({ ack: false, error: "ساختار JSON نامعتبر است." }, 400);
		}

		const body = parseDashboardStateUpdateBody(rawBody);
		if (!body) {
			return jsonResponse({ ack: false, error: "بدنه درخواست داشبورد باید یک آبجکت معتبر باشد." }, 400);
		}

		try {
			const result = await (stub as any).setState(body);
			return jsonResponse({
				ack: true,
				message: "وضعیت داشبورد با موفقیت به‌روزرسانی شد.",
				data: result,
			});
		} catch {
			return jsonResponse({ ack: false, error: "خطا در به‌روزرسانی وضعیت داشبورد." }, 500);
		}
	}

	return new Response("Method Not Allowed", { status: 405 });
}
