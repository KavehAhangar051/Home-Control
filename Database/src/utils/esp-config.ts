/**
 * @file utils/esp-config.ts
 * تولید متن پیکربندی استاندارد ESP_CFG_V2 برای فریم‌ور ESP32.
 * پشتیبانی کامل از:
 * - بردهای کمکی (خطوط E ) و سگمنت‌های مجازی (virt=1 node=... rpin=...)
 * - خروجی آنالوگ PWM (analog_output) و ورودی آنالوگ ADC (analog_input)
 * - قوانین نسخه 2 شامل دابل‌کلیک (hld=-1)، اکشن‌های PWM (aval=...)،
 *   قوانین چندبازه‌ای آنالوگ (خطوط RR ) و پیش‌شرط‌های ترکیبی (cnd/clog)
 */

import {
	AUX_CHIP_CODE_MAP,
	type AnalogRangeRule,
	type AuxChipType,
	type AuxNodeConfig,
	type ConditionLogic,
	type HwModuleConfig,
	type MacroAnalogOutputOperator,
	type PinConfig,
	type PinState,
	type RuleAction,
	type RuleEffectConfig,
	type RuleGuardCondition,
} from "../types";
import {
	BINARY_PROTOCOL_BOUNDS,
	GENERATED_RULE_CONDITION_OPS,
} from "./binaryProtocol.generated";

const LOCAL_GPIO_MAX = BINARY_PROTOCOL_BOUNDS.LOCAL_GPIO_MAX;
const VIRTUAL_PIN_MIN = BINARY_PROTOCOL_BOUNDS.VIRTUAL_PIN_MIN;
const VIRTUAL_PIN_MAX = BINARY_PROTOCOL_BOUNDS.VIRTUAL_PIN_MAX;
const MAX_AUX_NODES = BINARY_PROTOCOL_BOUNDS.MAX_AUX_NODES;
const MAX_HW_MODULES = BINARY_PROTOCOL_BOUNDS.MAX_HW_MODULES;
const MAX_SHIFT_REG_CHIPS = BINARY_PROTOCOL_BOUNDS.MAX_SHIFT_REG_CHIPS;
const MAX_RULE_ACTIONS_PER_SIDE = BINARY_PROTOCOL_BOUNDS.MAX_RULE_ACTIONS_PER_SIDE;
const MAX_ANALOG_RANGE_RULES = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_RULES;
const MAX_ANALOG_RANGE_ACTIONS_PER_EDGE = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_ACTIONS_PER_EDGE;
const MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS;
const MAX_RULE_CONDITIONS_PER_ACTION = BINARY_PROTOCOL_BOUNDS.MAX_RULE_CONDITIONS_PER_ACTION;
const MAX_RULE_EVENT_WINDOW_SEC = BINARY_PROTOCOL_BOUNDS.MAX_RULE_EVENT_WINDOW_SEC;
const MIN_HOLD_REPEAT_INTERVAL_MS = BINARY_PROTOCOL_BOUNDS.MIN_HOLD_REPEAT_INTERVAL_MS;
const MAX_HOLD_REPEAT_INTERVAL_MS = BINARY_PROTOCOL_BOUNDS.MAX_HOLD_REPEAT_INTERVAL_MS;
const MAX_ANALOG_VALUE = BINARY_PROTOCOL_BOUNDS.MAX_ANALOG_OUTPUT_VALUE;
const VALID_HOLD_TIMES = new Set([-1, 0, 3, 5, 10]);

const isValidHoldTrigger = (hold: number): boolean =>
	VALID_HOLD_TIMES.has(hold) ||
	(Number.isInteger(hold) && hold <= -MIN_HOLD_REPEAT_INTERVAL_MS && hold >= -MAX_HOLD_REPEAT_INTERVAL_MS);

const encodeRuleEventHoldSlot = (rawHold: unknown): number => {
	const hold = Number(rawHold ?? 0);
	if (hold === -1) return 1;
	if (hold === 3) return 2;
	if (hold === 5) return 3;
	if (hold === 10) return 4;
	return 0;
};

const hasTimeRangeCondition = (conditions: RuleGuardCondition[] | undefined): boolean =>
	Array.isArray(conditions) && conditions.some((condition) =>
		condition?.enabled !== false && condition?.parameter === "time_range"
	);

