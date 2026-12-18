import { performance } from "node:perf_hooks";
import { createMirrorRenderContract } from "../lib/renderer/fire-frame-contract.ts";
import { SpatialInstanceBuffer } from "../lib/renderer/spatial-buffer.ts";
const contract = createMirrorRenderContract();
for (const count of [100, 1000, 2000]) {
  const nodes = Array.from({ length: count }, (_, i) => ({ id: String(i), x: .5, y: .5, radius: .08, intensity: .8, r: 1, g: .5, b: .2, phase: 0 }));
  const buffer = new SpatialInstanceBuffer(count);
  const iterations = 10000;
  let slot = 0n;
  let start = performance.now();
  for (let i = 0; i < iterations; i++) {
    slot = contract.nextFrameSlot(slot, 3600n);
    contract.safeLuminanceMilli(820n, 500n, 350n);
    contract.lerpCoordMilli(50000n, 60000n, 180n);
    contract.lerpCoordMilli(50000n, 60000n, 180n);
  }
  const contractMs = (performance.now() - start) / iterations;
  start = performance.now();
  for (let i = 0; i < iterations; i++) buffer.pack(nodes);
  console.log(`${count} nodes: pack ${((performance.now() - start) / iterations).toFixed(4)} ms; contract ${contractMs.toFixed(4)} ms/frame`);
}
