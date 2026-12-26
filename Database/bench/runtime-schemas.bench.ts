import { test } from "vitest";
import { parseEspWebSocketMessage, parsePinBatchRequestBody, parseWorkerConfigBody } from "../src/schemas/runtimeSchemas";
import { createHomeConfig } from "./fixtures";

const configBody = createHomeConfig();

const batchBody = {
	source: "macro",
	actions: Array.from({ length: 64 }, (_, i) => ({
		pin: i % 2 === 0 ? String(i) : i,
		state: i % 3 !== 0,
		...(i % 4 === 0 ? { analogValue: i * 50 } : {}),
	})),
};

const states: Record<string, boolean> = {};
const values: Record<string, number> = {};
const resolutions: Record<string, number> = {};
for (let pin = 0; pin < 56; pin++) {
	states[pin] = pin % 2 === 0;
	values[pin] = (pin * 97) % 4096;
	resolutions[pin] = 12;
}
const stateSyncMessage = { type: "state_sync", states, values, resolutions };

const ruleEventMessage = {
	type: "rule_event",
	trigger: "analog_range",
	pin: 34,
	state: true,
	value: 2048,
	resolution: 12,
	rangeId: 1,
	edge: "enter",
	conditionsPassed: true,
	hasLocalConditions: true,
	workerActions: [
		{ index: 0, conditionsPassed: true, hasLocalConditions: false },
		{ index: 1, conditionsPassed: false, hasLocalConditions: true },
	],
};

const syncPinMessage = { type: "sync_pin", pin: "12", state: true, value: 1023, resolution: 10 };

// Local references skip the module runner's export getters on every call.
const _parseEspWebSocketMessage = parseEspWebSocketMessage;
const _parsePinBatchRequestBody = parsePinBatchRequestBody;
const _parseWorkerConfigBody = parseWorkerConfigBody;

test("runtime-schemas", async ({ bench }) => {
	await bench("parseWorkerConfigBody (full config)", () => {
		_parseWorkerConfigBody(configBody);
	}).run();

	await bench("parsePinBatchRequestBody (64 actions)", () => {
		_parsePinBatchRequestBody(batchBody);
	}).run();

	await bench("parseEspWebSocketMessage (state_sync, 56 pins)", () => {
		_parseEspWebSocketMessage(stateSyncMessage);
	}).run();

	await bench("parseEspWebSocketMessage (rule_event + sync_pin)", () => {
		_parseEspWebSocketMessage(ruleEventMessage);
		_parseEspWebSocketMessage(syncPinMessage);
	}).run();
});