const isWorkerRuleAction = (action: { actionKind?: string; conditions?: RuleGuardCondition[] }): boolean =>
	action.actionKind === "http" || action.actionKind === "notify" || hasTimeRangeCondition(action.conditions);

const getRangeActions = (range: AnalogRangeRule, edge: "enter" | "exit") => {
	const hasEdgeArrays = Array.isArray(range.onEnterActions) || Array.isArray(range.onExitActions);
	if (hasEdgeArrays) return edge === "enter" ? (range.onEnterActions ?? []) : (range.onExitActions ?? []);
	const legacyEdge = range.triggerMode === 1 || range.triggerMode === "exit" ? "exit" : "enter";
	if (legacyEdge !== edge || range.targetPin === undefined || range.targetPin === null) return [];
	return [{ actionKind: "segment" as const, targetPin: range.targetPin }];
};

const RULE_CONDITION_OP_CODE: Readonly<Record<MacroAnalogOutputOperator, number>> = GENERATED_RULE_CONDITION_OPS;

const clampInt = (val: unknown, min: number, max: number, fallback: number): number => {
	const num = Number(val);
	if (!Number.isFinite(num)) return fallback;
	return Math.min(max, Math.max(min, Math.round(num)));
};

export const parseManagedPin = (raw: unknown): number | null => {
	if (raw === null || raw === undefined) return null;
	const str = String(raw).trim();
	if (!/^\d+$/.test(str)) return null;
	const pin = Number.parseInt(str, 10);
	return pin >= 0 && pin <= VIRTUAL_PIN_MAX ? pin : null;
};

export const isAnalogOutputType = (type: string): boolean =>
	type === "analog_output" || type === "pwm_output";

export const isAnalogInputType = (type: string): boolean =>
	type === "analog_input" || type === "adc_input";

const normalizeUnicastMac = (rawMac: unknown): string | null => {
	if (typeof rawMac !== "string") return null;
	const cleaned = rawMac.trim().replace(/[:-]/g, "").toUpperCase();
	if (!/^[0-9A-F]{12}$/.test(cleaned)) return null;

	const bytes: number[] = [];
	for (let i = 0; i < 6; i++) {
		bytes.push(Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16));
	}
	if (bytes.every((b) => b === 0x00) || bytes.every((b) => b === 0xff)) return null;
	if ((bytes[0] & 0x01) !== 0) return null;

	return bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(":");
};

const truncateUtf8ByBytes = (input: string, maxBytes: number): string => {
	const encoder = new TextEncoder();
	let result = "";
	let byteCount = 0;
	for (const ch of input) {
		const chBytes = encoder.encode(ch).length;
		if (byteCount + chBytes > maxBytes) break;
		result += ch;
		byteCount += chBytes;
	}
	return result;
};

const buildAuxNodeLines = (rawAuxNodes: unknown): string => {
	if (!Array.isArray(rawAuxNodes)) return "";

	const validNodes: Array<{ nodeId: number; mac: string; cap: number; chip: number; name: string }> = [];
	const seenIds = new Set<number>();

	for (const raw of rawAuxNodes as AuxNodeConfig[]) {
		if (!raw || typeof raw !== "object") continue;
		const nodeId = clampInt(raw.nodeId ?? raw.id, 0, MAX_AUX_NODES, 0);
		if (nodeId < 1 || seenIds.has(nodeId)) continue;
		const mac = normalizeUnicastMac(raw.mac);
		if (!mac) continue;

		seenIds.add(nodeId);
		const cap = clampInt(raw.pinCapacity, 1, 32, 4);
		const chip =
			typeof raw.chipType === "number"
				? clampInt(raw.chipType, 0, 5, 0)
				: (AUX_CHIP_CODE_MAP[(raw.chipType as AuxChipType) ?? "unknown"] ?? 0);
		const cleanName = truncateUtf8ByBytes(
			(raw.name || `Node_${nodeId}`).trim().replace(/\s+/g, "_"),
			31
		) || `Node_${nodeId}`;

		validNodes.push({ nodeId, mac, cap, chip, name: cleanName });
	}

	let text = `E n=${validNodes.length}\n`;
	for (const n of validNodes) {
		text += `E id=${n.nodeId} mac=${n.mac} cap=${n.cap} chip=${n.chip} name=${encodeURIComponent(n.name)}\n`;
	}
	return text;
};

