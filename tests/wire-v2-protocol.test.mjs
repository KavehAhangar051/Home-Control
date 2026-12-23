import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decodeV2UplinkFrame,
  encodeV2AdcCfg,
  encodeV2AdcRead,
  encodeV2BatchSet,
  encodeV2PinSet,
  encodeV2PwmSet,
  encodeV2SegDel,
  encodeV2SegUpsert,
  V2_PING_FRAME,
  V2_PRESENCE_OFF_FRAME,
  V2_PRESENCE_ON_FRAME,
  V2_SYNC_REQ_FRAME,
} from "../features/iot/services/mqtt/wireV2.ts";
import { parseMqttStateMessage } from "../features/iot/services/mqtt/messageParser.ts";
import { readBleNotification } from "../features/iot/services/ble/framing.ts";
import { buildUpdateRuleV2Frame } from "../features/iot/services/mqtt/rulePublishers.ts";

describe("Achaemenid Wire v2 protocol", () => {
  it("encodes compact downlink pin, pwm, batch, and control frames", () => {
    const pinOff = encodeV2PinSet(18, false);
    assert.deepEqual(Array.from(pinOff), [0x80, 18]);

    const pinOn = encodeV2PinSet(18, true);
    assert.deepEqual(Array.from(pinOn), [0x80, 0x80 | 18]);

    const pinTimed = encodeV2PinSet(18, true, 300);
    assert.equal(pinTimed.length, 4);
    assert.equal(pinTimed[0], 0x81);
    assert.equal(pinTimed[1], 0x80 | 18);
    assert.equal(pinTimed[2] | (pinTimed[3] << 8), 300);

    const pwm = encodeV2PwmSet(5, 2048);
    assert.equal(pwm.length, 4);
    assert.equal(pwm[0], 0x82);
    assert.equal(pwm[1], 5);
    assert.equal(pwm[2] | (pwm[3] << 8), 2048);

    const pwmTimed = encodeV2PwmSet(5, 1024, 90);
    assert.equal(pwmTimed.length, 6);
    assert.equal(pwmTimed[1], 0x80 | 5);
    assert.equal(pwmTimed[4] | (pwmTimed[5] << 8), 90);

    const batch = encodeV2BatchSet([
      { pin: 1, state: true },
      { pin: 2, state: false },
      { pin: 3, state: true },
    ]);
    assert.deepEqual(Array.from(batch), [0x83, 3, 0x81, 0x02, 0x83]);

    const batchTimed = encodeV2BatchSet([
      { pin: 1, state: true, timer: 60 },
      { pin: 2, state: false },
    ]);
    assert.equal(batchTimed.length, 2 + 2 * 3);
    assert.equal(batchTimed[1], 0x80 | 2);

    assert.equal(V2_SYNC_REQ_FRAME.length, 1);
    assert.equal(V2_PRESENCE_ON_FRAME.length, 1);
    assert.equal(V2_PRESENCE_OFF_FRAME.length, 1);
    assert.equal(V2_PING_FRAME.length, 1);
    assert.deepEqual(Array.from(encodeV2AdcRead(34)), [0x87, 34]);
    assert.equal(encodeV2AdcCfg(34, 500, 40, 2000, 1000, 12).length, 11);
  });

  it("encodes compact v2 segment upsert, delete, and rule update frames", () => {
    const idBytes = new TextEncoder().encode("seg_18");
    const seg = encodeV2SegUpsert(18, idBytes, "analog_output");
    assert.equal(seg[0], 0x89);
    assert.equal(seg[1], 18);
    assert.equal(seg[2], (2 << 6) | idBytes.length);
    assert.equal(seg.length, 3 + idBytes.length);

    const delPin = encodeV2SegDel("seg_18", 18);
    assert.deepEqual(Array.from(delPin), [0x8a, 18]);

    const rule = buildUpdateRuleV2Frame(
      12,
      [{ reqHold: -1, targetPin: "18", actionOn: true, delay: 5 }],
      [],
    );
    assert.equal(rule[0], 0x8c);
    assert.equal(rule.length, 4 + 8);
  });

  it("decodes v2 uplink frames via direct codec, MQTT parser, and BLE parser", () => {
    // PIN_STATE analog (5B): pin=18 ON origin=physical_input(3) res=12 val=2048
    const pinAnalog = new Uint8Array([0x90, 0x80 | 18, (3 << 5) | 0x10 | 12, 0x00, 0x08]);
    assert.deepEqual(decodeV2UplinkFrame(pinAnalog), {
      kind: "pin_update",
      pinId: "18",
      state: true,
      origin: "physical_input",
      value: 2048,
      resolution: 12,
    });
    assert.equal(parseMqttStateMessage(pinAnalog).kind, "pin_update");
    assert.equal(readBleNotification(pinAnalog)?.kind, "pin_update");

    // CMD_ACK digital (3B)
    const ack = new Uint8Array([0x91, 0x80 | 18, 0x80]);
    assert.deepEqual(decodeV2UplinkFrame(ack), {
      kind: "command_ack",
      pinId: "18",
      ok: true,
      state: true,
    });
    assert.deepEqual(readBleNotification(ack), { kind: "ack", accepted: true });

    // STATE_SYNC (1 digital + 1 analog virtual + 1 aux node)
    const sync = new Uint8Array([
      0x94,
      2,
      1,
      18,
      0x80,
      40,
      0x80 | 0x40 | 0x20 | 0x10 | 12,
      0x00,
      0x04,
      0x78,
      0x00,
      1,
      2,
      1,
      0x80 | (3 << 4),
      4,
      0xaa,
      0xbb,
      0xcc,
      0xdd,
      0xee,
      0xff,
    ]);
    const parsedSync = decodeV2UplinkFrame(sync);
    assert.equal(parsedSync?.kind, "state_sync");
    assert.equal(parsedSync.states["18"], true);
    assert.equal(parsedSync.values["40"], 1024);
    assert.equal(parsedSync.timers["40"], 120);
    assert.deepEqual(parsedSync.virtual["40"], { node: 1, rpin: 2 });
    assert.equal(parsedSync.nodes[0].online, true);
    assert.equal(parsedSync.nodes[0].mac, "AA:BB:CC:DD:EE:FF");

    assert.deepEqual(decodeV2UplinkFrame(new Uint8Array([0x96])), { kind: "pong" });
  });
});

