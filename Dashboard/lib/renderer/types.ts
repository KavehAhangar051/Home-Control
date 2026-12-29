export type RenderBackendKind = "webgpu" | "canvas2d";

export type FireContractSource = "fire-wasm" | "ts-contract-mirror";

export interface SpatialLightNode {
  id: string;
  x: number;
  y: number;
  z?: number;
  radius: number;
  intensity: number;
  r: number;
  g: number;
  b: number;
  phase: number;
  color?: string;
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

export interface FrameUniforms {
  viewportWidth: number;
  viewportHeight: number;
  cameraX: number;
  cameraY: number;
  timeSec: number;
  zoom: number;
  globalLuminance: number;
  ambientHeat: number;
  reducedMotion: boolean;
  isDarkTheme: boolean;
  frameSlot: number;
}

export interface RendererMetrics {
  backend: RenderBackendKind;
  fps: number;
  drawCalls: number;
}