const buildHwModuleLines = (rawHwModules: unknown): string => {
	if (!Array.isArray(rawHwModules)) return "";

	const validModules: Array<{ moduleId: number; kindCode: string; channelCount: number; pins: number[] }> = [];
	const seenIds = new Set<number>();

	for (const raw of rawHwModules as HwModuleConfig[]) {
		if (!raw || typeof raw !== "object") continue;
		const moduleId = clampInt(raw.moduleId, 0, MAX_HW_MODULES, 0);
		if (moduleId < 1 || seenIds.has(moduleId)) continue;
		if (raw.kind !== "shift_register_74hc595") continue;

		const chipCount = clampInt(raw.chipCount, 1, MAX_SHIFT_REG_CHIPS, 1);
		const channelCount = chipCount * 8;
		const ds = clampInt(raw.pins?.data, -1, LOCAL_GPIO_MAX, -1);
		const shcp = clampInt(raw.pins?.clock, -1, LOCAL_GPIO_MAX, -1);
		const stcp = clampInt(raw.pins?.latch, -1, LOCAL_GPIO_MAX, -1);
		// ESP32-S3 N16R8: GPIO 22..25 do not exist and GPIO 26..37 carry Flash/Octal PSRAM; GPIO 38..39 are valid outputs.
		const isAllowedGpio = (p: number) => (p >= 0 && p <= 21) || (p >= 38 && p <= LOCAL_GPIO_MAX);
		if (!isAllowedGpio(ds) || !isAllowedGpio(shcp) || !isAllowedGpio(stcp)) continue;
		if (ds === shcp || shcp === stcp || ds === stcp) continue;

		seenIds.add(moduleId);
		validModules.push({ moduleId, kindCode: "595", channelCount, pins: [ds, shcp, stcp] });
	}

	let text = `H n=${validModules.length}\n`;
	for (const mod of validModules) {
		text += `H id=${mod.moduleId} kind=${mod.kindCode} ch=${mod.channelCount} p=${mod.pins.join(",")}\n`;
	}
	return text;
};

const buildConditionSuffix = (
	conditions: RuleGuardCondition[] | undefined,
	conditionLogic: ConditionLogic | undefined,
	segmentByPin: Map<number, PinConfig>
): string => {
	if (!Array.isArray(conditions) || conditions.length === 0) return "";

	const items: string[] = [];
	for (const cond of conditions) {
		if (items.length >= MAX_RULE_CONDITIONS_PER_ACTION) break;
		if (!cond || cond.enabled === false) continue;

		const sourcePin = parseManagedPin(cond.sourcePin);
		if (sourcePin === null) continue;

		if (cond.parameter === "digital_input" || cond.parameter === "digital_output") {
			const opCode = cond.expectedState ? 0 : 1;
			items.push(`${sourcePin}:${opCode}:0:0`);
			continue;
		}

		if (cond.parameter === "input_event") {
			const opCode = GENERATED_RULE_CONDITION_OPS.input_event_within;
			const polarityBit = cond.expectedState !== false ? 1 : 0;
			const holdSlot = encodeRuleEventHoldSlot(cond.eventHoldTime);
			const encodedVal = polarityBit | (holdSlot << 1);
			const windowSec = clampInt(cond.windowSec, 1, MAX_RULE_EVENT_WINDOW_SEC, 5);
			items.push(`${sourcePin}:${opCode}:${encodedVal}:${windowSec}`);
			continue;
		}

		const op: MacroAnalogOutputOperator =
			cond.operator ?? (cond.parameter === "analog_output" ? "is_on" : "gt");
		const opCode = RULE_CONDITION_OP_CODE[op] ?? 2;

		if (op === "is_on" || op === "is_off") {
			items.push(`${sourcePin}:${opCode}:0:0`);
			continue;
		}

		const matchedSeg = segmentByPin.get(sourcePin);
		const res =
			cond.parameter === "analog_input"
				? clampInt(matchedSeg?.adcResolution, 8, 12, 12)
				: clampInt(matchedSeg?.pwmResolution, 8, 12, 8);
		const maxScale = (1 << res) - 1;

		const resolveVal = (v: unknown): number => {
			const num = Number(v);
			if (!Number.isFinite(num)) return 0;
			if (cond.unit !== "raw") {
				const pct = Math.min(100, Math.max(0, Math.round(num)));
				return Math.round((pct / 100) * maxScale);
			}
			return clampInt(num, 0, MAX_ANALOG_VALUE, 0);
		};

		const val = resolveVal(cond.value ?? 0);
		const maxVal = op === "between" || op === "outside" ? resolveVal(cond.maxValue ?? val) : 0;
		const low = op === "between" || op === "outside" ? Math.min(val, maxVal) : val;
		const high = op === "between" || op === "outside" ? Math.max(val, maxVal) : 0;
		items.push(`${sourcePin}:${opCode}:${low}:${high}`);
	}

	if (items.length === 0) return "";
	let suffix = ` cnd=${items.join(",")}`;
	if (conditionLogic === "or" && items.length > 1) {
		suffix += " clog=or";
	}
	return suffix;
};

