import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateAnalogRangeRuleList } from "../features/iot/hooks/achaemenidState/core/segmentOperations.ts";
import {
  deserializeFromCloudflare,
  serializeToCloudflare,
} from "../features/iot/services/cloudflare/mappers.ts";
import {
  buildSegmentCompositeUsageMap,
  buildThermostatHardwareRule,
  collectHiddenCompositeSegmentIds,
  evaluateCompositeDeviceHealth,
  evaluateSmartDoorState,
  evaluateThermostatState,
  getCompositeDevicesForGroup,
  hexToRgbDuties,
  normalizeCompositeDevice,
  normalizeCompositeDeviceList,
  rgbDutiesToColor,
  validateCompositeDeviceDraft,
} from "../features/iot/utils/compositeDevices.ts";

const lm35Interpretation = {
  model: "lm35",
  displayMode: "gauge",
  gaugeTitle: "دمای پذیرایی",
  gaugeUnit: "°C",
  gaugeDecimals: 1,
  gaugeStartAngle: 40,
  gaugeEndAngle: 320,
  gaugeTickCount: 40,
  gaugeRange: {
    min: 0,
    max: 100,
    cutoffs: [
      { id: "c1", value: 18 },
      { id: "c2", value: 28 },
    ],
  },
  lm35Calibration: {
    rawAt0C: 100,
    rawAt100C: 1100,
    points: [],
    applied: null,
  },
};

const sampleSegments = [
  {
    id: "seg-lm35",
    pin: "34",
    title: "سنسور LM35",
    group: "پذیرایی",
    type: "analog_input",
    adcResolution: 12,
    analogInterpretation: lm35Interpretation,
  },
  {
    id: "seg-heater",
    pin: "25",
    title: "رله بخاری",
    group: "پذیرایی",
    type: "gpio_toggle",
    mode: "toggle",
  },
  {
    id: "seg-cooler",
    pin: "26",
    title: "رله کولر",
    group: "پذیرایی",
    type: "gpio_toggle",
    mode: "toggle",
  },
  {
    id: "seg-door-sensor",
    pin: "14",
    title: "سنسور مگنت در",
    group: "حیاط",
    type: "input",
  },
  {
    id: "seg-door-relay",
    pin: "27",
    title: "رله دربازکن",
    group: "حیاط",
    type: "gpio_toggle",
    mode: "push",
  },
  {
    id: "seg-door-lock",
    pin: "12",
    title: "قفل برقی",
    group: "حیاط",
    type: "gpio_toggle",
    mode: "toggle",
  },
  {
    id: "seg-rgb-r",
    pin: "16",
    title: "کانال قرمز",
    group: "پذیرایی",
    type: "analog_output",
    pwmResolution: 8,
  },
  {
    id: "seg-rgb-g",
    pin: "17",
    title: "کانال سبز",
    group: "پذیرایی",
    type: "analog_output",
    pwmResolution: 10,
  },
  {
    id: "seg-rgb-b",
    pin: "18",
    title: "کانال آبی",
    group: "پذیرایی",
    type: "analog_output",
    pwmResolution: 12,
  },
];

const segmentsById = new Map(sampleSegments.map((seg) => [seg.id, seg]));

