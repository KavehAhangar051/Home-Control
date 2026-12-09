/**
 * In-memory Cloudflare Workers runtime shim (KVNamespace, DurableObject, Storage, Alarms, WebSockets)
 * allowing the Worker codebase to run natively in Node.js 22 on port 3000.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { RawData, WebSocket as WsWebSocket } from "ws";

const MAX_TIMEOUT_MS = 2_147_483_647;

export abstract class DurableObject<EnvType = Env> implements Rpc.DurableObjectBranded {
	declare [Rpc.__DURABLE_OBJECT_BRAND]: never;
	protected ctx: DurableObjectState;
	protected env: EnvType;

	constructor(ctx: DurableObjectState, env: EnvType) {
		this.ctx = ctx;
		this.env = env;
	}
}

export function createInMemoryKvNamespace(): KVNamespace {
	const store = new Map<string, string>();

	const kv = {
		async get(key: string, typeOrOptions?: unknown): Promise<unknown> {
			const val = store.get(key);
			if (val === undefined) return null;
			const type =
				typeof typeOrOptions === "string"
					? typeOrOptions
					: typeof typeOrOptions === "object" && typeOrOptions !== null
						? (typeOrOptions as { type?: string }).type
						: "text";
			if (type === "json") {
				return JSON.parse(val);
			}
			if (type === "arrayBuffer") {
				return new TextEncoder().encode(val).buffer;
			}
			return val;
		},
		async put(key: string, value: string | ArrayBuffer | ArrayBufferView): Promise<void> {
			if (typeof value === "string") {
				store.set(key, value);
			} else if (value instanceof ArrayBuffer) {
				store.set(key, new TextDecoder().decode(value));
			} else {
				store.set(key, new TextDecoder().decode(value));
			}
		},
		async delete(key: string): Promise<void> {
			store.delete(key);
		},
		async list(options?: { prefix?: string; limit?: number }): Promise<{
			keys: Array<{ name: string }>;
			list_complete: boolean;
			cacheStatus: string | null;
		}> {
			const prefix = options?.prefix ?? "";
			const limit = options?.limit ?? 1000;
			const keys: Array<{ name: string }> = [];
			for (const k of Array.from(store.keys()).sort()) {
				if (prefix && !k.startsWith(prefix)) continue;
				keys.push({ name: k });
				if (keys.length >= limit) break;
			}
			return { keys, list_complete: true, cacheStatus: null };
		},
	};

	return kv as unknown as KVNamespace;
}

class InMemorySqlCursor<T extends Record<string, SqlStorageValue>> {
	private readonly rows: T[];
	private index = 0;
	readonly columnNames: string[];
	readonly rowsRead: number;
	readonly rowsWritten: number;

	constructor(rows: T[], columnNames: string[], rowsWritten = 0) {
		this.rows = rows;
		this.columnNames = columnNames;
		this.rowsRead = rows.length;
		this.rowsWritten = rowsWritten;
	}

	next(): { done?: false; value: T } | { done: true; value?: never } {
		if (this.index < this.rows.length) {
			return { done: false, value: this.rows[this.index++] };
		}
		return { done: true };
	}

	toArray(): T[] {
		return this.rows.slice();
	}

	one(): T {
		if (this.rows.length !== 1) {
			throw new Error(`Expected exactly 1 row, got ${this.rows.length}`);
		}
		return this.rows[0];
	}

	*raw<U extends SqlStorageValue[]>(): IterableIterator<U> {
		for (const row of this.rows) {
			yield this.columnNames.map((col) => row[col]) as U;
		}
	}

	*[Symbol.iterator](): IterableIterator<T> {
		for (const row of this.rows) {
			yield row;
		}
	}
}

class NodeSqliteStorage {
	private readonly db: DatabaseSync;

	constructor() {
		this.db = new DatabaseSync(":memory:");
	}

	get databaseSize(): number {
		return 0;
	}

	exec<T extends Record<string, SqlStorageValue>>(
		query: string,
		...bindings: unknown[]
	): SqlStorageCursor<T> {
		if (bindings.length === 0) {
			const trimmed = query.trim();
			const withoutTrailing = trimmed.replace(/;+$/, "");
			if (withoutTrailing.includes(";")) {
				this.db.exec(query);
				return new InMemorySqlCursor<T>([], []) as unknown as SqlStorageCursor<T>;
			}
		}

		const stmt = this.db.prepare(query);
		const normalizedBindings = bindings.map((v) => (v === undefined ? null : v)) as Array<
			string | number | bigint | Uint8Array | null
		>;
		const rawRows = stmt.all(...normalizedBindings) as Array<Record<string, SqlStorageValue>>;
		const rows = rawRows.map((r) => ({ ...r }) as T);
		const colNames = rows.length > 0 ? Object.keys(rows[0]) : [];
		return new InMemorySqlCursor<T>(rows, colNames, 0) as unknown as SqlStorageCursor<T>;
	}
}

class InMemoryDurableObjectStorage {
	private store = new Map<string, unknown>();
	private alarmTime: number | null = null;
	private alarmTimer: ReturnType<typeof setTimeout> | null = null;
	private txQueue: Promise<unknown> = Promise.resolve();
	private onAlarm: (() => Promise<void>) | null = null;
	readonly sql: SqlStorage;

	constructor() {
		this.sql = new NodeSqliteStorage() as unknown as SqlStorage;
	}

	setAlarmHandler(handler: () => Promise<void>): void {
		this.onAlarm = handler;
	}

	async get<T = unknown>(keyOrKeys: string | string[]): Promise<T | Map<string, T> | undefined> {
		if (Array.isArray(keyOrKeys)) {
			const result = new Map<string, T>();
			for (const k of keyOrKeys) {
				if (this.store.has(k)) {
					result.set(k, structuredClone(this.store.get(k)) as T);
				}
			}
			return result;
		}
		if (!this.store.has(keyOrKeys)) return undefined;
		return structuredClone(this.store.get(keyOrKeys)) as T;
	}

	async put<T>(keyOrEntries: string | Record<string, T>, value?: T): Promise<void> {
		if (typeof keyOrEntries === "string") {
			this.store.set(keyOrEntries, structuredClone(value));
			return;
		}
		for (const [k, v] of Object.entries(keyOrEntries)) {
			this.store.set(k, structuredClone(v));
		}
	}

	async delete(keyOrKeys: string | string[]): Promise<boolean | number> {
		if (Array.isArray(keyOrKeys)) {
			let deleted = 0;
			for (const k of keyOrKeys) {
				if (this.store.delete(k)) deleted++;
			}
			return deleted;
		}
		return this.store.delete(keyOrKeys);
	}

	async deleteAll(): Promise<void> {
		this.store.clear();
		await this.deleteAlarm();
	}

	async list<T = unknown>(options?: DurableObjectListOptions): Promise<Map<string, T>> {
		let keys = Array.from(this.store.keys()).sort();
		if (options?.prefix) {
			keys = keys.filter((k) => k.startsWith(options.prefix!));
		}
		if (options?.start) {
			keys = keys.filter((k) => k >= options.start!);
		}
		if (options?.startAfter) {
			keys = keys.filter((k) => k > options.startAfter!);
		}
		if (options?.end) {
			keys = keys.filter((k) => k < options.end!);
		}
		if (options?.reverse) {
			keys.reverse();
		}
		if (typeof options?.limit === "number") {
			keys = keys.slice(0, Math.max(0, options.limit));
		}
		const out = new Map<string, T>();
		for (const k of keys) {
			out.set(k, structuredClone(this.store.get(k)) as T);
		}
		return out;
	}

	async getAlarm(): Promise<number | null> {
		return this.alarmTime;
	}

	private scheduleAlarmTimer(): void {
		if (this.alarmTimer) {
			clearTimeout(this.alarmTimer);
			this.alarmTimer = null;
		}
		if (this.alarmTime === null) return;

		const remaining = this.alarmTime - Date.now();
		if (remaining <= 0) {
			this.alarmTimer = setTimeout(() => {
				void this.triggerAlarmIfDue();
			}, 1);
			return;
		}

		const waitMs = Math.min(remaining, MAX_TIMEOUT_MS);
		this.alarmTimer = setTimeout(() => {
			if (this.alarmTime !== null && Date.now() < this.alarmTime) {
				this.scheduleAlarmTimer();
			} else {
				void this.triggerAlarmIfDue();
			}
		}, waitMs);
	}

	private async triggerAlarmIfDue(): Promise<void> {
		if (this.alarmTime === null) return;
		this.alarmTime = null;
		this.alarmTimer = null;
		if (this.onAlarm) {
			try {
				await this.onAlarm();
			} catch (err) {
				console.error("[DO Alarm Error]", err);
			}
		}
	}

	async setAlarm(scheduledTime: number | Date): Promise<void> {
		const ts = scheduledTime instanceof Date ? scheduledTime.getTime() : scheduledTime;
		if (!Number.isFinite(ts)) return;
		this.alarmTime = ts;
		this.scheduleAlarmTimer();
	}

	async deleteAlarm(): Promise<void> {
		this.alarmTime = null;
		if (this.alarmTimer) {
			clearTimeout(this.alarmTimer);
			this.alarmTimer = null;
		}
	}

	async transaction<T>(closure: (txn: DurableObjectTransaction) => Promise<T>): Promise<T> {
		const run = async (): Promise<T> => {
			const snapshot = new Map<string, unknown>();
			for (const [k, v] of this.store.entries()) {
				snapshot.set(k, structuredClone(v));
			}
			const prevAlarm = this.alarmTime;
			let rolledBack = false;

			const txn: DurableObjectTransaction = {
				get: (k: any) => this.get(k) as any,
				list: (opts?: DurableObjectListOptions) => this.list(opts),
				put: (k: any, v?: any) => this.put(k, v),
				delete: (k: any) => this.delete(k) as any,
				getAlarm: () => this.getAlarm(),
				setAlarm: (t: number | Date) => this.setAlarm(t),
				deleteAlarm: () => this.deleteAlarm(),
				rollback: () => {
					rolledBack = true;
				},
			};

			try {
				const result = await closure(txn);
				if (rolledBack) {
					this.store = snapshot;
					if (prevAlarm !== null) {
						await this.setAlarm(prevAlarm);
					} else {
						await this.deleteAlarm();
					}
				}
				return result;
			} catch (err) {
				this.store = snapshot;
				if (prevAlarm !== null) {
					await this.setAlarm(prevAlarm);
				} else {
					await this.deleteAlarm();
				}
				throw err;
			}
		};

		const next = this.txQueue.then(run, run);
		this.txQueue = next.then(
			() => undefined,
			() => undefined
		);
		return next;
	}
}

interface DurableObjectHooks {
	fetch(request: Request): Response | Promise<Response>;
	alarm?(): void | Promise<void>;
	webSocketMessage?(ws: WebSocket, message: string | ArrayBuffer): void | Promise<void>;
	webSocketClose?(ws: WebSocket, code: number, reason: string, wasClean: boolean): void | Promise<void>;
	webSocketError?(ws: WebSocket, error: unknown): void | Promise<void>;
}

function rawDataToArrayBuffer(raw: RawData): ArrayBuffer {
	if (raw instanceof ArrayBuffer) return raw;
	const buf = Array.isArray(raw) ? Buffer.concat(raw) : raw;
	const out = new Uint8Array(buf.byteLength);
	out.set(buf);
	return out.buffer;
}

class InMemoryDurableObjectState {
	readonly id: DurableObjectId;
	readonly storage: InMemoryDurableObjectStorage;
	private readonly webSockets = new Set<WsWebSocket>();
	private instance: DurableObjectHooks | null = null;
	private concurrencyQueue: Promise<unknown> = Promise.resolve();
	private readonly concurrencyScope = new AsyncLocalStorage<boolean>();

	constructor(id: DurableObjectId) {
		this.id = id;
		this.storage = new InMemoryDurableObjectStorage();
	}

	async waitForGate(): Promise<void> {
		if (this.concurrencyScope.getStore()) return;
		await this.concurrencyQueue;
	}

	blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
		if (this.concurrencyScope.getStore()) {
			return callback();
		}
		const run = () => this.concurrencyScope.run(true, callback);
		const next = this.concurrencyQueue.then(run, run);
		this.concurrencyQueue = next.then(
			() => undefined,
			() => undefined
		);
		return next;
	}

	bindInstance(instance: DurableObjectHooks): void {
		this.instance = instance;
		this.storage.setAlarmHandler(async () => {
			if (this.instance?.alarm) {
				await this.instance.alarm();
			}
		});
	}

	waitUntil(promise: Promise<unknown>): void {
		promise.catch((err) => {
			console.error("[DO waitUntil Error]", err);
		});
	}

	acceptWebSocket(ws: WsWebSocket | WebSocket): void {
		const nodeWs = ws as unknown as WsWebSocket;
		if (typeof nodeWs.on !== "function") return;
		this.webSockets.add(nodeWs);

		nodeWs.on("message", (data: RawData, isBinary: boolean) => {
			const payload: string | ArrayBuffer = isBinary
				? rawDataToArrayBuffer(data)
				: data.toString("utf8");
			Promise.resolve(
				this.instance?.webSocketMessage?.(nodeWs as unknown as WebSocket, payload)
			).catch((err) => console.error("[DO webSocketMessage Error]", err));
		});

		nodeWs.on("close", (code: number, reason: Buffer) => {
			this.webSockets.delete(nodeWs);
			Promise.resolve(
				this.instance?.webSocketClose?.(
					nodeWs as unknown as WebSocket,
					code,
					reason.toString("utf8"),
					true
				)
			).catch((err) => console.error("[DO webSocketClose Error]", err));
		});

		nodeWs.on("error", (err: Error) => {
			this.webSockets.delete(nodeWs);
			Promise.resolve(
				this.instance?.webSocketError?.(nodeWs as unknown as WebSocket, err)
			).catch((e) => console.error("[DO webSocketError Error]", e));
		});
	}

	getWebSockets(): WebSocket[] {
		return Array.from(this.webSockets).filter(
			(ws) => ws.readyState === 1
		) as unknown as WebSocket[];
	}
}

export function createInMemoryDurableObjectNamespace<
	T extends Rpc.DurableObjectBranded & DurableObjectHooks,
>(
	DoClass: new (ctx: DurableObjectState, env: Env) => T,
	getEnv: () => Env
): DurableObjectNamespace<T> {
	const instances = new Map<string, { instance: T; state: InMemoryDurableObjectState }>();

	const makeId = (rawId: string, name?: string): DurableObjectId => ({
		toString: () => rawId,
		equals: (other: DurableObjectId) => other.toString() === rawId,
		name,
	});

	const getOrCreate = (id: DurableObjectId) => {
		const key = id.toString();
		let entry = instances.get(key);
		if (!entry) {
			const state = new InMemoryDurableObjectState(id);
			const instance = new DoClass(state as unknown as DurableObjectState, getEnv());
			state.bindInstance(instance);
			entry = { instance, state };
			instances.set(key, entry);
		}
		return entry;
	};

	const namespace = {
		newUniqueId(): DurableObjectId {
			return makeId(`uid:${randomUUID()}`);
		},
		idFromName(name: string): DurableObjectId {
			return makeId(`name:${name}`, name);
		},
		idFromString(id: string): DurableObjectId {
			return makeId(id);
		},
		get(id: DurableObjectId): DurableObjectStub<T> {
			const { instance, state } = getOrCreate(id);
			return new Proxy(instance as unknown as Record<string, unknown>, {
				get(target, prop) {
					if (prop === "id") return id;
					if (prop === "name") return id.name;
					if (prop === "__acceptNodeWebSocket") {
						return (ws: WsWebSocket) => state.acceptWebSocket(ws);
					}
					const value = Reflect.get(target, prop);
					if (typeof value === "function") {
						return async (...args: unknown[]) => {
							await state.waitForGate();
							return (value as (...a: unknown[]) => unknown).apply(target, args);
						};
					}
					return value;
				},
			}) as unknown as DurableObjectStub<T>;
		},
		getByName(name: string): DurableObjectStub<T> {
			return namespace.get(namespace.idFromName(name));
		},
	};

	return namespace as unknown as DurableObjectNamespace<T>;
}
