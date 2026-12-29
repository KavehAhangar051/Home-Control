/**
 * @file features/iot/components/spatial/spatialNodeMeshBuilder.ts
 * @description Builds realistic, tactile, rounded-bevel volumetric 3D tabletop modules
 * lying flat on the horizontal ground plane (Z = 0, facing the sky):
 *   1. Soft rounded-rectangle ambient occlusion contact shadow on the floor
 *   2. Inset matte rubberized base undercut resting flush on Z = 0
 *   3. Chamfered anodized aluminum/ceramic rounded body (`ExtrudeGeometry` + `MeshPhysicalMaterial`)
 *   4. Recessed perimeter LED status groove signaling active/selected/hover/drag states
 *   5. Precision brushed metallic top bezel framing the sky-facing React UI surface
 *   6. Top-deck `frontFaceAnchor` rotated `-PI/2` around X for pixel-exact CSS3D alignment
 */

import * as THREE from "three";
import { generateSpatialTexturesInWorker } from "../../workers/iotWorkerClient";
import { SPATIAL_CORNER_RADIUS, SPATIAL_FOOT_HEIGHT } from "./spatialGeometry";
import type { SpatialThemePalette } from "./spatialTheme";
import type { SpatialNodeTransform } from "./spatialTypes";

export interface SpatialNodeVisualFlags {
  isActive: boolean;
  isSelected: boolean;
  isDragging: boolean;
  isHovered: boolean;
}

interface PooledNodeTierGeometries {
  key: string;
  footGeom: THREE.BufferGeometry;
  bodyGeom: THREE.BufferGeometry;
  ringGeom: THREE.BufferGeometry;
  bezelGeom: THREE.BufferGeometry;
  footH: number;
  bodyH: number;
  grooveH: number;
  bezelH: number;
  refCount: number;
}

export interface SpatialNodeMeshEntry {
  nodeId: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  frontFaceAnchor: THREE.Object3D;
  contactShadow: THREE.Mesh;
  rubberFoot: THREE.Mesh;
  body: THREE.Mesh;
  statusRing: THREE.Mesh;
  topBezel: THREE.Mesh;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  bezelMaterial: THREE.MeshPhysicalMaterial;
  statusRingMaterial: THREE.MeshStandardMaterial;
  lastGeomKey: string;
  lastQuantizedW: number;
  lastQuantizedH: number;
  lastQuantizedD: number;
  lastVisualMask: number;
  lastPaletteRef: SpatialThemePalette | null;
  poolRef: SpatialNodeResourcePool;
  baseBodyY: number;
  baseRingY: number;
  baseBezelY: number;
  baseFaceY: number;
  pressOffsetY: number;
  dispose: () => void;
}

export interface SpatialNodeResourcePool {
  unitPlane: THREE.PlaneGeometry;
  contactShadowTexture: THREE.Texture | null;
  microRoughnessTexture: THREE.Texture | null;
  anodizedBumpTexture: THREE.Texture | null;
  footMaterial: THREE.MeshStandardMaterial;
  contactShadowMaterial: THREE.MeshBasicMaterial;
  acquireTierGeometries: (
    width: number,
    length: number,
    totalHeight: number,
    geomKey: string,
  ) => PooledNodeTierGeometries;
  releaseTierGeometries: (geomKey: string) => void;
  applyTheme: (palette: SpatialThemePalette) => void;
  dispose: () => void;
}

const GROOVE_HEIGHT = 0.022;
const BEZEL_HEIGHT = 0.026;
const TOP_FACE_Y_OFFSET = 0.004;

function quantizeDim(value: number): number {
  return Math.round(value * 100);
}

function formatQuantizedGeomKey(qW: number, qH: number, qD: number): string {
  return `${qW}:${qH}:${qD}`;
}

/**
 * Draws a centered rounded rectangle path in 2D shape space `[-w/2..w/2, -l/2..l/2]`.
 */
