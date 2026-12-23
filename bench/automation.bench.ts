import { test } from "vitest";
import type { PinConfig, PinState, RuleGuardCondition } from "../src/types";
import { getNextTriggerTimestamp } from "../src/utils/scheduler";
import { evaluateAutomationSegmentConditions } from "../src/utils/segment-conditions";
import { createFakeEnv, createHomeConfig } from "./fixtures";

// Fixed reference time so the scheduler takes the same path on every run.
const referenceDate = new Date(Date.UTC(2026, 0, 14, 9, 30, 0));
const schedules: Array<{ time: string; days: number[] }> = [
	{ time: "06:30", days: [0, 1, 2, 3, 4] },
	{ time: "13:00:15", days: [5, 6] },
	{ time: "22:45", days: [] },
	{ time: "00:00", days: [0, 1, 2, 3, 4, 5, 6] },
];

const env = createFakeEnv();
const segmentLookup = new Map<number, PinConfig>();
for (const seg of createHomeConfig().payload.segments_definition as PinConfig[]) {
	segmentLookup.set(Number(seg.pin), seg);
}
const segmentMeta = { cached: Promise.resolve(segmentLookup) };

const conditions: RuleGuardCondition[] = [
	{ parameter: "digital_input", sourcePin: 3, expectedState: true },
	{ parameter: "digital_output", sourcePin: 7, expectedState: false },
	{ parameter: "analog_input", sourcePin: 34, operator: "between", unit: "raw", value: 500, maxValue: 3000 },
	{ parameter: "analog_output", sourcePin: 25, operator: "gte", unit: "percent", value: 30 },
	{ parameter: "analog_input", sourcePin: 36, operator: "lt", unit: "percent", value: 80 },
];

// Local references skip the module runner's export getters on every call.
const _getNextTriggerTimestamp = getNextTriggerTimestamp;
const _evaluateAutomationSegmentConditions = evaluateAutomationSegmentConditions;

test("automation", async ({ bench }) => {
	await bench("getNextTriggerTimestamp (4 weekly schedules)", () => {
		let next = 0;
		for (const { time, days } of schedules) {
			next += _getNextTriggerTimestamp(time, days, referenceDate) ?? 0;
		}
		return next;
	}).run();

	await bench("evaluateAutomationSegmentConditions (5 conditions, cold pin cache)", async () => {
		await _evaluateAutomationSegmentConditions(conditions, "and", env, new Map<string, PinState>(), segmentMeta);
	}).run();
});
