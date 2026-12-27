import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareTinyAsrEngine,
  prepareTinyAsrEngineUnitTests,
} from "../scripts/native/tinyasr-engine.mjs";

const PINNED_COMMIT = "b96f6cd1c8d98f86b74098f58cad70a89b64b7c6";
const PINNED_SHA256 = "ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-engine-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", "com", "homecontrol", "dashboard");
  await prepareTinyAsrEngine(srcDir, "com.homecontrol.dashboard");
  await prepareTinyAsrEngineUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();
  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }
  const unitTest = await readFile(path.join(testDir, "TinyAsrEngineTest.java"), "utf8");
  return { root, files, unitTest };
}

describe("Phase 4: TinyASR & Persian Lombalo native engine contract", () => {
  it("lombalo-model-integrity: pins commit, size, sha256, fa baseline and blocks traversal", async () => {
    const { root, files } = await generateSources();
    try {
      const spec = files.get("TinyAsrModelSpec.java");
      assert.match(spec, new RegExp(PINNED_COMMIT));
      assert.match(spec, new RegExp(PINNED_SHA256));
      assert.match(spec, /EXPECTED_SIZE_BYTES\s*=\s*34619127L/);
      assert.match(spec, /DEFAULT_LANGUAGE\s*=\s*"fa"/);
      assert.match(spec, /DEFAULT_THREADS\s*=\s*1/);
      assert.match(spec, /DEFAULT_BEAM\s*=\s*4/);
      assert.match(spec, /DEFAULT_LOW_CPU\s*=\s*false/);
      assert.match(spec, /isSafeFileName/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("voice-partial-never-dispatches: only COMMIT/REPLACE update finalTranscript", async () => {
    const { root, files } = await generateSources();
    try {
      const engine = files.get("TinyAsrEngine.java");
      assert.match(engine, /TinyAsrEvent\.Type\.COMMIT/);
      assert.match(engine, /TinyAsrEvent\.Type\.REPLACE/);
      assert.match(engine, /TinyAsrEvent\.Type\.PARTIAL/);
      assert.match(engine, /joinWords\(committedWords\)/);
      assert.equal(engine.includes("committedWords.addAll(partialWords)"), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("zero legacy fallback, zero AudioRecord, zero org.json and minSdk 24 safe", async () => {
    const { root, files, unitTest } = await generateSources();
    try {
      const all = [...files.values(), unitTest];
      for (const content of all) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false);
        assert.equal(content.toLowerCase().includes("vosk"), false);
        assert.equal(content.toLowerCase().includes("sherpa"), false);
        assert.equal(content.includes("SpeechRecognizer"), false);
        assert.equal(content.includes("org.json"), false);
        assert.equal(content.includes(".isBlank("), false);
        assert.equal(content.includes("List.of("), false);
        assert.equal(content.includes("Map.of("), false);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("Rust bridge exposes all 14 TinyAsrEngineBridge JNI symbols alongside Phase 3 VAD symbols", async () => {
    const rust = await readFile(
      new URL("../rust/tinyasr-android-bridge/src/lib.rs", import.meta.url),
      "utf8",
    );
    for (const sym of [
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeLoad",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLoadModels",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLoadModelsFromPaths",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSetThreads",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeChunkMs",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLangCount",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLangAt",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeFreeModels",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionNew",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionPush",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionFinish",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionLang",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionFree",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionNewWithBias",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeEngineVersion",
      "Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativePinToBigCores",
    ]) {
      assert.equal(rust.includes(sym), true, `Missing JNI symbol ${sym}`);
    }
  });

  it("pins the upstream engine to a full 40-hex commit (never a floating branch) for context biasing", async () => {
    const cargo = await readFile(
      new URL("../rust/tinyasr-android-bridge/Cargo.toml", import.meta.url),
      "utf8",
    );

    assert.match(cargo, /rev = "[0-9a-f]{40}"/);
    assert.equal(cargo.includes(`rev = "${PINNED_COMMIT}"`), true);
  });

  it("exposes context biasing, engine version, and big-core pinning through the Java backend", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const engine = files.get("TinyAsrEngine.java");
      const bridge = files.get("TinyAsrEngineBridge.java");

      assert.match(engine, /public synchronized void startSessionWithBias\(/);
      assert.match(engine, /public synchronized void loadVerifiedModelFiles\(/);
      assert.match(engine, /public int pinToBigCores\(\)/);
      assert.match(engine, /public int engineVersion\(\)/);
      assert.match(bridge, /nativeSessionNewWithBias/);
      assert.match(bridge, /nativeLoadModelsFromPaths/);
      assert.match(bridge, /return out == null \? "\[\]" : out;/);
      assert.match(unitTest, /contextBiasingAndBigCorePinningWorkThroughBackend/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("prepare-android registers TinyASR engine source and unit-test generators", async () => {
    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );
    assert.match(prepareScript, /prepareTinyAsrEngine\(/);
    assert.match(prepareScript, /prepareTinyAsrEngineUnitTests\(/);
  });
});
