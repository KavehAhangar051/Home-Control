import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareTinyAsrEngine } from "../scripts/native/tinyasr-engine.mjs";
import {
  prepareTinyAsrModelManager,
  prepareTinyAsrModelManagerUnitTests,
} from "../scripts/native/tinyasr-model-manager.mjs";
import {
  prepareTinyAsrModelRegistry,
  prepareTinyAsrModelRegistryUnitTests,
} from "../scripts/native/tinyasr-model-registry.mjs";

const PACKAGE = "com.homecontrol.dashboard";

const BANNED_TOKENS = [
  "org.json",
  "isBlank(",
  "List.of(",
  "Map.of(",
  "requireNonNullElse(",
  "java.nio.file",
];

async function generate(tempRoot) {
  const src = path.join(tempRoot, "src");
  const test = path.join(tempRoot, "test");
  await prepareTinyAsrModelRegistry(src, PACKAGE);
  await prepareTinyAsrModelRegistryUnitTests(test, PACKAGE);
  await prepareTinyAsrModelManager(src, PACKAGE);
  await prepareTinyAsrModelManagerUnitTests(test, PACKAGE);
  return { src, test };
}

async function readAll(dir) {
  const names = await readdir(dir);
  const out = {};
  for (const name of names) {
    out[name] = await readFile(path.join(dir, name), "utf8");
  }
  return out;
}

describe("TinyASR multi-model registry contract", () => {
  it("generates registry sources and test in the Android package", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-"));
    try {
      const { src, test } = await generate(tempRoot);
      const srcFiles = await readAll(src);
      const testFiles = await readAll(test);
      for (const name of [
        "TinyAsrModelDescriptor.java",
        "TinyAsrModelRegistry.java",
        "TinyAsrActiveModelStore.java",
      ]) {
        assert.ok(srcFiles[name], `missing ${name}`);
        assert.match(srcFiles[name], /^package com\.homecontrol\.dashboard;/m);
      }
      assert.ok(testFiles["TinyAsrModelRegistryTest.java"]);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("registers the four required model ids with unique safe file names", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-ids-"));
    try {
      const { src } = await generate(tempRoot);
      const registry = (await readAll(src))["TinyAsrModelRegistry.java"];
      for (const id of [
        "persian-lombalo",
        "tinyasr-en-fa-upstream",
        "shenava-rizeh-v1.6",
        "custom-tzf",
      ]) {
        assert.match(registry, new RegExp(`"${id.replace(/[.]/g, "\\.")}"`));
      }
      const fileNames = [...registry.matchAll(/"([^"]+\.tzf)"/g)].map((m) => m[1]);
      assert.equal(new Set(fileNames).size, fileNames.length, "file names must be unique");
      for (const name of fileNames) {
        assert.ok(!name.includes("/") && !name.includes("..") && !name.includes("\\"), name);
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("keeps the phase-4 Persian Lombalo pin byte-identical in TinyAsrModelSpec", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-spec-"));
    try {
      const src = path.join(tempRoot, "src");
      await prepareTinyAsrEngine(src, PACKAGE);
      const spec = await readFile(path.join(src, "TinyAsrModelSpec.java"), "utf8");
      assert.match(spec, /EXPECTED_SIZE_BYTES = 34619127L/);
      assert.match(
        spec,
        /EXPECTED_SHA256 = "ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731"/,
      );
      assert.match(spec, /DEFAULT_LANGUAGE = "fa"/);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("pins the upstream en-fa SHA-256 only to the verified value", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-sha-"));
    try {
      const { src } = await generate(tempRoot);
      const registry = (await readAll(src))["TinyAsrModelRegistry.java"];
      assert.match(
        registry,
        /UPSTREAM_EN_FA_SHA256 =\s*"35464d05b0f542c898a1194fb7d5abcb99f2743760abcf4dc48934e08a0583c8"/,
      );
      assert.match(
        registry,
        /SHENAVA_RIZEH_V16_SHA256 =\s*"df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1"/,
      );
      assert.match(registry, /SHENAVA_RIZEH_V16_SIZE_BYTES = 34619127L/);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("enforces the TZF3 magic guard on picked ASR models and not on VAD", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-guard-"));
    try {
      const { src } = await generate(tempRoot);
      const manager = (await readAll(src))["TinyAsrModelManager.java"];
      assert.match(
        manager,
        /requireTzf3Magic && \(totalBytes < 4L \|\| !TinyAsrModelRegistry\.hasTzf3Magic\(headBytes\)\)/,
      );
      assert.match(manager, /model_stream_missing/);
      assert.match(manager, /asr_model_format_invalid/);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("uses only minSdk-24-safe Java in the registry sources", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-ban-"));
    try {
      const { src, test } = await generate(tempRoot);
      for (const files of [await readAll(src), await readAll(test)]) {
        for (const [name, content] of Object.entries(files)) {
          for (const token of BANNED_TOKENS) {
            assert.ok(!content.includes(token), `${name} contains banned token ${token}`);
          }
          assert.ok(!/\brecord\s+[A-Z]\w*\s*\(/.test(content), `${name} declares a record`);
        }
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("does not hard-code the single model file in the controller load path", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tinyasr-registry-path-"));
    try {
      const { src } = await generate(tempRoot);
      const files = await readAll(src);
      const controller = files["TinyAsrSimulationController.java"];
      const plugin = files["TinyAsrSimulationPlugin.java"];
      assert.match(controller, /readVerifiedBytes\(\s*activeModel\.fileName\(\)/);
      assert.match(controller, /TinyAsrModelRegistry\.validateAsrBytes\(activeModel, asrBytes\)/);
      assert.match(controller, /public synchronized void deleteModel\(String modelId\)/);
      assert.match(plugin, /public void setActiveAsrModel\(PluginCall call\)/);
      assert.match(plugin, /public void deleteAsrModel\(PluginCall call\)/);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
