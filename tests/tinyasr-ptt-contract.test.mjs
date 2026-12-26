import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  prepareTinyAsrModelManager,
  prepareTinyAsrModelManagerUnitTests,
} from "../scripts/native/tinyasr-model-manager.mjs";
import { prepareTinyAsrPtt, prepareTinyAsrPttUnitTests } from "../scripts/native/tinyasr-ptt.mjs";

const dashboardRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE = "com.homecontrol.dashboard";

const BANNED_TOKENS = [
  "new AudioRecord(",
  "SpeechRecognizer",
  "vosk",
  "sherpa",
  "WebSocket",
  "Mqtt",
  "Bluetooth",
  "org.json",
  "isBlank(",
  "List.of(",
  "Map.of(",
  "requireNonNullElse(",
  "java.nio.file",
];

const PTT_TEST_NAMES = [
  "pttBypassesWakeWordAndDispatchesFinalCommandToFakeSink",
  "pttPartialTranscriptNeverDispatches",
  "pttStreamsChunksWhileRecordingAndFinishOnlyFlushesTail",
  "pttCancelAbortsSessionWithZeroDispatch",
  "pttStillEnforcesSimulatedCommandGuard",
  "pttMaxDurationTimeoutAutoFinalizes",
  "pttPausesAndResumesAlwaysOnWithoutConcurrentVadOrSecondEngine",
];

async function generate() {
  const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-ptt-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", ...PACKAGE.split("."));
  await prepareTinyAsrModelManager(srcDir, PACKAGE);
  await prepareTinyAsrModelManagerUnitTests(testDir, PACKAGE);
  await prepareTinyAsrPtt(srcDir, PACKAGE);
  await prepareTinyAsrPttUnitTests(testDir, PACKAGE);
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "PttSessionControllerTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("Phase 7: push-to-talk reuses the shared TinyASR runtime", () => {
  it("keeps PTT sources free of forbidden APIs and minSdk-24 hazards", async () => {
    const { root, files, unitTest } = await generate();

    try {
      const pttFiles = [
        files.get("PttState.java"),
        files.get("PttSessionController.java"),
        unitTest,
      ];

      for (const content of pttFiles) {
        for (const token of BANNED_TOKENS) {
          assert.equal(content.includes(token), false, `PTT must not contain ${token}`);
        }

        assert.equal(/\brecord\s+\w+\s*\(/.test(content), false, "PTT must not use Java records");
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("reuses the single engine, guard and FakeCommandSink in the controller", async () => {
    const { root, files } = await generate();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      assert.equal(
        controller.match(/new TinyAsrEngine\(/g)?.length,
        1,
        "exactly one TinyAsrEngine is constructed",
      );
      assert.equal(
        controller.match(/AudioRecordOwner\.open\(/g)?.length,
        1,
        "exactly one AudioRecordOwner is opened",
      );
      assert.equal(
        /new\s+AudioRecord\s*\(/.test(controller),
        false,
        "controller must not open AudioRecord",
      );
      assert.match(controller, /new PttSessionController\(newAsr, guard, fakeSink\)/);
      assert.match(
        controller,
        /new SimulatedCommandGuard\(SimulatedCommandGuard\.DEFAULT_COOLDOWN_MS\)/,
      );
      assert.match(controller, /private final FakeCommandSink fakeSink/);
      assert.match(controller, /orchestrator\.pause\(\)/);
      assert.match(controller, /orchestrator\.resume\(\)/);
      assert.match(controller, /resumeAlwaysOnAfterPtt/);
      assert.match(
        controller,
        /threadToJoin\.join\(1000L\)/,
        "stopSimulation keeps the lock-free join",
      );

      for (const token of BANNED_TOKENS) {
        assert.equal(controller.includes(token), false, `controller must not contain ${token}`);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("notifies status listeners when PTT ends so the WebView bridge receives the proposal", async () => {
    const { root, files } = await generate();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      assert.match(controller, /private void notifyStatus\(String reason\)/);
      assert.match(controller, /notifyStatus\("ptt_started"\)/);
      assert.match(controller, /notifyStatus\("ptt_final"\)/);
      assert.match(controller, /notifyStatus\("ptt_cancelled"\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("exposes start, stop and cancel PTT methods and a ptt status object in the plugin", async () => {
    const { root, files } = await generate();

    try {
      const plugin = files.get("TinyAsrSimulationPlugin.java");
      assert.match(plugin, /@PluginMethod\s+public void startPtt\(/);
      assert.match(plugin, /@PluginMethod\s+public void stopPtt\(/);
      assert.match(plugin, /@PluginMethod\s+public void cancelPtt\(/);
      assert.match(plugin, /obj\.put\("ptt", pttObj\)/);
      assert.match(plugin, /call\.reject\(error\.getMessage\(\), "ptt_stop_failed", error\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ships the seven PTT JUnit tests", async () => {
    const { root, unitTest } = await generate();

    try {
      for (const name of PTT_TEST_NAMES) {
        assert.match(unitTest, new RegExp(`public void ${name}\\(`), `missing test ${name}`);
      }

      assert.equal(unitTest.match(/@Test/g)?.length, PTT_TEST_NAMES.length);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("registers the PTT generators next to the model manager in prepare-android", async () => {
    const source = await readFile(
      path.join(dashboardRoot, "scripts", "prepare-android.mjs"),
      "utf8",
    );
    assert.match(
      source,
      /import \{ prepareTinyAsrPtt, prepareTinyAsrPttUnitTests \} from "\.\/native\/tinyasr-ptt\.mjs";/,
    );
    assert.match(source, /await prepareTinyAsrPtt\(path\.dirname\(activityPath\), packageName\);/);
    assert.match(source, /await prepareTinyAsrPttUnitTests\(/);
  });

  it("keeps the TypeScript bridge Android-only with no browser speech or media APIs", async () => {
    const bridge = await readFile(
      path.join(dashboardRoot, "lib", "capacitor", "tinyasr-simulation.ts"),
      "utf8",
    );
    assert.match(bridge, /isAndroidNativePlatform/);
    assert.match(bridge, /startTinyAsrPtt/);
    assert.match(bridge, /stopTinyAsrPtt/);
    assert.match(bridge, /cancelTinyAsrPtt/);

    for (const token of ["SpeechRecognition", "getUserMedia", "AudioWorklet", "fetch("]) {
      assert.equal(bridge.includes(token), false, `bridge must not use ${token}`);
    }
  });

  it("keeps the Rust bridge build outputs out of git", async () => {
    const gitignore = await readFile(path.join(dashboardRoot, ".gitignore"), "utf8");
    assert.match(gitignore, /^\/?rust\/tinyasr-android-bridge\/target\/$/m);
    assert.match(gitignore, /^\/?rust\/tinyasr-android-bridge\/out-jniLibs\/$/m);
  });
});
