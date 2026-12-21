export type RenderBackendKind = "webgpu" | "webgl2" | "canvas2d";

export interface SpatialLightNode {
  id: string;
  label?: string;
  x: number;
  y: number;
  z?: number;
  color: string;
  intensity: number;
  active: boolean;
}

export interface CameraTargetState {
  yaw: number;
  pitch: number;
  distance: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
}

export interface RendererMetrics {
  backend: RenderBackendKind;
  fps: number;
  frameTimeMs: number;
  nodeCount: number;
}
