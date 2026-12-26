import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBusSendRawFrame,
  buildDeleteBusCodeFrame,
  buildDeleteBusFrame,
  buildDeleteBusRuleFrame,
  buildSendBusCodeFrame,
  buildUpsertBusCodeFrame,
  buildUpsertBusFrame,
  buildUpsertBusRuleFrame,
  parseBusPayload,
} from "../features/iot/services/mqtt/busFrames.ts";
import { buildBusPreset } from "../features/iot/services/mqtt/busPresets.ts";

test("parseBusPayload supports escaped ASCII and variable-length HEX", () => {
  const ascii = parseBusPayload("AT\\r\\n", 1);
  assert.equal(ascii.ok, true);
  assert.deepEqual([...ascii.bytes], [0x41, 0x54, 0x0d, 0x0a]);

  const hex = parseBusPayload("7E FF 06 03 00 00 01 FE F7 EF", 0);
  assert.equal(hex.ok, true);
  assert.equal(hex.bytes.length, 10);
  assert.equal(hex.bytes[0], 0x7e);
  assert.equal(hex.bytes[9], 0xef);

  const bad = parseBusPayload("ZZ", 0);
  assert.equal(bad.ok, false);
});

test("bus binary frames match firmware BusParsers.cpp layout byte-for-byte", () => {
  const busFrame = buildUpsertBusFrame({
    busId: 1,
    label: "SIM800",
    kind: 0,
    enabled: true,
    uartFrameMode: 2,
    pins: [16, 17, -1, -1],
    param: 9600,
  });
  assert.equal(busFrame.length, 12);
  assert.equal(busFrame[0], 0x16);
  assert.equal(busFrame[1], 1);
  assert.equal(busFrame[2], 0);
  assert.equal(busFrame[3], 0x01 | (2 << 1));
  assert.equal(busFrame[4], 16);
  assert.equal(busFrame[5], 17);
  assert.equal(new DataView(busFrame.buffer).getUint32(8, true), 9600);

  assert.deepEqual([...buildDeleteBusFrame(1, true)], [0x17, 1, 1]);
  assert.deepEqual([...buildDeleteBusCodeFrame(5)], [0x19, 5]);
  assert.deepEqual([...buildSendBusCodeFrame(1, 5)], [0x1a, 1, 5]);
  assert.deepEqual([...buildDeleteBusRuleFrame(3)], [0x1d, 3]);

  const codeBytes = new Uint8Array([0x01, 0xff]);
  const codeFrame = buildUpsertBusCodeFrame(
    {
      codeId: 2,
      busId: 1,
      label: "short",
      direction: 1,
      encoding: 2,
      enabled: true,
      matchMode: 0,
      targetAddr: 0x20,
      regAddr: 0x09,
      readLen: 1,
      pollIntervalMs: 250,
      payloadText: "01 FF",
    },
    codeBytes,
  );
  assert.equal(codeFrame.length, 15);
  assert.equal(codeFrame[0], 0x18);
  assert.equal(new DataView(codeFrame.buffer).getUint16(9, true), 250);
  assert.equal(new DataView(codeFrame.buffer).getUint16(11, true), 2);
  assert.deepEqual([...codeFrame.slice(13)], [0x01, 0xff]);

  const rawFrame = buildBusSendRawFrame(1, 0x20, 2, new Uint8Array([0xaa]));
  assert.equal(rawFrame.length, 8);
  assert.equal(rawFrame[0], 0x1b);
  assert.equal(rawFrame[7], 0xaa);

  const ruleFrame = buildUpsertBusRuleFrame({
    ruleId: 4,
    label: "ring",
    busId: 1,
    codeId: 2,
    enabled: true,
    actionKind: 2,
    targetId: 0,
    actionParam: 7,
    delaySec: 3,
    logicOr: true,
    conditions: [{ sourcePin: 4, op: 0, value: 0, maxValue: 0 }],
  });
  assert.equal(ruleFrame.length, 17);
  assert.equal(ruleFrame[0], 0x1c);
  assert.equal(ruleFrame[10], 0x11);
  assert.equal(ruleFrame[11], 4);
});

test("buildBusPreset produces valid SIM800, DFPlayer, and PCF8574 generic configs", () => {
  const mkAlloc = () => ({
    nextBusId: () => 0,
    nextCodeIds: (n) => Array.from({ length: n }, (_, i) => i),
    nextRuleId: () => 0,
  });

  const sim = buildBusPreset("sim800", mkAlloc());
  assert.ok(sim);
  assert.equal(sim.bus.kind, 0);
  assert.equal(sim.codes.length, 6);
  assert.equal(sim.rules.length, 1);

  for (const c of sim.codes) {
    assert.equal(parseBusPayload(c.payloadText, c.encoding).ok, true);
  }

  const df = buildBusPreset("dfplayer", mkAlloc());
  assert.ok(df);
  assert.equal(df.bus.uartFrameMode, 1);
  assert.equal(df.codes.length, 5);
  assert.equal(parseBusPayload(df.codes[0].payloadText, df.codes[0].encoding).ok, true);

  const pcf = buildBusPreset("pcf8574", mkAlloc());
  assert.ok(pcf);
  assert.equal(pcf.bus.kind, 1);
  assert.equal(pcf.codes[2].pollIntervalMs, 250);
  assert.equal(parseBusPayload(pcf.codes[0].payloadText, pcf.codes[0].encoding).ok, true);
});

test("IR bus (kind=3) and NEC 4-byte code frame encode cleanly", () => {
  const irBus = buildUpsertBusFrame({
    busId: 2,
    label: "IR",
    kind: 3,
    enabled: true,
    uartFrameMode: 0,
    pins: [15, 18, -1, -1],
    param: 38000,
  });
  assert.equal(irBus[2], 3);
  assert.equal(new DataView(irBus.buffer).getUint32(8, true), 38000);

  const necBytes = parseBusPayload("00 FF 30 CF", 4);
  assert.equal(necBytes.ok, true);
  assert.equal(necBytes.bytes.length, 4);
  const irCode = buildUpsertBusCodeFrame(
    {
      codeId: 9,
      busId: 2,
      label: "Power",
      direction: 1,
      encoding: 4,
      enabled: true,
      matchMode: 0,
      targetAddr: 0,
      regAddr: 0,
      readLen: 0,
      pollIntervalMs: 0,
      payloadText: "00 FF 30 CF",
    },
    necBytes.bytes,
  );
  assert.equal(irCode.length, 17);
  assert.equal(irCode[4], 4);
  assert.deepEqual([...irCode.slice(13)], [0x00, 0xff, 0x30, 0xcf]);
});

test("PinTrigger rule (busId=0xFE) encodes edge flags and multiple analog conditions", () => {
  const frame = buildUpsertBusRuleFrame({
    ruleId: 10,
    label: "Btn->SMS",
    busId: 0xfe,
    codeId: 14,
    enabled: true,
    triggerMode: "high",
    actionKind: 2,
    targetId: 0,
    actionParam: 1,
    delaySec: 0,
    logicOr: true,
    conditions: [
      { sourcePin: 34, op: 2, value: 1500, maxValue: 0 },
      { sourcePin: 2, op: 0, value: 0, maxValue: 0 },
    ],
  });
  assert.equal(frame.length, 11 + 12);
  assert.equal(frame[2], 0xfe);
  assert.equal(frame[3], 14);
  assert.equal(frame[4], 0x03); // enabled | trigger_high
  assert.equal(frame[10], 0x12); // OR | count=2
  assert.equal(new DataView(frame.buffer).getUint16(13, true), 1500);
});
