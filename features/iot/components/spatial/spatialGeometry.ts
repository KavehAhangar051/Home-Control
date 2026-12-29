/**
 * @file features/iot/components/spatial/spatialGeometry.ts
 * @description Public entry point for the spatial geometry modules. Re-exports
 * coordinates and snapping, tabletop layouts, camera framing and floor collisions
 * so existing imports keep a single stable path.
 */

export * from "./geometry/spatialCamera";
export * from "./geometry/spatialCoordinates";
export * from "./geometry/spatialFloorCollisions";
export * from "./geometry/spatialLayouts";