describe("Composite Smart Devices domain engine", () => {
  it("normalizes and deduplicates composite devices across all 4 kinds", () => {
    const raw = [
      {
        id: "cmp-thermo-1",
        kind: "thermostat",
        title: "  ترموستات پذیرایی  ",
        group: "پذیرایی",
        hideMemberSegments: true,
        thermostat: {
          sensorSegmentId: "seg-lm35",
          outputs: [
            { segmentId: "seg-heater", role: "heating" },
            { segmentId: "seg-heater", role: "cooling" }, // duplicate should be deduped
            { segmentId: "seg-cooler", role: "cooling" },
          ],
          targetTempC: 99, // clamps to 45
          hysteresisC: 0.1, // clamps to 0.5
          mode: "auto",
          syncHardwareRules: true,
        },
      },
      {
        id: "cmp-thermo-1", // duplicate ID should be dropped
        kind: "thermostat",
        title: "تکراری",
        group: "پذیرایی",
        hideMemberSegments: true,
        thermostat: {
          sensorSegmentId: "seg-lm35",
          outputs: [{ segmentId: "seg-heater", role: "heating" }],
          targetTempC: 22,
          hysteresisC: 1,
          mode: "heat",
          syncHardwareRules: false,
        },
      },
      {
        id: "cmp-rgb-bad",
        kind: "rgb_controller",
        title: "RGB نامعتبر",
        group: "پذیرایی",
        hideMemberSegments: true,
        rgbController: {
          redSegmentId: "seg-rgb-r",
          greenSegmentId: "seg-rgb-r", // duplicate channel -> rejected
          blueSegmentId: "seg-rgb-b",
        },
      },
      {
        id: "cmp-door-1",
        kind: "smart_door",
        title: "در هوشمند",
        group: "حیاط",
        hideMemberSegments: true,
        smartDoor: {
          sensorSegmentId: "seg-door-sensor",
          controlSegmentId: "seg-door-relay",
          lockSegmentId: "seg-door-lock",
          activeMeansOpen: true,
          actionMode: "pulse",
        },
      },
    ];

    const list = normalizeCompositeDeviceList(raw);
    assert.equal(list.length, 2);
    assert.equal(list[0].id, "cmp-thermo-1");
    assert.equal(list[0].title, "ترموستات پذیرایی");
    assert.equal(list[0].kind, "thermostat");
    assert.equal(list[0].thermostat.targetTempC, 45);
    assert.equal(list[0].thermostat.hysteresisC, 0.5);
    assert.equal(list[0].thermostat.outputs.length, 2);
    assert.equal(list[1].id, "cmp-door-1");
    assert.equal(normalizeCompositeDevice(raw[2]), null);
  });

  it("validates thermostat, smart door, RGB, and custom bundle drafts against segments", () => {
    const validThermostat = {
      id: "cmp-t1",
      kind: "thermostat",
      title: "ترموستات پذیرایی",
      group: "پذیرایی",
      hideMemberSegments: true,
      thermostat: {
        sensorSegmentId: "seg-lm35",
        outputs: [{ segmentId: "seg-heater", role: "heating" }],
        targetTempC: 23,
        hysteresisC: 1,
        mode: "auto",
        syncHardwareRules: true,
      },
    };
    assert.equal(validateCompositeDeviceDraft(validThermostat, sampleSegments).valid, true);

    const invalidRgb = {
      id: "cmp-rgb-invalid",
      kind: "rgb_controller",
      title: "کنترلر RGB",
      group: "پذیرایی",
      hideMemberSegments: true,
      rgbController: {
        redSegmentId: "seg-rgb-r",
        greenSegmentId: "seg-rgb-r",
        blueSegmentId: "seg-rgb-b",
      },
    };
    assert.equal(validateCompositeDeviceDraft(invalidRgb, sampleSegments).valid, false);

    const validDoor = {
      id: "cmp-d1",
      kind: "smart_door",
      title: "در هوشمند",
      group: "حیاط",
      hideMemberSegments: true,
      smartDoor: {
        sensorSegmentId: "seg-door-sensor",
        controlSegmentId: "seg-door-relay",
        activeMeansOpen: true,
        actionMode: "pulse",
      },
    };
    assert.equal(validateCompositeDeviceDraft(validDoor, sampleSegments).valid, true);

    const invalidBundle = {
      id: "cmp-b1",
      kind: "custom_bundle",
      title: "بسته ناقص",
      group: "پذیرایی",
      hideMemberSegments: true,
      customBundle: {
        memberSegmentIds: ["seg-heater"],
      },
    };
    assert.equal(validateCompositeDeviceDraft(invalidBundle, sampleSegments).valid, false);
  });

  it("evaluates thermostat hysteresis deadband and compiles ESP32 AnalogRangeRules", () => {
    const thermostat = {
      id: "cmp-thermo",
      kind: "thermostat",
      title: "ترموستات پذیرایی",
      group: "پذیرایی",
      hideMemberSegments: true,
      thermostat: {
        sensorSegmentId: "seg-lm35",
        outputs: [
          { segmentId: "seg-heater", role: "heating" },
          { segmentId: "seg-cooler", role: "cooling" },
        ],
        targetTempC: 24,
        hysteresisC: 1,
        mode: "auto",
        syncHardwareRules: true,
      },
    };

    // raw 300 -> (300 - 100) / 10 = 20°C (<= 23°C -> heating ON, cooling OFF)
    const coldEval = evaluateThermostatState({
      device: thermostat,
      sensorSegment: segmentsById.get("seg-lm35"),
      segmentsById,
      pinsState: { 25: false, 26: true },
      pinsAnalogValue: { 34: 300 },
    });
    assert.equal(coldEval.currentTempC, 20);
    assert.equal(coldEval.status, "heating");
    assert.equal(coldEval.commands.find((c) => c.pin === "25")?.desiredOn, true);
    assert.equal(coldEval.commands.find((c) => c.pin === "26")?.desiredOn, false);

    // raw 340 -> 24°C (inside 23..25 deadband -> holds current state!)
    const holdEval = evaluateThermostatState({
      device: thermostat,
      sensorSegment: segmentsById.get("seg-lm35"),
      segmentsById,
      pinsState: { 25: true, 26: false },
      pinsAnalogValue: { 34: 340 },
    });
    assert.equal(holdEval.currentTempC, 24);
    assert.equal(holdEval.commands.find((c) => c.pin === "25")?.desiredOn, true);
    assert.equal(holdEval.commands.find((c) => c.pin === "26")?.desiredOn, false);

    // raw 380 -> 28°C (>= 25°C -> cooling ON, heating OFF)
    const hotEval = evaluateThermostatState({
      device: thermostat,
      sensorSegment: segmentsById.get("seg-lm35"),
      segmentsById,
      pinsState: { 25: true, 26: false },
      pinsAnalogValue: { 34: 380 },
    });
    assert.equal(hotEval.currentTempC, 28);
    assert.equal(hotEval.status, "cooling");
    assert.equal(hotEval.commands.find((c) => c.pin === "25")?.desiredOn, false);
    assert.equal(hotEval.commands.find((c) => c.pin === "26")?.desiredOn, true);

    // Hardware rule compilation produces 2 AnalogRangeRules (heating + cooling)
    const compiled = buildThermostatHardwareRule({
      device: thermostat,
      sensorSegment: segmentsById.get("seg-lm35"),
      segmentsById,
    });
    assert.equal(compiled.active, true);
    assert.equal(compiled.analogRanges.length, 2);
    assert.equal(compiled.analogRanges[0].onEnterActions[0].targetPin, "25");
    assert.equal(compiled.analogRanges[0].onEnterActions[0].actionState, true);
    assert.equal(compiled.analogRanges[1].onEnterActions[0].targetPin, "26");
    assert.equal(compiled.analogRanges[1].onEnterActions[0].actionState, true);

    const validationError = validateAnalogRangeRuleList(
      compiled.analogRanges,
      "34",
      12,
      sampleSegments,
    );
    assert.equal(validationError, null);
  });

  it("evaluates Smart Door NO/NC polarity, lock status, and action labels", () => {
    const door = {
      id: "cmp-door",
      kind: "smart_door",
      title: "در هوشمند",
      group: "حیاط",
      hideMemberSegments: true,
      smartDoor: {
        sensorSegmentId: "seg-door-sensor",
        controlSegmentId: "seg-door-relay",
        lockSegmentId: "seg-door-lock",
        activeMeansOpen: true,
        actionMode: "pulse",
      },
    };

    const openState = evaluateSmartDoorState({
      device: door,
      sensorSegment: segmentsById.get("seg-door-sensor"),
      controlSegment: segmentsById.get("seg-door-relay"),
      lockSegment: segmentsById.get("seg-door-lock"),
      pinsState: { 14: true, 27: false, 12: true },
    });
    assert.equal(openState.isOpen, true);
    assert.equal(openState.hasLock, true);
    assert.equal(openState.isLocked, true);
    assert.equal(openState.statusLabel, "باز است");

    const ncDoor = {
      ...door,
      smartDoor: { ...door.smartDoor, activeMeansOpen: false, actionMode: "toggle" },
    };
    const closedNc = evaluateSmartDoorState({
      device: ncDoor,
      sensorSegment: segmentsById.get("seg-door-sensor"),
      controlSegment: segmentsById.get("seg-door-relay"),
      lockSegment: undefined,
      pinsState: { 14: true },
    });
    assert.equal(closedNc.isOpen, false);
    assert.equal(closedNc.statusLabel, "بسته است");
    assert.equal(closedNc.primaryActionLabel, "باز کردن در");
  });

  it("converts RGB hex and brightness to resolution-aware PWM duties (8/10/12-bit) and back", () => {
    const dutiesFull = hexToRgbDuties({
      hex: "#FF8000",
      brightnessPercent: 100,
      redResolution: 8,
      greenResolution: 10,
      blueResolution: 12,
    });
    assert.equal(dutiesFull.redDuty, 255);
    assert.equal(dutiesFull.greenDuty, Math.round((128 / 255) * 1023));
    assert.equal(dutiesFull.blueDuty, 0);

    const decoded = rgbDutiesToColor({
      ...dutiesFull,
      redResolution: 8,
      greenResolution: 10,
      blueResolution: 12,
    });
    assert.equal(decoded.hex, "#FF8000");
    assert.equal(decoded.brightnessPercent, 100);
    assert.equal(decoded.isOn, true);

    const dutiesHalf = hexToRgbDuties({
      hex: "#FF8000",
      brightnessPercent: 50,
      redResolution: 8,
      greenResolution: 10,
      blueResolution: 12,
    });
    const decodedHalf = rgbDutiesToColor({
      ...dutiesHalf,
      redResolution: 8,
      greenResolution: 10,
      blueResolution: 12,
    });
    assert.equal(decodedHalf.brightnessPercent, 50);
    assert.equal(decodedHalf.isOn, true);
  });

  it("tracks hidden segments, group filtering, usage map, and Cloudflare persistence round-trip", () => {
    const devices = [
      {
        id: "cmp-thermo",
        kind: "thermostat",
        title: "ترموستات پذیرایی",
        group: "پذیرایی",
        hideMemberSegments: true,
        thermostat: {
          sensorSegmentId: "seg-lm35",
          outputs: [{ segmentId: "seg-heater", role: "heating" }],
          targetTempC: 23,
          hysteresisC: 1,
          mode: "auto",
          syncHardwareRules: true,
        },
      },
      {
        id: "cmp-door",
        kind: "smart_door",
        title: "در هوشمند",
        group: "حیاط",
        hideMemberSegments: false,
        smartDoor: {
          sensorSegmentId: "seg-door-sensor",
          controlSegmentId: "seg-door-relay",
          activeMeansOpen: true,
          actionMode: "pulse",
        },
      },
    ];

    const hidden = collectHiddenCompositeSegmentIds(devices);
    assert.equal(hidden.has("seg-lm35"), true);
    assert.equal(hidden.has("seg-heater"), true);
    assert.equal(hidden.has("seg-door-sensor"), false); // hideMemberSegments is false

    assert.equal(getCompositeDevicesForGroup(devices, "پذیرایی").length, 1);
    assert.equal(getCompositeDevicesForGroup(devices, "حیاط").length, 1);

    const usageMap = buildSegmentCompositeUsageMap(devices);
    assert.deepEqual(usageMap.get("seg-lm35"), ["ترموستات پذیرایی"]);
    assert.deepEqual(usageMap.get("seg-door-relay"), ["در هوشمند"]);

    const serialized = serializeToCloudflare({
      version: "1.31.0",
      device: {
        name: "ESP32",
        chip: "ESP32",
        firmware: "1.0.0",
        reboot_count: 1,
        last_boot: "",
      },
      wifi: { ssid: "", password: "", saved_networks: [] },
      mqtt: {
        broker: "",
        port: 1883,
        username: "",
        password: "",
        client_id: "c1",
        topic_prefix: "home",
      },
      ui: {
        header_title: "خانه",
        theme: "dark",
        theme_color: "blue",
        animations_enabled: true,
        sound_enabled: false,
        show_pin_numbers: true,
        show_group_settings: true,
        hide_add_segment_card: false,
        haptic_enabled: false,
        font_family: "vazirmatn",
      },
      layout: {
        groups_order: ["پذیرایی", "حیاط"],
        segment_order_by_group: {},
        group_configs: {},
      },
      segments: sampleSegments,
      compositeDevices: devices,
      automations: [],
      macros: [],
      voice_commands: [],
      aux_nodes: [],
    });

    const roundTripped = deserializeFromCloudflare(serialized);
    assert.equal(roundTripped.compositeDevices?.length, 2);
    assert.equal(roundTripped.compositeDevices?.[0].id, "cmp-thermo");
    assert.equal(roundTripped.compositeDevices?.[1].id, "cmp-door");
  });

  it("evaluates per-member health for missing, offline, invalid telemetry, and healthy composite devices", () => {
    const thermostat = {
      id: "cmp-health-thermo",
      kind: "thermostat",
      title: "ترموستات آزمایشی",
      group: "پذیرایی",
      hideMemberSegments: true,
      thermostat: {
        sensorSegmentId: "seg-lm35",
        outputs: [{ segmentId: "seg-heater", role: "heating" }],
        targetTempC: 24,
        hysteresisC: 1,
        mode: "auto",
        syncHardwareRules: true,
      },
    };

    const healthy = evaluateCompositeDeviceHealth({
      device: thermostat,
      segmentsById,
      pinsAnalogValue: { 34: 340 },
      hasReceivedMqttStatus: true,
      isMqttDeviceOnline: true,
    });
    assert.equal(healthy.overallStatus, "ok");
    assert.equal(healthy.unhealthyCount, 0);
    assert.equal(healthy.healthyCount, 2);
    assert.equal(healthy.totalCount, 2);

    const invalidReading = evaluateCompositeDeviceHealth({
      device: thermostat,
      segmentsById,
      pinsAnalogValue: { 34: 9999 },
      hasReceivedMqttStatus: true,
      isMqttDeviceOnline: true,
    });
    assert.equal(invalidReading.overallStatus, "error");
    assert.equal(invalidReading.unhealthyCount, 1);
    assert.equal(invalidReading.members[0].status, "invalid");
    assert.equal(invalidReading.members[0].roleLabel, "سنسور دما");
    assert.match(invalidReading.headline, /سنسور دما/);

    const missingReading = evaluateCompositeDeviceHealth({
      device: thermostat,
      segmentsById,
      pinsAnalogValue: {},
      hasReceivedMqttStatus: true,
      isMqttDeviceOnline: true,
    });
    assert.equal(missingReading.overallStatus, "error");
    assert.equal(missingReading.members[0].status, "invalid");

    const doorWithVirtualLock = {
      id: "cmp-health-door",
      kind: "smart_door",
      title: "درب حیاط",
      group: "حیاط",
      hideMemberSegments: true,
      smartDoor: {
        sensorSegmentId: "seg-door-sensor",
        controlSegmentId: "seg-door-relay",
        lockSegmentId: "seg-virtual-lock",
        activeMeansOpen: true,
        actionMode: "pulse",
      },
    };
    const extendedSegments = new Map(segmentsById);
    extendedSegments.set("seg-virtual-lock", {
      id: "seg-virtual-lock",
      pin: "102:1",
      title: "قفل حیاط",
      group: "حیاط",
      type: "gpio_toggle",
      mode: "toggle",
      isVirtual: true,
      nodeId: 2,
    });

    const offlineAux = evaluateCompositeDeviceHealth({
      device: doorWithVirtualLock,
      segmentsById: extendedSegments,
      auxNodes: [
        {
          nodeId: 2,
          name: "برد حیاط",
          chipType: "esp8266",
          mac: "AA:BB",
          pinCapacity: 8,
          online: false,
        },
      ],
      hasReceivedMqttStatus: true,
      isMqttDeviceOnline: true,
    });
    assert.equal(offlineAux.overallStatus, "warning");
    assert.equal(offlineAux.unhealthyCount, 1);
    assert.equal(offlineAux.members[2].status, "offline");
    assert.equal(offlineAux.members[2].roleLabel, "قفل برقی");
    assert.match(offlineAux.headline, /قفل برقی/);

    const missingLockSegments = new Map(segmentsById);
    const missingMember = evaluateCompositeDeviceHealth({
      device: doorWithVirtualLock,
      segmentsById: missingLockSegments,
      hasReceivedMqttStatus: true,
      isMqttDeviceOnline: true,
    });
    assert.equal(missingMember.overallStatus, "error");
    assert.equal(missingMember.needsReconfiguration, true);
    assert.equal(missingMember.members[2].status, "missing");
  });
});
