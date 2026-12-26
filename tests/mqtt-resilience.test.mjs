import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLocalWebSocketController } from "../features/iot/hooks/achaemenidState/useConnectionStrategy.ts";
import {
  createMqttMessageHandler,
  createMqttResumeController,
  createStateUpdateQueue,
  MQTT_TELEMETRY_BATCH_WINDOW_MS,
} from "../features/iot/services/mqtt/init.ts";
import { V2_PRESENCE_ON_FRAME, V2_SYNC_REQ_FRAME } from "../features/iot/services/mqtt/wireV2.ts";

describe("MQTT Resume & Reconnect Controller", () => {
  it("returns noop when MQTT client has not been initialized", () => {
    const resume = createMqttResumeController({
      getClient: () => null,
      getSettings: () => ({ baseTopic: "Home/Test", qos: 1 }),
    });

    assert.equal(resume(), "noop");
  });

  it("publishes presence online and state sync once per cooldown window when connected", () => {
    let clock = 10_000;
    const published = [];

    const resume = createMqttResumeController({
      getClient: () => ({
        connected: true,
        publish: (topic, payload, options) => published.push({ topic, payload, options }),
      }),
      getSettings: () => ({ baseTopic: "Home/Test", qos: 2 }),
      now: () => clock,
      minSyncIntervalMs: 3000,
    });

    assert.equal(resume(), "synced");
    assert.equal(published.length, 2);
    assert.equal(published[0].topic, "Home/Test/Command");
    // Presence and sync are single-byte wire v2 frames (0x85 / 0x84), not the v1 [0x04][0x01] pair.
    assert.deepEqual(Array.from(published[0].payload), Array.from(V2_PRESENCE_ON_FRAME));
    assert.deepEqual(Array.from(published[0].payload), [0x85]);
    assert.deepEqual(Array.from(published[1].payload), Array.from(V2_SYNC_REQ_FRAME));
    assert.deepEqual(Array.from(published[1].payload), [0x84]);
    assert.deepEqual(published[0].options, { qos: 2 });

    // Immediate second call within 3s cooldown is throttled
    clock += 1200;
    assert.equal(resume(), "throttled");
    assert.equal(published.length, 2);

    // After cooldown expires, syncs again
    clock += 2000;
    assert.equal(resume(), "synced");
    assert.equal(published.length, 4);
  });

  it("triggers immediate reconnect when client exists but disconnected while asleep", () => {
    let clientReconnectCalls = 0;
    let fallbackReconnectCalls = 0;

    const resumeWithClientMethod = createMqttResumeController({
      getClient: () => ({
        connected: false,
        publish: () => {},
        reconnect: () => {
          clientReconnectCalls += 1;
        },
      }),
      getSettings: () => ({ baseTopic: "Home/Test", qos: 1 }),
      onReconnect: () => {
        fallbackReconnectCalls += 1;
      },
    });

    assert.equal(resumeWithClientMethod(), "reconnected");
    assert.equal(clientReconnectCalls, 1);
    assert.equal(fallbackReconnectCalls, 0);

    const resumeWithFallback = createMqttResumeController({
      getClient: () => ({
        connected: false,
        publish: () => {},
      }),
      getSettings: () => ({ baseTopic: "Home/Test", qos: 1 }),
      onReconnect: () => {
        fallbackReconnectCalls += 1;
      },
    });

    assert.equal(resumeWithFallback(), "reconnected");
    assert.equal(fallbackReconnectCalls, 1);
  });
});

