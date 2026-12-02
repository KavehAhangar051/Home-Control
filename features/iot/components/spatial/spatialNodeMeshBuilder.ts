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
import { Shape as ThreeShape } from "three";
import { domainToThreeCoords, SPATIAL_CORNER_RADIUS, SPATIAL_FOOT_HEIGHT } from "./spatialGeometry";
import type { SpatialThemePalette } from "./spatialTheme";
import type { SpatialNodeTransform } from "./spatialTypes";

export interface SpatialNodeVisualFlags {
  isActive: boolean;
  isSelected: boolean;
  isDragging: boolean;
  isHovered: boolean;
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
  baseBodyY: number;
  baseRingY: number;
  baseBezelY: number;
  baseFaceY: number;
  pressOffsetY: number;
  dispose: () => void;
}

export interface SpatialNodeResourcePool {
  unitPlane: THREE.PlaneGeometry;
  contactShadowTexture: THREE.CanvasTexture | null;
  microRoughnessTexture: THREE.CanvasTexture | null;
  anodizedBumpTexture: THREE.CanvasTexture | null;
  footMaterial: THREE.MeshStandardMaterial;
  contactShadowMaterial: THREE.MeshBasicMaterial;
  applyTheme: (palette: SpatialThemePalette) => void;
  dispose: () => void;
}

const GROOVE_HEIGHT = 0.022;
const BEZEL_HEIGHT = 0.026;
const TOP_FACE_Y_OFFSET = 0.004;

/**
 * Draws a centered rounded rectangle path in 2D shape space `[-w/2..w/2, -l/2..l/2]`.
 */
function createRoundedRectPath(width: number, length: number, radius: number): ThreeShape {
  const w = Math.max(0.2, width);
  const l = Math.max(0.2, length);
  const r = Math.max(0.02, Math.min(radius, w * 0.44, l * 0.44));
  const hw = w / 2;
  const hl = l / 2;

  const footprintPath = new ThreeShape();
  footprintPath.moveTo(-hw + r, -hl);
  footprintPath.lineTo(hw - r, -hl);
  footprintPath.absarc(hw - r, -hl + r, r, -Math.PI / 2, 0, false);
  footprintPath.lineTo(hw, hl - r);
  footprintPath.absarc(hw - r, hl - r, r, 0, Math.PI / 2, false);
  footprintPath.lineTo(-hw + r, hl);
  footprintPath.absarc(-hw + r, hl - r, r, Math.PI / 2, Math.PI, false);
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
    curveSegments: 10,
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
    }
  }

  geom.computeVertexNormals();

  return geom;
}

/**
 * Generates a soft layered rounded-rectangle ambient occlusion contact shadow texture
 * so tabletop cards ground naturally without circular shadow artifacts.
 */