function createRoundedRectPath(width: number, length: number, radius: number) {
  const w = Math.max(0.2, width);
  const l = Math.max(0.2, length);
  const r = Math.max(0.02, Math.min(radius, w * 0.44, l * 0.44));
  const hw = w * 0.5;
  const hl = l * 0.5;
  const halfPi = Math.PI * 0.5;

  const footprintPath = new THREE.Shape();
  footprintPath.moveTo(-hw + r, -hl);
  footprintPath.lineTo(hw - r, -hl);
  footprintPath.absarc(hw - r, -hl + r, r, -halfPi, 0, false);
  footprintPath.lineTo(hw, hl - r);
  footprintPath.absarc(hw - r, hl - r, r, 0, halfPi, false);
  footprintPath.lineTo(-hw + r, hl);
  footprintPath.absarc(-hw + r, hl - r, r, halfPi, Math.PI, false);
  footprintPath.lineTo(-hw, -hl + r);
  footprintPath.absarc(-hw + r, -hl + r, r, Math.PI, Math.PI * 1.5, false);

  return footprintPath;
}

/**
 * Builds a rounded-corner extruded slab lying flat in Three.js XZ, vertically normalized so
 * its bottom rests at exact `y = 0` and its top reaches `exactHeight`.
 */
function buildRoundedSlabGeometry(
  width: number,
  length: number,
  exactHeight: number,
  cornerRadius: number,
  bevelThickness: number,
  bevelSize: number,
  bevelSegments: number,
): THREE.BufferGeometry {
  const safeH = Math.max(0.012, exactHeight);
  const safeBevelT = Math.min(bevelThickness, safeH * 0.32);
  const safeBevelS = Math.min(bevelSize, width * 0.08, length * 0.08);
  const coreDepth = Math.max(0.004, safeH - safeBevelT * 2);

  // Shrink 2D shape by bevelSize so final outer silhouette matches requested width/length exactly
  const innerW = Math.max(0.16, width - safeBevelS * 2);
  const innerL = Math.max(0.16, length - safeBevelS * 2);
  const innerR = Math.max(0.02, cornerRadius - safeBevelS);

  const footprintPath = createRoundedRectPath(innerW, innerL, innerR);

  const geom = new THREE.ExtrudeGeometry(footprintPath, {
    depth: coreDepth,
    steps: 1,
    curveSegments: 8,
    bevelEnabled: safeBevelT > 0.001 && safeBevelS > 0.001,
    bevelThickness: safeBevelT,
    bevelSize: safeBevelS,
    bevelOffset: 0,
    bevelSegments,
  });

  // Rotate extrusion (+Z) upward to Three.js +Y so the rounded footprint lies flat on XZ
  geom.rotateX(-Math.PI / 2);
  geom.computeBoundingBox();

  if (geom.boundingBox) {
    const minY = geom.boundingBox.min.y;
    const actualH = geom.boundingBox.max.y - minY;
    geom.translate(0, -minY, 0);

    if (actualH > 1e-4 && Math.abs(actualH - safeH) > 1e-4) {
      geom.scale(1, safeH / actualH, 1);
      geom.computeVertexNormals();
    }
  }

  return geom;
}

function createPlaceholderTexture(
  fillRgba: string | null,
  repeat: boolean,
): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | null {
  const browserDocument = globalThis.document;

  if (!browserDocument) return null;

  const canvas = browserDocument.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const ctx = canvas.getContext("2d");

  if (!ctx) return null;

  if (fillRgba) {
    ctx.fillStyle = fillRgba;
    ctx.fillRect(0, 0, 2, 2);
  } else {
    ctx.clearRect(0, 0, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);

  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2.5, 2.5);
  }

  texture.needsUpdate = true;

  return { canvas, texture };
}

function writeRgbaPixelsToCanvasTexture(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  size: number,
  rgba: Uint8ClampedArray,
): void {
  const ctx = canvas.getContext("2d");

  if (!ctx || globalThis.ImageData === undefined) return;

  if (canvas.width !== size) canvas.width = size;

  if (canvas.height !== size) canvas.height = size;

  const copy = new Uint8ClampedArray(rgba);
  ctx.putImageData(new ImageData(copy, size, size), 0, 0);
  texture.needsUpdate = true;
}

