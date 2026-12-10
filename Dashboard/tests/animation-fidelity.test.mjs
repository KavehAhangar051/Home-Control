import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import {
  buildWireParticleTrack,
  sampleWireParticleTrackInto,
} from "../features/iot/components/canvas/wireParticleGeometry.ts";
import { resolveEffectivePerformanceTier } from "../lib/performanceTier.ts";

const readSource = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("animation fidelity policy", () => {
  it("keeps the full visual tier whenever the dashboard animation preference is enabled", () => {
    assert.equal(resolveEffectivePerformanceTier({ animationsEnabled: true }), "full");
    assert.equal(resolveEffectivePerformanceTier({ animationsEnabled: false }), "lite");
  });

  it("does not adapt visual fidelity from frame rate, device class or battery state", () => {
    const tierSource = readSource("lib/performanceTier.ts");
    const motionSource = readSource("components/MotionProvider.tsx");

    for (const forbidden of [
      "hardwareConcurrency",
      "deviceMemory",
      "getBattery",
      "saveData",
      "prefers-reduced-motion",
      "frameBudget",
      "refreshRateHz",
    ]) {
      assert.equal(tierSource.includes(forbidden), false, forbidden);
    }

    assert.match(motionSource, /reducedMotion=\{animationsEnabled \? "never" : "always"\}/);
  });

  it("batches wire particles without reducing their count, timing or phase", () => {
    const source = readSource("features/iot/components/canvas/wireParticleGeometry.ts");
    const rendererSource = readSource("features/iot/components/canvas/BatchedWireParticles.tsx");

    assert.match(source, /WIRE_PARTICLE_DURATION_MS = 1300/);
    assert.match(source, /WIRE_PARTICLE_PHASE_OFFSETS = \[0, 0\.5\]/);
    assert.match(source, /WIRE_PARTICLE_SAMPLE_STEPS = 24/);
    assert.match(rendererSource, /for \(const phase of WIRE_PARTICLE_PHASE_OFFSETS\)/);
  });

  it("sets the invariant morph transform once per frame, outside the grain loop", () => {
    const source = readSource("components/dissolve/engine.ts");
    const morphStart = source.indexOf("export function morph(");
    const shatterStart = source.indexOf("/* ---------- shatter", morphStart);
    const morphSource = source.slice(morphStart, shatterStart);
    const drawStart = morphSource.indexOf("draw(p, offX, offY) {");
    const drawSource = morphSource.slice(drawStart);
    const transform = drawSource.indexOf("ctx.setTransform(DPR, 0, 0, DPR, 0, 0);");
    const grainLoop = drawSource.indexOf("for (let k = 0; k < N; k++)");

    assert.ok(drawStart >= 0 && transform >= 0 && transform < grainLoop);
    assert.equal(drawSource.match(/ctx\.setTransform\(DPR, 0, 0, DPR, 0, 0\);/g)?.length, 1);
  });

  it("reuses shatter pattern matrices and DPR across shard draws", () => {
    const source = readSource("components/dissolve/engine.ts");
    const shatterStart = source.indexOf("const shatter: CustomVariant");
    const variantsStart = source.indexOf("export const VARIANTS", shatterStart);
    const shatterSource = source.slice(shatterStart, variantsStart);
    const drawStart = shatterSource.indexOf("draw(tn, offX, offY) {");
    const drawSource = shatterSource.slice(drawStart);
    const shardLoop = drawSource.indexOf("for (let shardIndex = 0; shardIndex < M.shards.length;");

    assert.ok(drawSource.indexOf("stageDpr = getStageDpr()") < shardLoop);
    assert.ok(drawSource.indexOf("patternTransforms = M.shards.map") < shardLoop);
    assert.equal(drawSource.slice(shardLoop).includes("getStageDpr()"), false);
    assert.equal(drawSource.slice(shardLoop).includes("new DOMMatrix"), false);
  });

  it("samples wire particles into reusable storage without frame-loop allocations", () => {
    const track = buildWireParticleTrack({
      startX: 0,
      startY: 0,
      control1X: 25,
      control1Y: 0,
      control2X: 75,
      control2Y: 100,
      endX: 100,
      endY: 100,
      path: "",
    });
    const output = { x: 0, y: 0, opacity: 0 };
    const returned = sampleWireParticleTrackInto(track, 0.5, output);

    assert.equal(returned, output);
    assert.ok(output.x > 0 && output.x < 100);
    assert.ok(output.y > 0 && output.y < 100);
    assert.equal(output.opacity, 1);
  });
});
