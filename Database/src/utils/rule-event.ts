/** Worker-only segment rule actions are evaluated here; the ESP reports only transitions
 * for which a configured remote action exists, together with local guard results.
 */
import type { RuleAction, AnalogRangeAction, MacroHttpRequestConfig, PinConfig } from "../types";
import { parseManagedPin } from "./esp-config";
import { sendNotificationToSubscribers } from "./push-notifications";
import {
	BINARY_PROTOCOL_BOUNDS,
	BINARY_PROTOCOL_FLAGS,
	BINARY_PROTOCOL_OPCODES,
} from "./binaryProtocol.generated";

type LocalConditionResult = {
	index: number;
	conditionsPassed: boolean;
	hasLocalConditions: boolean;
};

type RuleEvent = {
	type: "rule_event";
	trigger?: "digital" | "analog_range";
	pin?: string | number;
	state?: boolean;
	value?: number;
	resolution?: number;
	rangeId?: number;
	edge?: "enter" | "exit";
	conditionsPassed?: boolean;
	hasLocalConditions?: boolean;
	workerActions?: LocalConditionResult[];
};

const MAX_ANALOG_VALUE = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_OUTPUT_VALUE;
const DEFAULT_TIME_ZONE = "Asia/Tehran";
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function parseClockMinutes(value: unknown): number | null {
	if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
	const [hours, minutes] = value.split(":").map(Number);
	return hours * 60 + minutes;
}

function evaluateTimeCondition(condition: NonNullable<RuleAction["conditions"]>[number]): boolean {
	const start = parseClockMinutes(condition.startTime);
	const end = parseClockMinutes(condition.endTime);
	if (start === null || end === null) return false;

	const timeZone = typeof condition.timeZone === "string" && condition.timeZone.trim()
		? condition.timeZone.trim()
		: DEFAULT_TIME_ZONE;

	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone,
			weekday: "short",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		}).formatToParts(new Date());
		const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
		const day = WEEKDAY_INDEX[part("weekday")];
		const currentMinute = Number(part("hour")) * 60 + Number(part("minute"));
		if (day === undefined || !Number.isFinite(currentMinute)) return false;
		const days = Array.isArray(condition.days)
			? condition.days.filter((value) => Number.isInteger(value) && value >= 0 && value <= 6)
			: [];
		const overnight = start > end;
		// For an overnight window, minutes after midnight belong to the previous
		// calendar day's configured window (e.g. Monday 22:00 -> Tuesday 04:00).
		const effectiveDay = overnight && currentMinute <= end ? (day + 6) % 7 : day;
		const dayMatches = days.length === 0 || days.includes(effectiveDay);
		const inWindow = overnight
			? currentMinute >= start || currentMinute <= end
			: currentMinute >= start && currentMinute <= end;
		const inside = dayMatches && inWindow;
		return condition.timeMode === "outside" ? !inside : inside;
	} catch {
		console.warn("[RuleEvent] Invalid timezone in time-range condition:", timeZone);
		return false;
	}
}

function evaluateTimeConditions(
	conditions: Array<{ parameter?: string; enabled?: boolean }> | undefined,
	logic: "and" | "or" | undefined,
): { hasTimeConditions: boolean; passed: boolean } {
	const activeTime = (conditions ?? []).filter(
		(condition) => condition && condition.enabled !== false && condition.parameter === "time_range",
	);
	if (activeTime.length === 0) return { hasTimeConditions: false, passed: true };
	const values = activeTime.map((condition) => evaluateTimeCondition(condition as any));
	return {
		hasTimeConditions: true,
		passed: logic === "or" ? values.some(Boolean) : values.every(Boolean),
	};
}

