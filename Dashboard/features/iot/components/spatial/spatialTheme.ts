/**
 * @file features/iot/components/spatial/spatialTheme.ts
 * @description Resolves live Dashboard CSS design tokens (`--bg-main`, `--card-bg-solid`,
 * `--border-color`, `--accent3`, `--accent4`, dark/light polarity) into calibrated
 * physical PBR colors so the 3D tabletop floor, studio lighting, chamfered anodized chassis,
 * rubberized base pad, metallic top bezel, and perimeter status glow harmonize with any theme.
 */

import * as THREE from "three";
import { resolveCssColor } from "@/components/dissolve/kit";

export interface SpatialThemePalette {
  isDark: boolean;
  bgMain: THREE.Color;
  floorBase: THREE.Color;
  gridMinor: THREE.Color;
  gridMajor: THREE.Color;
  gridAxis: THREE.Color;
  chassisFoot: THREE.Color;
  chassisBody: THREE.Color;
  chassisBezel: THREE.Color;
  chassisGrooveIdle: THREE.Color;
  accentPrimary: THREE.Color;
  accentSecondary: THREE.Color;
  keyLightIntensity: number;
  hemiIntensity: number;
  rimIntensity: number;
}

function parseColor(host: Element, cssExpr: string, fallback: string): THREE.Color {
  const resolved = resolveCssColor(host, cssExpr, fallback);

  try {
    return new THREE.Color(resolved);
  } catch {
    return new THREE.Color(fallback);
  }
}

/**
 * Reads live Dashboard CSS custom properties and builds a studio-calibrated PBR palette
 * with clear tonal separation between the matte floor, rubber foot, machined chassis,
 * and specular top bezel rim.
 */
export function resolveSpatialThemePalette(isDark: boolean): SpatialThemePalette {
  const host = typeof document !== "undefined" ? document.documentElement : null;

  if (!host) {
    return buildFallbackPalette(isDark);
  }

  const bgMain = parseColor(host, "var(--bg-main)", isDark ? "#121214" : "#f7f7f9");
  const cardSolid = parseColor(host, "var(--card-bg-solid)", isDark ? "#1b1b1e" : "#ffffff");
  const borderColor = parseColor(host, "var(--border-color)", isDark ? "#2c2c31" : "#dfdfe5");
  const accent3 = parseColor(host, "var(--accent3)", isDark ? "#ededed" : "#171717");
  const accent4 = parseColor(host, "var(--accent4)", "#3b82f6");

  const floorBase = bgMain.clone().offsetHSL(0, 0, isDark ? 0.008 : -0.014);
  const gridMinor = borderColor.clone().lerp(bgMain, isDark ? 0.28 : 0.16);
  const gridMajor = borderColor.clone().lerp(accent3, isDark ? 0.18 : 0.18);
  const gridAxis = accent4.clone().lerp(gridMajor, 0.52);

  // Sculpted hardware tonal ladder: dark rubber foot < anodized body < brushed metallic top bezel
  const chassisFoot = isDark
    ? bgMain.clone().offsetHSL(0, 0, -0.04)
    : borderColor.clone().offsetHSL(0, 0, -0.34);

  const chassisBody = isDark
    ? cardSolid.clone().offsetHSL(0, 0, 0.055)
    : cardSolid.clone().offsetHSL(0, 0, -0.085);

  const chassisBezel = isDark
    ? borderColor.clone().offsetHSL(0, 0, 0.16)
    : borderColor.clone().offsetHSL(0, 0, -0.06);

  const chassisGrooveIdle = isDark
    ? borderColor.clone().offsetHSL(0, 0, -0.04)
    : borderColor.clone().offsetHSL(0, 0, -0.16);

  return {
    isDark,
    bgMain,
    floorBase,
    gridMinor,
    gridMajor,
    gridAxis,
    chassisFoot,
    chassisBody,
    chassisBezel,
    chassisGrooveIdle,
    accentPrimary: accent3,
    accentSecondary: accent4,
    keyLightIntensity: isDark ? 1.85 : 2.1,
    hemiIntensity: isDark ? 0.78 : 1.12,
    rimIntensity: isDark ? 1.15 : 0.75,
  };
}

function buildFallbackPalette(isDark: boolean): SpatialThemePalette {
  return {
    isDark,
    bgMain: new THREE.Color(isDark ? "#121214" : "#f7f7f9"),
    floorBase: new THREE.Color(isDark ? "#161618" : "#f1f1f4"),
    gridMinor: new THREE.Color(isDark ? "#242429" : "#e1e1e7"),
    gridMajor: new THREE.Color(isDark ? "#383840" : "#c5c5ce"),
    gridAxis: new THREE.Color("#3b82f6"),
    chassisFoot: new THREE.Color(isDark ? "#0a0a0c" : "#8c8c96"),
    chassisBody: new THREE.Color(isDark ? "#25252b" : "#e8e8ee"),
    chassisBezel: new THREE.Color(isDark ? "#464650" : "#d4d4dc"),
    chassisGrooveIdle: new THREE.Color(isDark ? "#202026" : "#bdbdc7"),
    accentPrimary: new THREE.Color(isDark ? "#ededed" : "#171717"),
    accentSecondary: new THREE.Color("#3b82f6"),
    keyLightIntensity: isDark ? 1.85 : 2.1,
    hemiIntensity: isDark ? 0.78 : 1.12,
    rimIntensity: isDark ? 1.15 : 0.75,
  };
}
