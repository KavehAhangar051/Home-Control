import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  buildEspConfig,
  persistStoreConfigToCloudflare,
} from "../features/iot/hooks/achaemenidState/core/buildEspConfig.ts";
import {
  executeBatchPinUpdate,
  executeSinglePinUpdate,
} from "../features/iot/hooks/achaemenidState/usePinOperations.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import {
  buildCloudflareConfigUrl,
  cloudflareCircuitBreaker,
  fetchConfigFromCloudflare,
  getCloudflareReliabilityHealth,
  resetCloudflareCircuitBreaker,
  saveConfigToCloudflare,
  updateBatchPinsOnCloudflare,
  updatePinOnCloudflare,
} from "../features/iot/services/cloudflare/api.ts";
import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  isMixedContentWorkerUrl,
  isValidCloudflareWorkerUrl,
  normalizeCloudflareWorkerUrl,
  setCloudflareWorkerUrl,
} from "../features/iot/services/cloudflare/config.ts";
import {
  InMemoryDeviceSyncAdapter,
  LiveDeviceSyncAdapter,
} from "../features/iot/services/deviceGatewayAdapter.ts";
import { dispatchLocalState, onLocalStateUpdate } from "../features/iot/services/localWs/client.ts";
import { setActiveAuthBackend, setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";
import {
  parseMqttStateMessage,
  parseMqttStatusMessage,
  toBooleanPinState,
} from "../features/iot/services/mqtt/messageParser.ts";
import {
  buildBatchPinCommandFrame,
  buildPinCommandFrame,
} from "../features/iot/services/mqtt/pinPublishers.ts";
import {
  GENERATED_MQTT_OPCODES as V2,
  GENERATED_PROTOCOL_FLAGS as V2_FLAGS,
} from "../features/iot/services/mqtt/protocol.generated.ts";
import { MQTT_OPCODES } from "../features/iot/services/mqtt/protocol.ts";
import {
  buildAddSegmentFrame,
  buildDeleteSegmentFrame,
  buildUpdateRuleFrame,
} from "../features/iot/services/mqtt/segmentPublishers.ts";
import { AmbientManager } from "../lib/audio/AmbientManager.ts";
import {
  getFallbackAudioUrl,
  getInstrumentalPlaylist,
  resolvePlaylistTrack,
} from "../lib/audio/playlist.ts";
import {
  CircuitBreaker,
  CircuitOpenError,
  computeFullJitterDelayMs,
  createTimeoutSignal,
  retryWithBackoff,
} from "../lib/resilience.ts";

const u16le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const testOwner = {
  id: "safety-net-owner",
  username: "owner",
  displayName: "Safety Net Owner",
  role: "owner",
  status: "active",
  permissions: {
    allowedViews: [],
    deviceAccess: { mode: "all", groups: [], segmentIds: [], compositeDeviceIds: [] },
    canControlOutputs: true,
    canExecuteMacros: true,
    canUseVoiceCommands: true,
    canEditHardwareConfig: true,
  },
};

beforeEach(() => {
  setActiveAuthUserSnapshot(testOwner);
});

afterEach(() => {
  setActiveAuthBackend(null);
  setActiveAuthUserSnapshot(null);
});

describe("Phase 1 Safety Net: MQTT Binary Wire Encoders", () => {
  it("encodes single pin toggle as a 2-byte or 4-byte wire v2 frame", () => {
    // [0x81][state:1|pin:7][sec:u16LE]
    const frameOn = buildPinCommandFrame("14", true, 5000);
    assert.equal(frameOn.length, 4);
    assert.equal(frameOn[0], V2.V2_PIN_SET_TIMED);
    assert.equal(frameOn[1], 14 | V2_FLAGS.V2_STATE_BIT);
    assert.equal(u16le(frameOn, 2), 5000);

    // No timer collapses to [0x80][state:1|pin:7]; v2 has no "timer -1" sentinel.
    const frameOffDefault = buildPinCommandFrame("2", false);
    assert.equal(frameOffDefault.length, 2);
    assert.equal(frameOffDefault[0], V2.V2_PIN_SET);
    assert.equal(frameOffDefault[1], 2);
  });

  it("encodes batch pin command frames and rejects empty action lists", () => {
    assert.equal(buildBatchPinCommandFrame([]), null);

    const frame = buildBatchPinCommandFrame([
      { pin: "4", state: true, timer: 1200 },
      { pin: "5", state: false },
    ]);
    assert.ok(frame);
    // One action carries a timer, so the whole frame widens to 2 + 3N: [0x83][1|count] + N x [state:1|pin:7][sec:u16LE]
    assert.equal(frame.length, 2 + 2 * 3);
    assert.equal(frame[0], V2.V2_BATCH_SET);
    assert.equal(frame[1], 2 | V2_FLAGS.V2_TIMER_BIT);

    assert.equal(frame[2], 4 | V2_FLAGS.V2_STATE_BIT);
    assert.equal(u16le(frame, 3), 1200);
    assert.equal(frame[5], 5);
    assert.equal(u16le(frame, 6), 0);
  });

  it("encodes add_segment, delete_segment, and update_rule binary frames", () => {
    // Wire v2 segment upsert: [0x89][virt:1|pin:7][type:2|idLen:6][id][meta...]
    const addBuf = buildAddSegmentFrame("seg_1", "relay", 12, true);
    assert.equal(addBuf[0], V2.V2_SEG_UPSERT);
    assert.equal(addBuf[1], 12);
    assert.equal(
      addBuf[2],
      0x05,
      "digital type code 0 in the top 2 bits, id length 5 in the low 6",
    );
    assert.equal(addBuf.length, 3 + 5, "a digital segment carries no metadata tail");
    assert.equal(textDecoder.decode(addBuf.slice(3)), "seg_1");

    // Delete falls back to the by-id form: [0x8A][0xFF][idLen][id]
    const delBuf = buildDeleteSegmentFrame("seg_1");
    assert.equal(delBuf[0], V2.V2_SEG_DEL);
    assert.equal(delBuf[1], V2_FLAGS.V2_DEL_BY_ID_SENTINEL);
    assert.equal(delBuf[2], 5);
    assert.equal(textDecoder.decode(delBuf.slice(3)), "seg_1");

    const ruleBuf = buildUpdateRuleFrame(
      5,
      [{ reqHold: 500, targetPin: "4", actionOn: true, actionType: 1, delay: 200 }],
      [{ reqHold: 0, targetPin: "5", actionOn: false }],
    );
    assert.equal(ruleBuf[0], MQTT_OPCODES.UPDATE_RULE);
    assert.equal(ruleBuf[1], 5);
    assert.equal(ruleBuf[2], 1);
    assert.equal(ruleBuf[14], 1);
    assert.equal(ruleBuf[3], 4);
    const ruleView = new DataView(ruleBuf.buffer, ruleBuf.byteOffset, ruleBuf.byteLength);
    assert.equal(ruleView.getInt32(4, true), 500);
    assert.equal(ruleBuf[8], 1);
    assert.equal(ruleBuf[9], 1);
    assert.equal(ruleView.getInt32(10, true), 200);
    assert.equal(ruleBuf[15], 5);
    assert.equal(ruleView.getInt32(16, true), 0);
    assert.equal(ruleBuf[20], 0);
    assert.equal(ruleBuf[21], 0);
    assert.equal(ruleView.getInt32(22, true), 0);
  });

  it("encodes DELETE_SEGMENT (0x8A) as a 2-byte pin frame or a by-id fallback", () => {
    const pinFrame = buildDeleteSegmentFrame("jjib4yz", 5);
    assert.deepEqual(Array.from(pinFrame), [V2.V2_SEG_DEL, 0x05]);

    const idFrame = buildDeleteSegmentFrame("jjib4yz");
    assert.deepEqual(Array.from(idFrame), [
      V2.V2_SEG_DEL,
      V2_FLAGS.V2_DEL_BY_ID_SENTINEL,
      textEncoder.encode("jjib4yz").length,
      ...Array.from(textEncoder.encode("jjib4yz")),
    ]);

    for (const invalidPin of [-1, 128, "", undefined, Number.NaN]) {
      const frame = buildDeleteSegmentFrame("jjib4yz", invalidPin);
      assert.deepEqual(Array.from(frame), Array.from(idFrame));
    }
  });
});

describe("Phase 1 Safety Net: MQTT Incoming Payload Parsers", () => {
  it("normalizes ESP32 raw pin values cleanly", () => {
    assert.equal(toBooleanPinState(true), true);
    assert.equal(toBooleanPinState(1), true);
    assert.equal(toBooleanPinState("1"), true);
    assert.equal(toBooleanPinState("true"), true);
    assert.equal(toBooleanPinState(false), false);
    assert.equal(toBooleanPinState(0), false);
    assert.equal(toBooleanPinState("0"), false);
    assert.equal(toBooleanPinState(null), false);
  });

  it("parses LWT status plain-text and JSON status frames", () => {
    assert.deepEqual(parseMqttStatusMessage(textEncoder.encode("offline")), { kind: "offline" });
    assert.deepEqual(parseMqttStatusMessage(textEncoder.encode(" OFFLINE \n")), {
      kind: "offline",
    });
    assert.deepEqual(
      parseMqttStatusMessage(textEncoder.encode('{"status":"online","ip":"192.168.1.44"}')),
      { kind: "online", ip: "192.168.1.44" },
    );
    assert.deepEqual(parseMqttStatusMessage(textEncoder.encode('{"status":"offline"}')), {
      kind: "offline",
    });
    assert.equal(parseMqttStatusMessage(new Uint8Array([])).kind, "ignored");
    assert.equal(parseMqttStatusMessage(textEncoder.encode("{bad json")).kind, "error");
  });

  it("ignores legacy binary 0x06 frames and parses state_sync, ping, and JSON pin updates", () => {
    assert.deepEqual(parseMqttStateMessage(new Uint8Array([0x06, 15, 0x01])), { kind: "ignored" });

    assert.deepEqual(
      parseMqttStateMessage(
        textEncoder.encode('{"type":"state_sync","states":{"2":1,"4":"true","5":0}}'),
      ),
      {
        kind: "state_sync",
        states: { 2: true, 4: true, 5: false },
        timers: { 2: 0, 4: 0, 5: 0 },
      },
    );

    assert.deepEqual(parseMqttStateMessage(textEncoder.encode('{"command":"ping"}')), {
      kind: "ping",
    });

    assert.deepEqual(parseMqttStateMessage(textEncoder.encode('{"id":13,"value":"1"}')), {
      kind: "pin_update",
      pinId: "13",
      state: true,
      source: "json",
    });

    assert.equal(parseMqttStateMessage(textEncoder.encode("{broken")).kind, "error");
  });
});

describe("Phase 1 Safety Net: Cloudflare Worker Config & API Client", () => {
  it("defaults to empty when unset, normalizes slashes and /config suffix, and rejects invalid URLs", () => {
    const originalUrl = getCloudflareWorkerUrl();
    try {
      assert.equal(originalUrl, "");
      assert.equal(isCloudflareEnabled(), false);

      setCloudflareWorkerUrl("https://custom-worker.example.workers.dev///");
      assert.equal(getCloudflareWorkerUrl(), "https://custom-worker.example.workers.dev");
      assert.equal(
        buildCloudflareConfigUrl(getCloudflareWorkerUrl()),
        "https://custom-worker.example.workers.dev/config",
      );
      assert.equal(isCloudflareEnabled(), true);

      setCloudflareWorkerUrl("https://custom-worker.example.workers.dev/config/");
      assert.equal(getCloudflareWorkerUrl(), "https://custom-worker.example.workers.dev");
      assert.equal(isCloudflareEnabled(), true);

      assert.equal(normalizeCloudflareWorkerUrl("javascript:alert(1)"), "");
      assert.equal(normalizeCloudflareWorkerUrl("https://my.YOUR_SUBDOMAIN.workers.dev"), "");
      assert.equal(isValidCloudflareWorkerUrl("not-a-valid-url"), false);
      assert.equal(isValidCloudflareWorkerUrl("https://user:pass@example.workers.dev"), false);

      assert.equal(isMixedContentWorkerUrl("http://db.home-control.enddev.ir", "https:"), true);
      assert.equal(isMixedContentWorkerUrl("https://db.home-control.enddev.ir", "https:"), false);
      assert.equal(isMixedContentWorkerUrl("http://localhost:8787", "https:"), false);
      assert.equal(isMixedContentWorkerUrl("http://db.home-control.enddev.ir", "http:"), false);

      setCloudflareWorkerUrl("");
      assert.equal(getCloudflareWorkerUrl(), "");
      assert.equal(isCloudflareEnabled(), false);
    } finally {
      setCloudflareWorkerUrl(originalUrl);
    }
  });

  it("fetches exact <workerUrl>/config, stamps active worker_url, and resets circuit breaker on URL change", async () => {
    const originalUrl = getCloudflareWorkerUrl();
    setActiveAuthBackend("cloudflare");
    setCloudflareWorkerUrl("https://broken-worker.example.workers.dev");

    try {
      for (let i = 0; i < 3; i++) {
        await assert.rejects(() =>
          fetchConfigFromCloudflare({
            retryAttempts: 1,
            fetchFn: async () => new Response("Service Unavailable", { status: 503 }),
          }),
        );
      }
      assert.equal(cloudflareCircuitBreaker.getState(), "OPEN");

      resetCloudflareCircuitBreaker();
      assert.equal(cloudflareCircuitBreaker.getState(), "CLOSED");

      for (let i = 0; i < 3; i++) {
        await assert.rejects(() =>
          fetchConfigFromCloudflare({
            retryAttempts: 1,
            fetchFn: async () => new Response("Service Unavailable", { status: 503 }),
          }),
        );
      }
      assert.equal(cloudflareCircuitBreaker.getState(), "OPEN");

      setCloudflareWorkerUrl("https://custom-worker.example.workers.dev");
      assert.equal(cloudflareCircuitBreaker.getState(), "CLOSED");

      const config = await fetchConfigFromCloudflare({
        fetchFn: async (input) => {
          assert.equal(input, "https://custom-worker.example.workers.dev/config");

          return new Response(
            JSON.stringify({
              version: "1.2.0",
              worker_url: "https://api.agkalaa.ir",
              segments: [{ id: "s1", type: "relay", pin: "2", title: "لامپ" }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        },
      });

      assert.ok(config);
      assert.equal(config.worker_url, "https://custom-worker.example.workers.dev");
      assert.equal(config.segments.length, 1);
      assert.equal(config.segments[0].pin, "2");

      // Worker payloads now serialize `layout.groups_order: []` while storing segment group names
      // inside `segments_definition`; applying the config must populate `groupsOrder` so every
      // workspace view renders the synced segments even on a fresh browser or after switching Workers.
      const espPayloadConfig = await fetchConfigFromCloudflare({
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              version: "1.2.0",
              layout: { groups_order: [], groups_cols: 1, group_configs: {} },
              segments_definition: [
                { id: "gpio_2", type: "gpio_toggle", pin: "2", title: "لد روی برد", group: "ESP" },
                { id: "gpio_4", type: "analog_output", pin: "4", title: "PWM LED", group: "ESP" },
                { id: "gpio_13", type: "input", pin: "13", title: "PIR", group: "Hall" },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      });

      assert.ok(espPayloadConfig);
      useIoTStore.getState().setGroupsOrder(["StaleGroup"]);
      useIoTStore.getState().setSelectedGroupFilter("StaleGroup");
      useIoTStore.getState().applyEspConfig(espPayloadConfig);

      assert.equal(useIoTStore.getState().segments.length, 3);
      assert.deepEqual(useIoTStore.getState().groupsOrder, ["ESP", "Hall"]);
      // A config refresh must not reset the user-controlled group filter.
      assert.equal(useIoTStore.getState().selectedGroupFilter, "StaleGroup");

      // Re-applying preserves browser-local ordering for active groups.
      useIoTStore.getState().setGroupsOrder(["Hall", "ESP"]);
      useIoTStore.getState().applyEspConfig(espPayloadConfig);
      assert.deepEqual(useIoTStore.getState().groupsOrder, ["Hall", "ESP"]);
    } finally {
      useIoTStore.getState().setSelectedGroupFilter(null);
      setCloudflareWorkerUrl(originalUrl);
    }
  });

  it("does not issue configuration or hardware requests from a local-auth session", async () => {
    const originalUrl = getCloudflareWorkerUrl();
    let fetchCalls = 0;
    setCloudflareWorkerUrl("https://custom-worker.example.workers.dev");
    setActiveAuthBackend("local");

    try {
      const config = await fetchConfigFromCloudflare({
        fetchFn: async () => {
          fetchCalls += 1;
          return new Response("{}", { status: 200 });
        },
      });
      const pinResult = await updatePinOnCloudflare("4", true, {
        fetchFn: async () => {
          fetchCalls += 1;
          return new Response(JSON.stringify({ ack: true }), { status: 200 });
        },
      });

      assert.equal(config, null);
      assert.equal(pinResult.success, false);
      assert.equal(fetchCalls, 0);
    } finally {
      setCloudflareWorkerUrl(originalUrl);
    }
  });

  it("handles POST ACK success, non-JSON error responses, and empty batch short-circuit", async () => {
    const originalUrl = getCloudflareWorkerUrl();
    setActiveAuthBackend("cloudflare");
    setCloudflareWorkerUrl("https://custom-worker.example.workers.dev");
    const breaker = new CircuitBreaker({ serviceName: "test-post" });

    try {
      const okRes = await updatePinOnCloudflare("4", true, {
        circuitBreaker: breaker,
        fetchFn: async (input, init) => {
          assert.equal(input, "https://custom-worker.example.workers.dev/pins/4");
          assert.equal(init?.method, "POST");

          return new Response(JSON.stringify({ ack: true }), { status: 200 });
        },
      });
      assert.deepEqual(okRes, { success: true, message: "وضعیت پین 4 ذخیره شد." });

      const errRes = await saveConfigToCloudflare(
        buildEspConfig({
          isDark: true,
          accent3: "#fff",
          accent4: "#000",
          selectedFont: "dana",
          animationsEnabled: true,
          animationsFps: 60,
          headerTitle: "تست",
          manualSaveMode: false,
          groupsOrder: [],
          groupsCols: 1,
          groupConfigs: {},
          segments: [],
          automations: [],
          macros: [],
          voiceCommands: [],
          wifiNetworks: [],
          wifiNetworksConfigured: false,
          wifiApConfig: null,
          mqttConfig: null,
        }),
        {
          circuitBreaker: breaker,
          fetchFn: async () => new Response("Internal Server Error", { status: 500 }),
        },
      );
      assert.equal(errRes.success, false);
      assert.ok(errRes.message.length > 0);

      const emptyBatch = await updateBatchPinsOnCloudflare([], {
        circuitBreaker: breaker,
        fetchFn: async () => {
          throw new Error("Should not hit network on empty batch");
        },
      });
      assert.equal(emptyBatch.success, true);
    } finally {
      setCloudflareWorkerUrl(originalUrl);
    }
  });
});

describe("Phase 1 Safety Net: LiveDeviceSyncAdapter Multi-Transport Routing", () => {
  it("reports persistence ACKs without dispatch, and skips writes during analog previews", async () => {
    const writes = [];
    const sent = [];
    const adapter = new LiveDeviceSyncAdapter({
      getSegments: () => [{ pin: "2", mode: "push" }],
      isCloudflareEnabled: () => true,
      isBleConnected: () => false,
      getLocalWs: () => null,
      getIsLocalWebSocketConnected: () => false,
      publishPinCommand: () => assert.fail("unexpected digital command"),
      publishAnalogOutputCommand: (pin, value) => {
        sent.push([pin, value]);
        return true;
      },
      updateAnalogPinOnCloudflare: async (pin, value) => {
        writes.push([pin, value]);
        return { success: true, message: "ok" };
      },
      updatePinOnCloudflare: async (pin, state) => {
        writes.push([pin, state]);
        return { success: false, message: "rejected" };
      },
    });
    const only = { persistenceOnly: true };
    assert.equal(await adapter.syncSinglePin("2", true, "ui", only), false);
    assert.equal(await adapter.syncSinglePin("3", true, "ui", only), false);
    assert.equal(await adapter.syncAnalogPin("5", 5000, "ui", only), false);
    assert.equal(await adapter.syncAnalogPin("5", 4095, "ui", only), true);
    assert.equal(await adapter.syncAnalogPin("5", 20.6, "ui", { persist: false }), true);
    assert.deepEqual(writes, [
      ["3", true],
      ["5", 4095],
    ]);
    assert.deepEqual(sent, [["5", 21]]);
  });

  it("does not retry an unsuccessful BLE write on WebSocket", async () => {
    const frames = [];
    const adapter = new LiveDeviceSyncAdapter({
      isBleConnected: () => true,
      sendBleCommand: async (frame) => {
        frames.push(frame);
        return false;
      },
      getIsLocalWebSocketConnected: () => true,
      getLocalWs: () => ({ readyState: 1, send: (raw) => frames.push(JSON.parse(raw)) }),
      publishAnalogOutputCommand: () => assert.fail("unexpected MQTT fallback"),
      isCloudflareEnabled: () => false,
    });
    assert.equal(await adapter.syncAnalogPin("6", 25, "ui", { autoOff: 42 }), false);
    const expected = { command: "set_state", pin: 6, value: 25, timer: 42 };
    assert.deepEqual(frames, [expected]);
  });

  it("routes single pin via open Local WebSocket before MQTT fallback and skips CF for push mode", async () => {
    const wsSent = [];
    const mqttSent = [];
    const cfSent = [];

    const adapter = new LiveDeviceSyncAdapter({
      getIsLocalWebSocketConnected: () => true,
      getLocalWs: () => ({ readyState: 1, send: (data) => wsSent.push(data) }),
      getSegments: () => [{ pin: "2", mode: "push" }],
      publishPinCommand: (pin, val, timer) => {
        mqttSent.push({ pin, val, timer });
        return true;
      },
      isCloudflareEnabled: () => true,
      updatePinOnCloudflare: async (pin, val) => {
        cfSent.push({ pin, val });
        return { success: true, message: "ok" };
      },
      updateBatchPinsOnCloudflare: async () => ({ success: true, message: "ok" }),
      publishBatchPinCommand: () => true,
    });

    const delivered = await adapter.syncSinglePin("2", true, "ui", { autoOff: 3000 });
    assert.equal(delivered, true);
    // The Local WebSocket path speaks wire v2 too: [0x81][state:1|pin:7][sec:u16LE]
    assert.deepEqual(Array.from(wsSent[0]), [
      V2.V2_PIN_SET_TIMED,
      2 | V2_FLAGS.V2_STATE_BIT,
      0xb8,
      0x0b,
    ]);
    assert.equal(mqttSent.length, 0);
    assert.equal(cfSent.length, 0);
  });

  it("does not show command-specific notifications when hardware dispatch fails", async () => {
    const adapter = new LiveDeviceSyncAdapter({
      getIsLocalWebSocketConnected: () => false,
      getLocalWs: () => ({
        readyState: 1,
        send: () => assert.fail("MQTT-online flag must not select WS"),
      }),
      getSegments: () => [{ pin: "4", mode: "switch" }],
      publishPinCommand: () => false,
      isCloudflareEnabled: () => false,
      updatePinOnCloudflare: async () => ({ success: false, message: "" }),
      updateBatchPinsOnCloudflare: async () => ({ success: false, message: "" }),
      publishBatchPinCommand: () => false,
    });

    const delivered = await adapter.syncSinglePin("4", true, "ui");
    assert.equal(delivered, false);
  });

  it("excludes push-mode segments from Cloudflare batch persistence while sending full MQTT batch", async () => {
    const mqttBatches = [];
    const cfBatches = [];
    const adapter = new LiveDeviceSyncAdapter({
      getIsLocalWebSocketConnected: () => false,
      getLocalWs: () => null,
      getSegments: () => [
        { pin: "2", mode: "switch", auto_off: 1000 },
        { pin: "4", mode: "push" },
      ],
      publishPinCommand: () => true,
      publishBatchPinCommand: (actions) => {
        mqttBatches.push(actions);
        return true;
      },
      isCloudflareEnabled: () => true,
      updatePinOnCloudflare: async () => ({ success: true, message: "ok" }),
      updateBatchPinsOnCloudflare: async (actions) => {
        cfBatches.push(actions);
        return { success: true, message: "ok" };
      },
    });

    const delivered = await adapter.syncBatchPins(
      [
        { targetPin: "2", actionOn: true },
        { targetPin: "4", actionOn: false },
      ],
      "ui",
    );
    assert.equal(delivered, true);
    assert.deepEqual(mqttBatches[0], [
      { pin: "2", state: true, timer: 1000 },
      { pin: "4", state: false, timer: undefined },
    ]);
    assert.deepEqual(cfBatches[0], [{ pin: "2", state: true }]);
  });
});

describe("Phase 1 Safety Net: IoT Store, Local WS Client, Playlist & AP Validation", () => {
  it("hydrates IoT state and migrates legacy preferences via applyEspConfig", () => {
    useIoTStore.getState().setPinsState({});
    usePreferencesStore.setState({ hasMigratedLegacyDashboardSettings: false });
    useIoTStore.getState().applyEspConfig({
      version: "1.2.0",
      device: { name: "ESP32", chip: "ESP32-S3", firmware: "1.0", reboot_count: 0, last_boot: "" },
      preferences: {
        theme_mode: "light",
        accent_color_3: "#112233",
        accent_color_4: "#445566",
        font_family: "kalameh",
        animations_enabled: false,
        animations_fps: 30,
        header_title: "خانه تست",
        manual_save_mode: true,
      },
      layout: { groups_order: ["پذیرایی"], groups_cols: 2, group_configs: {} },
      segments: [{ id: "s1", type: "relay", pin: "2", title: "نور", state: true }],
      automations: [],
      macros: [],
      voiceCommands: [],
      worker_url: "https://example.workers.dev",
    });

    const state = useIoTStore.getState();
    assert.equal(state.isDark, false);
    assert.equal(state.selectedFont, "kalameh");
    assert.equal(state.headerTitle, "خانه تست");
    assert.equal(state.manualSaveMode, true);
    assert.equal(state.unsavedChangesCount, 0);
    assert.equal(state.pinsState["2"], true);
    assert.equal(usePreferencesStore.getState().selectedFont, "kalameh");
  });

  it("registers, dispatches, and cleanly unsubscribes Local WS state listeners", () => {
    const seen = [];
    const unsubscribe = onLocalStateUpdate((pin, val) => seen.push({ pin, val }));
    dispatchLocalState("12", true);
    unsubscribe();
    dispatchLocalState("12", false);
    assert.deepEqual(seen, [{ pin: "12", val: true }]);
  });

  it("loads and cycles through the online instrumental playlist without bloating public assets", async () => {
    const playlist = getInstrumentalPlaylist();
    assert.equal(playlist.length, 19);

    const firstTrack = resolvePlaylistTrack(playlist[0]);
    const secondTrack = resolvePlaylistTrack(playlist[1]);
    assert.equal(firstTrack.isLocal, false);
    assert.match(
      firstTrack.url,
      /^https:\/\/cdn\.jsdelivr\.net\/.+\/assets\/audio\/playlist\/1\.mp3$/,
    );
    assert.match(
      getFallbackAudioUrl(firstTrack.url) ?? "",
      /^https:\/\/raw\.githubusercontent\.com\/.+\/assets\/audio\/playlist\/1\.mp3$/,
    );

    const playedUrls = [];
    const manager = new AmbientManager({
      isBrowserEnvironment: () => true,
      randomFn: () => 0,
      readCachedTrack: () => null,
      writeCachedTrack: () => {},
      getAudioContextFn: () => null,
      resolvePlayableUrlFn: async (url) => url,
      createAudioFn: () => {
        const audio = {
          preload: "none",
          loop: false,
          volume: 0.3,
          src: "",
          currentTime: 0,
          play: async () => {
            playedUrls.push(audio.src);
          },
          pause: () => {},
        };

        return audio;
      },
    });

    await manager.start(true);
    assert.equal(manager.isAmbientPlaying, true);
    assert.equal(manager.currentTrack?.url, firstTrack.url);

    await manager.loadAmbientTrack("next");
    assert.equal(manager.currentTrack?.url, secondTrack.url);

    await manager.loadAmbientTrack("prev");
    assert.equal(manager.currentTrack?.url, firstTrack.url);
    assert.deepEqual(playedUrls, [firstTrack.url, secondTrack.url, firstTrack.url]);
  });

  it("drops invalid Wi-Fi AP credentials (short password) while keeping cleared or valid AP configs", () => {
    const baseSource = {
      isDark: true,
      accent3: "#fff",
      accent4: "#000",
      selectedFont: "dana",
      animationsEnabled: true,
      animationsFps: 60,
      headerTitle: "تست",
      manualSaveMode: false,
      groupsOrder: [],
      groupsCols: 1,
      groupConfigs: {},
      segments: [],
      automations: [],
      macros: [],
      voiceCommands: [],
      wifiNetworks: [],
      wifiNetworksConfigured: false,
      mqttConfig: null,
    };

    const invalidAp = buildEspConfig({
      ...baseSource,
      wifiApConfig: { ssid: "HomeAP", password: "123" },
    });
    assert.equal(invalidAp.wifi, undefined);

    const validAp = buildEspConfig({
      ...baseSource,
      wifiApConfig: { ssid: "HomeAP", password: "password123" },
    });
    assert.deepEqual(validAp.wifi?.access_point, { ssid: "HomeAP", password: "password123" });
  });
});

describe("Phases 2-9 Hardening: Circuit Breaker, Retries, Consistency & Sizing", () => {
  it("keeps existing pin state when command dispatch fails or throws (single & batch)", async () => {
    useIoTStore.getState().setPinsState({ 2: false, 4: true });

    const failedSingle = await executeSinglePinUpdate(
      "2",
      true,
      "ui",
      false,
      undefined,
      useIoTStore.getState().setPinsState,
      () => {},
      () => {},
      {
        syncSinglePin: async () => false,
        syncBatchPins: async () => false,
      },
    );
    assert.equal(failedSingle, false);
    assert.equal(useIoTStore.getState().pinsState["2"], false);

    const failedBatch = await executeBatchPinUpdate(
      [
        { targetPin: "2", actionOn: true },
        { targetPin: "4", actionOn: false },
      ],
      "ui",
      () => {},
      () => {},
      {
        syncSinglePin: async () => false,
        syncBatchPins: async () => {
          throw new Error("Simulated transport crash");
        },
      },
    );
    assert.equal(failedBatch, false);
    assert.equal(useIoTStore.getState().pinsState["2"], false);
    assert.equal(useIoTStore.getState().pinsState["4"], true);
  });

  it("trips CircuitBreaker OPEN after threshold failures and recovers cleanly via HALF_OPEN", async () => {
    let fakeNow = 1000;
    const breaker = new CircuitBreaker({
      serviceName: "unit-breaker",
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      nowFn: () => fakeNow,
    });

    await assert.rejects(
      () =>
        breaker.execute(async () => {
          throw new Error("fail-1");
        }),
      /fail-1/,
    );
    assert.equal(breaker.getState(), "CLOSED");

    await assert.rejects(
      () =>
        breaker.execute(async () => {
          throw new Error("fail-2");
        }),
      /fail-2/,
    );
    assert.equal(breaker.getState(), "OPEN");

    await assert.rejects(() => breaker.execute(async () => "should-not-run"), CircuitOpenError);

    fakeNow += 5001;
    assert.equal(breaker.getState(), "HALF_OPEN");
    const recovered = await breaker.execute(async () => "ok");
    assert.equal(recovered, "ok");
    assert.equal(breaker.getState(), "CLOSED");
  });

  it("applies bounded exponential backoff + full jitter and skips retries on 4xx/CircuitOpen", async () => {
    const observedDelays = [];
    assert.equal(
      computeFullJitterDelayMs(0, 200, 2000, () => 0.5),
      100,
    );
    assert.equal(
      computeFullJitterDelayMs(2, 200, 2000, () => 0.5),
      400,
    );

    let attempts = 0;
    const value = await retryWithBackoff(
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("transient");
        return "done";
      },
      {
        maxAttempts: 4,
        baseDelayMs: 100,
        maxDelayMs: 1000,
        randomFn: () => 0.5,
        sleepFn: async (ms) => {
          observedDelays.push(ms);
        },
      },
    );
    assert.equal(value, "done");
    assert.deepEqual(observedDelays, [50, 100]);

    const originalUrl = getCloudflareWorkerUrl();
    setActiveAuthBackend("cloudflare");
    setCloudflareWorkerUrl("https://custom-worker.example.workers.dev");
    let fourHundredHits = 0;
    try {
      await assert.rejects(() =>
        fetchConfigFromCloudflare({
          circuitBreaker: new CircuitBreaker({ serviceName: "no-retry-400" }),
          retryAttempts: 3,
          fetchFn: async () => {
            fourHundredHits += 1;
            return new Response("Bad Request", { status: 400 });
          },
        }),
      );
      assert.equal(fourHundredHits, 1);
    } finally {
      setCloudflareWorkerUrl(originalUrl);
      setActiveAuthBackend(null);
    }
  });

  it("aborts timed-out signals and records RED health metrics cleanly", async () => {
    const handle = createTimeoutSignal(25);
    await new Promise((resolve) => setTimeout(resolve, 45));
    assert.equal(handle.signal.aborted, true);
    handle.cleanup();

    const health = getCloudflareReliabilityHealth();
    assert.ok(health.status === "healthy" || health.status === "degraded");
    assert.ok(health.metrics.cloudflare);
  });

  it("preserves fresher live ESP32 RAM pinsState when applyEspConfig hydrates from KV", () => {
    useIoTStore.getState().setPinsState({ 2: true });
    useIoTStore.getState().applyEspConfig({
      version: "1.2.0",
      device: { name: "ESP32", chip: "ESP32-S3", firmware: "1.0", reboot_count: 0, last_boot: "" },
      preferences: {
        theme_mode: "dark",
        accent_color_3: "#fff",
        accent_color_4: "#000",
        font_family: "dana",
        animations_enabled: true,
        header_animation: "fade",
        header_title: "خانه",
      },
      layout: { groups_order: [], groups_cols: 1, group_configs: {} },
      segments: [
        { id: "s2", type: "relay", pin: "2", title: "نور", group: "Test", state: false },
        { id: "s5", type: "relay", pin: "5", title: "پریز", group: "Test", state: true },
      ],
    });

    assert.equal(useIoTStore.getState().pinsState["2"], true);
    assert.equal(useIoTStore.getState().pinsState["5"], true);
  });

  it("rejects device config persistence when no authenticated user is active", async () => {
    setActiveAuthUserSnapshot(null);
    setActiveAuthBackend("local");

    const { result } = await persistStoreConfigToCloudflare({
      isEnabledFn: () => false,
      saveFn: async () => {
        throw new Error("The save adapter must not be called without authentication.");
      },
    });

    assert.equal(result.success, false);
    assert.match(result.message, /ابتدا وارد حساب شو/);
  });

  it("serializes overlapping Cloudflare writes using the freshest shared device config", async () => {
    const persistedSegmentTitles = [];
    setActiveAuthBackend("cloudflare");
    useIoTStore
      .getState()
      .setSegments([{ id: "s1", type: "relay", pin: "2", title: "عنوان اول", group: "Test" }]);
    useIoTStore.getState().incrementUnsavedChanges();

    const p1 = persistStoreConfigToCloudflare({
      isEnabledFn: () => true,
      saveFn: async (cfg) => {
        await new Promise((r) => setTimeout(r, 25));
        persistedSegmentTitles.push(cfg.segments[0]?.title);
        return { success: true, message: "ok1" };
      },
    });

    useIoTStore
      .getState()
      .setSegments([{ id: "s1", type: "relay", pin: "2", title: "عنوان دوم", group: "Test" }]);
    const p2 = persistStoreConfigToCloudflare({
      isEnabledFn: () => true,
      saveFn: async (cfg) => {
        persistedSegmentTitles.push(cfg.segments[0]?.title);
        return { success: true, message: "ok2" };
      },
    });

    await Promise.all([p1, p2]);
    assert.deepEqual(persistedSegmentTitles, ["عنوان دوم", "عنوان دوم"]);
    assert.equal(useIoTStore.getState().unsavedChangesCount, 0);
    useIoTStore.getState().setSegments([]);
  });

  it("caps InMemoryDeviceSyncAdapter dispatchLog to 500 entries", async () => {
    const sim = new InMemoryDeviceSyncAdapter();

    for (let i = 0; i < 520; i++) {
      await sim.syncSinglePin("2", i % 2 === 0, "ui");
    }

    assert.equal(sim.dispatchLog.length, 500);
  });
});