function combineConditionResults(
	conditions: Array<{ parameter?: string; enabled?: boolean }> | undefined,
	logic: "and" | "or" | undefined,
	localPassed: boolean,
	hasLocalConditions: boolean,
): boolean {
	const time = evaluateTimeConditions(conditions, logic);
	if (!time.hasTimeConditions) return hasLocalConditions ? localPassed : true;
	if (!hasLocalConditions) return time.passed;
	return logic === "or" ? localPassed || time.passed : localPassed && time.passed;
}

function getConfigSegments(config: Record<string, any>): PinConfig[] {
	const data = config?.payload ?? config;
	const segments = data?.segments_definition ?? data?.segments ?? [];
	return Array.isArray(segments) ? segments as PinConfig[] : [];
}

function normalizeHttpRequest(request?: MacroHttpRequestConfig): MacroHttpRequestConfig | null {
	if (!request || typeof request.url !== "string" || !/^https?:\/\//i.test(request.url.trim())) return null;
	const method = ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(request.method)
		? request.method
		: "GET";
	return { ...request, method, url: request.url.trim() };
}

async function executeHttpRequest(request?: MacroHttpRequestConfig): Promise<boolean> {
	const req = normalizeHttpRequest(request);
	if (!req) return false;
	const controller = new AbortController();
	const timeoutMs = typeof req.timeoutMs === "number" && Number.isFinite(req.timeoutMs)
		? Math.min(15000, Math.max(500, Math.round(req.timeoutMs)))
		: 5000;
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const headers = new Headers();
		if (req.contentType && req.method !== "GET" && req.body) headers.set("Content-Type", req.contentType);
		for (const header of req.headers ?? []) {
			if (header?.key?.trim()) headers.set(header.key.trim(), String(header.value ?? ""));
		}
		const response = await fetch(req.url, {
			method: req.method,
			headers,
			body: req.method !== "GET" && req.body ? req.body : undefined,
			signal: controller.signal,
		});
		return response.ok;
	} catch (error) {
		console.warn("[RuleEvent] Worker HTTP action failed:", req.url, error);
		return false;
	} finally {
		clearTimeout(timer);
	}
}

function toActionPin(
	action: RuleAction | AnalogRangeAction,
	pinState: { value?: boolean; analogValue?: number; resolution?: number } | undefined,
	targetSegment: PinConfig | undefined,
): { pin: number; state: boolean; analogValue?: number } | null {
	const pin = parseManagedPin(action.targetPin);
	if (pin === null || !targetSegment || targetSegment.type === "placeholder") return null;

	const isAnalogOutput = targetSegment.type === "analog_output";
	const mode = action.analogMode ?? "set";
	if ((mode === "step" || mode === "power" || mode === "effect" || typeof action.targetValue === "number") && !isAnalogOutput) {
		return null;
	}
	const rawValue = action.targetValue ?? (action as RuleAction).aval;
	const resolutionRaw = Number(pinState?.resolution ?? targetSegment.pwmResolution ?? 8);
	const resolution = Number.isFinite(resolutionRaw) ? Math.min(12, Math.max(8, Math.round(resolutionRaw))) : 8;
	const maxDuty = (1 << resolution) - 1;

	if (mode === "step") {
		const current = pinState?.value === false
			? 0
			: Math.min(maxDuty, Math.max(0, Math.round(pinState?.analogValue ?? targetSegment.analogValue ?? 0)));
		const delta = Math.round(Number(action.stepDelta ?? 0));
		const next = action.stepUnit === "raw"
			? Math.min(maxDuty, Math.max(0, current + delta))
			: Math.round(Math.min(100, Math.max(0, Math.round((current / maxDuty) * 100) + delta)) * maxDuty / 100);
		return { pin, state: next > 0, analogValue: next };
	}
	if (mode === "power") {
		const nextState = action.powerToggle === true
			? !(pinState?.value === true)
			: Boolean((action as RuleAction).actionState ?? (action as RuleAction).actionOn ?? action.actionState);
		return { pin, state: nextState };
	}
	if (mode === "effect") return null;

	if (isAnalogOutput && typeof rawValue === "number" && Number.isFinite(rawValue) && rawValue >= 0) {
		const duty = Math.min(maxDuty, Math.max(0, Math.round(rawValue)));
		return { pin, state: duty > 0, analogValue: duty };
	}
	return {
		pin,
		state: Boolean((action as RuleAction).actionState ?? (action as RuleAction).actionOn ?? action.actionState),
	};
}