function buildNodeTierGeometries(
  width: number,
  length: number,
  totalHeight: number,
  key: string,
): PooledNodeTierGeometries {
  const radius = Math.min(SPATIAL_CORNER_RADIUS, width * 0.28, length * 0.28);
  const footH = Math.min(SPATIAL_FOOT_HEIGHT, totalHeight * 0.2);
  const bezelH = Math.min(BEZEL_HEIGHT, totalHeight * 0.22);
  const grooveH = Math.min(GROOVE_HEIGHT, totalHeight * 0.18);
  const bodyH = Math.max(0.04, totalHeight - footH - bezelH - grooveH);

  const footGeom = buildRoundedSlabGeometry(
    Math.max(0.3, width - 0.1),
    Math.max(0.3, length - 0.1),
    footH,
    Math.max(0.04, radius - 0.03),
    0.005,
    0.005,
    2,
  );

  const bodyGeom = buildRoundedSlabGeometry(
    width + 0.03,
    length + 0.03,
    bodyH,
    radius + 0.015,
    Math.min(0.018, bodyH * 0.28),
    0.014,
    3,
  );

  const ringGeom = buildRoundedSlabGeometry(
    width + 0.008,
    length + 0.008,
    grooveH,
    radius + 0.004,
    0.004,
    0.004,
    2,
  );

  const bezelGeom = buildRoundedSlabGeometry(
    width + 0.036,
    length + 0.036,
    bezelH,
    radius + 0.018,
    Math.min(0.011, bezelH * 0.35),
    0.011,
    3,
  );

  return {
    key,
    footGeom,
    bodyGeom,
    ringGeom,
    bezelGeom,
    footH,
    bodyH,
    grooveH,
    bezelH,
    refCount: 0,
  };
}

function disposeTierEntry(tier: PooledNodeTierGeometries): void {
  tier.footGeom.dispose();
  tier.bodyGeom.dispose();
  tier.ringGeom.dispose();
  tier.bezelGeom.dispose();
}

