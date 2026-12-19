import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { MAX_GRAINS, VARIANTS } from "../components/dissolve/engine.ts";

const BASE_STRIDE = 8;
const GRID_COLUMNS = 100;
const GRID_ROWS = MAX_GRAINS / GRID_COLUMNS;
const FRAME_SAMPLES = 60;
const WARMUP_SAMPLES = 4;
const MEASURED_SAMPLES = 11;
const PROGRESSES = [0.55, 0.9, 1.1];
const VARIANT_NAMES = ["dust", "sand", "vortex", "snap", "fling", "charge"];
const SKIP_THRESHOLD = 0.01;
let randomState = 0x6d2b79f5;

function random() {
  randomState = (Math.imul(randomState, 1_664_525) + 1_013_904_223) >>> 0;
  return randomState / 0x1_0000_0000;
}

function buildParams(grain, duration = 1500) {
  const width = GRID_COLUMNS * grain;
  const height = GRID_ROWS * grain;
  const maxD = Math.hypot(width / 2, height / 2);

  return {
    x: 40,
    y: 60,
    w: width,
    h: height,
    grain,
    cols: GRID_COLUMNS,
    rows: GRID_ROWS,
    maxR: maxD,
    dir: 0,
    sec: duration / 1000,
    hasOrigin: 0,
    ox: width / 2,
    oy: height / 2,
    maxD,
    vx: 0,
    vy: 0,
    tx: 500,
    ty: 700,
    tw: 24,
    th: 24,
    n0: 0,
    n1: 0,
    n2: 0,
    n3: 0,
  };
}

function buildFixture(name) {
  const variant = VARIANTS[name];
  const grain = Math.max(variant.grain, Math.sqrt((GRID_COLUMNS * GRID_ROWS * 9) / MAX_GRAINS));
  const duration = variant.duration?.(buildParams(grain, 1000)) ?? 1500;
  const params = buildParams(grain, duration);
  const stride = BASE_STRIDE + (variant.extra ?? 0);
  const data = new Float32Array(MAX_GRAINS * stride);

  for (let index = 0; index < MAX_GRAINS; index++) {
    const col = index % GRID_COLUMNS;
    const row = Math.floor(index / GRID_COLUMNS);
    const k = index * stride;
    const g = {
      i: index,
      col,
      row,
      lx: (col + 0.5) * grain,
      ly: (row + 0.5) * grain,
      r1: random(),
      r2: random(),
      r3: random(),
      r4: random(),
    };
    const timing = variant.timing(g, params);

    data[k] = g.lx;
    data[k + 1] = g.ly;
    data[k + 2] = g.r1;
    data[k + 3] = g.r2;
    data[k + 4] = g.r3;
    data[k + 5] = g.r4;
    data[k + 6] = timing.delay;
    data[k + 7] = timing.life;
  }

  variant.prepare?.(data, stride, MAX_GRAINS, params);

  return {
    variant,
    params,
    data,
    stride,
    count: MAX_GRAINS,
    output: { cx: 0, cy: 0, s: 1, rot: 0, a: 1, k: 0, shade: 1, dark: 0, paper: 0 },
  };
}

const fixtures = new Map(VARIANT_NAMES.map((name) => [name, buildFixture(name)]));

function runBaselineFrame(fixture, progress) {
  const { variant, params, data, stride, count, output } = fixture;
  let checksum = 0;

  for (let index = 0; index < count; index++) {
    const k = index * stride;
    let t = (progress - data[k + 6]) / data[k + 7];
    // biome-ignore lint/complexity/useMathMinMax: mirror the production frame loop exactly.
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    output.a = 1 - t * t * (3 - 2 * t);
    output.cx = params.x + data[k];
    output.cy = params.y + data[k + 1];
    output.s = 1;
    output.rot = 0;
    output.k = 0;
    output.shade = 1;
    output.dark = 0;
    output.paper = 0;
    variant.step(output, t, data, k, params, 0.65, 120);

    if (output.a <= SKIP_THRESHOLD || output.s <= 0) continue;

    checksum +=
      output.cx +
      output.cy +
      output.s +
      output.rot +
      output.a +
      output.k +
      output.shade +
      output.dark +
      output.paper;
  }

  return checksum;
}

