/**
 * @file utils/rbac.ts
 * Server-side permission normalization, pin/device/macro authorization checks,
 * and config sanitization matching Home-Control-Dashboard/features/auth/core/permissions.ts.
 */

import type {
	AuthUser,
	CompositeDevice,
	DeviceAccessMode,
	DeviceAccessPolicy,
	Macro,
	PinConfig,
	UserPermissions,
	UserRole,
	WorkspaceAccessView,
} from "../types";

export const ALL_WORKSPACE_ACCESS_VIEWS: readonly WorkspaceAccessView[] = [
	"home",
	"analytics",
	"modules",
	"lighting",
	"automations",
	"settings",
] as const;

const VALID_VIEWS_SET = new Set<string>(ALL_WORKSPACE_ACCESS_VIEWS);

export function createOwnerPermissions(): UserPermissions {
	return {
		allowedViews: [...ALL_WORKSPACE_ACCESS_VIEWS],
		deviceAccess: {
			mode: "all",
			groups: [],
			segmentIds: [],
			compositeDeviceIds: [],
		},
		canControlOutputs: true,
		canExecuteMacros: true,
		canUseVoiceCommands: true,
		canEditHardwareConfig: true,
	};
}

export function createDefaultPermissionsForRole(role: UserRole): UserPermissions {
	if (role === "owner") {
		return createOwnerPermissions();
	}
	if (role === "manager") {
		return {
			allowedViews: ["home", "analytics", "lighting", "automations"],
			deviceAccess: {
				mode: "all",
				groups: [],
				segmentIds: [],
				compositeDeviceIds: [],
			},
			canControlOutputs: true,
			canExecuteMacros: true,
			canUseVoiceCommands: true,
			canEditHardwareConfig: false,
		};
	}
	return {
		allowedViews: ["home", "lighting"],
		deviceAccess: {
			mode: "all",
			groups: [],
			segmentIds: [],
			compositeDeviceIds: [],
		},
		canControlOutputs: true,
		canExecuteMacros: true,
		canUseVoiceCommands: false,
		canEditHardwareConfig: false,
	};
}

function dedupeTrimmedStrings(values?: readonly unknown[]): string[] {
	if (!Array.isArray(values) || values.length === 0) return [];
	const seen = new Set<string>();
	const out: string[] = [];
	for (const val of values) {
		if (typeof val !== "string") continue;
		const clean = val.trim();
		if (clean && !seen.has(clean)) {
			seen.add(clean);
			out.push(clean);
		}
	}
	return out;
}

function normalizeDeviceAccessMode(mode?: unknown): DeviceAccessMode {
	if (mode === "allowlist" || mode === "denylist") return mode;
	return "all";
}

function normalizeDeviceAccessPolicy(raw?: Partial<DeviceAccessPolicy>): DeviceAccessPolicy {
	const mode = normalizeDeviceAccessMode(raw?.mode);
	if (mode === "all") {
		return {
			mode: "all",
			groups: [],
			segmentIds: [],
			compositeDeviceIds: [],
		};
	}
	return {
		mode,
		groups: dedupeTrimmedStrings(raw?.groups),
		segmentIds: dedupeTrimmedStrings(raw?.segmentIds),
		compositeDeviceIds: dedupeTrimmedStrings(raw?.compositeDeviceIds),
	};
}

export function normalizeUserPermissions(
	raw: Partial<UserPermissions> | undefined,
	role: UserRole
): UserPermissions {
	if (role === "owner") {
		return createOwnerPermissions();
	}
	const defaults = createDefaultPermissionsForRole(role);
	const rawViews = Array.isArray(raw?.allowedViews) ? raw.allowedViews : defaults.allowedViews;
	const viewsSet = new Set<WorkspaceAccessView>(["home"]);
	for (const candidate of rawViews) {
		if (typeof candidate === "string" && VALID_VIEWS_SET.has(candidate)) {
			viewsSet.add(candidate as WorkspaceAccessView);
		}
	}
	const allowedViews: WorkspaceAccessView[] = [];
	for (const view of ALL_WORKSPACE_ACCESS_VIEWS) {
		if (viewsSet.has(view)) {
			allowedViews.push(view);
		}
	}
	return {
		allowedViews,
		deviceAccess: normalizeDeviceAccessPolicy(raw?.deviceAccess ?? defaults.deviceAccess),
		canControlOutputs:
			typeof raw?.canControlOutputs === "boolean"
				? raw.canControlOutputs
				: defaults.canControlOutputs,
		canExecuteMacros:
			typeof raw?.canExecuteMacros === "boolean"
				? raw.canExecuteMacros
				: defaults.canExecuteMacros,
		canUseVoiceCommands:
			typeof raw?.canUseVoiceCommands === "boolean"
				? raw.canUseVoiceCommands
				: defaults.canUseVoiceCommands,
		canEditHardwareConfig:
			typeof raw?.canEditHardwareConfig === "boolean"
				? raw.canEditHardwareConfig
				: defaults.canEditHardwareConfig,
	};
}

