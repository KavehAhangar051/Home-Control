/**
 * @file features/iot/components/spatial/spatialGroundBuilder.ts
 * @description Procedural infinite-feel architectural tabletop grid floor (Z = 0 in domain space,
 * Y = 0 in Three.js) using an anti-aliased fragment shader (`fwidth`) with minor/major grid
 * hierarchy, crisp intersection ticks, subtle studio radial shading, smooth horizon fade,
 * and a paired shadow receiver plane so extruded tabletop blocks cast realistic depth shadows.
 */

import * as THREE from "three";
import type { SpatialThemePalette } from "./spatialTheme";

export interface SpatialGroundRig {
  group: THREE.Group;
  gridMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  shadowMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  syncTarget: (targetX: number, targetZ: number, cameraDistance: number) => void;
  applyTheme: (palette: SpatialThemePalette) => void;
  dispose: () => void;
}

const GROUND_EXTENT = 160;
const MAJOR_CELL_SIZE = 2.0;
const MINOR_CELL_SIZE = 0.5;

const GRID_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uFloorColor;
  uniform vec3 uMinorColor;
  uniform vec3 uMajorColor;
  uniform vec3 uAxisColor;
  uniform vec2 uFocusXZ;
  uniform float uMinorOpacity;
  uniform float uMajorOpacity;
  uniform float uFadeRadius;

  varying vec3 vWorldPos;

  float gridLineFactor(vec2 coord, float cellSize, float thickness) {
    vec2 scaled = coord / cellSize;
    vec2 deriv = max(fwidth(scaled), vec2(0.0001));
    vec2 grid = abs(fract(scaled - 0.5) - 0.5) / deriv;
    float line = min(grid.x, grid.y);
    return 1.0 - min(line / thickness, 1.0);
  }

  float majorIntersectionDot(vec2 coord, float cellSize) {
    vec2 cellLocal = (fract(coord / cellSize + 0.5) - 0.5) * cellSize;
    float d = length(cellLocal);
    float aa = max(length(fwidth(coord)), 0.004);
    return 1.0 - smoothstep(0.022, 0.022 + aa * 1.35, d);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float dist = length(p - uFocusXZ);
    float fade = 1.0 - smoothstep(uFadeRadius * 0.28, uFadeRadius, dist);
    if (fade <= 0.002) {
      discard;
    }

    float minor = gridLineFactor(p, ${MINOR_CELL_SIZE.toFixed(2)}, 1.0);
    float major = gridLineFactor(p, ${MAJOR_CELL_SIZE.toFixed(2)}, 1.3);
    float dots = majorIntersectionDot(p, ${MAJOR_CELL_SIZE.toFixed(2)});

    // Subtle origin crosshairs (X = 0 and Y = 0)
    vec2 axisDeriv = max(fwidth(p), vec2(0.0001));
    float axisX = 1.0 - min(abs(p.x) / (axisDeriv.x * 1.4), 1.0);
    float axisZ = 1.0 - min(abs(p.y) / (axisDeriv.y * 1.4), 1.0);
    float axisMask = max(axisX, axisZ) * (1.0 - smoothstep(8.0, 26.0, length(p)));

    float minorFade = fade * uMinorOpacity * (1.0 - smoothstep(uFadeRadius * 0.2, uFadeRadius * 0.58, dist));
    float majorFade = fade * uMajorOpacity;
    float dotFade = fade * uMajorOpacity * (1.0 - smoothstep(uFadeRadius * 0.24, uFadeRadius * 0.72, dist));

    vec3 color = uFloorColor;
    color = mix(color, uMinorColor, minor * minorFade);
    color = mix(color, uMajorColor, max(major * majorFade, dots * dotFade * 0.75));
    color = mix(color, uAxisColor, axisMask * fade * 0.38);

    float alpha = clamp(max(max(minor * minorFade, major * majorFade), max(dots * dotFade * 0.8, axisMask * fade * 0.42)), 0.0, 1.0);
    float surfaceAlpha = fade * 0.62;
    gl_FragColor = vec4(color, max(alpha, surfaceAlpha));
  }