function runEarlySkipFrame(fixture, progress) {
  const { variant, params, data, stride, count, output } = fixture;
  const skipInvisibleBaseAlpha = variant.skipInvisibleBaseAlpha === true;
  let checksum = 0;

  for (let index = 0; index < count; index++) {
    const k = index * stride;
    let t = (progress - data[k + 6]) / data[k + 7];
    // biome-ignore lint/complexity/useMathMinMax: mirror the production frame loop exactly.
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    output.a = 1 - t * t * (3 - 2 * t);

    if (skipInvisibleBaseAlpha && output.a <= SKIP_THRESHOLD) continue;

    output.cx = params.x + data[k];
    output.cy = params.y + data[k + 1];
    output.s = 1;
    output.rot = 0;
    output.k = 0;
    output.shade = 1;
    output.dark = 0;
    output.paper = 0;
    variant.step(output, t, data, k, params, 0.65, 120);

    if (output.a <= SKIP_THRESHOLD || output.s <= 0) continue;

    checksum +=
      output.cx +
      output.cy +
      output.s +
      output.rot +
      output.a +
      output.k +
      output.shade +
      output.dark +
      output.paper;
  }

  return checksum;
}

function runFrames(frame, fixture, progress, frameCount) {
  let checksum = 0;

  for (let index = 0; index < frameCount; index++) {
    checksum += frame(fixture, progress + ((index % 3) - 1) * 0.00001);
  }

  return checksum;
}

function countSkippedGrains(fixture, progress) {
  const { data, stride, count } = fixture;
  let skipped = 0;

  for (let index = 0; index < count; index++) {
    const k = index * stride;
    let t = (progress - data[k + 6]) / data[k + 7];
    // biome-ignore lint/complexity/useMathMinMax: mirror the production frame loop exactly.
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const alpha = 1 - t * t * (3 - 2 * t);
    if (alpha <= SKIP_THRESHOLD) skipped++;
  }

  return skipped;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

for (const name of VARIANT_NAMES) {
  const fixture = fixtures.get(name);
  const variant = fixture.variant;

  assert.equal(variant.skipInvisibleBaseAlpha, true, `${name} must opt into the optimized path`);

  for (const progress of PROGRESSES) {
    const baselineChecksum = runFrames(runBaselineFrame, fixture, progress, FRAME_SAMPLES);
    const optimizedChecksum = runFrames(runEarlySkipFrame, fixture, progress, FRAME_SAMPLES);
    assert.equal(
      optimizedChecksum,
      baselineChecksum,
      `${name} changed visible renderer output at progress ${progress}`,
    );

    const sampleOrder = [];
    const baselineSamples = [];
    const optimizedSamples = [];

    for (let sample = 0; sample < WARMUP_SAMPLES; sample++) {
      sampleOrder.push(sample % 2 === 0 ? ["baseline", "optimized"] : ["optimized", "baseline"]);
    }
    for (let sample = 0; sample < MEASURED_SAMPLES; sample++) {
      sampleOrder.push(sample % 2 === 0 ? ["baseline", "optimized"] : ["optimized", "baseline"]);
    }

    for (let sample = 0; sample < sampleOrder.length; sample++) {
      for (const mode of sampleOrder[sample]) {
        const run = mode === "baseline" ? runBaselineFrame : runEarlySkipFrame;
        const start = performance.now();
        const checksum = runFrames(run, fixture, progress, FRAME_SAMPLES);
        const elapsed = performance.now() - start;
        assert.ok(Number.isFinite(checksum), "benchmark checksum must remain finite");

        if (sample < WARMUP_SAMPLES) continue;
        (mode === "baseline" ? baselineSamples : optimizedSamples).push(elapsed);
      }
    }

    const baselineMs = median(baselineSamples);
    const optimizedMs = median(optimizedSamples);
    const saved = (1 - optimizedMs / baselineMs) * 100;
    const skipped = countSkippedGrains(fixture, progress);
    const skipRate = (skipped / MAX_GRAINS) * 100;

    console.log(
      `${name.padEnd(6)} p=${progress.toFixed(2)}  ` +
        `baseline=${baselineMs.toFixed(2)}ms  optimized=${optimizedMs.toFixed(2)}ms  ` +
        `saved=${saved.toFixed(1)}%  callbacks-skipped=${skipRate.toFixed(1)}%/frame`,
    );
  }
}

console.log(
  `Measured ${MAX_GRAINS} grains × ${FRAME_SAMPLES} frames per sample; ` +
    `${MEASURED_SAMPLES} alternating A/B medians per variant/progress. ` +
    "Isolated Node.js variant-step and alpha-culling loop; no Canvas/WebGL draw or browser FPS measured.",
);