const resolveAnalogTarget = (rawTargetValue: unknown): number | null => {
	if (rawTargetValue === null || rawTargetValue === undefined) return null;
	const num = Number(rawTargetValue);
	if (!Number.isFinite(num) || num < 0) return null;
	return Math.min(MAX_ANALOG_VALUE, Math.round(num));
};

const buildSegmentLine = (seg: PinConfig, pinNum: number, pinState: PinState): string => {
	const ao = clampInt(seg.auto_off ?? seg.autoOffDelay, 0, 86400, 0);
	let line: string;

	if (isAnalogOutputType(seg.type)) {
		const res = clampInt(seg.pwmResolution, 8, 12, 8);
		const freq = clampInt(seg.pwmFrequency, 100, 40000, 5000);
		const maxScale = (1 << res) - 1;

		let val = 0;
		if (typeof pinState.analogValue === "number" && Number.isFinite(pinState.analogValue)) {
			val = clampInt(pinState.analogValue, 0, maxScale, 0);
		} else if (pinState.value === true) {
			val = clampInt(seg.analogValue ?? seg.lastNonZeroValue, 0, maxScale, maxScale);
		} else if (pinState.value === undefined && typeof seg.analogValue === "number") {
			val = clampInt(seg.analogValue, 0, maxScale, 0);
		}

		line = `S id=${seg.id} type=analog_output pin=${pinNum} val=${val} res=${res} freq=${freq} ao=${ao}`;
	} else if (isAnalogInputType(seg.type)) {
		const res = clampInt(seg.adcResolution, 8, 12, 12);
		const maxScale = (1 << res) - 1;
		const sint = clampInt(seg.adcSampleIntervalMs, 50, 60000, 500);
		const delta = clampInt(seg.adcDeltaThreshold, 1, maxScale, Math.min(40, maxScale));
		const ath = clampInt(seg.adcHighThreshold, 0, maxScale, 0);
		const atl = ath === 0 ? 0 : clampInt(seg.adcLowThreshold, 0, ath, 0);

		line = `S id=${seg.id} type=analog_input pin=${pinNum} res=${res} sint=${sint} delta=${delta} ath=${ath} atl=${atl}`;
	} else {
		const val = (pinState.value ?? seg.state) ? 1 : 0;
		line = `S id=${seg.id} type=${seg.type} pin=${pinNum} val=${val} ao=${ao}`;
	}

	if (seg.rule) {
		const highNeedsWorker = (seg.rule.highActions ?? []).some(isWorkerRuleAction);
		const lowNeedsWorker = (seg.rule.lowActions ?? []).some(isWorkerRuleAction);
		if (highNeedsWorker) line += " wh=1";
		if (lowNeedsWorker) line += " wl=1";

		let workerEnterMask = 0;
		let workerExitMask = 0;
		let workerRangeGuardMask = 0;
		let firmwareRangeIndex = 0;
		(seg.rule.analogRanges ?? []).forEach((range) => {
			if (!range || range.enabled === false || firmwareRangeIndex >= MAX_ANALOG_RANGE_RULES) return;
			const index = firmwareRangeIndex++;
			const rangeHasTimeGuard = hasTimeRangeCondition(range.conditions);
			const enterActions = getRangeActions(range, "enter");
			const exitActions = getRangeActions(range, "exit");
			if (rangeHasTimeGuard) workerRangeGuardMask |= (1 << index);
			if (enterActions.length > 0 && (rangeHasTimeGuard || enterActions.some((action) => action.actionKind === "http" || action.actionKind === "notify"))) {
				workerEnterMask |= (1 << index);
			}
			if (exitActions.length > 0 && (rangeHasTimeGuard || exitActions.some((action) => action.actionKind === "http" || action.actionKind === "notify"))) {
				workerExitMask |= (1 << index);
			}
		});
		if (workerEnterMask) line += ` we=${workerEnterMask}`;
		if (workerExitMask) line += ` wx=${workerExitMask}`;
		if (workerRangeGuardMask) line += ` wrg=${workerRangeGuardMask}`;
	}

	const isModuleChannel =
		seg.moduleId !== undefined &&
		seg.moduleId !== null &&
		seg.moduleChannel !== undefined &&
		seg.moduleChannel !== null &&
		Number(seg.moduleId) >= 1 &&
		Number(seg.moduleChannel) >= 0;

	if (isModuleChannel && pinNum >= VIRTUAL_PIN_MIN) {
		const modId = clampInt(seg.moduleId, 1, MAX_HW_MODULES, 1);
		const modCh = clampInt(seg.moduleChannel, 0, 31, 0);
		line += ` mod=${modId} ch=${modCh}`;
	} else {
		const isVirtual = seg.isVirtual === true || pinNum >= VIRTUAL_PIN_MIN;
		const nodeId = clampInt(seg.nodeId, 0, MAX_AUX_NODES, 0);
		const remotePin = parseManagedPin(seg.remotePin);
		if (isVirtual && pinNum >= VIRTUAL_PIN_MIN && nodeId >= 1 && remotePin !== null && remotePin <= LOCAL_GPIO_MAX) {
			line += ` virt=1 node=${nodeId} rpin=${remotePin}`;
		}
	}

	return line + "\n";
};

