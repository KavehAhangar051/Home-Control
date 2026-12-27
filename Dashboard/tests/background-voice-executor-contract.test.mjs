import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  buildBackgroundActionSpec,
  buildBackgroundVoiceRoutes,
  normalizeBackgroundPhrase,
  normalizeBackgroundWsHost,
} from "../features/iot/utils/backgroundVoiceRoutes.ts";
import {
  prepareTinyAsrBackgroundExecutor,
  prepareTinyAsrBackgroundExecutorUnitTests,
} from "../scripts/native/background-voice-executor.mjs";

const ROOT = process.cwd();
const PACKAGE = "com.example.bgexecutor";

function read(relPath) {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("background voice executor generator", () => {
  it("generates bounded executor, websocket client and unit tests", async () => {
    const sourceDir = await mkdtemp(path.join(tmpdir(), "bg-executor-src-"));
    const testDir = await mkdtemp(path.join(tmpdir(), "bg-executor-test-"));

    try {
      await prepareTinyAsrBackgroundExecutor(sourceDir, PACKAGE);
      await prepareTinyAsrBackgroundExecutorUnitTests(testDir, PACKAGE);

      const executor = await readFile(path.join(sourceDir, "TinyAsrBackgroundExecutor.java"), "utf8");
      const unitTest = await readFile(path.join(testDir, "TinyAsrBackgroundExecutorTest.java"), "utf8");

      assert.match(executor, new RegExp(`^package ${PACKAGE};`, "m"));
      assert.doesNotMatch(executor, /__PACKAGE__/);
      assert.match(executor, /MAX_ROUTES = 128/);
      assert.match(executor, /MAX_ACTIONS = 16/);
      assert.match(executor, /MAX_SNAPSHOT_TTL_MS = 8L \* 60L \* 60L \* 1000L/);
      assert.match(executor, /MIN_REPEAT_INTERVAL_MS = 2500L/);
      assert.match(executor, /MAX_DISPATCH_PER_MINUTE = 6/);
      assert.match(executor, /WS_PORT = 81/);
      assert.match(executor, /"voice_always_on"\.equals\(proposal\.origin\(\)\)/);
      assert.match(executor, /PersianWakePhraseMatcher\.normalize/);
      assert.match(executor, /routes\.put\(phrase, new Route\(phrase, new Action\[0\], "", true\)\)/);
      assert.match(executor, /private static boolean sendViaLocalWebSocket/);
      assert.match(executor, /WARM_WS_IDLE_MS = 90_000L/);
      assert.match(executor, /public static void prewarmAsync\(Context context\)/);
      assert.match(executor, /static String stripSafeCommandFillers\(String normalized\)/);
      assert.match(executor, /closeWarmConnection\(\)/);
      assert.match(executor, /drainPendingFrames\(existing\)/);
      assert.match(executor, /webSocketAccept\(key\)/);
      assert.match(executor, /headerValue\(headers, "sec-websocket-accept"\)/);
      assert.match(executor, /new byte\[\] \{ \(byte\) 0x84 \}/);
      assert.match(executor, /0x80/);
      assert.match(executor, /0x83/);
      assert.match(executor, /0x94/);
      assert.match(executor, /TinyAsrForegroundService\.CHANNEL_ID/);
      assert.match(executor, /isAllowedHost/);
      assert.match(executor, /MAX_SEND_RETRIES = 2/);
      assert.match(executor, /MAX_PULSE_SECONDS = 5/);
      assert.match(executor, /trimmed\.split\(",", -1\)/);
      assert.match(executor, /static byte\[\] encodeCommand\(Action\[\] actions\)/);
      assert.match(executor, /SharedPreferences/);
      assert.match(executor, /ensureSnapshotRestored\(Context context\)/);
      assert.match(executor, /persistSnapshot\(context, next\)/);
      assert.match(executor, /joinLines/);
      assert.doesNotMatch(executor, /org\.json/);
      assert.doesNotMatch(executor, /fromJson|parseJson|HttpURLConnection/);
      assert.doesNotMatch(executor, /ClosedVoiceDispatch|AlwaysOnVoiceService|Sherpa|Vosk/);

      assert.match(unitTest, /public void allowsOnlyPrivateLanAndLocalHosts\(\)/);
      assert.match(unitTest, /public void validatesActionSpecsAndBounds\(\)/);
      assert.match(unitTest, /public void matchesOnlyExactNormalizedPhrases\(\)/);
      assert.match(unitTest, /public void rejectsAmbiguousPhrasesAndExpiredSnapshots\(\)/);
      assert.match(unitTest, /public void persistsAndRestoresSnapshotLinesWithinTtl\(\)/);
      assert.match(unitTest, /assertEquals\(\(byte\) 0x81, timed\[0\]\)/);
    } finally {
      await rm(sourceDir, { recursive: true, force: true });
      await rm(testDir, { recursive: true, force: true });
    }
  });

  it("registers the generator and wires the controller and bridge safely", () => {
    const prepare = read("scripts/prepare-android.mjs");
    const modelManager = read("scripts/native/tinyasr-model-manager.mjs");
    const bridge = read("features/iot/hooks/useTinyAsrLiveBridge.ts");

    assert.match(prepare, /prepareTinyAsrBackgroundExecutor\(/);
    assert.match(prepare, /prepareTinyAsrBackgroundExecutorUnitTests\(/);
    assert.equal(prepare.includes("Java-WebSocket"), false);

    // Existing PTT path and fake sink contract stay unchanged.
    assert.match(modelManager, /private final FakeCommandSink fakeSink/);
    assert.match(modelManager, /new PttSessionController\(newAsr, guard, fakeSink\)/);
    assert.match(modelManager, /private final class RoutingCommandSink implements VoiceCommandSink/);
    assert.match(modelManager, /new AlwaysOnOrchestrator\([\s\S]*?routingSink\s*\)/);
    assert.match(modelManager, /"voice_always_on"\.equals\(proposal\.origin\(\)\)\s*&& statusCallback == null/);
    assert.match(modelManager, /TinyAsrBackgroundExecutor\.prewarmAsync\(appContext\)/);
    assert.match(modelManager, /public void setBackgroundCommandRoutes\(PluginCall call\)/);
    assert.match(modelManager, /TinyAsrBackgroundExecutor\.updateSnapshot\(/);
    assert.match(modelManager, /TinyAsrBackgroundExecutor\.routeCount\(getContext\(\)\)/);
    assert.match(modelManager, /TinyAsrBackgroundExecutor\.restoreSnapshot\(appContext\)/);
    assert.match(modelManager, /backgroundRouteCount/);
    assert.match(modelManager, /backgroundDispatchCount/);

    assert.match(bridge, /setTinyAsrBackgroundCommandRoutes/);
    assert.match(bridge, /canUseVoice && continueWhenAppClosed && prefs\.liveDispatchOptIn/);
    assert.match(bridge, /normalizeBackgroundWsHost/);
    assert.match(bridge, /Math\.min\(now \+ MAX_BACKGROUND_SNAPSHOT_TTL_MS/);
    assert.match(bridge, /backgroundRoutes\.length === 0/);
    assert.equal(bridge.includes("ClosedVoiceDispatch"), false);
  });
});

describe("background voice route builder", () => {
  it("normalizes Persian variants, digits and ZWNJ like native", () => {
    assert.equal(normalizeBackgroundPhrase("  چراغ\u200cپذیرايي  "), "چراغ پذیرایی");
    assert.equal(normalizeBackgroundPhrase("پنکه ۱۲۳ روشن!"), "پنکه 123 روشن");
    assert.equal(normalizeBackgroundPhrase("\u0643ولر\u0654"), "کولر");
    assert.equal(normalizeBackgroundPhrase("چراغ\u200Dپذیرایی"), "چراغپذیرایی");
    assert.equal(normalizeBackgroundPhrase(""), "");
    assert.equal(normalizeBackgroundPhrase(null), "");
  });

  it("accepts only private-LAN IPv4 and single-label local hosts", () => {
    assert.equal(normalizeBackgroundWsHost("192.168.4.1"), "192.168.4.1");
    assert.equal(normalizeBackgroundWsHost("10.0.0.7"), "10.0.0.7");
    assert.equal(normalizeBackgroundWsHost("172.20.10.2"), "172.20.10.2");
    assert.equal(normalizeBackgroundWsHost("ACHAEMENID.LOCAL"), "achaemenid.local");
    assert.equal(normalizeBackgroundWsHost("127.0.0.1"), null);
    assert.equal(normalizeBackgroundWsHost("8.8.8.8"), null);
    assert.equal(normalizeBackgroundWsHost("172.32.0.1"), null);
    assert.equal(normalizeBackgroundWsHost("evil.example"), null);
    assert.equal(normalizeBackgroundWsHost("192.168.1.2:81"), null);
    assert.equal(normalizeBackgroundWsHost(""), null);
  });

  it("keeps only authorized simple digital outputs and drops ambiguous phrases", () => {
    const routes = buildBackgroundVoiceRoutes({
      authorizedSegments: [
        { id: "seg-1", pin: "3", title: "چراغ پذیرایی", type: "gpio_toggle", group: "پذیرایی" },
        { id: "seg-2", pin: "4", title: "پنکه", type: "gpio_toggle", group: "پذیرایی" },
        { id: "seg-3", pin: "5", title: "دیمر", type: "analog_output", mode: "analog" },
        { id: "seg-4", pin: "6", title: "زنگ", type: "gpio_toggle", mode: "push" },
        { id: "seg-5", pin: "7", title: "چراغ پذیرایی", type: "gpio_toggle" },
        { id: "seg-6", pin: "8", title: "هواساز", type: "gpio_toggle" },
      ],
      compositeDevices: [{ customBundle: { memberSegmentIds: ["seg-6"] } }],
      safeGroupNames: ["پذیرایی", "گروه ناامن"],
    });

    const byPhrase = new Map(routes.map((route) => [route.phrase, route.actions]));
    assert.ok(byPhrase.has("چراغ پذیرایی روشن") === false, "duplicate titles must be ambiguous");
    assert.deepEqual(byPhrase.get("پنکه روشن"), [{ pin: 4, state: true }]);
    assert.deepEqual(byPhrase.get("روشن کن پنکه"), [{ pin: 4, state: true }]);
    assert.deepEqual(byPhrase.get("پنکه خاموش"), [{ pin: 4, state: false }]);
    assert.deepEqual(byPhrase.get("پذیرایی روشن"), [
      { pin: 3, state: true },
      { pin: 4, state: true },
    ]);
    assert.equal(byPhrase.has("دیمر روشن"), false);
    assert.equal(byPhrase.has("زنگ روشن"), false);
    assert.deepEqual(byPhrase.get("زنگ بزن"), [{ pin: 6, state: true, timerSec: 1 }]);
    assert.deepEqual(byPhrase.get("زنگ رو بزن"), [{ pin: 6, state: true, timerSec: 1 }]);
    assert.equal(byPhrase.has("هواساز روشن"), false);
    assert.equal(byPhrase.has("گروه ناامن روشن"), false);
    assert.ok(routes.length <= 128);
    for (const route of routes) {
      assert.ok(route.actions.length <= 16);
      assert.ok(route.actions.every((action) => action.pin >= 0 && action.pin <= 127));
      assert.equal(buildBackgroundActionSpec(route.actions).split(",").length, route.actions.length);
    }
  });

  it("skips a group if any member is not a safe digital output", () => {
    const routes = buildBackgroundVoiceRoutes({
      authorizedSegments: [
        { id: "a", pin: "3", title: "لامپ", type: "gpio_toggle", group: "اتاق" },
        { id: "b", pin: "4", title: "دیمر", type: "analog_output", group: "اتاق" },
      ],
      safeGroupNames: ["اتاق"],
    });

    assert.equal(routes.some((route) => route.phrase === "اتاق روشن"), false);
    assert.ok(routes.some((route) => route.phrase === "لامپ روشن"));
  });

  it("keeps push pulses out of groups and drops pins shared by push and digital outputs", () => {
    const routes = buildBackgroundVoiceRoutes({
      authorizedSegments: [
        { id: "a", pin: "3", title: "لامپ", type: "gpio_toggle", group: "اتاق" },
        { id: "b", pin: "6", title: "زنگ", type: "gpio_toggle", mode: "push", group: "اتاق" },
        { id: "c", pin: "9", title: "درب", type: "gpio_toggle", mode: "push" },
        { id: "d", pin: "9", title: "درب", type: "gpio_toggle" },
      ],
      safeGroupNames: ["اتاق"],
    });

    assert.equal(routes.some((route) => route.phrase === "اتاق روشن"), false);
    assert.equal(routes.some((route) => route.phrase === "درب روشن"), false);
    assert.equal(routes.some((route) => route.phrase === "درب بزن"), false);
    assert.ok(routes.some((route) => route.phrase === "لامپ روشن"));
    assert.ok(routes.some((route) => route.phrase === "زنگ بزن"));
    const timed = routes.find((route) => route.phrase === "زنگ بزن");
    assert.equal(buildBackgroundActionSpec(timed.actions), "6:1:1");
  });
});
