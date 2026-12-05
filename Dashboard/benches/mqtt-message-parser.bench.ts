import type { Bench } from "tinybench";
import {
  parseMqttStateMessage,
  parseMqttStatusMessage,
} from "@/features/iot/services/mqtt/messageParser";

const encoder = new TextEncoder();
const encode = (value: unknown): Uint8Array => encoder.encode(JSON.stringify(value));

const OUTPUT_PINS = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27];
const ANALOG_PINS = [32, 33, 34, 35, 36, 39];

function buildStateSyncPayload(): Uint8Array {
  const states: Record<string, boolean | number> = {};
  const timers: Record<string, number> = {};
  const values: Record<string, number> = {};
  const resolutions: Record<string, number> = {};
  const ids: Record<string, string> = {};

  for (let i = 0; i < OUTPUT_PINS.length; i++) {
    const pin = OUTPUT_PINS[i];
    states[pin] = i % 3 === 0 ? 1 : i % 2 === 0;
    timers[pin] = i % 4 === 0 ? 120.4 + i : 0;
    ids[pin] = `gpio_${pin}`;
  }

  for (let i = 0; i < ANALOG_PINS.length; i++) {
    const pin = ANALOG_PINS[i];
    values[pin] = 512 * i + 37.6;
    resolutions[pin] = 12;
    ids[pin] = `adc_${pin}`;
  }

  // Virtual pins (100+) are outputs on auxiliary ESP-NOW nodes.
  const virtualPins: Record<string, { node: number; rpin: number }> = {};
  const nodes = [];

  for (let node = 1; node <= 8; node++) {
    nodes.push({
      id: node,
      mac: `aa:bb:cc:dd:ee:${node.toString(16).padStart(2, "0")}`,
      cap: 4,
      chip: node % 3,
      name: ` Node ${node} `,
      online: node % 2 === 0,
    });

    for (let rpin = 0; rpin < 4; rpin++) {
      const virtualPin = 100 + (node - 1) * 4 + rpin;
      virtualPins[virtualPin] = { node, rpin: 16 + rpin };
      states[virtualPin] = rpin % 2 === 0;
    }
  }

  return encode({
    type: "state_sync",
    states,
    timers,
    values,
    resolutions,
    ids,
    virtual: virtualPins,
    nodes,
  });
}

const stateSyncPayload = buildStateSyncPayload();
const pinUpdatePayload = encode({
  type: "pin_update",
  pin: 18,
  state: 1,
  value: 2048,
  resolution: 12,
});
const commandAckPayload = encode({ type: "command_ack", pin: 25, state: true });
const legacyPinPayload = encode({ id: 5, value: "1" });
const statusOnlinePayload = encode({ status: "online", ip: "192.168.1.42" });
const statusOfflinePayload = encoder.encode("offline");

export function registerMqttMessageParserBenchmarks(bench: Bench): void {
  bench
    .add("parseMqttStateMessage: state_sync snapshot (49 pins, 8 aux nodes)", () => {
      parseMqttStateMessage(stateSyncPayload);
    })
    .add("parseMqttStateMessage: pin_update event", () => {
      parseMqttStateMessage(pinUpdatePayload);
    })
    .add("parseMqttStateMessage: command_ack event", () => {
      parseMqttStateMessage(commandAckPayload);
    })
    .add("parseMqttStateMessage: legacy id/value event", () => {
      parseMqttStateMessage(legacyPinPayload);
    })
    .add("parseMqttStatusMessage: online JSON status", () => {
      parseMqttStatusMessage(statusOnlinePayload);
    })
    .add("parseMqttStatusMessage: offline LWT", () => {
      parseMqttStatusMessage(statusOfflinePayload);
    });
}
