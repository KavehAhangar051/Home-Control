/**
 * @file types.ts
 * تعریف تمام type ها و interface های مشترک worker
 */

/** -1=دابل‌کلیک، 0=فوری، 3/5/10=نگه‌داشتن (ثانیه)، -100..-30000=تکرار پیوسته (-میلی‌ثانیه) */
export type DigitalHoldTime = -1 | 0 | 3 | 5 | 10 | number;
export type RuleActionType = 0 | 1 | 2;
export type AnalogRangeTriggerMode = 0 | 1;
export type ConditionLogic = "and" | "or";

export type MacroNumericOperator = "gt" | "gte" | "lt" | "lte" | "eq" | "between" | "outside";
export type MacroAnalogOutputOperator = "is_on" | "is_off" | MacroNumericOperator;

export interface RuleGuardCondition {
	enabled?: boolean;
	parameter: "time_range" | "digital_input" | "analog_input" | "digital_output" | "analog_output" | "input_event";
	sourcePin?: string | number;
	startTime?: string;
	endTime?: string;
	timeMode?: "inside" | "outside";
	days?: number[];
	timeZone?: string;
	expectedState?: boolean;
	eventHoldTime?: DigitalHoldTime | number;
	windowSec?: number;
	operator?: MacroAnalogOutputOperator;
	unit?: "raw" | "percent";
	value?: number;
	maxValue?: number;
}

export type LightingEffectType = "blink" | "fade";
export type LightingEffectEndBehavior = "restore" | "off" | "on";

export interface RuleEffectConfig {
	type: LightingEffectType;
	intervalMs: number;
	repeatCount?: number;
	minPercent?: number;
	maxPercent?: number | null;
	endBehavior?: LightingEffectEndBehavior;
}

/** یک اکشن قابل اجرا بر روی پین هدف (پشتیبانی از حالت دیجیتال، دابل‌کلیک، PWM و افکت روشنایی) */
export interface RuleAction {
	targetPin: string | number;
	actionKind?: "segment" | "http" | "notify";
	httpRequest?: MacroHttpRequestConfig;
	notifyMessage?: string;
	notifyTone?: "info" | "success" | "warning" | "error";
	analogMode?: "set" | "step" | "power" | "effect";
	stepDelta?: number;
	stepUnit?: "percent" | "raw";
	powerToggle?: boolean;
	effectConfig?: RuleEffectConfig;
	requiredHoldTime?: DigitalHoldTime | number;
	reqHold?: DigitalHoldTime | number;
	actionState?: boolean;
	actionOn?: boolean;
	actionType?: RuleActionType | number;
	delay?: number;
	targetValue?: number | null;
	aval?: number;
	conditions?: RuleGuardCondition[];
	conditionLogic?: ConditionLogic;
}

/** An ordered action executed on one edge of an analog input range. */
export interface AnalogRangeAction {
	targetPin: string | number;
	actionKind?: "segment" | "http" | "notify";
	httpRequest?: MacroHttpRequestConfig;
	notifyMessage?: string;
	notifyTone?: "info" | "success" | "warning" | "error";
	analogMode?: "set" | "step" | "power" | "effect";
	stepDelta?: number;
	stepUnit?: "percent" | "raw";
	powerToggle?: boolean;
	effectConfig?: RuleEffectConfig;
	actionState?: boolean;
	actionOn?: boolean;
	targetValue?: number | null;
	aval?: number;
	actionType?: RuleActionType | number;
	delay?: number;
}

export interface AnalogRangeProportionalAction {
	id?: string;
	targetPin: string | number;
	outMin: number;
	outMax: number;
	unit?: "percent" | "raw";
}

/** One analog input range with independent enter/exit action batches. */
export interface AnalogRangeRule {
	minValue: number;
	maxValue: number;
	hysteresis?: number;
	onEnterActions?: AnalogRangeAction[];
	onExitActions?: AnalogRangeAction[];
	proportionalActions?: AnalogRangeProportionalAction[];
	enabled?: boolean;
	triggerOnBoot?: boolean;
	conditions?: RuleGuardCondition[];
	conditionLogic?: ConditionLogic;
	/** Legacy single-action fields retained for older persisted configurations. */
	triggerMode?: AnalogRangeTriggerMode | "enter" | "exit" | number;
	targetPin?: string | number;
	actionState?: boolean;
	actionOn?: boolean;
	targetValue?: number | null;
	aval?: number;
	analogMode?: "set" | "step" | "power" | "effect";
	stepDelta?: number;
	stepUnit?: "percent" | "raw";
	powerToggle?: boolean;
	effectConfig?: RuleEffectConfig;
	actionType?: RuleActionType | number;
	delay?: number;
}