const buildEffectSuffix = (effect: RuleEffectConfig | undefined, isAnalogTarget: boolean): string => {
	const fxType = effect?.type === "fade" && isAnalogTarget ? 1 : 0;
	const intervalMs = clampInt(effect?.intervalMs, 100, 30000, fxType === 1 ? 2000 : 1000);
	const repeatCount = clampInt(effect?.repeatCount, 0, 250, 0);
	const minPercent = clampInt(effect?.minPercent, 0, 100, 0);
	const maxPercentRaw = effect?.maxPercent;
	const maxPercent =
		maxPercentRaw === null || maxPercentRaw === undefined || Number(maxPercentRaw) === 255
			? 255
			: clampInt(maxPercentRaw, minPercent, 100, 100);
	const endBehavior = effect?.endBehavior === "off" ? 1 : effect?.endBehavior === "on" ? 2 : 0;
	return ` fx=${fxType} fxi=${intervalMs} fxr=${repeatCount} fxmn=${minPercent} fxmx=${maxPercent} fxe=${endBehavior}`;
};

const buildDigitalRuleActionLine = (
	prefix: "RH" | "RL",
	act: RuleAction,
	segmentByPin: Map<number, PinConfig>,
	sourcePin: number,
	actionIndex: number
): string => {
	const workerOnly = isWorkerRuleAction(act);
	const targetPin = parseManagedPin(act.targetPin) ?? (workerOnly ? sourcePin : null);
	if (targetPin === null) return "";

	const rawHold = Number(act.reqHold ?? act.requiredHoldTime ?? 0);
	const hld = isValidHoldTrigger(rawHold) ? Math.round(rawHold) : 0;
	const atp = clampInt(act.actionType, 0, 2, 0);
	const dly = clampInt(act.delay, 0, 60, 0);
	const analogMode = act.analogMode ?? "set";
	const isEffectMode = analogMode === "effect";
	const usesRelativeMode = analogMode === "step" || analogMode === "power" || isEffectMode;
	const targetVal = usesRelativeMode ? null : resolveAnalogTarget(act.targetValue ?? act.aval);
	const targetSegment = segmentByPin.get(targetPin);
	const isAnalogTarget = isAnalogOutputType(targetSegment?.type ?? "");
	if (!isEffectMode && (usesRelativeMode || targetVal !== null) && !isAnalogTarget) return "";
	if (act.powerToggle === true && analogMode !== "power") return "";
	const targetResolution = clampInt(targetSegment?.pwmResolution, 8, 12, 8);
	const targetMaxDuty = (1 << targetResolution) - 1;
	const actionState = (act.actionState ?? act.actionOn) ? 1 : 0;
	const statePart =
		targetVal !== null
			? `ast=${targetVal > 0 ? 1 : 0} aval=${targetVal}`
			: `ast=${actionState}`;
	const modeCode = isEffectMode ? 3 : analogMode === "step" ? 1 : analogMode === "power" ? 2 : 0;
	const stepBound = act.stepUnit === "raw" ? targetMaxDuty : 100;
	const stepDelta = clampInt(act.stepDelta, -stepBound, stepBound, 0);
	const stepUnit = act.stepUnit === "raw" ? 1 : 0;
	const powerToggle = act.powerToggle === true ? 1 : 0;
	const modePart = `am=${modeCode} sd=${stepDelta} su=${stepUnit} pt=${powerToggle}${isEffectMode ? buildEffectSuffix(act.effectConfig, isAnalogTarget) : ""
		}`;

	const condSuffix = buildConditionSuffix(act.conditions, act.conditionLogic, segmentByPin);
	const workerPart = workerOnly
		? ` w=1 ix=${actionIndex}${hasTimeRangeCondition(act.conditions) ? " wt=1" : ""}`
		: "";
	return `${prefix} tgt=${targetPin} hld=${hld} ${statePart} atp=${atp} dly=${dly} ${modePart}${workerPart}${condSuffix}\n`;
};

