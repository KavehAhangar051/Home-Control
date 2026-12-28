import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  prepareOpenWakeWordKws,
  prepareOpenWakeWordKwsUnitTests,
} from "../scripts/native/openwakeword-kws.mjs";

async function generateSources() {
  const root = await mkdtemp(path.join(os.tmpdir(), "oww-kws-contract-"));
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
  await prepareOpenWakeWordKws(srcDir, "com.homecontrol.dashboard");
  await prepareOpenWakeWordKwsUnitTests(testDir, "com.homecontrol.dashboard");
  const files = new Map();

  for (const name of await readdir(srcDir)) {
    files.set(name, await readFile(path.join(srcDir, name), "utf8"));
  }

  const unitTest = await readFile(path.join(testDir, "OpenWakeWordKwsTest.java"), "utf8");

  return { root, files, unitTest };
}

describe("openWakeWord dedicated KWS backend contract", () => {
  it("matches openWakeWord streaming shapes, scaling and pinned hey_khane.onnx hash", async () => {
    const { root, files } = await generateSources();

    try {
      const assets = files.get("OpenWakeWordAssets.java");
      const pipeline = files.get("OpenWakeWordPipeline.java");
      assert.match(assets, /STEP_SAMPLES = 1280/);
      assert.match(assets, /LOOKBACK_SAMPLES = 480/);
      assert.match(assets, /MEL_CONTEXT_FRAMES = 76/);
      assert.match(assets, /MEL_BINS = 32/);
      assert.match(assets, /EMBEDDING_WINDOW_FRAMES = 16/);
      assert.match(assets, /EMBEDDING_DIM = 96/);
      assert.match(pipeline, /sample \* 32767\.0f/);
      assert.match(pipeline, /\(rawMel\[srcOffset \+ b\] \/ 10\.0f\) \+ 2\.0f/);

      const modelBytes = await readFile(new URL("../tools/voice/hey_khane.onnx", import.meta.url));
      const actualSha = createHash("sha256").update(modelBytes).digest("hex");
      assert.ok(modelBytes.length > 10_000, "hey_khane.onnx must contain embedded weights");
      assert.equal(
        modelBytes.includes(Buffer.from(".onnx.data")),
        false,
        "hey_khane.onnx must be self-contained without external .onnx.data references",
      );
      assert.match(assets, /RECOMMENDED_THRESHOLD = 0\.55f/);
      assert.ok(
        assets.includes(actualSha),
        `OpenWakeWordAssets.CLASSIFIER_SHA256 must match tools/voice/hey_khane.onnx (${actualSha})`,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("stays minSdk 24 safe, avoids forbidden APIs and falls back cleanly", async () => {
    const { root, files, unitTest } = await generateSources();

    try {
      const all = [...files.values(), unitTest];

      for (const content of all) {
        assert.equal(/new\s+AudioRecord\s*\(/.test(content), false);
        assert.equal(content.includes("WebSocket"), false);
        assert.equal(content.includes("Mqtt"), false);
        assert.equal(content.includes("Bluetooth"), false);
        assert.equal(content.toLowerCase().includes("vosk"), false);
        assert.equal(content.toLowerCase().includes("sherpa"), false);
        assert.equal(content.includes("org.json"), false);
        assert.equal(content.includes(".isBlank("), false);
        assert.equal(content.includes("List.of("), false);
      }

      const kws = files.get("OpenWakeWordKwsBackend.java");
      assert.match(kws, /implements DedicatedKwsBackend/);
      assert.match(kws, /PersianWakePhraseMatcher\.normalize\(WakeWordConfig\.DEFAULT_PHRASE\)/);
      assert.match(kws, /Collections\.emptyList\(\)/);
      assert.match(unitTest, /scalesPcmToInt16RangeAndUses1760SampleLookbackWindow/);
      assert.match(unitTest, /warmsMelAndEmbeddingRingsThenEmitsScoreAndResets/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("registers generator, ORT dependency, assets and controller wiring", async () => {
    const prepare = await readFile(new URL("../scripts/prepare-android.mjs", import.meta.url), "utf8");
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );

    assert.match(prepare, /prepareOpenWakeWordKws\(/);
    assert.match(prepare, /prepareOpenWakeWordKwsUnitTests\(/);
    assert.match(prepare, /com\.microsoft\.onnxruntime:onnxruntime-android:/);
    assert.match(prepare, /prepareOpenWakeWordAssets\(/);
    assert.match(prepare, /-keep class ai\.onnxruntime\.\*\* \{ \*; \}/);
    assert.match(manager, /OpenWakeWordKwsBackend\.buildBackends\(/);
    assert.match(manager, /OpenWakeWordKwsBackend\.canServe\(/);
  });

  it("reads ORT tensor outputs via FloatBuffer before falling back to boxed arrays", async () => {
    const { root, files } = await generateSources();

    try {
      const ort = files.get("OpenWakeWordOrtBackend.java");
      assert.match(ort, /import ai\.onnxruntime\.OnnxValue;/);
      assert.match(ort, /\(\(OnnxTensor\) value\)\.getFloatBuffer\(\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

