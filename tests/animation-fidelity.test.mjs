import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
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

    assert.match(source, /WIRE_PARTICLE_DURATION_MS = 1300/);
    assert.match(source, /WIRE_PARTICLE_PHASE_OFFSETS = \[0, 0\.5\]/);
    assert.match(source, /WIRE_PARTICLE_SAMPLE_STEPS = 24/);
  });
});