export function createSpatialNodeResourcePool(
  palette: SpatialThemePalette,
  onTexturesReady?: () => void,
): SpatialNodeResourcePool {
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  unitPlane.rotateX(-Math.PI / 2);

  const shadowSlot = createPlaceholderTexture(null, false);
  const roughnessSlot = createPlaceholderTexture("rgb(196, 196, 196)", true);
  const bumpSlot = createPlaceholderTexture("rgb(128, 128, 128)", true);

  const contactShadowTexture = shadowSlot?.texture ?? null;
  const microRoughnessTexture = roughnessSlot?.texture ?? null;
  const anodizedBumpTexture = bumpSlot?.texture ?? null;
  const ownedBitmaps: ImageBitmap[] = [];
  let isDisposed = false;

  if (shadowSlot && roughnessSlot && bumpSlot) {
    void generateSpatialTexturesInWorker().then((generated) => {
      if (isDisposed) {
        if (generated.kind === "bitmaps") {
          generated.contactShadow.close();
          generated.microRoughness.close();
          generated.anodizedBump.close();
        }

        return;
      }

      if (generated.kind === "bitmaps") {
        ownedBitmaps.push(
          generated.contactShadow,
          generated.microRoughness,
          generated.anodizedBump,
        );
        // SAFETY: THREE.Texture.image accepts transferable ImageBitmap textures in Three.js WebGL2.
        (shadowSlot.texture as THREE.Texture).image = generated.contactShadow;
        shadowSlot.texture.needsUpdate = true;
        // SAFETY: THREE.Texture.image accepts transferable ImageBitmap textures in Three.js WebGL2.
        (roughnessSlot.texture as THREE.Texture).image = generated.microRoughness;
        roughnessSlot.texture.needsUpdate = true;
        // SAFETY: THREE.Texture.image accepts transferable ImageBitmap textures in Three.js WebGL2.
        (bumpSlot.texture as THREE.Texture).image = generated.anodizedBump;
        bumpSlot.texture.needsUpdate = true;
      } else {
        writeRgbaPixelsToCanvasTexture(
          shadowSlot.canvas,
          shadowSlot.texture,
          generated.shadowSize,
          generated.shadowRgba,
        );
        writeRgbaPixelsToCanvasTexture(
          roughnessSlot.canvas,
          roughnessSlot.texture,
          generated.grainSize,
          generated.roughnessRgba,
        );
        writeRgbaPixelsToCanvasTexture(
          bumpSlot.canvas,
          bumpSlot.texture,
          generated.grainSize,
          generated.bumpRgba,
        );
      }

      onTexturesReady?.();
    });
  }

  const tierCache = new Map<string, PooledNodeTierGeometries>();

  const footMaterial = new THREE.MeshStandardMaterial({
    color: palette.chassisFoot.clone(),
    roughness: 0.92,
    metalness: 0.04,
  });

  const contactShadowParams: THREE.MeshBasicMaterialParameters = {
    transparent: true,
    opacity: palette.isDark ? 0.72 : 0.34,
    depthWrite: false,
  };

  if (contactShadowTexture) {
    contactShadowParams.map = contactShadowTexture;
  }

  const contactShadowMaterial = new THREE.MeshBasicMaterial(contactShadowParams);

  const acquireTierGeometries = (
    width: number,
    length: number,
    totalHeight: number,
    geomKey: string,
  ): PooledNodeTierGeometries => {
    let cached = tierCache.get(geomKey);

    if (!cached) {
      cached = buildNodeTierGeometries(width, length, totalHeight, geomKey);
      tierCache.set(geomKey, cached);
    }

    cached.refCount += 1;

    return cached;
  };

  const releaseTierGeometries = (geomKey: string) => {
    const cached = tierCache.get(geomKey);

    if (!cached) return;

    cached.refCount -= 1;

    if (cached.refCount <= 0) {
      disposeTierEntry(cached);
      tierCache.delete(geomKey);
    }
  };

  const applyTheme = (nextPalette: SpatialThemePalette) => {
    footMaterial.color.copy(nextPalette.chassisFoot);
    contactShadowMaterial.opacity = nextPalette.isDark ? 0.72 : 0.34;
  };

  const dispose = () => {
    isDisposed = true;
    unitPlane.dispose();
    contactShadowTexture?.dispose();
    microRoughnessTexture?.dispose();
    anodizedBumpTexture?.dispose();

    for (let i = 0; i < ownedBitmaps.length; i += 1) {
      ownedBitmaps[i]!.close();
    }

    ownedBitmaps.length = 0;
    footMaterial.dispose();
    contactShadowMaterial.dispose();

    for (const tier of tierCache.values()) {
      disposeTierEntry(tier);
    }

    tierCache.clear();
  };

  return {
    unitPlane,
    contactShadowTexture,
    microRoughnessTexture,
    anodizedBumpTexture,
    footMaterial,
    contactShadowMaterial,
    acquireTierGeometries,
    releaseTierGeometries,
    applyTheme,
    dispose,
  };
}

/**
 * Constructs a sculpted, rounded-corner tabletop 3D node lying flat on Z = 0
 * with its interactive UI surface facing straight up toward the sky.
 * Reuses pooled chamfered slab geometries across cards sharing the same dimensions.
 */
