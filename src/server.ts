/**
 * Node.js HTTP + WebSocket server entrypoint wrapping the Cloudflare Worker handler.
 * Listens on 0.0.0.0:3000 (or process.env.PORT).
 */

import "./register-cloudflare-shim";
import http from "node:http";
import { WebSocketServer } from "ws";
import worker, { AuthDurableObject, MyDurableObject } from "./index";
import {
	createInMemoryDurableObjectNamespace,
	createInMemoryKvNamespace,
} from "./cloudflare-shim";
import { withCors } from "./utils/cors";
import { constantTimeEqualStrings } from "./utils/auth-crypto";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const env = {} as Env;
env.DASH_KV = createInMemoryKvNamespace();
env.MY_DURABLE_OBJECT = createInMemoryDurableObjectNamespace(
	MyDurableObject,
	() => env
);
env.AUTH_DURABLE_OBJECT = createInMemoryDurableObjectNamespace(
	AuthDurableObject,
	() => env
);
env.ADMIN_SETUP_KEY = process.env.ADMIN_SETUP_KEY || undefined;
env.ESP_DEVICE_KEY = process.env.ESP_DEVICE_KEY || undefined;

function readRequestBody(req: http.IncomingMessage): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		req.on("data", (chunk: Buffer) => chunks.push(chunk));
		req.on("end", () => resolve(Buffer.concat(chunks)));
		req.on("error", reject);
	});
}

const server = http.createServer(async (req, res) => {
	try {
		const method = (req.method ?? "GET").toUpperCase();
		const hostHeader = req.headers.host || `${HOST}:${PORT}`;
		const url = new URL(req.url || "/", `http://${hostHeader}`);

		if (url.pathname === "/" && method === "GET") {
			const info = withCors(
				new Response(
					JSON.stringify({
						ok: true,
						service: "home-control-db",
						endpoints: [
							"/config",
							"/config/esp",
							"/dashboard",
							"/pins/:id",
							"/pins/batch",
							"/ws",
							"/test-ws",
						],
					}),
					{
						status: 200,
						headers: {
							"Content-Type": "application/json",
							"Cache-Control": "no-store, private",
						},
					}
				)
			);
			res.writeHead(info.status, Object.fromEntries(info.headers.entries()));
			res.end(await info.text());
			return;
		}

		const headers = new Headers();
		for (const [key, value] of Object.entries(req.headers)) {
			if (value === undefined) continue;
			if (Array.isArray(value)) {
				for (const item of value) headers.append(key, item);
			} else {
				headers.set(key, value);
			}
		}

		const bodyBuffer =
			method === "GET" || method === "HEAD" ? undefined : await readRequestBody(req);

		const webRequest = new Request(url.toString(), {
			method,
			headers,
			body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
		});

		const webResponse = await worker.fetch(webRequest, env);
		const responseHeaders = Object.fromEntries(webResponse.headers.entries());
		res.writeHead(webResponse.status, webResponse.statusText, responseHeaders);

		const responseBuffer = Buffer.from(await webResponse.arrayBuffer());
		res.end(responseBuffer);
	} catch (error) {
		console.error("[Server] Unhandled request error:", error);
		if (!res.headersSent) {
			res.writeHead(500, { "Content-Type": "application/json" });
		}
		res.end(JSON.stringify({ ok: false, error: "Internal Server Error" }));
	}
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
	try {
		const hostHeader = req.headers.host || `${HOST}:${PORT}`;
		const url = new URL(req.url || "/", `http://${hostHeader}`);
		const path = url.pathname.split("/").filter(Boolean);

		if (path[0] === "ws") {
			const expectedEspKey = env.ESP_DEVICE_KEY?.trim();
			if (expectedEspKey) {
				const headerToken =
					typeof req.headers["x-device-token"] === "string"
						? req.headers["x-device-token"].trim()
						: "";
				const authHeader =
					typeof req.headers.authorization === "string"
						? req.headers.authorization.trim()
						: "";
				const deviceAuthMatch = /^Device\s+(.+)$/i.exec(authHeader)?.[1]?.trim() ?? "";
				const queryToken = url.searchParams.get("device_token")?.trim() ?? "";
				const provided = headerToken || deviceAuthMatch || queryToken;
				if (!provided || !constantTimeEqualStrings(provided, expectedEspKey)) {
					socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
					socket.destroy();
					return;
				}
			}

			wss.handleUpgrade(req, socket, head, (ws) => {
				const stub = env.MY_DURABLE_OBJECT.get(
					env.MY_DURABLE_OBJECT.idFromName("automations_controller")
				);
				(stub as unknown as { __acceptNodeWebSocket(socket: typeof ws): void }).__acceptNodeWebSocket(ws);
			});
			return;
		}

		socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
		socket.destroy();
	} catch (error) {
		console.error("[Server] WebSocket upgrade error:", error);
		socket.destroy();
	}
});

server.listen(PORT, HOST, () => {
	console.log(`home-control-db listening on http://${HOST}:${PORT}`);
});