export function resolveSegmentGroup(group: unknown): string {
	return typeof group === "string" && group.trim() ? group.trim() : "عمومی";
}

function resolveSegmentGroups(segment: { group?: unknown; extraGroups?: unknown }): string[] {
	const primary = resolveSegmentGroup(segment.group);
	const groups = [primary];
	if (Array.isArray(segment.extraGroups)) {
		for (const item of segment.extraGroups) {
			if (typeof item !== "string") continue;
			const trimmed = item.trim();
			if (trimmed && !groups.includes(trimmed)) {
				groups.push(trimmed);
			}
		}
	}
	return groups;
}

export function getCompositeDeviceMemberIds(device: CompositeDevice): string[] {
	if (device.kind === "thermostat" && device.thermostat) {
		const ids: string[] = [];
		if (device.thermostat.sensorSegmentId) ids.push(device.thermostat.sensorSegmentId);
		for (const out of device.thermostat.outputs ?? []) {
			if (out?.segmentId && !ids.includes(out.segmentId)) ids.push(out.segmentId);
		}
		return ids;
	}
	if (device.kind === "smart_door" && device.smartDoor) {
		const ids: string[] = [];
		if (device.smartDoor.sensorSegmentId) ids.push(device.smartDoor.sensorSegmentId);
		if (device.smartDoor.controlSegmentId && !ids.includes(device.smartDoor.controlSegmentId)) {
			ids.push(device.smartDoor.controlSegmentId);
		}
		if (device.smartDoor.lockSegmentId && !ids.includes(device.smartDoor.lockSegmentId)) {
			ids.push(device.smartDoor.lockSegmentId);
		}
		return ids;
	}
	if (device.kind === "rgb_controller" && device.rgbController) {
		const ids: string[] = [];
		for (const segId of [
			device.rgbController.redSegmentId,
			device.rgbController.greenSegmentId,
			device.rgbController.blueSegmentId,
			device.rgbController.whiteSegmentId,
		]) {
			if (segId && !ids.includes(segId)) ids.push(segId);
		}
		return ids;
	}
	if (device.customBundle?.memberSegmentIds) {
		return [...device.customBundle.memberSegmentIds];
	}
	return Array.isArray(device.memberSegmentIds) ? [...device.memberSegmentIds] : [];
}

export function canViewSegment(
	user: AuthUser | null | undefined,
	segment: { id: string; group?: unknown; extraGroups?: unknown }
): boolean {
	if (!user || user.status !== "active") return false;
	if (user.role === "owner") return true;
	const policy = user.permissions.deviceAccess;
	if (policy.mode === "all") return true;
	const groupNames = resolveSegmentGroups(segment);
	const matchesSegment = policy.segmentIds.includes(segment.id);
	const matchesGroup = groupNames.some((g) => policy.groups.includes(g));
	if (policy.mode === "allowlist") {
		return matchesSegment || matchesGroup;
	}
	return !matchesSegment && !matchesGroup;
}

export function canControlSegment(
	user: AuthUser | null | undefined,
	segment: { id: string; group?: unknown; extraGroups?: unknown }
): boolean {
	if (!canViewSegment(user, segment)) return false;
	if (!user) return false;
	if (user.role === "owner") return true;
	return user.permissions.canControlOutputs;
}

export function canViewCompositeDevice(
	user: AuthUser | null | undefined,
	device: Pick<CompositeDevice, "id" | "group">
): boolean {
	if (!user || user.status !== "active") return false;
	if (user.role === "owner") return true;
	const policy = user.permissions.deviceAccess;
	if (policy.mode === "all") return true;
	const groupName = resolveSegmentGroup(device.group);
	const matchesDevice = policy.compositeDeviceIds.includes(device.id);
	const matchesGroup = policy.groups.includes(groupName);
	if (policy.mode === "allowlist") {
		return matchesDevice || matchesGroup;
	}
	return !matchesDevice && !matchesGroup;
}