export function createSpatialNodeMesh(
  nodeId: string,
  transform: SpatialNodeTransform,
  pool: SpatialNodeResourcePool,
  palette: SpatialThemePalette,
  enableShadows: boolean,
): SpatialNodeMeshEntry {
  const group = new THREE.Group();
  group.name = `spatial-node:${nodeId}`;
  group.userData["spatialNodeId"] = nodeId;

  const bodyMatParams: THREE.MeshPhysicalMaterialParameters = {
    color: palette.chassisBody.clone(),
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
    bumpScale: 0.0035,
    envMapIntensity: 1.15,
  };

  if (pool.microRoughnessTexture) {
    bodyMatParams.roughnessMap = pool.microRoughnessTexture;
  }

  if (pool.anodizedBumpTexture) {
    bodyMatParams.bumpMap = pool.anodizedBumpTexture;
  }

  const bodyMaterial = new THREE.MeshPhysicalMaterial(bodyMatParams);

  const bezelMatParams: THREE.MeshPhysicalMaterialParameters = {
    color: palette.chassisBezel.clone(),
    roughness: 0.24,
    metalness: 0.54,
    clearcoat: 0.52,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
  };

  if (pool.microRoughnessTexture) {
    bezelMatParams.roughnessMap = pool.microRoughnessTexture;
  }

  const bezelMaterial = new THREE.MeshPhysicalMaterial(bezelMatParams);

  const statusRingMaterial = new THREE.MeshStandardMaterial({
    color: palette.chassisGrooveIdle.clone(),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.28,
  });

  const qW = quantizeDim(transform.width);
  const qH = quantizeDim(transform.height);
  const qD = quantizeDim(transform.depth);
  const geomKey = formatQuantizedGeomKey(qW, qH, qD);

  const tiers = pool.acquireTierGeometries(
    transform.width,
    transform.height,
    transform.depth,
    geomKey,
  );

  // 1. Soft rounded-rectangle ambient occlusion contact shadow
  const contactShadow = new THREE.Mesh(pool.unitPlane, pool.contactShadowMaterial);
  contactShadow.position.y = 0.002;
  contactShadow.renderOrder = 3;
  group.add(contactShadow);

  // 2. Inset rubberized base pad resting flush on Z = 0
  const rubberFoot = new THREE.Mesh(tiers.footGeom, pool.footMaterial);
  rubberFoot.castShadow = enableShadows;
  rubberFoot.receiveShadow = enableShadows;
  rubberFoot.userData["spatialNodeId"] = nodeId;
  group.add(rubberFoot);

  // 3. Sculpted chamfered anodized rounded body
  const body = new THREE.Mesh(tiers.bodyGeom, bodyMaterial);
  body.castShadow = enableShadows;
  body.receiveShadow = enableShadows;
  body.userData["spatialNodeId"] = nodeId;
  group.add(body);

  // 4. Recessed perimeter LED status groove
  const statusRing = new THREE.Mesh(tiers.ringGeom, statusRingMaterial);
  statusRing.userData["spatialNodeId"] = nodeId;
  group.add(statusRing);

  // 5. Precision metallic chamfered top bezel collar
  const topBezel = new THREE.Mesh(tiers.bezelGeom, bezelMaterial);
  topBezel.castShadow = enableShadows;
  topBezel.receiveShadow = enableShadows;
  topBezel.userData["spatialNodeId"] = nodeId;
  group.add(topBezel);

  // 6. Top-deck UI anchor rotated -90 deg around X so the live React card lies flat facing the sky (+Y)
  const frontFaceAnchor = new THREE.Object3D();
  frontFaceAnchor.name = `spatial-face:${nodeId}`;
  frontFaceAnchor.rotation.set(-Math.PI / 2, 0, 0);
  group.add(frontFaceAnchor);

  const entry: SpatialNodeMeshEntry = {
    nodeId,
    group,
    hitMesh: body,
    frontFaceAnchor,
    contactShadow,
    rubberFoot,
    body,
    statusRing,
    topBezel,
    bodyMaterial,
    bezelMaterial,
    statusRingMaterial,
    lastGeomKey: geomKey,
    lastQuantizedW: qW,
    lastQuantizedH: qH,
    lastQuantizedD: qD,
    lastVisualMask: -1,
    lastPaletteRef: null,
    poolRef: pool,
    baseBodyY: tiers.footH,
    baseRingY: tiers.footH + tiers.bodyH,
    baseBezelY: tiers.footH + tiers.bodyH + tiers.grooveH,
    baseFaceY: tiers.footH + tiers.bodyH + tiers.grooveH + tiers.bezelH + TOP_FACE_Y_OFFSET,
    pressOffsetY: 0,
    dispose: () => {
      pool.releaseTierGeometries(entry.lastGeomKey);
      bodyMaterial.dispose();
      bezelMaterial.dispose();
      statusRingMaterial.dispose();
    },
  };

  positionNodeTiers(entry, transform, tiers.footH, tiers.bodyH, tiers.grooveH, tiers.bezelH);

  return entry;
}

