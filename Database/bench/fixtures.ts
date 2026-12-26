/**
 * Shared, deterministic inputs for the benchmarks: a realistic home configuration
 * (local relays, PWM outputs, ADC inputs with range rules, virtual pins on auxiliary
 * nodes, groups, composite devices and macros) and a fake Durable Object binding.
 */

import type { AuthUser, CompositeDevice, Macro, PinConfig, PinState, RuleAction } from "../src/types";

const GROUPS = ["Living room", "Kitchen", "Bedroom", "Bathroom", "Garden", "Garage"];

function relayRule(index: number): PinConfig["rule"] {
	const target = (index + 1) % 24;
	const highActions: RuleAction[] = [
		{ targetPin: target, actionState: true, delay: index % 5 },
		{
			targetPin: 30 + (index % 6),
			analogMode: "set",
			targetValue: 128 + index,
			conditions: [
				{ parameter: "analog_input", sourcePin: 34 + (index % 4), operator: "lt", unit: "percent", value: 40 },
				{ parameter: "digital_input", sourcePin: (index + 2) % 24, expectedState: true },
			],
			conditionLogic: "and",
		},
	];
	const lowActions: RuleAction[] = [{ targetPin: target, actionState: false, reqHold: index % 2 === 0 ? 3 : 0 }];
	return { active: true, highActions, lowActions };
}

function buildSegments(): PinConfig[] {
	const segments: PinConfig[] = [];
	for (let pin = 0; pin < 24; pin++) {
		segments.push({
			id: `relay_${pin}`,
			type: pin % 4 === 3 ? "digital_input" : "gpio_toggle",
			pin,
			group: GROUPS[pin % GROUPS.length],
			state: pin % 2 === 0,
			auto_off: pin % 3 === 0 ? 300 : 0,
			rule: pin % 4 === 3 ? relayRule(pin) : undefined,
		});
	}
	for (let i = 0; i < 6; i++) {
		segments.push({
			id: `dimmer_${i}`,
			type: "analog_output",
			pin: 24 + i,
			group: GROUPS[i % GROUPS.length],
			pwmResolution: 10,
			pwmFrequency: 5000,
			analogValue: 200 * (i + 1),
			lastNonZeroValue: 512,
		});
	}
	for (let i = 0; i < 4; i++) {
		segments.push({
			id: `sensor_${i}`,
			type: "analog_input",
			pin: 34 + i,
			group: GROUPS[i % GROUPS.length],
			adcResolution: 12,
			adcSampleIntervalMs: 500,
			adcDeltaThreshold: 40,
			rule: {
				active: true,
				analogRanges: [
					{
						minValue: 0,
						maxValue: 1200,
						hysteresis: 50,
						onEnterActions: [{ targetPin: 24 + i, analogMode: "set", targetValue: 900 }],
						onExitActions: [{ targetPin: 24 + i, analogMode: "set", targetValue: 0 }],
					},
					{
						minValue: 3000,
						maxValue: 4095,
						hysteresis: 80,
						onEnterActions: [{ targetPin: i, actionState: true }],
						conditions: [{ parameter: "digital_output", sourcePin: i + 1, expectedState: false }],
					},
				],
			},
		});
	}
	for (let i = 0; i < 16; i++) {
		segments.push({
			id: `virtual_${i}`,
			type: "gpio_toggle",
			pin: 40 + i,
			group: GROUPS[(i + 2) % GROUPS.length],
			isVirtual: true,
			nodeId: (i % 4) + 1,
			remotePin: i % 8,
		});
	}
	return segments;
}

function buildCompositeDevices(): CompositeDevice[] {
	return [
		{
			id: "thermostat_living",
			kind: "thermostat",
			group: "Living room",
			thermostat: { sensorSegmentId: "sensor_0", outputs: [{ segmentId: "relay_0" }, { segmentId: "relay_6" }] },
		},
		{
			id: "door_front",
			kind: "smart_door",
			group: "Garage",
			smartDoor: { sensorSegmentId: "relay_3", controlSegmentId: "relay_5", lockSegmentId: "relay_11" },
		},
		{
			id: "rgb_kitchen",
			kind: "rgb_controller",
			group: "Kitchen",
			rgbController: { redSegmentId: "dimmer_1", greenSegmentId: "dimmer_2", blueSegmentId: "dimmer_3" },
		},
	];
}

function buildMacros(): Macro[] {
	return Array.from({ length: 10 }, (_, i) => ({
		id: `macro_${i}`,
		title: `Scene ${i}`,
		actions: Array.from({ length: 6 }, (_, j) => ({
			targetPin: String((i * 3 + j) % 30),
			actionOn: j % 2 === 0,
		})),
	}));
}

export function createHomeConfig(): Record<string, any> {
	return {
		payload: {
			segments_definition: buildSegments(),
			compositeDevices: buildCompositeDevices(),
			macros: buildMacros(),
			groupsOrder: [...GROUPS],
			auxNodes: [1, 2, 3, 4].map((nodeId) => ({
				nodeId,
				mac: `aa:bb:cc:dd:ee:0${nodeId}`,
				pinCapacity: 8,
				chipType: "esp32_c3",
				name: `Node${nodeId}`,
			})),
			automations: [],
			mqtt: { broker_host: "mqtt.example.com", broker_port: 8883, base_topic: "home/esp", username: "user", password: "benchmark-mqtt-password" },
			wifi: {
				networks: [
					{ ssid: "Home WiFi", password: "benchmark-wifi-password-1" },
					{ ssid: "Home WiFi 5G", password: "benchmark-wifi-password-2" },
				],
				access_point: { ssid: "Home-Control", password: "benchmark-setup-password" },
				mdns_host: "home-control",
			},
		},
	};
}

/** `Env` with a `MY_DURABLE_OBJECT` binding whose stubs resolve pin states from memory. */
export function createFakeEnv(): Env {
	const states = new Map<string, PinState>();
	for (let pin = 0; pin < 128; pin++) {
		states.set(`pin_${pin}`, { value: pin % 3 === 0, analogValue: (pin * 97) % 4096, resolution: 12 });
	}
	return {
		MY_DURABLE_OBJECT: {
			idFromName: (name: string) => name,
			get: (id: string) => ({ getState: async () => states.get(id) ?? {} }),
		},
	} as unknown as Env;
}

export function createMemberUser(): AuthUser {
	return {
		id: "user_member",
		username: "member",
		role: "member",
		status: "active",
		profile: { firstName: "", lastName: "", displayName: "Member", age: null, gender: "", avatarDataUrl: null },
		permissions: {
			allowedViews: ["home", "lighting"],
			deviceAccess: {
				mode: "allowlist",
				groups: ["Living room", "Kitchen"],
				segmentIds: ["relay_2", "virtual_4"],
				compositeDeviceIds: ["door_front"],
			},
			canControlOutputs: true,
			canExecuteMacros: true,
			canUseVoiceCommands: false,
			canEditHardwareConfig: false,
		},
		createdAt: 0,
		updatedAt: 0,
		lastLoginAt: null,
	};
}
