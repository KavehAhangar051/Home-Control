import type { WireParticleCanvasMetrics } from "./wireParticlesRenderer";

export type WireParticlesWorkerRequest =
  | { kind: "init"; canvas: OffscreenCanvas; metricsDpr: number; accentColor: string; running: boolean; geometries: Float64Array }
  | { kind: "update"; metricsDpr: number; accentColor: string; geometries: Float64Array }
  | { kind: "visibility"; running: boolean; accentColor?: string }
  | { kind: "dispose" };

export type WireParticlesWorkerResponse =
  | { kind: "ready" | "updated"; metrics: WireParticleCanvasMetrics }
  | { kind: "error"; message: string };
