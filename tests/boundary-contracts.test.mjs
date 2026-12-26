import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { normalizeUserPermissions } from "../features/auth/core/permissions.ts";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import {
  fetchConfigFromCloudflare,
  resetCloudflareCircuitBreaker,
  saveConfigToCloudflare,
} from "../features/iot/services/cloudflare/api.ts";
import { setCloudflareWorkerUrl } from "../features/iot/services/cloudflare/config.ts";
import { deserializeFromCloudflare } from "../features/iot/services/cloudflare/mappers.ts";
import {
  getMqttSettings,
  onMqttStateChange,
  stateCallbacks,
} from "../features/iot/services/mqtt/client.ts";
import {
  canBridgeUserControlPin,
  canBridgeUserEditHardwareConfig,
  canBridgeUserExecuteMacro,
  canBridgeUserUseVoice,
  canBridgeUserView,
  filterVisibleBridgeGroups,
  isCompositeVisibleForBridgeUser,
  isSegmentVisibleForBridgeUser,
  registerAuthSessionExpiredHandler,
  setActiveAuthBackend,
  setActiveAuthUserSnapshot,
  setAuthBearerToken,
  subscribeActiveAuthUserSnapshot,
} from "../lib/authSessionBridge.ts";
import {
  DASHBOARD_EVENTS,
  dispatchDashboardPageVisibility,
  dispatchRuntimeErrorEvent,
  readDashboardPageVisibilityDetail,
  subscribeDashboardPageVisibility,
} from "../lib/contracts/dashboardEvents.ts";
import {
  parseMotionBootFlag,
  parseStoredCachedTrack,
  parseStoredLocalWsHost,
  parseStoredMqttQos,
  readStoredMqttSettings,
  STORAGE_KEYS,
} from "../lib/contracts/storageContracts.ts";
import { CircuitBreaker, CircuitOpenError } from "../lib/resilience.ts";

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));

  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

function walkSourceFiles(dir) {
  const results = [];

  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }

  return results;
}