/** قانون مرتبط با یک پین (اکشن‌های high/low و بازه‌های آنالوگ) */
export interface PinRule {
	active?: boolean;
	highActions?: RuleAction[];
	lowActions?: RuleAction[];
	analogRanges?: AnalogRangeRule[];
}

import { GENERATED_AUX_CHIP_CODES } from "./utils/binaryProtocol.generated";

export type AuxChipType =
	| "unknown"
	| "esp8266_01"
	| "esp8266_12"
	| "esp32"
	| "esp32_c3"
	| "esp32_s3";

export const AUX_CHIP_CODE_MAP: Readonly<Record<AuxChipType, number>> = GENERATED_AUX_CHIP_CODES;

/** تنظیمات یک برد کمکی ESP (فاز 1 سگمنت‌های مجازی) */
export interface AuxNodeConfig {
	nodeId?: number;
	id?: number;
	name?: string;
	mac: string;
	pinCapacity: number;
	chipType?: AuxChipType | number;
	groupName?: string;
	online?: boolean;
}

/** نوع ماژول سخت‌افزاری چندپایه */
export type HwModuleKind = "shift_register_74hc595";

/** تنظیمات پایه‌های کنترلی شیفت‌رجیستر 74HC595 */
export interface HwModulePinsConfig {
	data: number;
	clock: number;
	latch: number;
}

/** تنظیمات یک ماژول سخت‌افزاری آماده (شیفت‌رجیستر و ...) */
export interface HwModuleConfig {
	id: string;
	moduleId: number;
	kind: HwModuleKind;
	title: string;
	groupName: string;
	chipCount: number;
	channelCount: number;
	pins: HwModulePinsConfig;
}

/** تنظیمات یک پین در کانفیگ اصلی */
export interface PinConfig {
	id: string;
	type: string;
	pin: string | number;
	group?: string;
	extraGroups?: string[];
	state?: boolean;
	auto_off?: number;
	autoOffDelay?: number;
	analogValue?: number;
	lastNonZeroValue?: number;
	pwmResolution?: number;
	pwmFrequency?: number;
	adcResolution?: number;
	adcSampleIntervalMs?: number;
	adcDeltaThreshold?: number;
	adcHighThreshold?: number;
	adcLowThreshold?: number;
	isVirtual?: boolean;
	nodeId?: number;
	remotePin?: number;
	moduleId?: number;
	moduleChannel?: number;
	rule?: PinRule;
}

/** وضعیت ذخیره‌شده یک پین در Durable Object */
export interface PinState {
	value?: boolean;
	analogValue?: number;
	lastNonZeroValue?: number;
	resolution?: number;
}

/** یک اتوماسیون زمانبندی‌شده */
export interface Automation {
	id: string;
	title?: string;
	time: string;
	days: number[];
	enabled: boolean;
	repeatCount?: number;
	targetTimestamp?: number;
	intervalMinutes?: number;
	conditionType?: "time" | "weather";
	city?: string;
	temperatureThreshold?: number;
	temperatureCondition?: "greater" | "less";
	segmentConditions?: RuleGuardCondition[];
	segmentConditionLogic?: ConditionLogic;
	actions: Array<{
		actionKind?: "segment" | "notify";
		targetPin?: string;
		targetMacro?: string;
		actionOn?: boolean;
		targetValue?: number | null;
		notifyMessage?: string;
		notifyTone?: "info" | "success" | "warning" | "error";
	}>;
}

/** تنظیمات عملیات HTTP/HTTPS در ماکروها (مثلاً کنترل WLED یا وب‌هوک‌ها) */
export interface MacroHttpRequestConfig {
	label?: string;
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
	url: string;
	contentType?: string;
	headers?: Array<{ key: string; value: string }>;
	body?: string;
	timeoutMs?: number;
}

