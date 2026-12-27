import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareSileroVadRust,
  prepareSileroVadRustUnitTests,
} from "../scripts/native/silero-vad-rust.mjs";

const PINNED_TINYASR_COMMIT = "b96f6cd1c8d98f86b74098f58cad70a89b64b7c6";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "silero-vad-rust-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(root, "nested", "app", "src", "test", "java", "com", "homecontrol", "dashboard");
  await prepareSileroVadRust(srcDir, "com.homecontrol.dashboard");
  await prepareSileroVadRustUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "StandaloneSileroVadTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("Phase 3: Rust standalone Silero VAD bridge and handoff contract", () => {
  it("pins TinyASR git commit and defines cdylib+rlib Rust crate without sherpa or ort", async () => {
    const cargo = await readFile(
      new URL("../rust/tinyasr-android-bridge/Cargo.toml", import.meta.url),
      "utf8",
    );

    assert.match(cargo, new RegExp(PINNED_TINYASR_COMMIT));
    assert.match(cargo, /crate-type\s*=\s*\["cdylib",\s*"rlib"\]/);
    assert.equal(cargo.toLowerCase().includes("sherpa"), false);
    assert.equal(cargo.toLowerCase().includes("onnxruntime"), false);
  });

  it("exposes exact JNI symbols for TinyAsrVadBridge with catch_unwind safety", async () => {
    const rust = await readFile(
      new URL("../rust/tinyasr-android-bridge/src/lib.rs", import.meta.url),
      "utf8",
    );

    assert.match(rust, /VAD_CHUNK_SAMPLES:\s*usize\s*=\s*512/);
    assert.match(rust, /Vad::from_onnx/);
    assert.match(rust, /VadState::new/);
    assert.match(rust, /catch_unwind/);

    for (const sym of [
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeChunkSize",
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeLoad",
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeLoadFromPath",
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeChunk",
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeReset",
      "Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeFree",
    ]) {
      assert.equal(rust.includes(sym), true, `Missing JNI symbol ${sym}`);
    }
  });

  it("voice-silero-missing-fails-closed: no mathematical VAD, Sherpa, or AudioRecord fallback", async () => {
    const { root, files } = await generateSources();

    try {
      for (const [name, content] of files.entries()) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false, `${name} must not open AudioRecord`);
        assert.equal(content.toLowerCase().includes("sherpa"), false, `${name} must not use sherpa`);
        assert.equal(content.toLowerCase().includes("mathematical"), false, `${name} must not mention math fallback`);
      }

      const vad = files.get("StandaloneSileroVad.java");
      assert.match(vad, /silero_model_missing/);
      assert.match(vad, /silero_sha256_mismatch/);
      assert.match(vad, /failedClosed\s*=\s*true/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("runs periodic adaptive VAD probes on the configured chunk boundary", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const vad = files.get("StandaloneSileroVad.java");
      assert.ok(vad.includes("chunksSinceInference + 1L >= probeIntervalForQuietChunks(quietChunksSinceSpeech)"));
      assert.ok(unitTest.includes("public void adaptiveGateSkipsFloorLevelChunksButProbesAndOpensForLoudOnes()"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("voice-single-vad-inference: handoff controller enforces mutual exclusion", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const handoff = files.get("VadHandoffController.java");
      assert.match(handoff, /STANDBY_STANDALONE_VAD/);
      assert.match(handoff, /SESSION_INTEGRATED_VAD/);
      assert.match(handoff, /concurrencyRejections\+\+/);
      assert.match(unitTest, /public void handoffPreventsConcurrentStandaloneAndSessionVad\(\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("prepare-android registers Rust Silero VAD source and unit-test generators", async () => {
    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );

    assert.match(prepareScript, /prepareSileroVadRust\(/);
    assert.match(prepareScript, /prepareSileroVadRustUnitTests\(/);
  });
});
