/**
 * @file features/iot/components/spatial/spatialSceneEngine.ts
 * @description SpatialSceneEngine barrel — preserves original public API.
 * Implementation split into focused sibling modules (types, constants, helpers, engine).
 */

export { SpatialSceneEngine } from "./spatialSceneEngine.engine";

export { detectWebGLSupport } from "./spatialSceneEngine.helpers";

export type {
  SpatialSceneEngineCallbacks,
  SpatialSceneEngineOptions,
  WebGLCapabilityCheck,
} from "./spatialSceneEngine.types";
