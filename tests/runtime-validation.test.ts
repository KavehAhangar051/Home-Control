import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	parseDashboardStateUpdateBody,
	parseEspWebSocketMessage,
	parsePinBatchRequestBody,
	parsePinStateUpdateBody,
	parseWorkerConfigBody,
} from "../src/schemas/runtimeSchemas";
import { BINARY_PROTOCOL_BOUNDS, BINARY_PROTOCOL_OPCODES } from "../src/utils/binaryProtocol.generated";
import { buildEspConfigText } from "../src/utils/esp-config";

describe("Database runtime validation schemas (Valibot)", () => {
	it("validates and clamps single-pin state updates cleanly", () => {
		assert.deepEqual(parsePinStateUpdateBody({ value: true }), { value: true });
		assert.deepEqual(parsePinStateUpdateBody({ state: false }), { value: false });
		assert.deepEqual(parsePinStateUpdateBody({ analogValue: 9999 }), {
			value: true,
			analogValue: BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_OUTPUT_VALUE,
			lastNonZeroValue: BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_OUTPUT_VALUE,
		});
		assert.deepEqual(parsePinStateUpdateBody({ analogValue: 0, state: false }), {
			value: false,
			analogValue: 0,
		});

		assert.equal(parsePinStateUpdateBody(null), null);
		assert.equal(parsePinStateUpdateBody({}), null);
		assert.equal(parsePinStateUpdateBody({ analogValue: Number.NaN }), null);
		assert.equal(parsePinStateUpdateBody({ value: "yes" }), null);
	});

	it("validates /pins/batch payloads against managed pin range 0..127", () => {
		const valid = parsePinBatchRequestBody({
			source: "macro",
			actions: [
				{ pin: "2", state: true },
				{ pin: 45, state: false, analogValue: 512 },
			],
		});
		assert.equal(valid.ok, true);
		if (valid.ok) {
			assert.equal(valid.data.actions.length, 2);
			assert.equal(valid.data.actions[0].pin, 2);
			assert.equal(valid.data.actions[1].pin, 45);
		}

		const outOfRange = parsePinBatchRequestBody({
			actions: [{ pin: 200, state: true }],
		});
		assert.equal(outOfRange.ok, false);

		const badArray = parsePinBatchRequestBody({ actions: "not-an-array" });
		assert.equal(badArray.ok, false);
	});

	it("validates POST /config envelope shapes while preserving nested fields", () => {
		const valid = parseWorkerConfigBody({
			payload: {
				segments_definition: [{ id: "lamp_1", type: "gpio_toggle", pin: 2 }],
				auxNodes: [],
				preferences: { theme_mode: "dark" },
				customMeta: 123,
			},
		});
		assert.equal(valid.ok, true);

		assert.equal(parseWorkerConfigBody("corrupted").ok, false);
		assert.equal(parseWorkerConfigBody([]).ok, false);
		assert.equal(parseWorkerConfigBody({ payload: { segments_definition: "bad" } }).ok, false);
		assert.equal(parseWorkerConfigBody({ preferences: [1, 2, 3] }).ok, false);
	});

	it("validates POST /dashboard state bodies as plain JSON records", () => {
		assert.deepEqual(parseDashboardStateUpdateBody({ active: true }), { active: true });
		assert.equal(parseDashboardStateUpdateBody(null), null);
		assert.equal(parseDashboardStateUpdateBody(["a"]), null);
		assert.equal(parseDashboardStateUpdateBody("text"), null);
	});

	it("discriminates and validates incoming ESP32 WebSocket frames", () => {
		const syncPin = parseEspWebSocketMessage({
			type: "sync_pin",
			pin: "40",
			state: true,
			value: 1024,
			resolution: 10,
		});
		assert.ok(syncPin && syncPin.type === "sync_pin");
		if (syncPin && syncPin.type === "sync_pin") {
			assert.equal(syncPin.pin, 40);
		}

		const ruleEvent = parseEspWebSocketMessage({
			type: "rule_event",
			trigger: "analog_range",
			pin: 34,
			rangeId: 0,
			edge: "enter",
			conditionsPassed: true,
			hasLocalConditions: false,
		});
		assert.ok(ruleEvent && ruleEvent.type === "rule_event");

		assert.equal(parseEspWebSocketMessage({ type: "sync_pin", pin: 999 }), null);
		assert.equal(parseEspWebSocketMessage({ type: "unknown_msg" }), null);
		assert.equal(parseEspWebSocketMessage({ type: "rule_event", edge: "invalid" }), null);
	});
});

describe("ESP_CFG_V2 config generator & generated binary protocol constants", () => {
	it("generates ESP_CFG_V2 text with auxiliary nodes and hardware bounds from generated schema", async () => {
		const fakeEnv = {
			MY_DURABLE_OBJECT: {
				idFromName: (name: string) => name,
				get: () => ({
					getState: async () => ({ value: true }),
				}),
			},
		} as unknown as Env;

		const rawConfig = JSON.stringify({
			payload: {
				auxNodes: [
					{ nodeId: 1, mac: "aa:bb:cc:dd:ee:ff", pinCapacity: 8, chipType: "esp32_c3", name: "Hall" },
				],
				hwModules: [
					{
						moduleId: 1,
						kind: "shift_register_74hc595",
						chipCount: 1,
						pins: { data: 14, clock: 38, latch: 39 },
					},
					{
						moduleId: 2,
						kind: "shift_register_74hc595",
						chipCount: 1,
						pins: { data: 26, clock: 34, latch: 22 },
					},
				],
				segments_definition: [
					{ id: "relay_1", type: "gpio_toggle", pin: 2, state: true },
					{ id: "v_relay", type: "gpio_toggle", pin: 40, isVirtual: true, nodeId: 1, remotePin: 4 },
				],
			},
		});

		const cfgText = await buildEspConfigText(fakeEnv, rawConfig);
		assert.match(cfgText, /^ESP_CFG_V2\n/);
		assert.match(cfgText, /E id=1 mac=AA:BB:CC:DD:EE:FF cap=8 chip=4 name=Hall/);
		assert.match(cfgText, /H n=1\nH id=1 kind=595 ch=8 p=14,38,39\n/);
		assert.match(cfgText, /S id=v_relay type=gpio_toggle pin=40 val=1 ao=0 virt=1 node=1 rpin=4/);
		assert.equal(BINARY_PROTOCOL_OPCODES.BATCH_PINS, 0x08);
		assert.equal(BINARY_PROTOCOL_OPCODES.LIGHTING_EFFECT, 0x15);
	});
});
