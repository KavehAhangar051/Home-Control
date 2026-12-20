import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import { prepareClosedVoiceDispatch } from "../scripts/native/closed-voice-dispatch.mjs";
import { prepareKotlinVoiceEngine } from "../scripts/native/kotlin-voice-engine.mjs";

async function generateVoiceSources() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "always-on-vosk-contract-"));
  await prepareAlwaysOnVoiceService(directory, "com.example.voicecontract");
  await prepareKotlinVoiceEngine(directory, "com.example.voicecontract");
  await prepareClosedVoiceDispatch(directory, "com.example.voicecontract");
  return {
    directory,
    service: await readFile(path.join(directory, "AlwaysOnVoiceService.java"), "utf8"),
    plugin: await readFile(path.join(directory, "KotlinVoicePlugin.kt"), "utf8"),
    dsp: await readFile(path.join(directory, "VoiceAudioDsp.kt"), "utf8"),
    closedDispatch: await readFile(path.join(directory, "ClosedVoiceDispatch.java"), "utf8"),
  };
}

describe("Always-on Vosk latency and dispatch contract", () => {
  it("uses Vosk exclusively for always-on recognition", async () => {
    const generated = await generateVoiceSources();
    try {
      assert.match(generated.service, /void reload\(\)[\s\S]*?useVosk\(\)/);
      assert.doesNotMatch(
        generated.service,
        /SherpaAsrEngine|SherpaSessions|SherpaModelStore|selectedDirectory\(\)/,
      );
      assert.match(generated.plugin, /alwaysOnEngine", "vosk"/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("requires stable wake-only partials but accepts a wake-plus-command partial immediately", async () => {
    const generated = await generateVoiceSources();
    try {
      const decoder = generated.service.slice(
        generated.service.indexOf("private final class UtteranceDecoder"),
        generated.service.indexOf("private boolean isPhoneCallActive"),
      );
      assert.match(generated.service, /WAKE_PARTIAL_PROBE_INTERVAL_MS = 48L/);
      assert.match(generated.service, /COMMAND_PARTIAL_PROBE_INTERVAL_MS = 64L/);
      assert.match(
        generated.service,
        /decoder\.waitingForWake\s+\? WAKE_PARTIAL_PROBE_INTERVAL_MS\s+: COMMAND_PARTIAL_PROBE_INTERVAL_MS/,
      );
      assert.match(decoder, /stableWakeOnlyPartialHits >= 2/);
      assert.match(decoder, /partialMatch == 2 \|\| stableWakeOnly/);
      assert.match(decoder, /finalWakeOnly = match == 1/);
      assert.match(generated.service, /stablePartialHits >= 2[\s\S]*SILENCE_END_STABLE_PARTIAL_MS/);
      assert.match(generated.service, /SILENCE_END_STABLE_PARTIAL_MS = 160L/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });

  it("tracks recognition, JS queueing, and closed-app command-send stages without recording transcripts", async () => {
    const generated = await generateVoiceSources();
    try {
      assert.match(generated.service, /recordAlwaysOnRecognitionLatencyMs\(/);
      assert.match(generated.service, /recordAlwaysOnDispatchQueueMs\(/);
      assert.match(generated.closedDispatch, /recordAlwaysOnClosedActionSendMs\(/);
      assert.match(generated.closedDispatch, /static synchronized void prewarm\(Context context\)/);
      assert.match(generated.closedDispatch, /dispatchSocket\.attachPayload\(payload, dispatchStartedAtMs\)/);
      assert.match(generated.closedDispatch, /states\.isNull\(pinKey\)/);
      assert.match(generated.closedDispatch, /awaitingDispatchState/);
      assert.match(generated.closedDispatch, /requestDispatchState\(\)/);
      assert.match(generated.closedDispatch, /STATES_CACHE_TTL_MS = 6000L/);
      assert.match(generated.closedDispatch, /}, STATES_CACHE_TTL_MS\)/);
      assert.match(generated.closedDispatch, /if \(payload == null \|\| !awaitingDispatchState\) return;/);
      const prewarmBlock = generated.closedDispatch.slice(
        generated.closedDispatch.indexOf("private void prewarmSocket"),
        generated.closedDispatch.indexOf("private boolean valid"),
      );
      assert.doesNotMatch(prewarmBlock, /send\(payload\)/);
      assert.match(generated.service, /ClosedVoiceDispatch\.prewarm\(AlwaysOnVoiceService\.this\)/);
      assert.match(generated.plugin, /lastAlwaysOnRecognitionLatencyMs/);
      assert.match(generated.plugin, /lastAlwaysOnDispatchQueueMs/);
      assert.match(generated.plugin, /lastAlwaysOnClosedActionSendMs/);
      assert.match(generated.dsp, /AtomicLong\(-1L\)/);
      const jsBridge = await readFile(
        new URL("../features/iot/hooks/useAlwaysOnVoiceBridge.ts", import.meta.url),
        "utf8",
      );
      assert.match(jsBridge, /native-result-to-action-dispatch=/);
      assert.match(jsBridge, /js-handler=/);
    } finally {
      await rm(generated.directory, { recursive: true, force: true });
    }
  });
});
