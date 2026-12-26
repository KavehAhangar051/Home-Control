import assert from "node:assert/strict";
import { it } from "node:test";
import {
  DeviceTelemetryTracker,
  deviceTelemetryTracker,
} from "../lib/iot/safety-boundary/device-telemetry-tracker.ts";
import { createMqttMessageHandler } from "../features/iot/services/mqtt/init.ts";
import { parseMqttStateMessage } from "../features/iot/services/mqtt/messageParser.ts";

it("bounds observations, rejects older receipts and expires on clock reversal or staleness", () => {
  const tracker = new DeviceTelemetryTracker();
  const now = Date.now();
  tracker.recordPin("mqtt", "5", true, now - 20);
  tracker.recordPin("mqtt", "5", false, now - 21);
  assert.equal(tracker.getObservation("mqtt", "5").reportedState, true);
  tracker.recordPin("mqtt", "999", false, now);
  assert.equal(tracker.getObservation("mqtt", "999"), null);
  assert.equal(tracker.getObservation("mqtt", "5", 0), null);
  assert.equal(tracker.getObservation("mqtt", "5", 60001), null);
  tracker.clearSource("mqtt");
  assert.equal(tracker.getObservation("mqtt", "5"), null);
  tracker.recordPin("mqtt", "5", false, now + 1_000_000);
  assert.equal(tracker.getObservation("mqtt", "5"), null);
});

it("MQTT observes only non-retained live frames and ignores ACKs and cleared async work", async () => {
  deviceTelemetryTracker.clearSource("mqtt");
  const pending = [];
  const handler = createMqttMessageHandler({
    commandTopic: "cmd",
    stateTopic: "state",
    statusTopic: "status",
    qos: 1,
    isCurrentGeneration: () => true,
    getSnapshot: () => ({ isLocalWebSocketConnected: false }),
    queueStateUpdate: () => {},
    flushStateUpdates: () => {},
    publishFrame: () => {},
    parseStateAsync: () => new Promise((resolve) => pending.push(resolve)),
  });
  const frame = new Uint8Array([1]);
  handler("state", frame, { retain: true });
  pending.shift()({ kind: "pin_update", pinId: "5", state: true, source: "json" });
  await Promise.resolve();
  assert.equal(deviceTelemetryTracker.getObservation("mqtt", "5"), null);
  handler("state", frame, { retain: false });
  pending.shift()(
    parseMqttStateMessage(
      new TextEncoder().encode(JSON.stringify({ type: "command_ack", pin: 5, state: true })),
    ),
  );
  await Promise.resolve();
  assert.equal(deviceTelemetryTracker.getObservation("mqtt", "5"), null);
  handler("state", frame, { retain: false });
  pending.shift()({ kind: "pin_update", pinId: "5", state: true, source: "json" });
  await Promise.resolve();
  assert.equal(deviceTelemetryTracker.getObservation("mqtt", "5").reportedState, true);
  handler("state", frame, { retain: false });
  deviceTelemetryTracker.clearSource("mqtt");
  pending.shift()({ kind: "pin_update", pinId: "5", state: false, source: "json" });
  await Promise.resolve();
  assert.equal(deviceTelemetryTracker.getObservation("mqtt", "5"), null);
});
