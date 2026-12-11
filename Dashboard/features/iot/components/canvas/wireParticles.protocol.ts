import type { WireParticleCanvasMetrics } from "./wireParticlesRenderer";

export type WireParticlesWorkerRequest =
  | {
      kind: "init";
      canvas: OffscreenCanvas;
      metrics: WireParticleCanvasMetrics;
      accentColor: string;
      running: boolean;
      tracks: Float32Array[];
    }
  | {
      kind: "update";
      metrics: WireParticleCanvasMetrics;
      accentColor: string;
      tracks: Float32Array[];
    }
  | {
      kind: "visibility";
      running: boolean;
      accentColor?: string;
    }
  | {
      kind: "dispose";
    };

export type WireParticlesWorkerResponse =
  | {
      kind: "ready";
    }
  | {
      kind: "error";
      message: string;
    };
