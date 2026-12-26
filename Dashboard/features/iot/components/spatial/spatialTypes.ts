/**
 * @file features/iot/components/spatial/spatialTypes.ts
 * @description Domain data contracts for the 3D Spatial View workspace.
 * Domain coordinates always use Z-up: X and Y span the horizontal floor plane,
 * Z = 0 is the fixed ground surface where every node backplate rests flat,
 * and `depth` is the 3D vertical thickness/elevation rising upward toward the sky (+Z).
 */

export type SpatialSubMode = "segments" | "groups";

export type SpatialNodeKind = "segment" | "group";

export type SpatialCameraPreset = "oblique" | "top" | "custom";

export type SpatialNavMode = "orbit" | "pan";

/**
 * Supported 3-axis resize handles on a lying-flat 3D node:
 * - Horizontal floor width (X): `e`, `w`
 * - Horizontal floor length (Y): `n`, `s`
 * - Horizontal floor corners (X + Y): `ne`, `nw`, `se`, `sw`
 * - Vertical 3D height / elevation rising off the floor (+Z): `z`
 */
export type SpatialResizeDirection = "e" | "w" | "n" | "s" | "ne" | "nw" | "se" | "sw" | "z";

export interface SpatialVec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Domain transform of a volumetric 3D tabletop node resting flat on Z = 0.
 * - `(x, y)` is the center of the node footprint on the horizontal ground plane.
 * - `z` is fixed to `0` (back base rests flush on the ground plane).
 * - `width` (X) and `height` (Y) are the horizontal tabletop footprint & UI face dimensions (1 unit = 100 CSS px).
 * - `depth` (+Z) is the 3D vertical thickness / elevation rising upward toward the sky.
 * - `order` tracks selection/focus priority.
 */
export interface SpatialNodeTransform {
  x: number;
  y: number;
  z: 0;
  width: number;
  height: number;
  depth: number;
  order: number;
}

/**
 * Persisted 3D camera state in domain coordinates (Z-up).
 */
export interface SpatialCameraState {
  position: SpatialVec3;
  target: SpatialVec3;
  fov: number;
  preset: SpatialCameraPreset;
}

/**
 * User preferences scoped exclusively to the 3D Spatial View.
 */
export interface SpatialSettings {
  schemaVersion: number;
  subMode: SpatialSubMode;
  snapToGrid: boolean;
  isLocked: boolean;
  navMode: SpatialNavMode;
}

export interface StoredSpatialLayoutPayload {
  schemaVersion: number;
  nodes: Record<string, SpatialNodeTransform>;
}

export interface StoredSpatialCameraPayload {
  schemaVersion: number;
  camera: SpatialCameraState;
}