export function canControlCompositeDevice(
	user: AuthUser | null | undefined,
	device: Pick<CompositeDevice, "id" | "group">
): boolean {
	if (!canViewCompositeDevice(user, device)) return false;
	if (!user) return false;
	if (user.role === "owner") return true;
	return user.permissions.canControlOutputs;
}

export function canControlPinForUser(
	user: AuthUser | null | undefined,
	pin: string,
	segments: readonly (PinConfig & { group?: unknown })[],
	compositeDevices: readonly CompositeDevice[]
): boolean {
	if (!user || user.status !== "active") return false;
	if (user.role === "owner") return true;
	if (!user.permissions.canControlOutputs) return false;

	const normalizedPin = String(pin);
	let matchedAnySegment = false;
	for (const seg of segments) {
		if (!seg || String(seg.pin) !== normalizedPin) continue;
		matchedAnySegment = true;
		if (!canControlSegment(user, seg)) {
			return false;
		}
		for (const device of compositeDevices) {
			if (!device) continue;
			const bindings = getCompositeDeviceMemberIds(device);
			if (bindings.includes(seg.id) && !canControlCompositeDevice(user, device)) {
				return false;
			}
		}
	}

	return matchedAnySegment || user.permissions.deviceAccess.mode === "all";
}

export function canViewPinForUser(
	user: AuthUser | null | undefined,
	pin: string,
	segments: readonly (PinConfig & { group?: unknown })[],
	compositeDevices: readonly CompositeDevice[]
): boolean {
	if (!user || user.status !== "active") return false;
	if (user.role === "owner") return true;
	if (user.permissions.deviceAccess.mode === "all") return true;

	const normalizedPin = String(pin);
	let matchedAnySegment = false;
	for (const seg of segments) {
		if (!seg || String(seg.pin) !== normalizedPin) continue;
		matchedAnySegment = true;
		if (!canViewSegment(user, seg)) return false;
		for (const device of compositeDevices) {
			if (!device) continue;
			const bindings = getCompositeDeviceMemberIds(device);
			if (bindings.includes(seg.id) && !canViewCompositeDevice(user, device)) {
				return false;
			}
		}
	}
	return matchedAnySegment;
}

export function canExecuteMacroForUser(
	user: AuthUser | null | undefined,
	macro: Macro,
	segments: readonly (PinConfig & { group?: unknown })[],
	compositeDevices: readonly CompositeDevice[]
): boolean {
	if (!user || user.status !== "active") return false;
	if (user.role === "owner") return true;
	if (!user.permissions.canExecuteMacros || !user.permissions.canControlOutputs) return false;
	for (const action of macro.actions ?? []) {
		if (action.actionKind === "http") {
			if (!user.permissions.canEditHardwareConfig) return false;
			continue;
		}
		if (
			action.targetPin !== undefined &&
			action.targetPin !== null &&
			String(action.targetPin) !== "" &&
			!canControlPinForUser(user, String(action.targetPin), segments, compositeDevices)
		) {
			return false;
		}
	}
	return true;
}

export function filterVisibleGroupsForUser(
	user: AuthUser | null | undefined,
	groupsOrder: readonly string[],
	segments: readonly (PinConfig & { group?: unknown })[],
	compositeDevices: readonly CompositeDevice[]
): string[] {
	if (!user || user.status !== "active") return [];
	if (user.role === "owner" || user.permissions.deviceAccess.mode === "all") {
		return [...groupsOrder];
	}
	const visibleGroups = new Set<string>();
	for (const seg of segments) {
		if (seg && canViewSegment(user, seg)) {
			for (const g of resolveSegmentGroups(seg)) {
				visibleGroups.add(g);
			}
		}
	}
	for (const dev of compositeDevices) {
		if (dev && canViewCompositeDevice(user, dev)) {
			visibleGroups.add(resolveSegmentGroup(dev.group));
		}
	}
	return groupsOrder.filter((g) => visibleGroups.has(g));
}

