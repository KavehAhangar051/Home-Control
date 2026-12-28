import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareDeviceComputeProfile,
  prepareDeviceComputeProfileUnitTests,
} from "../scripts/native/device-compute-profile.mjs";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "compute-profile-"));
  const srcDir = path.join(root, "src");
  const testDir = path.join(
    root,
    "nested",
    "app",
    "src",
    "test",
    "java",
    "com",
    "homecontrol",
    "dashboard",
  );
  await prepareDeviceComputeProfile(srcDir, "com.homecontrol.dashboard");
  await prepareDeviceComputeProfileUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();
  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }
  const unitTest = await readFile(path.join(testDir, "DeviceComputeProfileTest.java"), "utf8");
  return { root, files, unitTest };
}

describe("Phase 10B: dynamic DeviceComputeProfile contract", () => {
  it("stays minSdk 24 safe with SDK_INT Q guard for thermal status", async () => {
    const { root, files, unitTest } = await generateSources();
    try {
      const probe = files.get("DeviceHardwareProbe.java");
      assert.match(probe, /Build\.VERSION\.SDK_INT\s*>=\s*Build\.VERSION_CODES\.Q/);
      assert.match(probe, /getCurrentThermalStatus\(\)/);
      assert.match(probe, /asimddp/);
      assert.match(probe, /i8mm/);
      for (const content of [...files.values(), unitTest]) {
        assert.equal(content.includes("org.json"), false);
        assert.equal(content.includes(".isBlank("), false);
        assert.equal(content.includes("List.of("), false);
        assert.equal(content.includes("Map.of("), false);
        assert.equal(content.includes("requireNonNullElse("), false);
        assert.equal(content.includes("java.nio.file"), false);
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("pins worker thread in runLoop and passes dynamic beam/threads/lowCpu", async () => {
    const controller = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const orch = await readFile(
      new URL("../scripts/native/voice-orchestrator.mjs", import.meta.url),
      "utf8",
    );
    const ptt = await readFile(
      new URL("../scripts/native/tinyasr-ptt.mjs", import.meta.url),
      "utf8",
    );
    const prepareScript = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );
    assert.match(controller, /DeviceHardwareProbe\.probe\(/);
    assert.match(controller, /DeviceComputeProfileResolver\.resolve\(/);
    assert.match(controller, /engineForPin\.pinToBigCores\(\)/);
    assert.match(controller, /setDecodeParams\(/);
    assert.match(orch, /private int decodeBeam = 1;/);
    assert.match(ptt, /private int decodeBeam = 1;/);
    assert.match(prepareScript, /prepareDeviceComputeProfile\(/);
    assert.match(prepareScript, /prepareDeviceComputeProfileUnitTests\(/);
  });

  it("pins the big cores at the top of runLoop, before the frame loop starts", async () => {
    const controller = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );
    const runLoopStart = controller.indexOf("private void runLoop() {");
    assert.notEqual(runLoopStart, -1);
    const loopBody = controller.slice(
      runLoopStart,
      controller.indexOf("while (!stopRequested.get())", runLoopStart),
    );
    const pinIndex = loopBody.indexOf("engineForPin.pinToBigCores()");
    assert.notEqual(pinIndex, -1, "pinToBigCores must be called inside runLoop");
    assert.ok(loopBody.indexOf("if (pendingPinBigCores)") < pinIndex);
  });

  it("generates all 6 JUnit tests in DeviceComputeProfileTest", async () => {
    const { root, unitTest } = await generateSources();
    try {
      for (const name of [
        "midrangeSnapdragon680SelectsBalancedPttBeamAndPinnedBigCores",
        "flagshipWithDotProdAndI8mmGetsHigherBalancedPttBeam",
        "thermalAndPowerSaveOverrideFastestPreset",
        "legacyArm32AndLowRamStayConservative",
        "benchmarkedThreadsApplyWhenSafeAndAreClamped",
        "speakingWindowsStayUniformAcrossAllPresetsAndTiers",
      ]) {
        assert.match(unitTest, new RegExp(`public void ${name}\\(\\)`));
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
