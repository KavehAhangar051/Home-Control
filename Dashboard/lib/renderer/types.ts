export type RenderBackendKind = "webgpu" | "canvas2d";

export type FireContractSource = "fire-wasm" | "ts-contract-mirror";

export interface SpatialLightNode {
  id: string;
  x: number;
  y: number;
  radius: number;
  intensity: number;
  r: number;
  g: number;
  b: number;
  phase: number;
}

export interface CameraTargetState {
  x: number;
  y: number;
  zoom: number;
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
  contractSource: FireContractSource;
  fps: number;
  drawCalls: number;
  instanceCount: number;
  dpr: number;
}

export interface DualRendererOptions {
  container: HTMLElement;
  forceBackend?: RenderBackendKind;
  reducedMotion?: boolean;
  isDarkTheme?: boolean;
  maxInstances?: number;
  maxDpr?: number;
  onMetrics?: (metrics: RendererMetrics) => void;
  onBackendChange?: (backend: RenderBackendKind, reason: string) => void;
}
