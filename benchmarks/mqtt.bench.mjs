import { parseMqttStateMessage } from "../features/iot/services/mqtt/messageParser.ts";
import { buildUpdateRuleFrame } from "../features/iot/services/mqtt/segmentPublishers.ts";
import { buildSegments } from "./fixtures.mjs";

const encoder = new TextEncoder();
const encode = (value) => encoder.encode(JSON.stringify(value));

function buildStateSyncPayload() {
  const segments = buildSegments();
  const states = {};
  const timers = {};
  const values = {};
  const resolutions = {};
  const ids = {};

  for (let i = 0; i < segments.length; i++) {
    const { pin, id } = segments[i];
    states[pin] = i % 2 === 0;
    timers[pin] = i % 4 === 0 ? 120.4 : 0;
    values[pin] = (i * 97) % 256;
    resolutions[pin] = 8;
    ids[pin] = id;
  }

  const virtual = {};
  const nodes = [];

  for (let n = 1; n <= 4; n++) {
    nodes.push({
      id: n,
      mac: `AA:BB:CC:DD:EE:0${n}`,
      cap: 8,
      chip: 3,
      name: `Node ${n}`,
      online: true,
    });

    for (let r = 0; r < 4; r++) {
      const vpin = 200 + n * 4 + r;
      states[vpin] = r % 2 === 1;
      timers[vpin] = 0;
      virtual[vpin] = { node: n, rpin: r };
    }
  }

  return encode({ type: "state_sync", states, timers, values, resolutions, ids, virtual, nodes });
}

const ruleActions = (actionOn) =>
  Array.from({ length: 8 }, (_, i) => ({
    reqHold: i % 3,
    targetPin: String(12 + i),
    actionOn,
    actionType: 0,
    delay: i * 100,
  }));

export function registerMqttBenchmarks(bench) {
  const stateSync = buildStateSyncPayload();
  const pinUpdate = encode({ type: "pin_update", pin: 18, state: 1, value: 200, resolution: 8 });
  const commandAck = encode({ type: "command_ack", pin: "5", state: true });
  const highActions = ruleActions(true);
  const lowActions = ruleActions(false);

  bench
    .add("mqtt: parse full state_sync snapshot", () => parseMqttStateMessage(stateSync))
    .add("mqtt: parse pin_update event", () => parseMqttStateMessage(pinUpdate))
    .add("mqtt: parse command_ack event", () => parseMqttStateMessage(commandAck))
    .add("mqtt: encode UPDATE_RULE frame (8 high + 8 low actions)", () =>
      buildUpdateRuleFrame(4, highActions, lowActions),
    );
}