function positionNodeTiers(
  entry: SpatialNodeMeshEntry,
  transform: SpatialNodeTransform,
  footH: number,
  bodyH: number,
  grooveH: number,
  bezelH: number,
): void {
  // Ground plane z = 0 maps directly to Three.js (x, 0, y) with zero object allocations
  entry.group.position.set(transform.x, 0, transform.y);

  // Contact shadow gently softens outward as 3D elevation increases
  const shadowMargin = 0.24 + Math.min(0.42, transform.depth * 0.22);
  entry.contactShadow.scale.set(transform.width + shadowMargin, 1, transform.height + shadowMargin);

  entry.baseBodyY = footH;
  entry.baseRingY = footH + bodyH;
  entry.baseBezelY = footH + bodyH + grooveH;
  entry.baseFaceY = footH + bodyH + grooveH + bezelH + TOP_FACE_Y_OFFSET;

  entry.rubberFoot.position.set(0, 0, 0);
  applySpatialNodePressOffset(entry, entry.pressOffsetY);
}

/**
 * Applies a tactile vertical press-and-rebound animation to the 3D block and its top UI surface:
 * - Negative `offsetY` (press down) softly compresses the block into its rubber cushion above `y = 0`
 *   with zero floor penetration.
 * - Positive `offsetY` (rebound lift) gently floats the block upward above its floor contact shadow
 *   before settling smoothly back to rest.
 */
export function applySpatialNodePressOffset(entry: SpatialNodeMeshEntry, offsetY: number): void {
  entry.pressOffsetY = offsetY;

  if (Math.abs(offsetY) < 1e-4) {
    entry.rubberFoot.position.set(0, 0, 0);
    entry.body.scale.set(1, 1, 1);
    entry.body.position.set(0, entry.baseBodyY, 0);
    entry.statusRing.position.set(0, entry.baseRingY, 0);
    entry.topBezel.position.set(0, entry.baseBezelY, 0);
    entry.frontFaceAnchor.position.set(0, entry.baseFaceY, 0);

    return;
  }

  if (offsetY < 0) {
    const bodySpan = Math.max(0.06, entry.baseRingY - entry.baseBodyY);
    const maxDrop = Math.min(0.11, bodySpan * 0.42 + entry.baseBodyY * 0.65);
    const desiredDrop = Math.min(maxDrop, -offsetY);
    const footDrop = Math.min(entry.baseBodyY * 0.65, desiredDrop * 0.35);
    const bodyDrop = Math.max(0, desiredDrop - footDrop);
    const bodyScaleY = Math.max(0.58, 1 - bodyDrop / bodySpan);
    const actualBodyH = bodySpan * bodyScaleY;
    const bodyY = entry.baseBodyY - footDrop;
    const ringDelta = entry.baseBezelY - entry.baseRingY;
    const faceDelta = entry.baseFaceY - entry.baseBezelY;

    entry.rubberFoot.position.set(0, 0, 0);
    entry.body.scale.set(1, bodyScaleY, 1);
    entry.body.position.set(0, bodyY, 0);
    entry.statusRing.position.set(0, bodyY + actualBodyH, 0);
    entry.topBezel.position.set(0, bodyY + actualBodyH + ringDelta, 0);
    entry.frontFaceAnchor.position.set(0, bodyY + actualBodyH + ringDelta + faceDelta, 0);

    return;
  }

  entry.rubberFoot.position.set(0, offsetY, 0);
  entry.body.scale.set(1, 1, 1);
  entry.body.position.set(0, entry.baseBodyY + offsetY, 0);
  entry.statusRing.position.set(0, entry.baseRingY + offsetY, 0);
  entry.topBezel.position.set(0, entry.baseBezelY + offsetY, 0);
  entry.frontFaceAnchor.position.set(0, entry.baseFaceY + offsetY, 0);
}

