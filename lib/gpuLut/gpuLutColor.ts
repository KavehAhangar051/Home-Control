/**
 * @file lib/gpuLut/gpuLutColor.ts
 * @description Hex byte, WCAG sRGB luminance, surface palette and HSV-to-RGB
 * lookup tables.
 */

import type { RgbChannels, ThemeSurfacePalette } from "./gpuLutTypes";

const HEX_BYTE_LUT: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i < 16 ? `0${i.toString(16)}` : i.toString(16),
);

/** O(1) clamped byte-to-2-digit-hex lookup without per-call string padding or radix math. */
export function byteToHex(value: number): string {
  const idx = value <= 0 ? 0 : value >= 255 ? 255 : Math.round(value);

  return HEX_BYTE_LUT[idx] ?? "00";
}

// ---------------------------------------------------------------------------
// 2. WCAG 2.1 sRGB -> Linear Luminance LUT (eliminates Math.pow(..., 2.4))
// ---------------------------------------------------------------------------

const SRGB_TO_LINEAR_LUT: Float32Array = (() => {
  const table = new Float32Array(256);

  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    table[i] = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }

  return table;
})();

/** Computes WCAG 2.1 relative luminance from 8-bit RGB channels using the sRGB gamma LUT. */
export function lookupRelativeLuminance(r: number, g: number, b: number): number {
  const ri = r <= 0 ? 0 : r >= 255 ? 255 : r | 0;
  const gi = g <= 0 ? 0 : g >= 255 ? 255 : g | 0;
  const bi = b <= 0 ? 0 : b >= 255 ? 255 : b | 0;

  return (
    0.2126 * SRGB_TO_LINEAR_LUT[ri]! +
    0.7152 * SRGB_TO_LINEAR_LUT[gi]! +
    0.0722 * SRGB_TO_LINEAR_LUT[bi]!
  );
}

// ---------------------------------------------------------------------------
// 3. Dark & Light Surface Palette LUTs (0..100 darkness / whiteness steps)
// ---------------------------------------------------------------------------

function buildDarkPaletteEntry(blackness: number): ThemeSurfacePalette {
  const t = (100 - blackness) / 100;
  const bgVal = Math.round(8 + t * 40);
  const deepestVal = Math.max(6, bgVal - 5);
  const cardVal = bgVal + 5;
  const hoverVal = bgVal + 15;
  const borderVal = bgVal + 19;

  const deepest = `#${HEX_BYTE_LUT[deepestVal]}${HEX_BYTE_LUT[deepestVal]}${HEX_BYTE_LUT[deepestVal + 1]}`;
  const bg = `#${HEX_BYTE_LUT[bgVal]}${HEX_BYTE_LUT[bgVal]}${HEX_BYTE_LUT[bgVal + 1]}`;
  const cardSolid = `#${HEX_BYTE_LUT[cardVal]}${HEX_BYTE_LUT[cardVal]}${HEX_BYTE_LUT[cardVal + 2]}`;
  const cardHover = `#${HEX_BYTE_LUT[hoverVal]}${HEX_BYTE_LUT[hoverVal]}${HEX_BYTE_LUT[hoverVal + 2]}`;
  const border = `#${HEX_BYTE_LUT[borderVal]}${HEX_BYTE_LUT[borderVal]}${HEX_BYTE_LUT[borderVal + 3]}`;

  return { deepest, bg, card: cardSolid, cardSolid, cardHover, border };
}