/** تنظیمات ظاهری و شخصی‌سازی داشبورد ذخیره‌شده در /config */
export interface DashboardPreferences {
	theme_mode: "dark" | "light";
	accent_color_3: string;
	accent_color_4: string;
	dark_blackness?: number;
	light_whiteness?: number;
	font_family?: string;
	animations_enabled?: boolean;
	animations_fps?: number;
	header_animation?: "fade" | "chase";
	header_title?: string;
	header_position?: "top" | "left";
	manual_save_mode?: boolean;
	dashboard_width?: number;
	dashboard_bg_color?: string;
	dashboard_bg_opacity?: number;
	[key: string]: unknown;
}

/** یک ماکرو (دکمه سفارشی) */
export interface Macro {
	id: string;
	title: string;
	icon?: string;
	actions: Array<{
		actionKind?: "segment" | "http" | "notify";
		targetPin: string;
		actionOn: boolean;
		notifyMessage?: string;
		notifyTone?: "info" | "success" | "warning" | "error";
		targetValue?: number | null;
		analogMode?: "set" | "step" | "power";
		stepDelta?: number;
		stepUnit?: "percent" | "raw";
		powerToggle?: boolean;
		httpRequest?: MacroHttpRequestConfig;
	}>;
}

export type CompositeDeviceKind =
	| "thermostat"
	| "smart_door"
	| "rgb_controller"
	| "custom_bundle";

export interface CompositeDevice {
	id: string;
	kind?: CompositeDeviceKind;
	group?: string;
	memberSegmentIds?: string[];
	thermostat?: {
		sensorSegmentId: string;
		outputs: Array<{ segmentId: string }>;
	};
	smartDoor?: {
		sensorSegmentId: string;
		controlSegmentId: string;
		lockSegmentId?: string;
	};
	rgbController?: {
		redSegmentId: string;
		greenSegmentId: string;
		blueSegmentId: string;
		whiteSegmentId?: string;
	};
	customBundle?: {
		memberSegmentIds: string[];
	};
	[key: string]: unknown;
}

export type UserRole = "owner" | "manager" | "member";
export type UserAccountStatus = "active" | "suspended";

export type WorkspaceAccessView =
	| "home"
	| "analytics"
	| "modules"
	| "lighting"
	| "automations"
	| "settings";

export type DeviceAccessMode = "all" | "allowlist" | "denylist";

export interface DeviceAccessPolicy {
	mode: DeviceAccessMode;
	groups: string[];
	segmentIds: string[];
	compositeDeviceIds: string[];
}

export interface UserPermissions {
	allowedViews: WorkspaceAccessView[];
	deviceAccess: DeviceAccessPolicy;
	canControlOutputs: boolean;
	canExecuteMacros: boolean;
	canUseVoiceCommands: boolean;
	canEditHardwareConfig: boolean;
}

export type UserProfileGender =
	| ""
	| "female"
	| "male"
	| "non-binary"
	| "prefer-not-to-say";

export interface UserAccountProfile {
	firstName: string;
	lastName: string;
	displayName: string;
	age: number | null;
	gender: UserProfileGender;
	avatarDataUrl: string | null;
}

export interface AuthUser {
	id: string;
	username: string;
	role: UserRole;
	status: UserAccountStatus;
	profile: UserAccountProfile;
	permissions: UserPermissions;
	createdAt: number;
	updatedAt: number;
	lastLoginAt: number | null;
}

export type AuditEventAction =
	| "auth.bootstrap"
	| "auth.login_success"
	| "auth.login_failed"
	| "auth.logout"
	| "auth.password_changed"
	| "user.created"
	| "user.updated"
	| "user.deleted"
	| "user.password_reset"
	| "device.pin_updated"
	| "device.macro_executed"
	| "access.denied";

export interface AuditLogEntry {
	id: string;
	timestamp: number;
	actorUserId: string | null;
	actorUsername: string;
	actorDisplayName: string;
	actorRole: UserRole | "anonymous";
	action: AuditEventAction;
	target: string;
	allowed: boolean;
	detail: string;
}

export interface UserPreferencesSnapshot {
	version: 1;
	updatedAt?: number;
	[key: string]: unknown;
}

export interface SharedPersonalizationSummary {
	id: string;
	title: string;
	authorDisplayName: string;
	createdAt: number;
	updatedAt: number;
	isOwner: boolean;
}

export interface SharedPersonalizationRecord extends SharedPersonalizationSummary {
	snapshot: UserPreferencesSnapshot;
}

