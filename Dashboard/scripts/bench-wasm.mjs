import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Bench } from "tinybench";

const GEOMETRY_COMPONENTS = 8;
const FINE_SAMPLES = 48;
const OUTPUT_STEPS = 24;
const TRACK_COUNTS = [10, 100, 500];

const wasmPath = resolve("public/wasm/canvas_engine.wasm");
const wasmBytes = readFileSync(wasmPath);

// Build deterministic cubic Bezier test tracks (sx, sy, c1x, c1y, c2x, c2y, ex, ey)
function createTracks(count) {
  const data = new Float64Array(count * GEOMETRY_COMPONENTS);
  for (let i = 0; i < count; i++) {
    const base = i * GEOMETRY_COMPONENTS;
    const x0 = (i % 20) * 40;
    const y0 = Math.floor(i / 20) * 32;
    data[base] = x0;
    data[base + 1] = y0;
    data[base + 2] = x0 + 120;
    data[base + 3] = y0 - 80;
    data[base + 4] = x0 + 240;
    data[base + 5] = y0 + 110;
    data[base + 6] = x0 + 360;
    data[base + 7] = y0 + 12;
  }
  return data;
}

// Pure JS equivalent matching rust/canvas-engine/src/lib.rs semantics
function sampleBezierTracksJs(input, trackCount, outputSteps, output) {
  const steps = Math.max(2, outputSteps);
  const stride = (steps + 1) * 2;
  const xs = new Float32Array(FINE_SAMPLES + 1);
  const ys = new Float32Array(FINE_SAMPLES + 1);
  const arcLengths = new Float32Array(FINE_SAMPLES + 1);

  for (let trackIndex = 0; trackIndex < trackCount; trackIndex++) {
    const inOff = trackIndex * GEOMETRY_COMPONENTS;
    const sx = input[inOff];
    const sy = input[inOff + 1];
    const c1x = input[inOff + 2];
    const c1y = input[inOff + 3];
    const c2x = input[inOff + 4];
    const c2y = input[inOff + 5];
    const ex = input[inOff + 6];
    const ey = input[inOff + 7];

    let prevX = sx;
    let prevY = sy;
    let accumulated = 0;
    xs[0] = Math.fround(sx);
    ys[0] = Math.fround(sy);
    arcLengths[0] = 0;

    for (let s = 1; s <= FINE_SAMPLES; s++) {
      const t = s / FINE_SAMPLES;
      const inv = 1 - t;
      const inv2 = inv * inv;
      const t2 = t * t;
      const b0 = Math.fround(inv2 * inv);
      const b1 = Math.fround(3 * inv2 * t);
      const b2 = Math.fround(3 * inv * t2);
      const b3 = Math.fround(t2 * t);
      const px = b0 * sx + b1 * c1x + b2 * c2x + b3 * ex;
      const py = b0 * sy + b1 * c1y + b2 * c2y + b3 * ey;
      const dx = px - prevX;
      const dy = py - prevY;
      accumulated += Math.sqrt(dx * dx + dy * dy);
      xs[s] = Math.fround(px);
      ys[s] = Math.fround(py);
      arcLengths[s] = Math.fround(accumulated);
      prevX = px;
      prevY = py;
    }

    const outOff = trackIndex * stride;
    if (accumulated <= 0.001) {
      for (let p = 0; p <= steps; p++) {
        const off = outOff + p * 2;
        output[off] = Math.fround(sx);
        output[off + 1] = Math.fround(sy);
      }
      continue;
    }

    const stepDist = accumulated / steps;
    let cursor = 0;
    for (let p = 0; p <= steps; p++) {
      const target = p * stepDist;
      while (cursor < FINE_SAMPLES - 1 && arcLengths[cursor + 1] < target) {
        cursor++;
      }
      const segStart = arcLengths[cursor];
      const segLen = arcLengths[cursor + 1] - segStart;
      const alpha = segLen > 0 ? (target - segStart) / segLen : 0;
      const x = xs[cursor] + (xs[cursor + 1] - xs[cursor]) * alpha;
      const y = ys[cursor] + (ys[cursor + 1] - ys[cursor]) * alpha;
      const off = outOff + p * 2;
      output[off] = Math.fround(Math.floor(x * 100 + 0.5) * 0.01);
      output[off + 1] = Math.fround(Math.floor(y * 100 + 0.5) * 0.01);
    }
  }
  return trackCount * stride;
}

const initStart = performance.now();
const { instance } = await WebAssembly.instantiate(wasmBytes);
const initMs = performance.now() - initStart;
const {
  memory,
  alloc_f64,
  alloc_f32,
  dealloc_f64,
  dealloc_f32,
  sample_bezier_tracks,
} = instance.exports;

console.log(
  `[bench-wasm] canvas_engine.wasm: ${wasmBytes.byteLength} bytes | cold init: ${initMs.toFixed(2)} ms`,
);

for (const count of TRACK_COUNTS) {
  const input = createTracks(count);
  const stride = (OUTPUT_STEPS + 1) * 2;
  const outputLen = count * stride;
  const jsOut = new Float32Array(outputLen);

  const inPtr = alloc_f64(input.length);
  const outPtr = alloc_f32(outputLen);
  new Float64Array(memory.buffer, inPtr, input.length).set(input);

  // Verify numeric parity before benchmarking
  sample_bezier_tracks(inPtr, count, OUTPUT_STEPS, outPtr);
  sampleBezierTracksJs(input, count, OUTPUT_STEPS, jsOut);
  const wasmView = new Float32Array(memory.buffer, outPtr, outputLen);
  let maxDiff = 0;
  for (let i = 0; i < outputLen; i++) {
    const diff = Math.abs(wasmView[i] - jsOut[i]);
    if (diff > maxDiff) maxDiff = diff;
  }

  const bench = new Bench({ time: 300 });
  bench
    .add(`wasm (${count} tracks)`, () => {
      sample_bezier_tracks(inPtr, count, OUTPUT_STEPS, outPtr);
    })
    .add(`js   (${count} tracks)`, () => {
      sampleBezierTracksJs(input, count, OUTPUT_STEPS, jsOut);
    });

  await bench.run();
  console.log(`\n--- ${count} tracks (max |wasm - js| = ${maxDiff.toFixed(6)}) ---`);
  console.table(bench.table());

  dealloc_f64(inPtr, input.length);
  dealloc_f32(outPtr, outputLen);
}