const getAnalogRangeActions = (
	range: AnalogRangeRule,
	edge: "enter" | "exit"
): NonNullable<AnalogRangeRule["onEnterActions"]> => {
	const hasEdgeArrays =
		Array.isArray(range.onEnterActions) || Array.isArray(range.onExitActions);
	if (hasEdgeArrays) {
		return edge === "enter" ? (range.onEnterActions ?? []) : (range.onExitActions ?? []);
	}

	const legacyEdge =
		range.triggerMode === 1 || range.triggerMode === "exit" ? "exit" : "enter";
	if (legacyEdge !== edge || range.targetPin === undefined || range.targetPin === null) return [];
	return [{
		targetPin: range.targetPin,
		actionState: range.actionState ?? range.actionOn ?? true,
		targetValue: range.targetValue ?? range.aval,
		actionType: range.actionType,
		delay: range.delay,
		analogMode: range.analogMode,
		stepDelta: range.stepDelta,
		stepUnit: range.stepUnit,
		powerToggle: range.powerToggle,
	}];
};

const buildAnalogRangeRuleLines = (
	range: AnalogRangeRule,
	rangeId: number,
	maxAdcScale: number,
	segmentByPin: Map<number, PinConfig>
): string => {
	if (!range || range.enabled === false) return "";

	const rawMin = clampInt(range.minValue, 0, maxAdcScale, 0);
	const rawMax = clampInt(range.maxValue, 0, maxAdcScale, maxAdcScale);
	const minVal = Math.min(rawMin, rawMax);
	const maxVal = Math.max(rawMin, rawMax);
	const hyst = clampInt(range.hysteresis, 0, Math.floor(maxAdcScale / 2), 0);
	const workerRangeGuard = hasTimeRangeCondition(range.conditions);
	// buildConditionSuffix already omits time_range entries (they have no GPIO source pin),
	// while preserving every locally evaluable guard beside the Worker-owned time guard.
	const condSuffix = buildConditionSuffix(range.conditions, range.conditionLogic, segmentByPin);
	const triggerBootPart = range.triggerOnBoot === true ? " tb=1" : "";
	let lines = `RG rid=${rangeId} min=${minVal} max=${maxVal} hyst=${hyst}${triggerBootPart}${condSuffix}\n`;

	for (const edge of ["enter", "exit"] as const) {
		if (workerRangeGuard) continue;
		const actions = getAnalogRangeActions(range, edge).slice(0, MAX_ANALOG_RANGE_ACTIONS_PER_EDGE);
		for (const action of actions) {
			if (action.actionKind === "http" || action.actionKind === "notify") continue;
			const targetPin = parseManagedPin(action.targetPin);
			if (targetPin === null) continue;

			const targetSegment = segmentByPin.get(targetPin);
			const isAnalogTarget = isAnalogOutputType(targetSegment?.type ?? "");
			const analogMode = action.analogMode ?? "set";
			const isEffectMode = analogMode === "effect";
			const usesRelativeMode = analogMode === "step" || analogMode === "power" || isEffectMode;
			const rawTargetValue = usesRelativeMode ? null : resolveAnalogTarget(action.targetValue ?? action.aval);
			if (!isEffectMode && (usesRelativeMode || rawTargetValue !== null) && !isAnalogTarget) continue;
			if (action.powerToggle === true && analogMode !== "power") continue;
			const targetResolution = clampInt(targetSegment?.pwmResolution, 8, 12, 8);
			const targetMaxDuty = (1 << targetResolution) - 1;
			const actionState = action.actionState ?? action.actionOn ?? true;
			const targetValue = isAnalogTarget && !usesRelativeMode
				? clampInt(rawTargetValue ?? (actionState ? Math.round(targetMaxDuty * 0.5) : 0), 0, targetMaxDuty, 0)
				: null;
			const statePart = targetValue !== null
				? `aval=${targetValue}`
				: `ast=${actionState ? 1 : 0}`;
			const modeCode = isEffectMode ? 3 : analogMode === "step" ? 1 : analogMode === "power" ? 2 : 0;
			const stepBound = action.stepUnit === "raw" ? targetMaxDuty : 100;
			const stepDelta = clampInt(action.stepDelta, -stepBound, stepBound, 0);
			const stepUnit = action.stepUnit === "raw" ? 1 : 0;
			const powerToggle = action.powerToggle === true ? 1 : 0;
			const modePart = `am=${modeCode} sd=${stepDelta} su=${stepUnit} pt=${powerToggle}${isEffectMode ? buildEffectSuffix(action.effectConfig, isAnalogTarget) : ""
				}`;
			const atp = clampInt(action.actionType, 0, 2, 0);
			const dly = atp > 0
				? clampInt(action.delay, 1, 60, 5)
				: clampInt(action.delay, 0, 60, 0);

			lines += `RA rid=${rangeId} edge=${edge} tgt=${targetPin} ${statePart} atp=${atp} dly=${dly} ${modePart}\n`;
		}
	}

	if (!workerRangeGuard) {
		const proportionalActions = Array.isArray(range.proportionalActions)
			? range.proportionalActions.slice(0, MAX_ANALOG_RANGE_PROPORTIONAL_ACTIONS)
			: [];
		for (const prop of proportionalActions) {
			if (!prop) continue;
			const targetPin = parseManagedPin(prop.targetPin);
			if (targetPin === null) continue;
			const targetSegment = segmentByPin.get(targetPin);
			if (!isAnalogOutputType(targetSegment?.type ?? "")) continue;
			const targetResolution = clampInt(targetSegment?.pwmResolution, 8, 12, 8);
			const targetMaxDuty = (1 << targetResolution) - 1;
			const isRaw = prop.unit === "raw";
			const maxBound = isRaw ? targetMaxDuty : 100;
			const outMin = clampInt(prop.outMin, 0, maxBound, 0);
			const outMax = clampInt(prop.outMax, 0, maxBound, maxBound);
			const unitCode = isRaw ? 1 : 0;
			lines += `RP rid=${rangeId} tgt=${targetPin} min=${outMin} max=${outMax} unit=${unitCode}\n`;
		}
	}

	return lines;
};

