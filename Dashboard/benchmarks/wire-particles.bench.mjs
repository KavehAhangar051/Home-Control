import { readFileSync } from "node:fs";
import {
  buildWireParticleTrack,
  packWireParticleGeometries,
  packWireParticleGeometriesInto,
  samplePackedWireParticleGeometryInto,
  sampleWireParticleTrackInto,
  sampleWireParticleTracksInto,
  WIRE_PARTICLE_PHASE_OFFSETS,
} from "../features/iot/components/canvas/wireParticleGeometry.ts";
import {
  getWireParticleCanvasMetrics,
  getWireParticleCanvasMetricsFromBounds,
  renderWireParticleFrame,
  updateWireParticleTrackBounds,
} from "../features/iot/components/canvas/wireParticlesRenderer.ts";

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
const cachedTrackBounds = warmedStableTracks.map(() => ({
  minX: Number.POSITIVE_INFINITY,
  minY: Number.POSITIVE_INFINITY,
  maxX: Number.NEGATIVE_INFINITY,
  maxY: Number.NEGATIVE_INFINITY,
}));
for (let index = 0; index < warmedStableTracks.length; index++) {
  updateWireParticleTrackBounds(warmedStableTracks[index], cachedTrackBounds[index]);
}
const scannedMetrics = getWireParticleCanvasMetrics(warmedStableTracks, 1);
const cachedMetrics = getWireParticleCanvasMetricsFromBounds(cachedTrackBounds, 1);
if (
  !scannedMetrics ||
  !cachedMetrics ||
  scannedMetrics.left !== cachedMetrics.left ||
  scannedMetrics.top !== cachedMetrics.top ||
  scannedMetrics.width !== cachedMetrics.width ||
  scannedMetrics.height !== cachedMetrics.height
) {
  throw new Error("Cached wire-particle bounds diverged from sampled-track bounds.");
}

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
const reusablePackedGeometry = new Float64Array(packedStableGeometries.length);
const packedSingleGeometry = packedStableGeometries.subarray(42 * 8, 43 * 8);
const reusableSingleTrackPoints = new Float32Array(25 * 2);
const renderMetrics = { left: 0, top: 0, width: 1800, height: 1200, dpr: 1 };
const renderContext = {
  globalAlpha: 1,
  fillStyle: "#22d3ee",
  setTransform() {},
  clearRect() {},
  beginPath() {},
  moveTo(x, y) {
    checksum += x + y;
  },
  arc(_x, _y, radius) {
    checksum += radius;
  },
  fill() {
    checksum += 1;
  },
};
const rustSingleWireScratch = (() => {
  if (!rustCanvasEngine) return null;
  const inputPointer = rustCanvasEngine.alloc_f64(8);
  const outputPointer = rustCanvasEngine.alloc_f32(25 * 2);
  return {
    inputPointer,
    outputPointer,
    input: new Float64Array(rustCanvasEngine.memory.buffer, inputPointer, 8),
    output: new Float32Array(rustCanvasEngine.memory.buffer, outputPointer, 25 * 2),
  };
})();

const tracksByDensity = new Map(
  DENSITIES.map((density) => [
    density,
    Array.from({ length: density }, (_, index) => buildWireParticleTrack(buildGeometry(index))),
  ]),
);

export function registerWireParticleBenchmarks(bench) {
  for (const density of DENSITIES) {
    const tracks = tracksByDensity.get(density);
    const positions = new Float64Array(density * 2);

    bench.add(`wire particles: sample one frame per-track (${density} active wires)`, () => {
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

    bench.add(`wire particles: sample one frame batched (${density} active wires)`, () => {
      const progress = (frame++ % 1300) / 1300;
      let localChecksum = 0;

      for (const phase of WIRE_PARTICLE_PHASE_OFFSETS) {
        const opacity = sampleWireParticleTracksInto(tracks, progress + phase, positions);

        for (let index = 0; index < tracks.length; index++) {
          const offset = index * 2;
          localChecksum += positions[offset] + positions[offset + 1] + opacity;
        }
      }

      checksum = localChecksum;
    });
  }

  bench.add("wire particles: scan sampled bounds (96 wires)", () => {
    const result = getWireParticleCanvasMetrics(warmedStableTracks, 1);
    checksum = result ? result.width + result.height : 0;
  });

  bench.add("wire particles: aggregate cached track bounds (96 wires)", () => {
    const result = getWireParticleCanvasMetricsFromBounds(cachedTrackBounds, 1);
    checksum = result ? result.width + result.height : 0;
  });

  bench.add("wire particles: pack worker geometry (96 active wires)", () => {
    checksum = packWireParticleGeometries(stableGeometries).length;
  });

  bench.add("wire particles: pack worker geometry into reusable buffer (96 wires)", () => {
    packWireParticleGeometriesInto(stableGeometries, reusablePackedGeometry);
    checksum = reusablePackedGeometry.length;
  });

  bench.add("wire particles: render two-phase Canvas2D frame (96 wires)", () => {
    renderWireParticleFrame(
      renderContext,
      warmedStableTracks,
      (frame++ % 1300) / 1300,
      renderMetrics,
      "#22d3ee",
    );
  });

  bench.add("wire particles: JS sample one changed wire into reusable track", () => {
    samplePackedWireParticleGeometryInto(packedSingleGeometry, 0, reusableSingleTrackPoints);
    checksum = reusableSingleTrackPoints[0] + reusableSingleTrackPoints[49];
  });

  if (rustCanvasEngine && rustSingleWireScratch) {
    bench.add("wire particles: Rust/WASM sample one changed wire with reusable buffers", () => {
      rustSingleWireScratch.input.set(packedSingleGeometry);
      const written = rustCanvasEngine.sample_bezier_tracks(
        rustSingleWireScratch.inputPointer,
        1,
        24,
        rustSingleWireScratch.outputPointer,
      );
      checksum = written + rustSingleWireScratch.output[0] + rustSingleWireScratch.output[49];
    });
  }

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
