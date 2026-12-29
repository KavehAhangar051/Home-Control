import { clamp01 } from "./fire-frame-contract";
import type { SpatialLightNode } from "./types";

export const INSTANCE_FLOAT_STRIDE = 8;
export const INSTANCE_BYTE_STRIDE = 32;

export class SpatialInstanceBuffer {
  readonly capacity: number;
  readonly data: Float32Array;
  count = 0;
  constructor(capacity = 2048) {
    this.capacity = Number.isFinite(capacity)
      ? Math.max(1, Math.min(65536, Math.floor(capacity)))
      : 2048;
    this.data = new Float32Array(this.capacity * INSTANCE_FLOAT_STRIDE);
  }
  pack(nodes: readonly SpatialLightNode[]): number {
    const limit = Math.min(nodes.length, this.capacity);
    const data = this.data;

    for (let i = 0; i < limit; i++) {
      const n = nodes[i]!;
      const p = i * INSTANCE_FLOAT_STRIDE;
      data[p] = clamp01(n.x);
      data[p + 1] = clamp01(n.y);
      data[p + 2] = Number.isFinite(n.radius) ? Math.max(0.004, Math.min(0.75, n.radius)) : 0.05;
      data[p + 3] = clamp01(n.intensity);
      data[p + 4] = clamp01(n.r);
      data[p + 5] = clamp01(n.g);
      data[p + 6] = clamp01(n.b);
      data[p + 7] = clamp01(n.phase);
    }

    this.count = limit;

    return limit;
  }
}
