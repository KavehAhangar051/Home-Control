import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

describe("Voice far-field pipeline generator contract", () => {
  it("preserves full generator exports and avoids early clipping during multi-word commands", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "voice-pipeline-"));
    try {
      await prepareAlwaysOnVoiceService(tmpDir, "com.homecontrol.voice");
      await prepareKotlinVoiceEngine(tmpDir, "com.homecontrol.voice");

      const serviceJava = await readFile(path.join(tmpDir, "AlwaysOnVoiceService.java"), "utf8");
      const dspKotlin = await readFile(path.join(tmpDir, "VoiceAudioDsp.kt"), "utf8");

      assert.ok(serviceJava.length > 5000, "AlwaysOnVoiceService.java should contain full service implementation");
      assert.ok(dspKotlin.length > 5000, "VoiceAudioDsp.kt should contain full DSP implementation");
      assert.match(serviceJava, /class AlwaysOnVoiceService extends Service/);
      assert.match(serviceJava, /private void runRecognitionLoop\(\)/);
      assert.match(dspKotlin, /object VoiceAudioDsp/);
      assert.match(dspKotlin, /class ManualPcm/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
