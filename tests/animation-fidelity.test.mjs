import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import {
  buildWireParticleTrack,
  sampleWireParticleTrackInto,
  sampleWireParticleTracksInto,
} from "../features/iot/components/canvas/wireParticleGeometry.ts";
import {
  canDegradeVisualFidelity,
  resolveAdaptivePerformanceTier,
  resolveEffectivePerformanceTier,
} from "../lib/performanceTier.ts";

const readSource = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("animation fidelity policy", () => {
  it("keeps the full visual tier whenever the dashboard animation preference is enabled", () => {
    assert.equal(resolveEffectivePerformanceTier({ animationsEnabled: true }), "full");
    assert.equal(resolveEffectivePerformanceTier({ animationsEnabled: false }), "lite");
  });

  it("cannot step down to the lite design through measured cadence", () => {
    // The user's rule: with animations enabled the UI/UX never loses quality for
    // performance. Any threshold-driven downgrade would violate it, so the adaptive
    // selector is preference-only and the guard function agrees.
    for (const droppedFrameRatio of [0, 0.05, 0.2, 0.9]) {
      assert.equal(
        resolveAdaptivePerformanceTier({
          animationsEnabled: true,
          droppedFrameRatio,
          sampleCount: 240,
          previousTier: "full",
        }),
        "full",
        `ratio ${droppedFrameRatio}`,
      );
    }

    assert.equal(
      resolveAdaptivePerformanceTier({
        animationsEnabled: false,
        droppedFrameRatio: 0,
        sampleCount: 240,
        previousTier: "full",
      }),
      "lite",
    );

    assert.equal(canDegradeVisualFidelity({ animationsEnabled: true }), false);
    assert.equal(canDegradeVisualFidelity({ animationsEnabled: false }), true);
  });

  it("does not adapt visual fidelity from frame rate, device class or battery state", () => {
    const tierSource = readSource("lib/performanceTier.ts");
    const motionSource = readSource("components/MotionProvider.tsx");
    const observerSource = readSource("lib/hooks/use-performance-tier.ts");

    for (const forbidden of [
      "hardwareConcurrency",
      "deviceMemory",
      "getBattery",
      "saveData",
      "prefers-reduced-motion",
      "refreshRateHz",
    ]) {
      assert.equal(tierSource.includes(forbidden), false, `${forbidden} in performanceTier.ts`);
    }

    // The observer may measure cadence for diagnostics, but it must not feed those
    // numbers into the tier decision.
    assert.doesNotMatch(observerSource, /droppedFrameRatio:\s*snapshot/);
    assert.match(observerSource, /droppedFrameRatio: null/);

    const motionPreferenceSource = readSource("components/motion/use-dashboard-reduced-motion.ts");
    const globalCssSource = readSource("app/globals.css");

    // Per the motion-design skill's project override, the saved dashboard
    // animation setting is the single app-wide motion authority (MotionConfig is
    // driven by one reduceMotion flag, not per-element drift), and the OS
    // `prefers-reduced-motion` preference is wired in as the fallback only when no
    // dashboard preference is available. Fidelity must still never adapt from
    // frame rate, device class, or battery state.
    assert.match(motionSource, /reducedMotion=\{reduceMotion \? "always" : "never"\}/);
    assert.match(motionSource, /useReducedMotion/);
    assert.match(motionSource, /animationsEnabled/);
    assert.doesNotMatch(motionSource, /hardwareConcurrency|deviceMemory|getBattery|saveData|refreshRateHz/);

    assert.match(motionPreferenceSource, /dashboardMotion/);
    assert.match(motionPreferenceSource, /useIoTStore\(\(state\) => state\.animationsEnabled\)/);
    assert.match(motionPreferenceSource, /useReducedMotion/);

    // CSS keeps the OS preference as the pre-hydration fallback when the
    // dashboard attribute is absent, without locking the reduced state.
    assert.match(globalCssSource, /html:not\(\[data-dashboard-motion\]\)/);
    assert.doesNotMatch(globalCssSource, /html:not\(\[data-dashboard-motion="reduced"\]\)/);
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

  it("batch-samples phase positions and opacity identically to the single-track sampler", () => {
    const tracks = [
      buildWireParticleTrack({
        startX: 0,
        startY: 0,
        control1X: 25,
        control1Y: 0,
        control2X: 75,
        control2Y: 100,
        endX: 100,
        endY: 100,
        path: "",
      }),
      buildWireParticleTrack({
        startX: 10,
        startY: 20,
        control1X: 40,
        control1Y: 15,
        control2X: 80,
        control2Y: 95,
        endX: 120,
        endY: 100,
        path: "",
      }),
    ];
    const positions = new Float64Array(tracks.length * 2);
    const sample = { x: 0, y: 0, opacity: 0 };

    for (const progress of [-0.1, 0, 0.08, 0.5, 0.92, 1, 1.125]) {
      const opacity = sampleWireParticleTracksInto(tracks, progress, positions);
      let expectedOpacity = 1;

      for (let index = 0; index < tracks.length; index++) {
        sampleWireParticleTrackInto(tracks[index], progress, sample);
        assert.equal(positions[index * 2], sample.x);
        assert.equal(positions[index * 2 + 1], sample.y);
        expectedOpacity = sample.opacity;
      }

      assert.equal(opacity, expectedOpacity);
    }

    const emptyTrack = { points: new Float32Array(0) };
    const mixedPositions = new Float64Array(4);
    assert.equal(
      sampleWireParticleTracksInto([tracks[0], emptyTrack], 0.5, mixedPositions),
      sampleWireParticleTrackInto(emptyTrack, 0.5, sample).opacity,
    );
    assert.deepEqual(Array.from(mixedPositions.slice(2)), [0, 0]);
    assert.equal(sampleWireParticleTracksInto([], 0.5, new Float64Array(0)), 1);
    assert.throws(() => sampleWireParticleTracksInto(tracks, 0.5, new Float64Array(1)), RangeError);
  });
});
