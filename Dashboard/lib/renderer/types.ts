export type RenderBackendKind = "webgpu" | "canvas2d";

export interface SpatialLightNode {
  id: string;
  x: number;
  y: number;
  z?: number;
  color?: string;
  intensity?: number;
  active?: boolean;
  label?: string;
}

export interface CameraTargetState {
  x: number;
  y: number;
  zoom: number;
  pitch?: number;
  yaw?: number;
}

export interface RendererMetrics {
  backend: RenderBackendKind;
  fps: number;
  drawCalls: number;
}