export function extractConfigSegmentsAndDevices(configData: Record<string, unknown>): {
	segments: Array<PinConfig & { group?: unknown }>;
	compositeDevices: CompositeDevice[];
} {
	const container =
		configData?.payload && typeof configData.payload === "object"
			? (configData.payload as Record<string, unknown>)
			: configData;
	const rawSegments = container?.segments_definition ?? container?.segments;
	const rawComposites = container?.compositeDevices;
	return {
		segments: Array.isArray(rawSegments) ? (rawSegments as Array<PinConfig & { group?: unknown }>) : [],
		compositeDevices: Array.isArray(rawComposites) ? (rawComposites as CompositeDevice[]) : [],
	};
}

function sanitizeConfigContainer(container: Record<string, any>, user: AuthUser): void {
	const rawSegments: Array<PinConfig & { group?: unknown }> = Array.isArray(
		container.segments_definition
	)
		? container.segments_definition
		: Array.isArray(container.segments)
			? container.segments
			: [];

	const rawComposites: CompositeDevice[] = Array.isArray(container.compositeDevices)
		? container.compositeDevices
		: [];

	if (Array.isArray(container.segments_definition)) {
		container.segments_definition = container.segments_definition.filter(
			(seg: any) => seg && canViewSegment(user, seg)
		);
	}
	if (Array.isArray(container.segments)) {
		container.segments = container.segments.filter(
			(seg: any) => seg && canViewSegment(user, seg)
		);
	}
	if (Array.isArray(container.compositeDevices)) {
		container.compositeDevices = container.compositeDevices.filter(
			(dev: any) => dev && canViewCompositeDevice(user, dev)
		);
	}

	const filterGroupList = (list: unknown) => {
		if (!Array.isArray(list)) return list;
		const strGroups = list.filter((g): g is string => typeof g === "string");
		if (strGroups.length === list.length) {
			return filterVisibleGroupsForUser(user, strGroups, rawSegments, rawComposites);
		}
		const allowedNames = new Set(
			filterVisibleGroupsForUser(
				user,
				list.map((g: any) => (typeof g?.name === "string" ? g.name : typeof g?.id === "string" ? g.id : "")).filter(Boolean),
				rawSegments,
				rawComposites
			)
		);
		return list.filter((g: any) => {
			const name = typeof g?.name === "string" ? g.name : typeof g?.id === "string" ? g.id : "";
			return name ? allowedNames.has(name) : false;
		});
	};

	if (container.groups !== undefined) {
		container.groups = filterGroupList(container.groups);
	}
	if (container.groupsOrder !== undefined) {
		container.groupsOrder = filterGroupList(container.groupsOrder);
	}
	if (container.groups_order !== undefined) {
		container.groups_order = filterGroupList(container.groups_order);
	}

	if (Array.isArray(container.macros)) {
		if (!user.permissions.canExecuteMacros) {
			container.macros = [];
		} else {
			container.macros = container.macros.filter((macro: Macro) =>
				canExecuteMacroForUser(user, macro, rawSegments, rawComposites)
			);
		}
	}

	if (!user.permissions.canEditHardwareConfig) {
		delete container.mqttPass;
		delete container.mqttUser;
		delete container.wifi_pass;
		delete container.worker_url;
		delete container.workerUrl;
		if (container.mqtt && typeof container.mqtt === "object") {
			delete container.mqtt.password;
			delete container.mqtt.pass;
			delete container.mqtt.username;
			delete container.mqtt.user;
		}
		if (container.wifi && typeof container.wifi === "object") {
			if (Array.isArray(container.wifi.networks)) {
				container.wifi.networks = container.wifi.networks.map((net: any) =>
					net && typeof net === "object" ? { ssid: net.ssid } : net
				);
			}
			if (container.wifi.access_point && typeof container.wifi.access_point === "object") {
				container.wifi.access_point = { ssid: container.wifi.access_point.ssid };
			}
		}
		if (
			!user.permissions.allowedViews.includes("automations") &&
			!user.permissions.allowedViews.includes("modules") &&
			Array.isArray(container.automations)
		) {
			container.automations = [];
		}
	}
}

export function sanitizeConfigForUser(
	configData: Record<string, any>,
	user: AuthUser
): Record<string, any> {
	if (user.role === "owner") return configData;
	const cloned = structuredClone(configData);
	if (cloned.payload && typeof cloned.payload === "object") {
		sanitizeConfigContainer(cloned.payload, user);
	}
	sanitizeConfigContainer(cloned, user);
	return cloned;
}