function createRoundedContactShadowTexture(): THREE.CanvasTexture | null {
  const browserDocument = globalThis.document;

  if (!browserDocument) return null;

  const size = 256;
  const canvas = browserDocument.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  const drawRounded = (inset: number, radius: number, alpha: number) => {
    const x = inset;
    const y = inset;
    const w = size - inset * 2;
    const h = size - inset * 2;
    const r = Math.min(radius, w * 0.4, h * 0.4);

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(4)})`;
    ctx.fill();
  };

  // Multi-shell Gaussian-like falloff from outer penumbra to tight core occlusion
  const layers = 18;

  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const inset = 6 + t * 34;
    const radius = 38 - t * 14;
    const alpha = 0.018 + t * t * 0.055;
    drawRounded(inset, radius, alpha);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  return texture;
}

/**
 * Procedural fine bead-blasted / anodized aluminum micro-grain texture (used for roughness & bump).
 */
function createMicroGrainTexture(base: number, variance: number): THREE.CanvasTexture | null {
  const browserDocument = globalThis.document;

  if (!browserDocument) return null;

  const size = 128;
  const canvas = browserDocument.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  let seed = base * 997 + 1337;

  for (let y = 0; y < size; y++) {
    // Subtle horizontal brushed-metal streak component mixed with fine bead-blast noise
    seed = (seed * 16807) % 2147483647;
    const rowBias = ((seed % 11) - 5) * 0.6;

    for (let x = 0; x < size; x++) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed % variance) - variance / 2;
      const v = Math.max(0, Math.min(255, Math.round(base + noise + rowBias)));
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.5, 2.5);
  texture.needsUpdate = true;

  return texture;
}

export function createSpatialNodeResourcePool(
  palette: SpatialThemePalette,
): SpatialNodeResourcePool {
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  unitPlane.rotateX(-Math.PI / 2);

  const contactShadowTexture = createRoundedContactShadowTexture();
  const microRoughnessTexture = createMicroGrainTexture(196, 32);
  const anodizedBumpTexture = createMicroGrainTexture(128, 46);

  const footMaterial = new THREE.MeshStandardMaterial({
    color: palette.chassisFoot.clone(),
    roughness: 0.92,
    metalness: 0.04,
  });

  const contactShadowMaterial = new THREE.MeshBasicMaterial({
    map: contactShadowTexture ?? undefined,
    transparent: true,
    opacity: palette.isDark ? 0.72 : 0.34,
    depthWrite: false,
  });

  const applyTheme = (nextPalette: SpatialThemePalette) => {
    footMaterial.color.copy(nextPalette.chassisFoot);
    contactShadowMaterial.opacity = nextPalette.isDark ? 0.72 : 0.34;
  };

  const dispose = () => {
    unitPlane.dispose();
    contactShadowTexture?.dispose();
    microRoughnessTexture?.dispose();
    anodizedBumpTexture?.dispose();
    footMaterial.dispose();
    contactShadowMaterial.dispose();
  };

  return {
    unitPlane,
    contactShadowTexture,
    microRoughnessTexture,
    anodizedBumpTexture,
    footMaterial,
    contactShadowMaterial,
    applyTheme,
    dispose,
  };
}

function buildNodeTierGeometries(width: number, length: number, totalHeight: number) {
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
    4,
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

  return { footGeom, bodyGeom, ringGeom, bezelGeom, footH, bodyH, grooveH, bezelH };
}

/**
 * Constructs a sculpted, rounded-corner tabletop 3D node lying flat on Z = 0
 * with its interactive UI surface facing straight up toward the sky.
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
  group.userData.spatialNodeId = nodeId;

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: palette.chassisBody.clone(),
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
    roughnessMap: pool.microRoughnessTexture ?? undefined,
    bumpMap: pool.anodizedBumpTexture ?? undefined,
    bumpScale: 0.0035,
    envMapIntensity: 1.15,
  });

  const bezelMaterial = new THREE.MeshPhysicalMaterial({
    color: palette.chassisBezel.clone(),
    roughness: 0.24,
    metalness: 0.54,
    clearcoat: 0.52,
    clearcoatRoughness: 0.16,
    roughnessMap: pool.microRoughnessTexture ?? undefined,
    envMapIntensity: 1.35,
  });

  const statusRingMaterial = new THREE.MeshStandardMaterial({
    color: palette.chassisGrooveIdle.clone(),
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.22,
    metalness: 0.28,
  });

  const tiers = buildNodeTierGeometries(transform.width, transform.height, transform.depth);

  // 1. Soft rounded-rectangle ambient occlusion contact shadow
  const contactShadow = new THREE.Mesh(pool.unitPlane, pool.contactShadowMaterial);
  contactShadow.position.y = 0.002;
  contactShadow.renderOrder = 3;
  group.add(contactShadow);

  // 2. Inset rubberized base pad resting flush on Z = 0
  const rubberFoot = new THREE.Mesh(tiers.footGeom, pool.footMaterial);
  rubberFoot.castShadow = enableShadows;
  rubberFoot.receiveShadow = enableShadows;
  rubberFoot.userData.spatialNodeId = nodeId;
  group.add(rubberFoot);

  // 3. Sculpted chamfered anodized rounded body
  const body = new THREE.Mesh(tiers.bodyGeom, bodyMaterial);
  body.castShadow = enableShadows;
  body.receiveShadow = enableShadows;
  body.userData.spatialNodeId = nodeId;
  group.add(body);

  // 4. Recessed perimeter LED status groove
  const statusRing = new THREE.Mesh(tiers.ringGeom, statusRingMaterial);
  statusRing.userData.spatialNodeId = nodeId;
  group.add(statusRing);

  // 5. Precision metallic chamfered top bezel collar
  const topBezel = new THREE.Mesh(tiers.bezelGeom, bezelMaterial);
  topBezel.castShadow = enableShadows;
  topBezel.receiveShadow = enableShadows;
  topBezel.userData.spatialNodeId = nodeId;
  group.add(topBezel);

  // 6. Top-deck UI anchor rotated -90 deg around X so the live React card lies flat facing the sky (+Y)
  const frontFaceAnchor = new THREE.Object3D();
  frontFaceAnchor.name = `spatial-face:${nodeId}`;
  frontFaceAnchor.rotation.set(-Math.PI / 2, 0, 0);
  group.add(frontFaceAnchor);

  const geomKey = `${transform.width.toFixed(2)}:${transform.height.toFixed(2)}:${transform.depth.toFixed(2)}`;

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
    baseBodyY: tiers.footH,
    baseRingY: tiers.footH + tiers.bodyH,
    baseBezelY: tiers.footH + tiers.bodyH + tiers.grooveH,
    baseFaceY: tiers.footH + tiers.bodyH + tiers.grooveH + tiers.bezelH + TOP_FACE_Y_OFFSET,
    pressOffsetY: 0,
    dispose: () => {
      rubberFoot.geometry.dispose();
      body.geometry.dispose();
      statusRing.geometry.dispose();
      topBezel.geometry.dispose();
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
  const worldPos = domainToThreeCoords({ x: transform.x, y: transform.y, z: 0 });
  entry.group.position.set(worldPos.x, 0, worldPos.z);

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
 * Updates position (fast-path with zero allocation) and regenerates rounded bevel geometry
 * only when width, length, or vertical 3D elevation changes.
 */
export function syncSpatialNodeMeshTransform(
  entry: SpatialNodeMeshEntry,
  transform: SpatialNodeTransform,
): void {
  const nextGeomKey = `${transform.width.toFixed(2)}:${transform.height.toFixed(2)}:${transform.depth.toFixed(2)}`;

  if (nextGeomKey !== entry.lastGeomKey) {
    const oldFoot = entry.rubberFoot.geometry;
    const oldBody = entry.body.geometry;
    const oldRing = entry.statusRing.geometry;
    const oldBezel = entry.topBezel.geometry;

    const tiers = buildNodeTierGeometries(transform.width, transform.height, transform.depth);
    entry.rubberFoot.geometry = tiers.footGeom;
    entry.body.geometry = tiers.bodyGeom;
    entry.statusRing.geometry = tiers.ringGeom;
    entry.topBezel.geometry = tiers.bezelGeom;
    entry.lastGeomKey = nextGeomKey;

    oldFoot.dispose();
    oldBody.dispose();
    oldRing.dispose();
    oldBezel.dispose();

    positionNodeTiers(entry, transform, tiers.footH, tiers.bodyH, tiers.grooveH, tiers.bezelH);

    return;
  }

  const worldPos = domainToThreeCoords({ x: transform.x, y: transform.y, z: 0 });
  entry.group.position.set(worldPos.x, 0, worldPos.z);
}

/**
 * Syncs chassis PBR materials & recessed perimeter LED groove with live device active state,
 * selection, hover, and drag feedback.
 */
export function syncSpatialNodeMeshVisualState(
  entry: SpatialNodeMeshEntry,
  flags: SpatialNodeVisualFlags,
  palette: SpatialThemePalette,
): void {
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
