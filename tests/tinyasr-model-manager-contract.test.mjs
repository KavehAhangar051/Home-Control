import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareTinyAsrModelManager,
  prepareTinyAsrModelManagerUnitTests,
} from "../scripts/native/tinyasr-model-manager.mjs";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-mm-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", "com", "homecontrol", "dashboard");
  await prepareTinyAsrModelManager(srcDir, "com.homecontrol.dashboard");
  await prepareTinyAsrModelManagerUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "TinyAsrModelManagerTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("Phase 6: offline model manager and simulation plugin contract", () => {
  it("enforces FakeCommandSink only, single AudioRecord owner, and no legacy/transport calls", async () => {
    const { root, files } = await generateSources();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      assert.match(controller, /new FakeCommandSink\(\)/);
      assert.match(controller, /AudioRecordOwner\.open\(/);

      for (const [name, content] of files.entries()) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false, `${name} must not open AudioRecord`);
        assert.equal(content.includes("WebSocket"), false, `${name} must not use WebSocket`);
        assert.equal(content.includes("Mqtt"), false, `${name} must not use MQTT`);
        assert.equal(content.includes("Bluetooth"), false, `${name} must not use BLE`);
        assert.equal(content.toLowerCase().includes("vosk"), false, `${name} must not reference Vosk`);
        assert.equal(content.toLowerCase().includes("sherpa"), false, `${name} must not reference Sherpa`);
        assert.equal(content.includes("org.json"), false, `${name} must not use org.json`);
        assert.equal(content.includes(".isBlank("), false, `${name} must stay minSdk 24 safe`);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("clears stale model errors when a model is activated or imported", async () => {
    const { root, files } = await generateSources();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      const plugin = files.get("TinyAsrSimulationPlugin.java");

      assert.match(controller, /public synchronized void clearStaleModelError\(\)/);
      assert.match(
        controller,
        /setActiveModel\(String modelId\)[\s\S]{0,500}clearStaleModelError\(\);/,
      );
      assert.match(plugin, /controller\.clearStaleModelError\(\);/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("exposes speakerVerification coming_soon placeholder with no runtime", async () => {
    const { root, files } = await generateSources();

    try {
      const plugin = files.get("TinyAsrSimulationPlugin.java");
      assert.match(plugin, /"coming_soon"/);
      assert.match(plugin, /"simulatedOnly",\s*true/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("registers generator and plugin in prepare-android.mjs", async () => {
    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );

    assert.match(prepareScript, /prepareTinyAsrModelManager\(/);
    assert.match(prepareScript, /prepareTinyAsrModelManagerUnitTests\(/);
    assert.match(prepareScript, /TinyAsrSimulationPlugin\.class/);
  });

  it("removes synchronized from stopSimulation and caches model SHA-256", async () => {
    const { root, files } = await generateSources();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      assert.doesNotMatch(controller, /public synchronized void stopSimulation/);
      assert.match(controller, /public void stopSimulation\(\)/);
      const manager = files.get("TinyAsrModelManager.java");
      assert.match(manager, /hashCache/);
      assert.match(manager, /lastModified\(\)/);
      assert.match(manager, /hashCache\.clear\(\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("generates all 3 JUnit tests in TinyAsrModelManagerTest", async () => {
    const { root, unitTest } = await generateSources();

    try {
      for (const name of [
        "installsValidModelAtomicallyAndReadsBack",
        "rejectsPathTraversalOversizedAndWrongChecksumAndCleansStaging",
        "statusAndDeleteWorkOfflineWithoutThrowing",
      ]) {
        assert.match(unitTest, new RegExp(`public void ${name}\\(\\)`));
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("preloads models async, keeps them warm, and buffers PTT while loading", async () => {
    const { root, files } = await generateSources();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      const plugin = files.get("TinyAsrSimulationPlugin.java");

      // Single-flight background warm-up on its own thread.
      assert.match(controller, /TinyAsrModelLoad/);
      assert.match(controller, /public void preloadModelsAsync\(\)/);
      assert.match(controller, /modelLoadExecutor\.execute\(this::loadSharedModels\)/);

      // Release no longer tears the shared engines down: the next press stays warm.
      assert.doesNotMatch(controller, /asrEngine\.closeModels\(\)/);
      assert.doesNotMatch(controller, /standaloneVad\.close\(\)/);
      assert.match(controller, /Shared engines stay warm for the next press/);

      // Capture-now buffering while the loader is still warming.
      assert.match(controller, /pttBuffering = true/);
      assert.match(controller, /startBufferedPttSession/);
      assert.match(controller, /MODEL_STATE_READY/);

      // Plugin preloads at load and exposes an explicit preloadModels method.
      assert.match(plugin, /controller\.preloadModelsAsync\(\)/);
      assert.match(plugin, /public void preloadModels\(PluginCall call\)/);

      // Wake buzz lives in the controller so it survives WebView destruction.
      assert.match(controller, /private void vibrateSoftWake\(\)/);
      assert.match(controller, /public synchronized void setWakeHapticEnabled\(boolean enabled\)/);
      assert.match(controller, /setWakeDetectedListener[\s\S]{0,200}vibrateSoftWake\(\);/);
      assert.match(plugin, /public void setWakeHapticEnabled\(PluginCall call\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it("adapts WakeDetectedCallback to WakeDetectedListener instead of passing it directly", async () => {
    const { root, files } = await generateSources();

    try {
      const controller = files.get("TinyAsrSimulationController.java");
      // WakeDetectedCallback (controller) and WakeDetectedListener (orchestrator)
      // are distinct types with the same SAM signature; passing the callback
      // directly fails javac with "incompatible types".
      assert.doesNotMatch(controller, /setWakeDetectedListener\(callback\)/);
      assert.doesNotMatch(controller, /setWakeDetectedListener\(wakeDetectedCallback\)/);
      assert.match(controller, /callback == null \? null : callback::onWakeDetected/);
      assert.match(controller, /setWakeDetectedListener\(\(wakeEventId, timestampNs\) -> \{/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("reads background command routes safely without checked JSON string access", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const plugin = files.get("TinyAsrSimulationPlugin.java");
      const routeMethodStart = plugin.indexOf("public void setBackgroundCommandRoutes");
      const routeMethodEnd = plugin.indexOf("public void setKeepAliveOnAppClosed", routeMethodStart);
      const routeMethod = plugin.slice(routeMethodStart, routeMethodEnd);

      assert.ok(plugin.includes("static String readRouteValue(Object value)"));
      assert.ok(plugin.includes('return value instanceof String ? (String) value : "";'));
      assert.ok(routeMethod.includes("readRouteValue(phrases.opt(i));"));
      assert.ok(routeMethod.includes("readRouteValue(actions.opt(i));"));
      assert.equal(routeMethod.includes("phrases.getString(i)"), false);
      assert.equal(routeMethod.includes("actions.getString(i)"), false);
      assert.ok(unitTest.includes("backgroundRouteReaderAcceptsOnlyStrings"));
      assert.equal(unitTest.includes("new JSArray()"), false);
      assert.equal(unitTest.includes(".put("), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("loads shared ASR and VAD models from verified file paths without 34MB heap copies", async () => {
    const { root, files } = await generateSources();

    try {
      const manager = files.get("TinyAsrModelManager.java");
      const controller = files.get("TinyAsrSimulationController.java");
      const loadStart = controller.indexOf("private void loadSharedModels()");
      const loadEnd = controller.indexOf("private void failSharedModelLoad", loadStart);
      const loadBody = controller.slice(loadStart, loadEnd);

      assert.match(manager, /public synchronized File verifyModelFile\(/);
      assert.match(loadBody, /modelManager\.verifyModelFile\(/);
      assert.match(loadBody, /vad\.loadFromFileOrFail\(vadFile\)/);
      assert.match(loadBody, /engine\.loadVerifiedModelFiles\(asrFile,\s*vadFile,/);
      assert.equal(loadBody.includes("readVerifiedBytes("), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
