import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { VARIANTS } from "../components/dissolve/engine.ts";

const SKIPPABLE_VARIANTS = ["dust", "sand", "vortex", "snap", "fling", "charge"];
const GRAIN_DATA = new Float32Array(16);
GRAIN_DATA.set([19, 25, 0.2, 0.75, 0.35, 0.9, 0, 1, 8, -5, 1, 0, 6]);

const PARAMS = {
  x: 18,
  y: 22,
  w: 120,
  h: 90,
  grain: 3,
  cols: 40,
  rows: 30,
  maxR: 120,
  dir: 0,
  sec: 1,
  hasOrigin: 1,
  ox: 40,
  oy: 35,
  maxD: 100,
  vx: 800,
  vy: -300,
  tx: 100,
  ty: 60,
  tw: 16,
  th: 12,
  n0: 0,
  n1: 0,
  n2: 0,
  n3: 0,
};

function createOutput(alpha) {
  return { cx: 19, cy: 25, s: 1, rot: 0, a: alpha, k: 0, shade: 1, dark: 0, paper: 0 };
}

function baseAlpha(t) {
  return 1 - t * t * (3 - 2 * t);
}

function stepVariant(variant, t, alpha, a0 = 0.8, a1 = 120) {
  const output = createOutput(alpha);
  variant.step(output, t, GRAIN_DATA, 0, PARAMS, a0, a1);

  return output;
}

test("Dissolve step culling is declared only for variants that cannot revive base alpha", () => {
  for (const name of SKIPPABLE_VARIANTS) {
    const variant = VARIANTS[name];
    assert.equal(
      variant.skipInvisibleBaseAlpha,
      true,
      `${name} must opt into invisible-step culling`,
    );

    for (const t of [0.95, 0.96, 0.97, 0.98, 0.99, 1]) {
      const alpha = baseAlpha(t);
      assert.ok(alpha <= 0.01, `${name} test sample at t=${t} must start below the draw threshold`);

      for (const a0 of [-0.1, 0, 0.5, 1, 1.5]) {
        const output = stepVariant(variant, t, alpha, a0);
        assert.ok(
          output.a <= 0.01,
          `${name} raised an invisible base alpha at t=${t}, aux=${a0}: ${output.a}`,
        );
      }
    }
  }

  for (const name of ["ember", "pixel", "stream", "gather", "rain", "print", "peel", "melt"]) {
    assert.notEqual(
      VARIANTS[name].skipInvisibleBaseAlpha,
      true,
      `${name} can set alpha independently and must keep running its step callback`,
    );
  }
});

test("Dissolve uses WebGPU compute and retains guarded CPU fallbacks", () => {
  const engineSource = readFileSync(
    new URL("../components/dissolve/engine.ts", import.meta.url),
    "utf8",
  );
  const webgpuSource = readFileSync(
    new URL("../components/dissolve/webgpu-stage.ts", import.meta.url),
    "utf8",
  );
  const frameStart = engineSource.indexOf("function frame(now: number)");
  const preflightStart = engineSource.indexOf("if (gpu?.isReady())", frameStart);
  const frameLoop = engineSource.indexOf("for (const b of bursts)", preflightStart);
  const gpuDraw = engineSource.indexOf(
    "gpu.drawComputedBurst(b.webgpuResources, gpuFrameParams)",
    frameLoop,
  );
  const webglFallback = engineSource.indexOf(
    "gl.uploadBurstTextures(b.source, b.tinted)",
    frameLoop,
  );
  const packStart = engineSource.indexOf("function packGrainInstances(");
  const packLoop = engineSource.indexOf("for (let i = 0; i < b.count; i++)", packStart);
  const packEnd = engineSource.indexOf("return visible;", packLoop);
  const packGuard = engineSource.indexOf(
    "if (v.skipInvisibleBaseAlpha && o.a <= 0.01) continue;",
    packLoop,
  );
  const stepCall = "v.step(o, t, d, k, P, a0, a1);";
  const canvasLoop = engineSource.indexOf("for (let idx = 0; idx < loopCount; idx++)");
  const canvasGuard = engineSource.indexOf(
    "if (skipInvisibleBaseAlpha && o.a <= 0.01) continue;",
    canvasLoop,
  );
  const canvasStep = engineSource.indexOf(stepCall, canvasLoop);

  assert.ok(frameStart >= 0 && preflightStart > frameStart && frameLoop > preflightStart);
  assert.ok(gpuDraw > frameLoop && webglFallback > gpuDraw);
  assert.ok(packStart >= 0 && packLoop > packStart && packEnd > packLoop);
  assert.ok(packGuard > packLoop && packGuard < engineSource.indexOf(stepCall, packLoop));
  assert.ok(canvasLoop >= 0 && canvasGuard > canvasLoop && canvasGuard < canvasStep);
  assert.match(engineSource, /gpu\.drawCpuBurst\(b\.webgpuResources, gpuFrameParams, visible\)/);
  assert.match(webgpuSource, /@compute @workgroup_size\(64\)/);
  assert.match(webgpuSource, /canSkipBaseAlpha\(variant\) && alpha <= 0\.01/);
  assert.match(webgpuSource, /this\.burstResources\.add\(resources\)/);
  assert.match(webgpuSource, /suspend\(\): void/);
});

test("WebGPU step metadata covers standard grain variants and leaves complex effects on Canvas2D", () => {
  const supported = [
    "dust",
    "sand",
    "ember",
    "pixel",
    "vortex",
    "snap",
    "fling",
    "stream",
    "gather",
    "rain",
    "print",
    "charge",
  ];

  for (const name of supported) {
    assert.equal(VARIANTS[name].webgpuStep, name, `${name} must use its matching WGSL step`);
  }

  for (const name of ["peel", "melt"]) {
    assert.equal(VARIANTS[name].webgpuStep, undefined, `${name} requires its Canvas2D effect path`);
  }
});

test("Dissolve early alpha culling preserves every visible output for opted-in variants", () => {
  for (const name of SKIPPABLE_VARIANTS) {
    const variant = VARIANTS[name];

    for (let sample = 0; sample <= 100; sample++) {
      const t = sample / 100;
      const alpha = baseAlpha(t);
      const previousOutput = stepVariant(variant, t, alpha);
      const wasVisible = previousOutput.a > 0.01 && previousOutput.s > 0;
      const optimizedOutput =
        variant.skipInvisibleBaseAlpha && alpha <= 0.01 ? null : stepVariant(variant, t, alpha);
      const optimizedVisible =
        optimizedOutput !== null && optimizedOutput.a > 0.01 && optimizedOutput.s > 0;

      assert.equal(optimizedVisible, wasVisible, `${name} changed visibility at t=${t}`);

      if (optimizedOutput !== null) {
        assert.deepEqual(
          optimizedOutput,
          previousOutput,
          `${name} changed visible output at t=${t}`,
        );
      }
    }
  }
});