`;

export function createSpatialGround(
  palette: SpatialThemePalette,
  enableShadows: boolean,
): SpatialGroundRig {
  const group = new THREE.Group();
  group.name = "spatial-ground-rig";

  const planeGeom = new THREE.PlaneGeometry(GROUND_EXTENT, GROUND_EXTENT, 1, 1);
  planeGeom.rotateX(-Math.PI / 2);

  const gridMat = new THREE.ShaderMaterial({
    vertexShader: GRID_VERTEX_SHADER,
    fragmentShader: GRID_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    uniforms: {
      uFloorColor: { value: palette.floorBase.clone() },
      uMinorColor: { value: palette.gridMinor.clone() },
      uMajorColor: { value: palette.gridMajor.clone() },
      uAxisColor: { value: palette.gridAxis.clone() },
      uFocusXZ: { value: new THREE.Vector2(0, 0) },
      uMinorOpacity: { value: palette.isDark ? 0.5 : 0.62 },
      uMajorOpacity: { value: palette.isDark ? 0.88 : 0.94 },
      uFadeRadius: { value: 34.0 },
    },
  });

  const gridMesh = new THREE.Mesh(planeGeom, gridMat);
  gridMesh.position.y = 0;
  gridMesh.renderOrder = 1;
  group.add(gridMesh);

  const shadowMat = new THREE.ShadowMaterial({
    color: new THREE.Color(0x000000),
    opacity: palette.isDark ? 0.44 : 0.2,
    depthWrite: false,
  });

  const shadowMesh = new THREE.Mesh(planeGeom, shadowMat);
  shadowMesh.position.y = 0.0015;
  shadowMesh.receiveShadow = enableShadows;
  shadowMesh.visible = enableShadows;
  shadowMesh.renderOrder = 2;
  group.add(shadowMesh);

  const syncTarget = (targetX: number, targetZ: number, cameraDistance: number) => {
    const snappedX = Math.round(targetX / MAJOR_CELL_SIZE) * MAJOR_CELL_SIZE;
    const snappedZ = Math.round(targetZ / MAJOR_CELL_SIZE) * MAJOR_CELL_SIZE;
    group.position.set(snappedX, 0, snappedZ);
    gridMat.uniforms["uFocusXZ"]?.value.set(targetX, targetZ);
    const dynamicRadius = Math.max(22, Math.min(76, cameraDistance * 2.6));
    if (gridMat.uniforms["uFadeRadius"]) gridMat.uniforms["uFadeRadius"].value = dynamicRadius;
  };

  const applyTheme = (nextPalette: SpatialThemePalette) => {
    gridMat.uniforms["uFloorColor"]?.value.copy(nextPalette.floorBase);
    gridMat.uniforms["uMinorColor"]?.value.copy(nextPalette.gridMinor);
    gridMat.uniforms["uMajorColor"]?.value.copy(nextPalette.gridMajor);
    gridMat.uniforms["uAxisColor"]?.value.copy(nextPalette.gridAxis);
    if (gridMat.uniforms["uMinorOpacity"]) {
      gridMat.uniforms["uMinorOpacity"].value = nextPalette.isDark ? 0.5 : 0.62;
    }
    if (gridMat.uniforms["uMajorOpacity"]) {
      gridMat.uniforms["uMajorOpacity"].value = nextPalette.isDark ? 0.88 : 0.94;
    }
    shadowMat.opacity = nextPalette.isDark ? 0.44 : 0.2;
  };

  const dispose = () => {
    planeGeom.dispose();
    gridMat.dispose();
    shadowMat.dispose();
  };

  return {
    group,
    gridMesh,
    shadowMesh,
    syncTarget,
    applyTheme,
    dispose,
  };
}