function sendPinAction(sockets: WebSocket[], action: { pin: number; state: boolean; analogValue?: number }): void {
	let payload: Uint8Array;
	if (typeof action.analogValue === "number") {
		const value = Math.min(MAX_ANALOG_VALUE, Math.max(0, Math.round(action.analogValue)));
		payload = new Uint8Array([
			BINARY_PROTOCOL_OPCODES.SET_ANALOG_OUTPUT,
			action.pin & 0xff,
			value & 0xff,
			(value >> 8) & 0xff,
		]);
	} else {
		payload = new Uint8Array([
			BINARY_PROTOCOL_OPCODES.BATCH_PINS,
			1,
			action.pin & 0xff,
			action.state ? BINARY_PROTOCOL_FLAGS.PIN_STATE_HIGH : BINARY_PROTOCOL_FLAGS.PIN_STATE_LOW,
		]);
	}
	for (const ws of sockets) {
		try { ws.send(payload); } catch { /* closed socket */ }
	}
}

async function readPinState(
	env: Env,
	pin: number,
): Promise<{ value?: boolean; analogValue?: number; resolution?: number }> {
	try {
		const stub = env.MY_DURABLE_OBJECT.get(env.MY_DURABLE_OBJECT.idFromName("pin_" + pin));
		return (await (stub as any).getState()) ?? {};
	} catch {
		return {};
	}
}

async function writePinState(
	env: Env,
	pin: number,
	state: { value: boolean; analogValue?: number; lastNonZeroValue?: number; resolution?: number },
): Promise<void> {
	try {
		const stub = env.MY_DURABLE_OBJECT.get(env.MY_DURABLE_OBJECT.idFromName("pin_" + pin));
		await (stub as any).setState(state);
	} catch (error) {
		console.warn("[RuleEvent] Could not persist output state:", pin, error);
	}
}

async function executeRuleAction(
	action: RuleAction | AnalogRangeAction,
	segmentsByPin: Map<number, PinConfig>,
	env: Env,
	sockets: WebSocket[],
	sourceLabel: string,
): Promise<void> {
	if (action.actionKind === "notify") {
		const body = String(action.notifyMessage ?? "").trim().slice(0, 200);
		if (body) await sendNotificationToSubscribers(env, {
			title: sourceLabel || "اعلان خانه هوشمند", body, tone: action.notifyTone, source: sourceLabel,
		});
		return;
	}
	if (action.actionKind === "http") {
		await executeHttpRequest(action.httpRequest);
		return;
	}
	const pin = parseManagedPin(action.targetPin);
	if (pin === null) return;
	const targetSegment = segmentsByPin.get(pin);
	const pinState = await readPinState(env, pin);
	const resolved = toActionPin(action, pinState, targetSegment);
	if (!resolved) return;
	sendPinAction(sockets, resolved);
	const update: { value: boolean; analogValue?: number; lastNonZeroValue?: number } = { value: resolved.state };
	if (typeof resolved.analogValue === "number") {
		update.analogValue = resolved.analogValue;
		if (resolved.analogValue > 0) update.lastNonZeroValue = resolved.analogValue;
	}
	await writePinState(env, resolved.pin, update);
}

