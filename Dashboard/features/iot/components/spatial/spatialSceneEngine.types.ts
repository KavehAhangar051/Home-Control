/**
 * @file spatialSceneEngine.types.ts
 * @description Types and interfaces for SpatialSceneEngine.
 */
import type {
  SpatialCameraPreset,
  SpatialCameraState,
  SpatialNavMode,
  SpatialNodeTransform,
} from "./spatialTypes";

export interface WebGLCapabilityCheck {
  supported: boolean;
  isSoftwareGl: boolean;
}

export interface SpatialSceneEngineCallbacks {
  onCameraCommit: (camera: SpatialCameraState) => void;
  onSelectNode: (nodeId: string | null) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

export interface SpatialSceneEngineOptions {
  canvasMountEl: HTMLDivElement;
  interactionEl: HTMLElement;
  css3dViewportEl: HTMLDivElement;
  css3dCameraEl: HTMLDivElement;
  initialCamera: SpatialCameraState;
  isDark: boolean;
  animationsEnabled: boolean;
  lowDataMode: boolean;
  navMode: SpatialNavMode;
  callbacks: SpatialSceneEngineCallbacks;
}
