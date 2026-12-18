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

    const parsed = JSON.parse(sentFrames[0]);
    assert.equal(parsed.command, "batch_state");
    assert.deepEqual(parsed.actions, [{ pin: 2, state: true, timer: 0 }]);
    assert.equal(typeof parsed.actions[0].pin, "number");
  });

  it("coerces batch_state pins to integers in lighting hardwareDispatch and ClosedVoiceDispatch", () => {
    const lightingSrc = readFileSync(resolve(ROOT, "features/lighting/hardwareDispatch.ts"), "utf8");
    const closedVoiceSrc = readFileSync(
      resolve(ROOT, "scripts/native/closed-voice-dispatch.mjs"),
      "utf8",
    );

    assert.match(lightingSrc, /pin:\s*Number\(action\.pin\)\s*\|\s*0/);
    assert.match(closedVoiceSrc, /\.put\("pin",\s*item\.getInt\("pin"\)\)/);
  });
});
