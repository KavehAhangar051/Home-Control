/**
 * @file schemas/runtimeSchemas.ts
 * Runtime boundary validation via Valibot for Cloudflare Worker HTTP routes and ESP32 WebSocket frames.
 */

import * as v from "valibot";
import { BINARY_PROTOCOL_BOUNDS } from "../utils/binaryProtocol.generated";

const MAX_ANALOG_VALUE = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_OUTPUT_VALUE;
const MAX_PIN_ID = BINARY_PROTOCOL_BOUNDS.VIRTUAL_PIN_MAX;

const ManagedPinValueSchema = v.pipe(
	v.union([v.string(), v.pipe(v.number(), v.integer())]),
	v.transform((raw) => {
		const trimmed = String(raw).trim();
		if (!/^\d+$/.test(trimmed)) return Number.NaN;
		return Number.parseInt(trimmed, 10);
	}),
	v.number(),
	v.integer(),
	v.minValue(0),
	v.maxValue(MAX_PIN_ID),
);

const FiniteNumberSchema = v.pipe(v.number(), v.finite());

const isPlainRecord = (val: unknown): val is Record<string, unknown> =>
	val !== null && typeof val === "object" && !Array.isArray(val);

const PlainObjectGuard = v.custom<Record<string, unknown>>(
	isPlainRecord,
	"Expected a plain JSON object",
);

const LooseObjectSchema = PlainObjectGuard;

const plainLooseObject = <TEntries extends v.ObjectEntries>(entries: TEntries) => {
	const innerSchema = v.looseObject(entries);
	return v.pipe(
		PlainObjectGuard,
		v.rawTransform(({ dataset, addIssue, NEVER }) => {
			const res = v.safeParse(innerSchema, dataset.value);
			if (!res.success) {
				for (const issue of res.issues) {
					addIssue({ message: issue.message, path: issue.path as never });
				}
				return NEVER;
			}
			return res.output;
		}),
	);
};

const ConfigRootFields = {
	segments: v.optional(v.array(LooseObjectSchema)),
	segments_definition: v.optional(v.array(LooseObjectSchema)),
	auxNodes: v.optional(v.array(LooseObjectSchema)),
	aux_nodes: v.optional(v.array(LooseObjectSchema)),
	hwModules: v.optional(v.array(LooseObjectSchema)),
	hw_modules: v.optional(v.array(LooseObjectSchema)),
	automations: v.optional(v.array(LooseObjectSchema)),
	macros: v.optional(v.array(LooseObjectSchema)),
	preferences: v.optional(LooseObjectSchema),
};

const WorkerConfigPayloadSchema = plainLooseObject(ConfigRootFields);

export const WorkerConfigBodySchema = plainLooseObject({
	...ConfigRootFields,
	payload: v.optional(WorkerConfigPayloadSchema),
});

export const PinStateUpdateBodySchema = plainLooseObject({
	value: v.optional(v.boolean()),
	state: v.optional(v.boolean()),
	analogValue: v.optional(FiniteNumberSchema),
});

export const PinBatchActionSchema = plainLooseObject({
	pin: ManagedPinValueSchema,
	state: v.boolean(),
	analogValue: v.optional(FiniteNumberSchema),
});

export const PinBatchRequestBodySchema = plainLooseObject({
	actions: v.pipe(v.array(PinBatchActionSchema), v.maxLength(BINARY_PROTOCOL_BOUNDS.MAX_BATCH_ACTIONS)),
	source: v.optional(v.string()),
});

export const DashboardStateUpdateBodySchema = LooseObjectSchema;

const WorkerActionConditionResultSchema = plainLooseObject({
	index: v.pipe(FiniteNumberSchema, v.integer(), v.minValue(0)),
	conditionsPassed: v.boolean(),
	hasLocalConditions: v.boolean(),
});

export const EspWebSocketMessageSchema = v.variant("type", [
	v.looseObject({
		type: v.literal("get_config"),
	}),
	v.looseObject({
		type: v.literal("get_all_states"),
	}),
	v.looseObject({
		type: v.literal("state_sync"),
		states: v.optional(LooseObjectSchema),
		values: v.optional(LooseObjectSchema),
		resolutions: v.optional(LooseObjectSchema),
	}),
	v.looseObject({
		type: v.literal("automation_ack"),
		status: v.optional(v.string()),
	}),
	v.looseObject({
		type: v.literal("rule_event"),
		trigger: v.optional(v.picklist(["digital", "analog_range"])),
		pin: v.optional(v.union([v.string(), FiniteNumberSchema])),
		state: v.optional(v.boolean()),
		value: v.optional(FiniteNumberSchema),
		resolution: v.optional(FiniteNumberSchema),
		rangeId: v.optional(FiniteNumberSchema),
		edge: v.optional(v.picklist(["enter", "exit"])),
		conditionsPassed: v.optional(v.boolean()),
		hasLocalConditions: v.optional(v.boolean()),
		workerActions: v.optional(v.array(WorkerActionConditionResultSchema)),
	}),
	v.looseObject({
		type: v.literal("sync_pin"),
		pin: ManagedPinValueSchema,
		state: v.optional(v.boolean()),
		value: v.optional(FiniteNumberSchema),
		resolution: v.optional(FiniteNumberSchema),
	}),
]);

export type ValidatedPinBatchAction = v.InferOutput<typeof PinBatchActionSchema>;
export type ValidatedPinBatchRequest = v.InferOutput<typeof PinBatchRequestBodySchema>;
export type ValidatedEspWebSocketMessage = v.InferOutput<typeof EspWebSocketMessageSchema>;

export function parsePinStateUpdateBody(input: unknown): {
	value: boolean;
	analogValue?: number;
	lastNonZeroValue?: number;
} | null {
	const parsed = v.safeParse(PinStateUpdateBodySchema, input);
	if (!parsed.success) return null;

	const { value, state, analogValue } = parsed.output;
	const boolInput = value !== undefined ? value : state;

	if (analogValue !== undefined) {
		const clamped = Math.max(0, Math.min(MAX_ANALOG_VALUE, Math.round(analogValue)));
		const effectiveValue = boolInput ?? clamped > 0;
		return clamped > 0
			? { value: effectiveValue, analogValue: clamped, lastNonZeroValue: clamped }
			: { value: effectiveValue, analogValue: clamped };
	}

	if (boolInput === undefined) return null;
	return { value: boolInput };
}

export function parsePinBatchRequestBody(
	input: unknown,
): { ok: true; data: ValidatedPinBatchRequest } | { ok: false; error: string } {
	const parsed = v.safeParse(PinBatchRequestBodySchema, input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.issues[0]?.message || "Invalid batch payload: expected 'actions' array of valid managed pins.",
		};
	}
	return { ok: true, data: parsed.output };
}

export function parseWorkerConfigBody(
	input: unknown,
): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
	const parsed = v.safeParse(WorkerConfigBodySchema, input);
	if (!parsed.success) {
		return {
			ok: false,
			error: parsed.issues[0]?.message || "Invalid configuration payload structure.",
		};
	}
	return { ok: true, data: parsed.output as Record<string, any> };
}

export function parseDashboardStateUpdateBody(
	input: unknown,
): Record<string, unknown> | null {
	const parsed = v.safeParse(DashboardStateUpdateBodySchema, input);
	return parsed.success ? parsed.output : null;
}

export function parseEspWebSocketMessage(input: unknown): ValidatedEspWebSocketMessage | null {
	const parsed = v.safeParse(EspWebSocketMessageSchema, input);
	return parsed.success ? parsed.output : null;
}