function buildLightPaletteEntry(whiteness: number): ThemeSurfacePalette {
  const t = whiteness / 100;
  const r = Math.round(222 + t * 31);
  const g = Math.round(222 + t * 31);
  const b = Math.round(226 + t * 29);

  const deepestR = Math.max(210, r - 8);
  const deepestG = Math.max(210, g - 8);
  const deepestB = Math.max(214, b - 6);

  const cardVal = Math.min(255, Math.round(236 + t * 19));
  const hoverR = Math.max(208, r - 10);
  const hoverG = Math.max(208, g - 10);
  const hoverB = Math.max(212, b - 8);

  const borderR = Math.max(188, r - 26);
  const borderG = Math.max(188, g - 26);
  const borderB = Math.max(194, b - 24);

  const cardByte = HEX_BYTE_LUT[cardVal];
  const deepest = `#${HEX_BYTE_LUT[deepestR]}${HEX_BYTE_LUT[deepestG]}${HEX_BYTE_LUT[deepestB]}`;
  const bg = `#${HEX_BYTE_LUT[r]}${HEX_BYTE_LUT[g]}${HEX_BYTE_LUT[b]}`;
  const card = `#${cardByte}${cardByte}${cardByte}`;
  const cardHover = `#${HEX_BYTE_LUT[hoverR]}${HEX_BYTE_LUT[hoverG]}${HEX_BYTE_LUT[hoverB]}`;
  const border = `#${HEX_BYTE_LUT[borderR]}${HEX_BYTE_LUT[borderG]}${HEX_BYTE_LUT[borderB]}`;

  return { deepest, bg, card, cardSolid: card, cardHover, border };
}

const DARK_PALETTE_LUT: readonly ThemeSurfacePalette[] = Array.from({ length: 101 }, (_, i) =>
  buildDarkPaletteEntry(i),
);

const LIGHT_PALETTE_LUT: readonly ThemeSurfacePalette[] = Array.from({ length: 101 }, (_, i) =>
  buildLightPaletteEntry(i),
);

/** O(1) dark surface palette lookup for blackness in 0..100. */
export function lookupDarkPalette(blackness = 70): ThemeSurfacePalette {
  const idx = blackness <= 0 ? 0 : blackness >= 100 ? 100 : Math.round(blackness);

  return DARK_PALETTE_LUT[idx]!;
}

/** O(1) light surface palette lookup for whiteness in 0..100. */
export function lookupLightPalette(whiteness = 70): ThemeSurfacePalette {
  const idx = whiteness <= 0 ? 0 : whiteness >= 100 ? 100 : Math.round(whiteness);

  return LIGHT_PALETTE_LUT[idx]!;
}

// ---------------------------------------------------------------------------
// 4. Hue -> Pure RGB Sector LUT (361 degrees x 3 normalized channels)
// ---------------------------------------------------------------------------

const HUE_RGB_LUT: Float32Array = (() => {
  const table = new Float32Array(361 * 3);

  for (let deg = 0; deg <= 360; deg++) {
    const sector = (deg % 360) / 60;

    const f = (n: number) => {
      const k = (n + sector) % 6;

      return 1 - Math.max(0, Math.min(k, 4 - k, 1));
    };

    const offset = deg * 3;
    table[offset] = f(5);
    table[offset + 1] = f(3);
    table[offset + 2] = f(1);
  }

  return table;
})();

/** Fast LUT-backed HSV -> 8-bit RGB conversion avoiding per-frame modulo/branching. */
export function lookupHsvToRgb(h: number, s: number, v: number): RgbChannels {
  const wrapped = h >= 0 && h < 360 ? h : ((h % 360) + 360) % 360;
  const lo = wrapped | 0;
  const hi = lo < 360 ? lo + 1 : 0;
  const frac = wrapped - lo;

  const loIdx = lo * 3;
  const hiIdx = hi * 3;

  const r0 = HUE_RGB_LUT[loIdx]!;
  const g0 = HUE_RGB_LUT[loIdx + 1]!;
  const b0 = HUE_RGB_LUT[loIdx + 2]!;
  const hr = r0 + (HUE_RGB_LUT[hiIdx]! - r0) * frac;
  const hg = g0 + (HUE_RGB_LUT[hiIdx + 1]! - g0) * frac;
  const hb = b0 + (HUE_RGB_LUT[hiIdx + 2]! - b0) * frac;

  const sat = s * 0.01;
  const val255 = v * 2.55;
  const base = val255 * (1 - sat);
  const scale = val255 * sat;

  return {
    r: Math.round(base + scale * hr),
    g: Math.round(base + scale * hg),
    b: Math.round(base + scale * hb),
  };
}
