import { readFileSync } from "node:fs";
import {
  buildWireParticleTrack,
  packWireParticleGeometries,
  sampleWireParticleTrackInto,
  WIRE_PARTICLE_PHASE_OFFSETS,
} from "../features/iot/components/canvas/wireParticleGeometry.ts";

const DENSITIES = [24, 48, 96];
const sample = { x: 0, y: 0, opacity: 0 };
let frame = 0;
let checksum = 0;

function buildGeometry(index) {
  const column = index % 12;
  const row = Math.floor(index / 12);
  const startX = 40 + column * 140;
  const startY = 50 + row * 86;
  const endX = startX + 110 + (index % 3) * 18;
  const endY = startY + ((index % 5) - 2) * 28;

  return {
    startX,
    startY,
    control1X: startX + 56,
    control1Y: startY,
    control2X: endX - 56,
    control2Y: endY,
    endX,
    endY,
    path: "",
  };
}

const stableGeometries = Array.from({ length: 96 }, (_, index) => buildGeometry(index));
const warmedStableTracks = stableGeometries.map(buildWireParticleTrack);
const packedStableGeometries = packWireParticleGeometries(stableGeometries);

function loadRustCanvasEngine() {
  try {
    const bytes = readFileSync(new URL("../public/wasm/canvas_engine.wasm", import.meta.url));
    const module = new WebAssembly.Module(bytes);
    const instance = new WebAssembly.Instance(module, {});
    const exports = instance.exports;
    if (
      !(exports.memory instanceof WebAssembly.Memory) ||
      typeof exports.alloc_f64 !== "function" ||
      typeof exports.alloc_f32 !== "function" ||
      typeof exports.dealloc_f64 !== "function" ||
      typeof exports.dealloc_f32 !== "function" ||
      typeof exports.sample_bezier_tracks !== "function"
    ) return null;
    return exports;
  } catch {
    return null;
  }
}

const rustCanvasEngine = loadRustCanvasEngine();

const tracksByDensity = new Map(
  DENSITIES.map((density) => [
    density,
    Array.from({ length: density }, (_, index) => buildWireParticleTrack(buildGeometry(index))),
  ]),
);

export function registerWireParticleBenchmarks(bench) {
  for (const density of DENSITIES) {
    const tracks = tracksByDensity.get(density);

    bench.add(`wire particles: sample one frame (${density} active wires)`, () => {
      const progress = (frame++ % 1300) / 1300;
      let localChecksum = 0;

      for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
        for (const track of tracks) {
          sampleWireParticleTrackInto(track, progress + phase, sample);
          localChecksum += sample.x + sample.y + sample.opacity;
        }
      }

      checksum = localChecksum;
    });
  }

  bench.add("wire particles: pack worker geometry (96 active wires)", () => {
    checksum = packWireParticleGeometries(stableGeometries).length;
  });

  bench.add("wire particles: JS rebuild one changed wire", () => {
    checksum = buildWireParticleTrack(buildGeometry(42)).points.length;
  });

  if (rustCanvasEngine) {
    bench.add("wire particles: Rust/WASM rebuild one changed wire", () => {
      const input = packedStableGeometries.subarray(42 * 8, 43 * 8);
      const outputLength = 25 * 2;
      const inputPointer = rustCanvasEngine.alloc_f64(input.length);
      const outputPointer = rustCanvasEngine.alloc_f32(outputLength);
      try {
        new Float64Array(rustCanvasEngine.memory.buffer, inputPointer, input.length).set(input);
        const written = rustCanvasEngine.sample_bezier_tracks(inputPointer, 1, 24, outputPointer);
        const output = new Float32Array(rustCanvasEngine.memory.buffer, outputPointer, outputLength).slice();
        checksum = written + output[0] + output[output.length - 1];
      } finally {
        rustCanvasEngine.dealloc_f64(inputPointer, input.length);
        rustCanvasEngine.dealloc_f32(outputPointer, outputLength);
      }
    });

    bench.add("wire particles: Rust/WASM build tracks (96 active wires)", () => {
      const outputLength = 96 * 25 * 2;
      const inputPointer = rustCanvasEngine.alloc_f64(packedStableGeometries.length);
      const outputPointer = rustCanvasEngine.alloc_f32(outputLength);
      try {
        new Float64Array(rustCanvasEngine.memory.buffer, inputPointer, packedStableGeometries.length)
          .set(packedStableGeometries);
        const written = rustCanvasEngine.sample_bezier_tracks(inputPointer, 96, 24, outputPointer);
        const output = new Float32Array(rustCanvasEngine.memory.buffer, outputPointer, outputLength).slice();
        checksum = written + output[0] + output[output.length - 1];
      } finally {
        rustCanvasEngine.dealloc_f64(inputPointer, packedStableGeometries.length);
        rustCanvasEngine.dealloc_f32(outputPointer, outputLength);
      }
    });
  }

  bench.add("wire particles: build tracks (96 active wires)", () => {
    checksum = Array.from({ length: 96 }, (_, index) =>
      buildWireParticleTrack(buildGeometry(index)),
    ).length;
  });

  bench.add("wire particles: reuse cached tracks (96 stable geometries)", () => {
    let pointCount = 0;

    for (let index = 0; index < stableGeometries.length; index += 1) {
      pointCount += buildWireParticleTrack(stableGeometries[index]).points.length;
    }

    checksum = pointCount + warmedStableTracks.length;
  });
}

export function getWireParticleBenchmarkChecksum() {
  return checksum;
}
