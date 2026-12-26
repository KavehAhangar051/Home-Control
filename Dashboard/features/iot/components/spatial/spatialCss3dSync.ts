/**
 * @file features/iot/components/spatial/spatialCss3dSync.ts
 * @description Pixel-exact Three.js CSS3D projection matrix synchronization.
 * Aligns live React DOM card surfaces onto the front face of each Three.js volumetric node
 * directly via DOM refs inside the WebGL render callback (zero React setState per frame).
 */

import * as THREE from "three";
import { SPATIAL_PX_PER_UNIT } from "./spatialGeometry";
import type { SpatialNodeMeshEntry } from "./spatialNodeMeshBuilder";

const _nodeWorldPos = new THREE.Vector3();
const _cameraDir = new THREE.Vector3();
const _toNode = new THREE.Vector3();
const _faceNormal = new THREE.Vector3();

function ep(value: number): number {
  return Math.abs(value) < 1e-10 ? 0 : value;
}

/**
 * Formats Three.js `camera.matrixWorldInverse` into a CSS `matrix3d(...)` scaled to CSS pixels.
 */
function buildCameraCssMatrix(matrix: THREE.Matrix4, scale: number): string {
  const e = matrix.elements;

  return `matrix3d(${ep(e[0])},${ep(-e[1])},${ep(e[2])},${ep(e[3])},${ep(e[4])},${ep(-e[5])},${ep(e[6])},${ep(e[7])},${ep(e[8])},${ep(-e[9])},${ep(e[10])},${ep(e[11])},${ep(e[12] * scale)},${ep(-e[13] * scale)},${ep(e[14] * scale)},${ep(e[15])})`;
}

/**
 * Formats a node Front Face Anchor's `matrixWorld` into a CSS `matrix3d(...)` scaled to CSS pixels.
 */
function buildObjectCssMatrix(matrix: THREE.Matrix4, scale: number): string {
  const e = matrix.elements;

  return `matrix3d(${ep(e[0])},${ep(e[1])},${ep(e[2])},${ep(e[3])},${ep(-e[4])},${ep(-e[5])},${ep(-e[6])},${ep(-e[7])},${ep(e[8])},${ep(e[9])},${ep(e[10])},${ep(e[11])},${ep(e[12] * scale)},${ep(e[13] * scale)},${ep(e[14] * scale)},${ep(e[15])})`;
}

export interface SpatialCss3dSyncParams {
  viewportEl: HTMLDivElement | null;
  cameraEl: HTMLDivElement | null;
  camera: THREE.PerspectiveCamera;
  viewportWidth: number;
  viewportHeight: number;
  nodeMeshes: Map<string, SpatialNodeMeshEntry>;
  nodeElements: Map<string, HTMLDivElement>;
  nodeOrders: Map<string, number>;
  selectedNodeId: string | null;
  draggingNodeId: string | null;
}

/**
 * Synchronizes the CSS3D perspective wrapper and every mounted node HTML card with the active
 * Three.js PerspectiveCamera and node Front Face Anchors in a single imperative pass.
 */
export function syncSpatialCss3dLayer({
  viewportEl,
  cameraEl,
  camera,
  viewportWidth,
  viewportHeight,
  nodeMeshes,
  nodeElements,
  nodeOrders,
  selectedNodeId,
  draggingNodeId,
}: SpatialCss3dSyncParams): void {
  if (!viewportEl || !cameraEl || viewportWidth <= 0 || viewportHeight <= 0) return;

  const widthHalf = viewportWidth / 2;
  const heightHalf = viewportHeight / 2;
  const fovPx = camera.projectionMatrix.elements[5] * heightHalf;

  if (!Number.isFinite(fovPx) || fovPx <= 0) return;

  viewportEl.style.perspective = `${fovPx}px`;
  cameraEl.style.transform = `translateZ(${fovPx}px) ${buildCameraCssMatrix(
    camera.matrixWorldInverse,
    SPATIAL_PX_PER_UNIT,
  )} translate(${widthHalf}px, ${heightHalf}px)`;

  camera.getWorldDirection(_cameraDir);

  nodeElements.forEach((el, nodeId) => {
    const meshEntry = nodeMeshes.get(nodeId);

    if (!meshEntry) {
      el.style.visibility = "hidden";

      return;
    }

    // WebGLRenderer.render() has already updated the scene graph for this frame.
    // Reuse the world matrix instead of recalculating the full ancestor chain per card.
    const mw = meshEntry.frontFaceAnchor.matrixWorld;

    // Extract face world position and front normal (+Z in local anchor space)
    _nodeWorldPos.setFromMatrixPosition(mw);
    _toNode.subVectors(_nodeWorldPos, camera.position);
    const forwardDist = _toNode.dot(_cameraDir);

    // Hide card face when behind the camera or viewed from behind the chassis backplate
    _faceNormal.set(mw.elements[8], mw.elements[9], mw.elements[10]).normalize();
    const facingDot = _faceNormal.dot(_toNode);

    if (forwardDist <= 0.15 || facingDot >= 0.04) {
      el.style.visibility = "hidden";
      el.style.pointerEvents = "none";

      return;
    }

    el.style.visibility = "visible";
    el.style.pointerEvents = "auto";
    el.style.transform = `translate(-50%, -50%) ${buildObjectCssMatrix(mw, SPATIAL_PX_PER_UNIT)}`;

    // Depth-sort HTML planes matching true 3D camera distance so closer cards always win clicks,
    // with small deterministic tie-breakers for selected/dragging focus.
    const distScore = Math.max(1, Math.min(8000, Math.round(8000 - forwardDist * 140)));
    const orderBoost = Math.min(40, nodeOrders.get(nodeId) ?? 0);
    const focusBoost = nodeId === draggingNodeId ? 450 : nodeId === selectedNodeId ? 220 : 0;
    el.style.zIndex = String(distScore + orderBoost + focusBoost);
  });
}