function normalizePosix(inputPath) {
  const parts = [];

  for (const part of inputPath.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;

    if (part === "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }

  return `/${parts.join("/")}`;
}

function resolveImportPath(filePath, specifier) {
  if (specifier.startsWith("@/")) return normalizePosix(specifier.slice(1));

  if (specifier.startsWith("features/")) return normalizePosix(specifier);

  if (!specifier.startsWith(".")) return null;

  const dir = filePath.replace(/\\/g, "/").split("/").slice(0, -1).join("/");

  return normalizePosix(`${dir}/${specifier}`);
}

function extractFeatureName(normalizedPath) {
  return /(?:^|\/)features\/([^/]+)(?:\/|$)/.exec(normalizedPath)?.[1] ?? null;
}

function isFeaturePublicBoundary(normalizedPath) {
  return /(?:^|\/)features\/[^/]+(?:\/index(?:\.[cm]?[jt]sx?)?|\/public\/[^/]+(?:\.[cm]?[jt]sx?)?)?$/.test(
    normalizedPath,
  );
}

describe("Architecture boundary lock (App Router & cross-feature public entries)", () => {
  it("enforces zero direct private cross-feature or App Router feature imports", () => {
    const root = process.cwd();
    const files = [
      ...walkSourceFiles(path.join(root, "app")),
      ...walkSourceFiles(path.join(root, "features")),
    ];
    const violations = [];
    const importRegex = /(?:from\s+|import\s*\()\s*["']([^"']+)["']/g;

    for (const absFile of files) {
      const relFile = path.relative(root, absFile).replace(/\\/g, "/");
      const sourceFeature = extractFeatureName(`/${relFile}`);
      const content = fs.readFileSync(absFile, "utf8");

      for (const match of content.matchAll(importRegex)) {
        const target = resolveImportPath(relFile, match[1]);

        if (!target) continue;

        const targetFeature = extractFeatureName(target);

        if (!targetFeature || (sourceFeature && targetFeature === sourceFeature)) continue;

        if (!isFeaturePublicBoundary(target)) {
          violations.push(`${relFile} -> ${match[1]}`);
        }
      }
    }

    assert.deepEqual(violations, []);
  });

  it("keeps lib/ off the feature barrels so shared helpers stay cheap to load", () => {
    const root = process.cwd();
    const files = walkSourceFiles(path.join(root, "lib"));
    const violations = [];
    const importRegex = /(?:from\s+|import\s*\()\s*["']([^"']+)["']/g;

    for (const absFile of files) {
      const relFile = path.relative(root, absFile).replace(/\\/g, "/");
      const content = fs.readFileSync(absFile, "utf8");

      for (const match of content.matchAll(importRegex)) {
        const target = resolveImportPath(relFile, match[1]);

        if (!target) continue;

        // A feature barrel pulls that feature's whole module graph. A shared lib/
        // helper that imports it charges every consumer (and every test process)
        // for the whole feature: importing lib/permissions.ts cost ~13s of module
        // loading and delayed the test suite by more than a minute.
        if (/^\/features\/[^/]+(?:\/index)?$/.test(target)) {
          violations.push(`${relFile} -> ${match[1]}`);
        }
      }
    }

    assert.deepEqual(violations, []);
  });
});

describe("Typed storage contracts (lib/contracts/storageContracts.ts)", () => {
  it("validates stored MQTT QoS strictly and rejects invalid or partial strings", () => {
    assert.equal(parseStoredMqttQos("0"), 0);
    assert.equal(parseStoredMqttQos("1"), 1);
    assert.equal(parseStoredMqttQos(" 2 "), 2);
    assert.equal(parseStoredMqttQos("-1"), null);
    assert.equal(parseStoredMqttQos("3"), null);
    assert.equal(parseStoredMqttQos("1.5"), null);
    assert.equal(parseStoredMqttQos("1abc"), null);
    assert.equal(parseStoredMqttQos("NaN"), null);
    assert.equal(parseStoredMqttQos(""), null);
    assert.equal(parseStoredMqttQos(null), null);
  });

  it("normalizes stored MQTT settings and trims whitespace-only entries to null", () => {
    const storage = createMemoryStorage({
      [STORAGE_KEYS.MQTT_BROKER_URL]: "   ",
      [STORAGE_KEYS.MQTT_BASE_TOPIC]: "  Home/Main  ",
      [STORAGE_KEYS.MQTT_QOS]: "2",
    });

    assert.deepEqual(readStoredMqttSettings(storage), {
      brokerUrl: null,
      baseTopic: "Home/Main",
      qos: 2,
    });
    assert.deepEqual(readStoredMqttSettings(null), {
      brokerUrl: null,
      baseTopic: null,
      qos: null,
    });
  });

  it("validates remembered local WebSocket hosts and rejects unsafe schemes or wildcard IPs", () => {
    assert.equal(parseStoredLocalWsHost("192.168.4.1"), "192.168.4.1");
    assert.equal(parseStoredLocalWsHost("  achaemenid.local  "), "achaemenid.local");
    assert.equal(parseStoredLocalWsHost("0.0.0.0"), null);
    assert.equal(parseStoredLocalWsHost("ws://192.168.4.1"), null);
    assert.equal(parseStoredLocalWsHost("192.168.4.1/ws"), null);
    assert.equal(parseStoredLocalWsHost("host with space"), null);
    assert.equal(parseStoredLocalWsHost(""), null);
    assert.equal(parseStoredLocalWsHost(null), null);
  });

  it("parses valid cached music track payloads and rejects corrupted or legacy-incomplete JSON", () => {
    const valid = JSON.stringify({
      source: "online-playlist",
      track: {
        url: "https://cdn.example/song.mp3",
        title: "Calm",
        creator: "Aria",
        isLocal: false,
      },
    });

    assert.deepEqual(parseStoredCachedTrack(valid), {
      source: "online-playlist",
      track: {
        url: "https://cdn.example/song.mp3",
        title: "Calm",
        creator: "Aria",
        isLocal: false,
      },
    });

    assert.equal(parseStoredCachedTrack("{bad-json"), null);
    assert.equal(parseStoredCachedTrack(JSON.stringify({ source: "", track: {} })), null);
    assert.equal(
      parseStoredCachedTrack(
        JSON.stringify({
          source: "online-playlist",
          track: { url: "", title: "x", creator: "y", isLocal: false },
        }),
      ),
      null,
    );
    assert.equal(parseStoredCachedTrack(null), null);
  });

  it("parses motion boot flags deterministically", () => {
    assert.equal(parseMotionBootFlag("0"), false);
    assert.equal(parseMotionBootFlag("1"), true);
    assert.equal(parseMotionBootFlag("true"), null);
    assert.equal(parseMotionBootFlag(""), null);
    assert.equal(parseMotionBootFlag(null), null);
  });
});

describe("Typed custom DOM event contracts & listener cleanup (lib/contracts/dashboardEvents.ts)", () => {
  it("delivers validated visibility payloads, ignores malformed events, and cleans up idempotently", () => {
    const target = new EventTarget();
    const received = [];
    const unsubscribe = subscribeDashboardPageVisibility((visible) => {
      received.push(visible);
    }, target);

    dispatchDashboardPageVisibility(false, target);
    dispatchDashboardPageVisibility(true, target);

    // Malformed payloads must be ignored without throwing.
    target.dispatchEvent(new Event(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE));
    target.dispatchEvent(
      new CustomEvent(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, { detail: "not-a-boolean" }),
    );
    target.dispatchEvent(new CustomEvent("unrelated:event", { detail: false }));

    assert.deepEqual(received, [false, true]);
    assert.equal(
      readDashboardPageVisibilityDetail(
        new CustomEvent(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, { detail: false }),
      ),
      false,
    );
    assert.equal(readDashboardPageVisibilityDetail(new Event("other")), null);

    // Cleanup must stop subsequent notifications and tolerate repeated calls.
    unsubscribe();
    unsubscribe();
    dispatchDashboardPageVisibility(false, target);
    assert.deepEqual(received, [false, true]);
  });

  it("dispatches structured runtime error payloads on the canonical channel", () => {
    const target = new EventTarget();
    let captured = null;

    target.addEventListener(DASHBOARD_EVENTS.RUNTIME_ERROR, (event) => {
      if (event instanceof CustomEvent) {
        captured = event.detail;
      }
    });

    dispatchRuntimeErrorEvent(
      {
        message: "Render failure",
        stack: "Error: Render failure",
        componentStack: "\n at Workspace",
      },
      target,
    );

    assert.deepEqual(captured, {
      message: "Render failure",
      stack: "Error: Render failure",
      componentStack: "\n at Workspace",
    });
  });
});

describe("Store migration & schema guards (usePreferencesStore & useIoTStore)", () => {
  it("recovers safely when persisted usePreferencesStore payload is null, primitive, or array", () => {
    const migrate = usePreferencesStore.persist.getOptions().migrate;
    assert.equal(typeof migrate, "function");

    for (const corrupted of [null, undefined, "corrupted-json", 42, ["bad"]]) {
      const migrated = migrate(corrupted, 1);
      assert.equal(migrated.alwaysOnSensitivity, "quiet");
      assert.equal(migrated.notificationsMode, "all");
      assert.equal(migrated.alwaysOnWakeWord, "هی خانه");
      assert.deepEqual(migrated.themeOverrides, {});
      assert.deepEqual(migrated.segmentPersonalizations, {});
      assert.deepEqual(migrated.groupPersonalizations, {});
    }
  });

  it("migrates legacy preferences payloads while stripping removed fields and guarding invalid types", () => {
    const migrate = usePreferencesStore.persist.getOptions().migrate;
    const migrated = migrate(
      {
        animationsFps: 120,
        notificationLevel: "verbose",
        accent4: "#FF00AA",
        themeTransitionVariant: "nonexistent-transition",
        workspaceDisplayMode: "broken-mode",
        themeOverrides: "not-an-object",
        userProfile: ["not-a-profile"],
        dailyIconAssignmentsByProfile: 99,
        alwaysOnVoiceEnabled: "yes",
        alwaysOnWakeWord: "   ",
        alwaysOnSensitivity: "extreme",
        notificationsMode: "invalid-mode",
      },
      3,
    );

    assert.equal("animationsFps" in migrated, false);
    assert.equal("notificationLevel" in migrated, false);
    assert.equal(migrated.themePreset, "custom");
    assert.equal(migrated.workspaceDisplayMode, "grid");
    assert.deepEqual(migrated.themeOverrides, {});
    assert.deepEqual(migrated.dailyIconAssignmentsByProfile, {});
    assert.equal(migrated.alwaysOnVoiceEnabled, true);
    assert.equal(migrated.alwaysOnWakeWordEnabled, true);
    assert.equal(migrated.alwaysOnContinueWhenAppClosed, true);
    assert.equal(migrate({ alwaysOnVoiceEnabled: false }, 14).alwaysOnVoiceEnabled, true);
    assert.equal(migrated.alwaysOnWakeWord, "هی خانه");
    assert.equal(migrated.alwaysOnSensitivity, "quiet");
    assert.equal(migrated.notificationsMode, "all");
  });

  it("hydrates useIoTStore deterministically from legacy and partially malformed ESP configs", () => {
    const initialState = useIoTStore.getState();

    try {
      const normalized = deserializeFromCloudflare({
        segments_definition: [
          {
            id: "legacy_pin_1",
            name: "Main Lamp",
            pin: "2",
            type: "gpio_toggle",
            state: true,
          },
          {
            id: "pwm_dimmer",
            name: "Dimmer",
            pin: "14",
            type: "analog_output",
            pwmResolution: 99,
            analogValue: 99999,
          },
        ],
        automations: [{ id: "auto_1", enabled: true }],
      });

      useIoTStore.getState().applyEspConfig(normalized);
      const state = useIoTStore.getState();

      assert.equal(state.segments.length, 2);
      assert.equal(state.segments[0].id, "legacy_pin_1");
      assert.equal(state.segments[0].group, "Test");
      assert.equal(state.segments[1].id, "pwm_dimmer");
      assert.equal(state.pinsState["2"], true);
    } finally {
      useIoTStore.setState({
        segments: initialState.segments,
        pinsState: initialState.pinsState,
        analogValues: initialState.analogValues,
        automations: initialState.automations,
      });
    }
  });
});

describe("MQTT settings boundary & listener cleanup", () => {
  it("falls back safely when storage throws or contains invalid QoS / whitespace settings", () => {
    const throwingStorage = {
      getItem() {
        throw new Error("SecurityError: storage denied");
      },
    };

    assert.deepEqual(
      getMqttSettings({
        storeConfig: null,
        storage: throwingStorage,
      }),
      {
        brokerUrl: "wss://broker.mqtty.com:8884/mqtt",
        baseTopic: "KamyarIoT/Achaemenid",
        qos: 1,
        username: "",
        password: "",
      },
    );

    const invalidStorage = createMemoryStorage({
      [STORAGE_KEYS.MQTT_BROKER_URL]: "   ",
      [STORAGE_KEYS.MQTT_BASE_TOPIC]: "Custom/Topic",
      [STORAGE_KEYS.MQTT_QOS]: "99",
    });

    assert.deepEqual(
      getMqttSettings({
        storeConfig: {
          broker_ws_url: "   ",
          base_topic: "",
          qos: 99,
        },
        storage: invalidStorage,
      }),
      {
        brokerUrl: "wss://broker.mqtty.com:8884/mqtt",
        baseTopic: "Custom/Topic",
        qos: 1,
        username: "",
        password: "",
      },
    );
  });

  it("unregisters onMqttStateChange callbacks cleanly without leaking stale listeners", () => {
    const startCount = stateCallbacks.length;
    const events = [];
    const unsubscribe = onMqttStateChange((pinId, state) => {
      events.push([pinId, state]);
    });

    assert.equal(stateCallbacks.length, startCount + 1);

    for (const cb of stateCallbacks) cb("2", true);
    assert.deepEqual(events, [["2", true]]);

    unsubscribe();
    unsubscribe();
    assert.equal(stateCallbacks.length, startCount);

    for (const cb of stateCallbacks) cb("2", false);
    assert.deepEqual(events, [["2", true]]);
  });
});

describe("Cloudflare Worker network outage & failure-handling boundaries", () => {
  afterEach(() => {
    setCloudflareWorkerUrl("");
    setActiveAuthBackend(null);
    setAuthBearerToken(null);
    registerAuthSessionExpiredHandler(null);
    resetCloudflareCircuitBreaker();
  });

  it("handles Cloudflare network outages, opens circuit breaker after threshold, and fast-fails", async () => {
    setCloudflareWorkerUrl("https://worker.example.workers.dev");
    setActiveAuthBackend("cloudflare");

    const breaker = new CircuitBreaker({
      serviceName: "test-cloudflare",
      failureThreshold: 2,
      resetTimeoutMs: 60_000,
    });
    let fetchCalls = 0;
    const failingFetch = async () => {
      fetchCalls += 1;
      throw new TypeError("Failed to fetch: network offline");
    };

    await assert.rejects(
      fetchConfigFromCloudflare({
        fetchFn: failingFetch,
        circuitBreaker: breaker,
        retryAttempts: 1,
        timeoutMs: 100,
      }),
      /Failed to fetch/,
    );
    await assert.rejects(
      fetchConfigFromCloudflare({
        fetchFn: failingFetch,
        circuitBreaker: breaker,
        retryAttempts: 1,
        timeoutMs: 100,
      }),
      /Failed to fetch/,
    );
    await assert.rejects(
      fetchConfigFromCloudflare({
        fetchFn: failingFetch,
        circuitBreaker: breaker,
        retryAttempts: 1,
        timeoutMs: 100,
      }),
      CircuitOpenError,
    );

    assert.equal(fetchCalls, 2);
    assert.equal(breaker.getState(), "OPEN");
  });

  it("handles HTTP 401 session expiration and HTTP 500 outages cleanly during saveConfigToCloudflare", async () => {
    setCloudflareWorkerUrl("https://worker.example.workers.dev");
    setActiveAuthBackend("cloudflare");
    setAuthBearerToken("valid-token");

    let sessionExpiredCount = 0;
    registerAuthSessionExpiredHandler(() => {
      sessionExpiredCount += 1;
    });

    const breaker = new CircuitBreaker({
      serviceName: "test-cloudflare-save",
      failureThreshold: 3,
      resetTimeoutMs: 60_000,
    });

    const unauthorizedResult = await saveConfigToCloudflare(
      { segments: [] },
      {
        fetchFn: async () =>
          new Response(JSON.stringify({ error: "Session expired" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }),
        circuitBreaker: breaker,
        retryAttempts: 1,
        timeoutMs: 100,
      },
    );

    assert.equal(unauthorizedResult.success, false);
    assert.equal(sessionExpiredCount, 1);

    const outageResult = await saveConfigToCloudflare(
      { segments: [] },
      {
        fetchFn: async () =>
          new Response(JSON.stringify({ error: "Worker KV unreachable" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          }),
        circuitBreaker: breaker,
        retryAttempts: 1,
        timeoutMs: 100,
      },
    );

    assert.equal(outageResult.success, false);
    assert.equal(outageResult.message, "Worker KV unreachable");
  });
});

describe("Restricted RBAC & Bridge Auth edge-case boundaries", () => {
  afterEach(() => {
    setActiveAuthUserSnapshot(null);
  });

  it("denies all protected IoT actions when no authenticated principal is active", () => {
    setActiveAuthUserSnapshot(null);
    const segments = [{ id: "seg_1", pin: "2", group: "Living" }];
    const macro = { actions: [{ actionKind: "pin", targetPin: "2" }] };

    assert.equal(isSegmentVisibleForBridgeUser(null, "seg_1", "Living"), false);
    assert.equal(isCompositeVisibleForBridgeUser(null, "cmp_1", "Living"), false);
    assert.equal(canBridgeUserView(null, "home"), false);
    assert.equal(canBridgeUserEditHardwareConfig(null), false);
    assert.equal(canBridgeUserUseVoice(null), false);
    assert.equal(canBridgeUserControlPin(null, "2", segments, []), false);
    assert.equal(canBridgeUserExecuteMacro(null, macro, segments, []), false);
    assert.deepEqual(filterVisibleBridgeGroups(null, ["Living"], segments, []), []);
  });

  it("grants device guests local hardware access without account or network administration", () => {
    const guest = {
      id: "device-guest",
      username: "offline-guest",
      displayName: "مهمان محلی",
      role: "guest",
      status: "active",
      localOnly: true,
      permissions: {
        allowedViews: ["home", "easy_setup", "modules", "lighting", "automations", "settings"],
        deviceAccess: {
          mode: "all",
          groups: [],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: true,
        canExecuteMacros: true,
        canUseVoiceCommands: false,
        canEditHardwareConfig: true,
      },
    };
    const segments = [{ id: "seg_1", pin: "2", group: "Living" }];

    assert.equal(canBridgeUserView(guest, "home"), true);
    assert.equal(canBridgeUserView(guest, "settings"), true);
    assert.equal(canBridgeUserView(guest, "profile"), false);
    assert.equal(canBridgeUserView(guest, "users"), false);
    assert.equal(canBridgeUserEditHardwareConfig(guest), true);
    assert.equal(canBridgeUserControlPin(guest, "2", segments, []), true);
    assert.equal(canBridgeUserUseVoice(guest), false);
    assert.equal(
      canBridgeUserExecuteMacro(
        guest,
        {
          actions: [
            { targetPin: "2", actionOn: true },
            { actionKind: "notify", targetPin: "", notifyMessage: "تمام" },
          ],
        },
        segments,
        [],
      ),
      true,
    );
    assert.equal(
      canBridgeUserExecuteMacro(
        guest,
        { actions: [{ actionKind: "http", targetPin: "2" }] },
        segments,
        [],
      ),
      false,
    );
    assert.deepEqual(filterVisibleBridgeGroups(guest, ["Living"], segments, []), ["Living"]);
  });

  it("denies all operations for suspended users regardless of elevated role", () => {
    const suspendedManager = {
      id: "u_suspended",
      username: "manager1",
      displayName: "Suspended Manager",
      role: "manager",
      status: "suspended",
      permissions: {
        allowedViews: ["home", "settings"],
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
      },
    };

    const segments = [{ id: "seg_1", pin: "2", group: "Living" }];

    assert.equal(isSegmentVisibleForBridgeUser(suspendedManager, "seg_1", "Living"), false);
    assert.equal(canBridgeUserView(suspendedManager, "home"), false);
    assert.equal(canBridgeUserEditHardwareConfig(suspendedManager), false);
    assert.equal(canBridgeUserUseVoice(suspendedManager), false);
    assert.equal(canBridgeUserControlPin(suspendedManager, "2", segments, []), false);
    assert.equal(
      canBridgeUserExecuteMacro(
        suspendedManager,
        { actions: [{ actionKind: "pin", targetPin: "2" }] },
        segments,
        [],
      ),
      false,
    );
    assert.deepEqual(filterVisibleBridgeGroups(suspendedManager, ["Living"], segments, []), []);
  });

  it("enforces allowlist and denylist boundaries for restricted members across pins and macros", () => {
    const allowlistMember = {
      id: "u_member",
      username: "guest",
      displayName: "Guest",
      role: "member",
      status: "active",
      permissions: {
        allowedViews: ["home"],
        deviceAccess: {
          mode: "allowlist",
          groups: ["Living"],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: true,
        canExecuteMacros: true,
        canUseVoiceCommands: false,
        canEditHardwareConfig: false,
      },
    };

    const segments = [
      { id: "seg_living", pin: "2", group: "Living" },
      { id: "seg_garage", pin: "4", group: "Garage" },
    ];

    assert.equal(canBridgeUserControlPin(allowlistMember, "2", segments, []), true);
    assert.equal(canBridgeUserControlPin(allowlistMember, "4", segments, []), false);
    assert.equal(canBridgeUserEditHardwareConfig(allowlistMember), false);
    assert.equal(canBridgeUserUseVoice(allowlistMember), false);

    // Macro touching both an allowed and a forbidden pin must be denied as a whole.
    assert.equal(
      canBridgeUserExecuteMacro(
        allowlistMember,
        {
          actions: [
            { actionKind: "pin", targetPin: "2" },
            { actionKind: "pin", targetPin: "4" },
          ],
        },
        segments,
        [],
      ),
      false,
    );
    assert.equal(
      canBridgeUserExecuteMacro(
        allowlistMember,
        { actions: [{ actionKind: "pin", targetPin: "2" }] },
        segments,
        [],
      ),
      true,
    );
  });

  it("normalizes corrupted user permissions and cleans up bridge auth snapshot subscriptions", () => {
    const normalizedInvalidMode = normalizeUserPermissions(
      {
        allowedViews: ["unknown-view", "settings"],
        deviceAccess: {
          mode: "corrupted-mode",
          groups: ["", "  Kitchen  ", "Kitchen"],
          segmentIds: ["seg_1", ""],
          compositeDeviceIds: [],
        },
        canControlOutputs: false,
      },
      "member",
    );

    assert.ok(normalizedInvalidMode.allowedViews.includes("home"));
    assert.equal(normalizedInvalidMode.allowedViews.includes("unknown-view"), false);
    assert.equal(normalizedInvalidMode.deviceAccess.mode, "all");
    assert.deepEqual(normalizedInvalidMode.deviceAccess.groups, []);
    assert.equal(normalizedInvalidMode.canControlOutputs, false);

    const normalizedAllowlist = normalizeUserPermissions(
      {
        deviceAccess: {
          mode: "allowlist",
          groups: ["", "  Kitchen  ", "Kitchen"],
          segmentIds: ["seg_1", "", "seg_1"],
          compositeDeviceIds: [],
        },
      },
      "member",
    );

    assert.equal(normalizedAllowlist.deviceAccess.mode, "allowlist");
    assert.deepEqual(normalizedAllowlist.deviceAccess.groups, ["Kitchen"]);
    assert.deepEqual(normalizedAllowlist.deviceAccess.segmentIds, ["seg_1"]);

    let notifications = 0;
    const unsubscribe = subscribeActiveAuthUserSnapshot(() => {
      notifications += 1;
    });

    setActiveAuthUserSnapshot({
      id: "u_1",
      username: "u1",
      displayName: "U1",
      role: "member",
      status: "active",
      permissions: normalizedInvalidMode,
    });
    assert.equal(notifications, 1);

    unsubscribe();
    unsubscribe();
    setActiveAuthUserSnapshot(null);
    assert.equal(notifications, 1);
  });
});
