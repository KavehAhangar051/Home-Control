import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { LiveDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";

const ROOT = process.cwd();

describe("LocalWS batch_state wire payload", () => {
  it("serializes numeric integer pins in batch_state actions for ESP32 WsServerParser", async () => {
    const sentFrames = [];
    const adapter = new LiveDeviceSyncAdapter({
      getIsLocalWebSocketConnected: () => true,
      getSegments: () => [{ pin: "2", title: "چراغ آشپزخانه", auto_off: 0 }],
      getLocalWs: () => ({
        readyState: 1,
        send(data) {
          sentFrames.push(data);
        },
      }),
      isBleConnected: () => false,
      isCloudflareEnabled: () => false,
    });

    const ok = await adapter.syncBatchPins([{ targetPin: "2", actionOn: true }], "ui");

    assert.equal(ok, true);
    assert.equal(sentFrames.length, 1);

    // The Local WebSocket carries the wire v2 batch frame, not a JSON envelope:
    // [0x83][hasTimer:1|count:7] then per action [state:1|pin:7] (untimed frame).
    const frame = sentFrames[0];
    assert.ok(frame instanceof Uint8Array, "batch_state is binary on the wire");
    assert.deepEqual(Array.from(frame), [0x83, 0x01, 0x82]);
    // The pin is packed as an integer bit field, which is what the ESP32 WsServerParser reads.
    assert.equal(frame[2] & 0x7f, 2);
    assert.equal((frame[2] & 0x80) !== 0, true);
  });

  // The native ClosedVoiceDispatch half was removed in Phase 8A; only the lighting writer remains.
  it("coerces batch_state pins to integers in lighting hardwareDispatch", () => {
    const lightingSrc = readFileSync(
      resolve(ROOT, "features/lighting/hardwareDispatch.ts"),
      "utf8",
    );

    assert.match(lightingSrc, /pin:\s*Number\(action\.pin\)\s*\|\s*0/);
  });
});