/**
 * Updates position (fast-path with zero allocation) and swaps pooled rounded bevel geometry
 * only when width, length, or vertical 3D elevation changes.
 */
export function syncSpatialNodeMeshTransform(
  entry: SpatialNodeMeshEntry,
  transform: SpatialNodeTransform,
): void {
  const qW = quantizeDim(transform.width);
  const qH = quantizeDim(transform.height);
  const qD = quantizeDim(transform.depth);

  if (qW !== entry.lastQuantizedW || qH !== entry.lastQuantizedH || qD !== entry.lastQuantizedD) {
    const prevKey = entry.lastGeomKey;
    const nextGeomKey = formatQuantizedGeomKey(qW, qH, qD);

    const tiers = entry.poolRef.acquireTierGeometries(
      transform.width,
      transform.height,
      transform.depth,
      nextGeomKey,
    );

    entry.rubberFoot.geometry = tiers.footGeom;
    entry.body.geometry = tiers.bodyGeom;
    entry.statusRing.geometry = tiers.ringGeom;
    entry.topBezel.geometry = tiers.bezelGeom;
    entry.lastGeomKey = nextGeomKey;
    entry.lastQuantizedW = qW;
    entry.lastQuantizedH = qH;
    entry.lastQuantizedD = qD;

    entry.poolRef.releaseTierGeometries(prevKey);

    positionNodeTiers(entry, transform, tiers.footH, tiers.bodyH, tiers.grooveH, tiers.bezelH);

    return;
  }

  entry.group.position.set(transform.x, 0, transform.y);
}

/**
 * Syncs chassis PBR materials & recessed perimeter LED groove with live device active state,
 * selection, hover, and drag feedback. Short-circuits in O(1) when visual flags & palette match.
 */
export function syncSpatialNodeMeshVisualState(
  entry: SpatialNodeMeshEntry,
  flags: SpatialNodeVisualFlags,
  palette: SpatialThemePalette,
): void {
  const visualMask =
    (flags.isDragging ? 8 : 0) |
    (flags.isSelected ? 4 : 0) |
    (flags.isActive ? 2 : 0) |
    (flags.isHovered ? 1 : 0);

  if (visualMask === entry.lastVisualMask && palette === entry.lastPaletteRef) {
    return;
  }

  entry.lastVisualMask = visualMask;
  entry.lastPaletteRef = palette;
  entry.bodyMaterial.color.copy(palette.chassisBody);

  if (flags.isDragging) {
    entry.statusRingMaterial.color.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissive.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissiveIntensity = palette.isDark ? 0.72 : 0.34;
    entry.bezelMaterial.color.copy(palette.chassisBezel).lerp(palette.accentPrimary, 0.45);

    return;
  }

  if (flags.isSelected) {
    entry.statusRingMaterial.color.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissive.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissiveIntensity = palette.isDark ? 0.48 : 0.22;
    entry.bezelMaterial.color.copy(palette.chassisBezel).lerp(palette.accentPrimary, 0.32);

    return;
  }

  if (flags.isActive) {
    entry.statusRingMaterial.color.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissive.copy(palette.accentPrimary);
    entry.statusRingMaterial.emissiveIntensity = palette.isDark ? 0.34 : 0.14;
    entry.bezelMaterial.color.copy(palette.chassisBezel).lerp(palette.accentPrimary, 0.18);

    return;
  }

  if (flags.isHovered) {
    entry.statusRingMaterial.color.copy(palette.accentSecondary);
    entry.statusRingMaterial.emissive.copy(palette.accentSecondary);
    entry.statusRingMaterial.emissiveIntensity = palette.isDark ? 0.24 : 0.1;
    entry.bezelMaterial.color.copy(palette.chassisBezel).lerp(palette.accentSecondary, 0.22);

    return;
  }

  entry.statusRingMaterial.color.copy(palette.chassisGrooveIdle);
  entry.statusRingMaterial.emissive.setHex(0x000000);
  entry.statusRingMaterial.emissiveIntensity = 0;
  entry.bezelMaterial.color.copy(palette.chassisBezel);
}