const buildRuleLines = (seg: PinConfig, segmentByPin: Map<number, PinConfig>): string => {
	if (!seg.rule) return "";
	let lines = "";

	const sourcePin = parseManagedPin(seg.pin) ?? 0;
	for (const [index, act] of (seg.rule.highActions ?? []).slice(0, MAX_RULE_ACTIONS_PER_SIDE).entries()) {
		lines += buildDigitalRuleActionLine("RH", act, segmentByPin, sourcePin, index);
	}
	for (const [index, act] of (seg.rule.lowActions ?? []).slice(0, MAX_RULE_ACTIONS_PER_SIDE).entries()) {
		lines += buildDigitalRuleActionLine("RL", act, segmentByPin, sourcePin, index);
	}

	if (isAnalogInputType(seg.type) && Array.isArray(seg.rule.analogRanges)) {
		const res = clampInt(seg.adcResolution, 8, 12, 12);
		const maxAdcScale = (1 << res) - 1;
		let count = 0;
		for (const range of seg.rule.analogRanges) {
			if (count >= MAX_ANALOG_RANGE_RULES) break;
			const rangeLines = buildAnalogRangeRuleLines(range, count, maxAdcScale, segmentByPin);
			if (rangeLines) {
				lines += rangeLines;
				count++;
			}
		}
	}

	return lines;
};