export async function handleWorkerRuleEvent(
	event: RuleEvent,
	env: Env,
	sockets: WebSocket[],
): Promise<void> {
	const sourcePin = parseManagedPin(event.pin);
	if (sourcePin === null || !env?.DASH_KV) return;
	const rawConfig = await env.DASH_KV.get("main_config");
	if (!rawConfig) return;

	let config: Record<string, any>;
	try {
		config = JSON.parse(rawConfig) as Record<string, any>;
	} catch {
		return;
	}
	const segments = getConfigSegments(config);
	const sourceSegment = segments.find((segment) => parseManagedPin(segment?.pin) === sourcePin);
	if (!sourceSegment?.rule || sourceSegment.rule.active === false) return;

	// Keep the Worker-side state cache aligned with the latest physical input transition.
	const sourceUpdate: { value: boolean; analogValue?: number; resolution?: number } = {
		value: event.state === true,
	};
	if (event.trigger === "analog_range" && typeof event.value === "number" && Number.isFinite(event.value)) {
		sourceUpdate.analogValue = Math.max(0, Math.min(MAX_ANALOG_VALUE, Math.round(event.value)));
		if (typeof event.resolution === "number" && Number.isFinite(event.resolution)) {
			sourceUpdate.resolution = Math.round(event.resolution);
		}
	}
	await writePinState(env, sourcePin, sourceUpdate);

	const segmentsByPin = new Map<number, PinConfig>();
	for (const segment of segments) {
		const pin = parseManagedPin(segment?.pin);
		if (pin !== null) segmentsByPin.set(pin, segment);
	}

	if (event.trigger === "analog_range") {
		const rangeIndex = Number(event.rangeId);
		if (!Number.isInteger(rangeIndex) || rangeIndex < 0 || rangeIndex >= BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_RULES) return;
		// Firmware numbers only enabled ranges contiguously in its parsed rule table.
		const activeRanges = (sourceSegment.rule.analogRanges ?? [])
			.filter((candidate) => candidate && candidate.enabled !== false)
			.slice(0, BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_RULES);
		const range = activeRanges[rangeIndex];
		if (!range || range.enabled === false || (event.edge !== "enter" && event.edge !== "exit")) return;
		const conditions = Array.isArray(range.conditions) ? range.conditions : [];
		const hasTime = conditions.some((condition: any) => condition?.enabled !== false && condition?.parameter === "time_range");
		const conditionsPassed = combineConditionResults(
			conditions,
			range.conditionLogic,
			event.conditionsPassed === true,
			event.hasLocalConditions === true,
		);
		if (!conditionsPassed) return;
		const edgeActions = event.edge === "enter"
			? (range.onEnterActions ?? [])
			: (range.onExitActions ?? []);
		const actions = hasTime
			? edgeActions
			: edgeActions.filter((action: AnalogRangeAction) => action.actionKind === "http" || action.actionKind === "notify");
		for (const action of actions) {
			await executeRuleAction(
				action,
				segmentsByPin,
				env,
				sockets,
				String((sourceSegment as PinConfig & { title?: string }).title || sourceSegment.id),
			);
		}
		return;
	}

	const selected = event.state === true
		? (sourceSegment.rule.highActions ?? [])
		: (sourceSegment.rule.lowActions ?? []);
	const remoteResults = Array.isArray(event.workerActions) ? event.workerActions : [];
	for (const result of remoteResults) {
		if (!Number.isInteger(result.index) || result.index < 0 || result.index >= selected.length) continue;
		const action = selected[result.index] as RuleAction;
		if (!action || (action.actionKind !== "http" && action.actionKind !== "notify" && !hasTimeCondition(action.conditions))) continue;
		const conditionsPassed = combineConditionResults(
			action.conditions,
			action.conditionLogic,
			result.conditionsPassed === true,
			result.hasLocalConditions === true,
		);
		if (!conditionsPassed) continue;
		await executeRuleAction(
			action,
			segmentsByPin,
			env,
			sockets,
			String((sourceSegment as PinConfig & { title?: string }).title || sourceSegment.id),
		);
	}
}

function hasTimeCondition(conditions: RuleAction["conditions"]): boolean {
	return Array.isArray(conditions) && conditions.some(
		(condition) => condition?.enabled !== false && condition?.parameter === "time_range",
	);
}