describe("Rapid Toggle Race Condition — command_ack isolation", () => {
  const encodeJson = (obj) => new TextEncoder().encode(JSON.stringify(obj));

  const createMockSnapshot = (initialPinsState = { 5: false }) => {
    const snapshot = {
      isLocal: true,
      localIp: "192.168.1.50",
      isPageVisible: true,
      pinsState: { ...initialPinsState },
      pinsAnalogValue: { 5: 0 },
      pinsLastNonZeroValue: { 5: 255 },
      pinsPwmResolution: { 5: 8 },
      autoOffRemaining: { 5: 30 },
      setIsLocal: (val) => {
        snapshot.isLocal = val;
      },
      setLocalIp: (val) => {
        snapshot.localIp = val;
      },
      setPinsState: (updater) => {
        snapshot.pinsState = typeof updater === "function" ? updater(snapshot.pinsState) : updater;
      },
      setAutoOffRemaining: (timers) => {
        snapshot.autoOffRemaining = timers;
      },
      setPinsAnalogValue: (updater) => {
        snapshot.pinsAnalogValue =
          typeof updater === "function" ? updater(snapshot.pinsAnalogValue) : updater;
      },
      setPinsLastNonZeroValue: (updater) => {
        snapshot.pinsLastNonZeroValue =
          typeof updater === "function" ? updater(snapshot.pinsLastNonZeroValue) : updater;
      },
      setPinsPwmResolution: (updater) => {
        snapshot.pinsPwmResolution =
          typeof updater === "function" ? updater(snapshot.pinsPwmResolution) : updater;
      },
    };

    return snapshot;
  };

  it("ignores delayed command_ack state/value in MQTT handler and preserves rapid user toggle", () => {
    const snapshot = createMockSnapshot({ 5: false });
    const queueCalls = [];

    const stateQueue = createStateUpdateQueue({
      scheduleFrame: () => 1,
      cancelFrame: () => {},
      getSnapshot: () => snapshot,
      getCallbacks: () => [],
    });

    const handler = createMqttMessageHandler({
      commandTopic: "Home/Test/Command",
      stateTopic: "Home/Test/State",
      statusTopic: "Home/Test/Status",
      qos: 1,
      isCurrentGeneration: () => true,
      getSnapshot: () => snapshot,
      queueStateUpdate: (pinId, state, telemetry) => {
        queueCalls.push({ pinId, state, telemetry });
        stateQueue.queueStateUpdate(pinId, state, telemetry);
      },
      flushStateUpdates: stateQueue.flushStateUpdates,
      publishFrame: () => {},
    });

    // Delayed ACK from earlier ON arrives while pin is already toggled OFF by user
    handler(
      "Home/Test/State",
      encodeJson({ type: "command_ack", pin: 5, state: true, value: 255 }),
    );
    stateQueue.flushStateUpdates();

    assert.equal(queueCalls.length, 0);
    assert.equal(snapshot.pinsState["5"], false);
    assert.equal(snapshot.pinsAnalogValue["5"], 0);
    assert.equal(snapshot.autoOffRemaining["5"], 30);

    // Real hardware pin_update must still update UI state normally
    handler(
      "Home/Test/State",
      encodeJson({ type: "pin_update", pin: 5, state: true, source: "physical_input" }),
    );
    stateQueue.flushStateUpdates();

    assert.equal(queueCalls.length, 1);
    assert.equal(snapshot.pinsState["5"], true);
    assert.equal(snapshot.autoOffRemaining["5"], 0);
  });

  it("isolates delayed command_ack in Local WebSocket controller without mutating state", () => {
    let pinsState = { 5: false };
    let analogValues = { 5: 0 };
    let timers = { 5: 30 };
    let setPinsCalls = 0;
    let setAnalogCalls = 0;
    let setTimersCalls = 0;
    const dispatched = [];
    let activeSocket = null;

    const cleanup = createLocalWebSocketController({
      localIp: "192.168.1.50",
      isNativeRuntime: () => true,
      createWebSocket: () => {
        activeSocket = {
          readyState: 1,
          onopen: null,
          onmessage: null,
          onclose: null,
          onerror: null,
          send: () => {},
          close: () => {},
        };
        return activeSocket;
      },
      setLocalWs: () => {},
      setIsLocal: () => {},
      setPinsState: (updater) => {
        setPinsCalls += 1;
        pinsState = typeof updater === "function" ? updater(pinsState) : updater;
      },
      setPinsAnalogValue: (updater) => {
        setAnalogCalls += 1;
        analogValues = typeof updater === "function" ? updater(analogValues) : updater;
      },
      setAutoOffRemaining: (next) => {
        setTimersCalls += 1;
        timers = next;
      },
      dispatchLocalState: (pin, state) => {
        dispatched.push({ pin, state });
      },
    });

    activeSocket.onmessage({
      data: JSON.stringify({ type: "command_ack", pin: 5, state: true, value: 255 }),
    });

    assert.equal(setPinsCalls, 0);
    assert.equal(setAnalogCalls, 0);
    assert.equal(setTimersCalls, 0);
    assert.equal(dispatched.length, 0);
    assert.equal(pinsState["5"], false);
    assert.equal(analogValues["5"], 0);
    assert.equal(timers["5"], 30);

    // Real pin_update still applies and dispatches normally
    activeSocket.onmessage({
      data: JSON.stringify({ type: "pin_update", pin: 5, state: true, source: "physical_input" }),
    });

    assert.equal(setPinsCalls, 1);
    assert.equal(pinsState["5"], true);
    assert.equal(timers["5"], 0);
    assert.deepEqual(dispatched, [{ pin: "5", state: true }]);

    cleanup();
  });

  it("commits batched MQTT digital + analog telemetry atomically via setPinsStateAndAnalogValues", () => {
    let scheduledCb = null;
    let atomicCommits = 0;
    let separateDigitalCalls = 0;
    let separateAnalogCalls = 0;
    let committedPins = null;
    let committedAnalog = null;

    const queue = createStateUpdateQueue({
      scheduleFrame: (cb) => {
        scheduledCb = cb;

        return 1;
      },
      cancelFrame: () => {},
      getSnapshot: () => ({
        isLocal: false,
        hasReceivedMqttStatus: true,
        isPageVisible: true,
        localIp: null,
        segments: [],
        mqttConfig: null,
        showToast: () => {},
        setIsLocal: () => {},
        setLocalIp: () => {},
        setHasReceivedMqttStatus: () => {},
        setPinsState: () => {
          separateDigitalCalls += 1;
        },
        setPinsStateAndAnalogValues: (pins, analog) => {
          atomicCommits += 1;
          committedPins = pins;
          committedAnalog = analog;
        },
        pinsAnalogValue: { 32: 100 },
        pinsLastNonZeroValue: {},
        pinsPwmResolution: {},
        setPinsAnalogValue: () => {
          separateAnalogCalls += 1;
        },
        setPinsLastNonZeroValue: () => {},
        setPinsPwmResolution: () => {},
        autoOffRemaining: {},
        setAutoOffRemaining: () => {},
      }),
      getCallbacks: () => [],
    });

    queue.queueStateUpdate("34", true, { analogValue: 1024 });
    queue.queueStateUpdate("34", true, { analogValue: 2048 });
    queue.queueStateUpdate("32", false, { clearAnalogOnOff: true });

    assert.equal(atomicCommits, 0);
    scheduledCb();

    assert.equal(atomicCommits, 1);
    assert.equal(separateDigitalCalls, 0);
    assert.equal(separateAnalogCalls, 0);
    assert.deepEqual(committedPins, { 34: true, 32: false });
    assert.deepEqual(committedAnalog, { 34: 2048, 32: 0 });
  });

  it("batches rapid LocalWS pin_update bursts into one atomic store commit when telemetryBatchMs > 0", () => {
    let activeSocket = null;
    let atomicCommits = 0;
    let lastDigital = null;
    let lastAnalog = null;
    const pendingTimers = new Map();
    let nextTimerId = 1;

    const cleanup = createLocalWebSocketController({
      localIp: "192.168.1.55",
      telemetryBatchMs: MQTT_TELEMETRY_BATCH_WINDOW_MS,
      isNativeRuntime: () => true,
      getLocalNetworkInfo: async () => ({ isWifi: true }),
      discoverLocalHosts: async () => [],
      subscribeNetworkChanges: () => () => {},
      setIsLocal: () => {},
      setPinsState: () => {},
      setPinsStateAndAnalogValues: (pins, analog) => {
        atomicCommits += 1;
        lastDigital = pins;
        lastAnalog = analog;
      },
      getPinsAnalogValue: () => ({}),
      createWebSocket: () => {
        activeSocket = {
          readyState: 1,
          onopen: null,
          onmessage: null,
          onclose: null,
          onerror: null,
          send: () => {},
          close: () => {},
        };

        return activeSocket;
      },
      setLocalWs: () => {},
      dispatchLocalState: () => {},
      scheduleTimeout: (fn, delay) => {
        const id = nextTimerId++;
        pendingTimers.set(id, { fn, delay });

        return id;
      },
      clearTimeoutFn: (id) => {
        pendingTimers.delete(id);
      },
    });

    activeSocket.onmessage({ data: JSON.stringify({ type: "pin_update", pin: 34, value: 400 }) });
    activeSocket.onmessage({ data: JSON.stringify({ type: "pin_update", pin: 34, value: 900 }) });
    activeSocket.onmessage({ data: JSON.stringify({ type: "pin_update", pin: 35, value: 1200 }) });

    // Buffered until the 85ms coalescing timer fires
    assert.equal(atomicCommits, 0);

    const batchEntry = Array.from(pendingTimers.values()).find((entry) => entry.delay === 85);
    assert.ok(batchEntry, "expected an 85ms telemetry batch timer");
    batchEntry.fn();

    assert.equal(atomicCommits, 1);
    assert.deepEqual(lastDigital, { 34: true, 35: true });
    assert.deepEqual(lastAnalog, { 34: 900, 35: 1200 });

    cleanup();
  });
});