/**
 * ساخت متن فرمت ESP_CFG_V2 برای ارسال به میکروکنترلر.
 * وضعیت همه پین‌ها به‌صورت موازی از Durable Object خوانده می‌شود.
 */
export async function buildEspConfigText(env: Env, value: string | null): Promise<string> {
	const parsed = JSON.parse(value ?? "{}");
	const data = parsed?.payload ?? parsed ?? {};
	const segmentDefinitions = data.segments_definition ?? data.segments;
	const rawSegments: PinConfig[] = Array.isArray(segmentDefinitions) ? segmentDefinitions : [];

	const activeSegments: Array<{ seg: PinConfig; pinNum: number }> = [];
	const segmentByPin = new Map<number, PinConfig>();

	for (const seg of rawSegments) {
		if (!seg || seg.type === "placeholder") continue;
		const pinNum = parseManagedPin(seg.pin);
		if (pinNum === null || !seg.id || !seg.type) continue;
		activeSegments.push({ seg, pinNum });
		segmentByPin.set(pinNum, seg);
	}

	const pinStates = await Promise.all(
		activeSegments.map(async ({ pinNum }) => {
			try {
				const stub = env.MY_DURABLE_OBJECT.get(
					env.MY_DURABLE_OBJECT.idFromName("pin_" + pinNum)
				);
				return (await (stub as any).getState()) as PinState;
			} catch {
				return {} as PinState;
			}
		})
	);

	let text = "ESP_CFG_V2\n";
	text += buildAuxNodeLines(data.auxNodes ?? data.aux_nodes);
	text += buildHwModuleLines(data.hwModules ?? data.hw_modules);
	if (Array.isArray(segmentDefinitions)) {
		text += `C n=${activeSegments.length}\n`;
	}

	const encodeValue = (v: string): string => encodeURIComponent(v);

	if (data.mqtt) {
		const m = data.mqtt;
		if (m.broker_host && m.base_topic) {
			text += `M h=${encodeValue(m.broker_host)} p=${m.broker_port || 1883} t=${encodeValue(m.base_topic)} q=${m.qos ?? 1}`;
			const mqttUser = m.username ?? m.user;
			const mqttPass = m.password ?? m.pass;
			if (typeof mqttUser === "string" && mqttUser.length > 0) {
				text += ` u=${encodeValue(mqttUser)}`;
			}
			if (typeof mqttPass === "string" && mqttPass.length > 0) {
				text += ` pw=${encodeValue(mqttPass)}`;
			}
			text += "\n";
		}
	}

	if (data.wifi && Array.isArray(data.wifi.networks)) {
		text += "W n=1\n";
		for (const net of data.wifi.networks.slice(0, 5)) {
			if (net?.ssid) {
				text += `W s=${encodeValue(net.ssid)} p=${encodeValue(net.password ?? "")}\n`;
			}
		}
	}

	const accessPoint = data.wifi?.access_point;
	const mdnsHost = data.wifi?.mdns_host ?? data.mdnsHost ?? data.device?.mdns_host;
	if (accessPoint && typeof accessPoint.ssid === "string" && typeof accessPoint.password === "string") {
		text += `A s=${encodeValue(accessPoint.ssid)} p=${encodeValue(accessPoint.password)}`;
		if (typeof mdnsHost === "string" && mdnsHost.trim().length > 0) {
			text += ` m=${encodeValue(mdnsHost.trim())}`;
		}
		text += "\n";
	} else if (typeof mdnsHost === "string" && mdnsHost.trim().length > 0) {
		text += `N m=${encodeValue(mdnsHost.trim())}\n`;
	}

	for (let i = 0; i < activeSegments.length; i++) {
		const { seg, pinNum } = activeSegments[i];
		text += buildSegmentLine(seg, pinNum, pinStates[i] ?? {});
		text += buildRuleLines(seg, segmentByPin);
	}

	return text;
}

