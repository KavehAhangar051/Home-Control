"use client";

/**
 * UI-SEGMENT-001 — dimensional drawing of the dashboard segment tile.
 *
 * Every value is measured from source (never invented; unknowns would be
 * [TBD]): shell `SortableSegmentCard`/`ActiveCard` (!rounded-xl !p-0 border),
 * density table `core/segmentTileDensity.ts`, header cluster `CardHeader`,
 * body/footer `PinToggle` + `CardFooter`, switch presets
 * `components/dissolve/toggle.core.ts`, tokens in `app/globals.css`
 * (--radius 8px base, --surface-padding clamp(12–14px), --segment-gap).
 *
 * Reference tile: standard density, switch mode, horizontal layout, drawn at
 * its minimum height 108 with W = 240 (a grid column; drawn REF only).
 */

import { useEffect, useRef } from "react";
import { createDimensionalKit, type DwTableRow } from "../dimensional-kit";

const W = 240;
const H = 108;
const S1 = 13; // drawn midpoint of the fluid --surface-padding clamp(12–14)
const Z1 = 40; // badge
const S3 = 10; // stack gap
const S6 = 8; // footer top padding (pt-2)
const Z6 = 24; // footer content height (switch track height)
const H1 = S1 + Z1 + S3; // 63 top zone

const SPACING: DwTableRow[] = [
  ["S1", "tile-pad", "12–14 FLUID"],
  ["S2", "top-gap", "10 (@sm 12)"],
  ["S3", "stack-gap", "10"],
  ["S4", "chip-gap", "6"],
  ["S5", "cluster-gap", "4"],
  ["S6", "foot-pt", "8 (4 SMALL)"],
  ["S7", "end-reserve", "96"],
  ["S8", "hdr-inset", "10 (8 ULTRA)"],
  ["S9", "switch-inset", "3"],
];

const SIZE: DwTableRow[] = [
  ["B", "border", "1"],
  ["Z1", "badge", "40"],
  ["Z2", "hdr-btn", "44"],
  ["Z3", "dot", "8"],
  ["Z4", "hdr-cluster", "2·Z2+S5 = 92"],
  ["Z5", "switch-w", "44"],
  ["Z6", "switch-h", "24"],
  ["Z7", "thumb-travel", "Z5−2·S9−2·I3 = 30"],
  ["I1", "icon", "20"],
  ["I2", "cluster-icon", "14"],
  ["I3", "thumb", "8"],
  ["H1", "top-zone", "S1+Z1+S3 = 63"],
  ["H2", "foot-zone", "S6+Z6+S1 = 45"],
  ["H4", "min-h", "H1+H2 = 108"],
];

const RADIUS: DwTableRow[] = [
  ["R1", "r-tile", "12"],
  ["R2", "r-badge/btn", "8"],
  ["R3", "r-chip", "4"],
  ["R4", "r-push-badge", "6"],
  ["R5", "r-pill", "h ÷ 2"],
  ["R6", "r-track", "7"],
];

const DENSITY: DwTableRow[] = [
  ["STD", "density-std", "108 · 40 · 20"],
  ["CMP", "density-cmp", "96 · 36 · 18"],
  ["ULT", "density-ult", "78 · 32 · 16"],
];

export function drawSegmentTileSheet(svg: SVGSVGElement): void {
  const kit = createDimensionalKit(svg, 1700);
  const { mk, tx, dimH, dimV, callout, rad, nb, slotLabel, title, notes, table, detailRef, xbox } = kit;

  notes([
    [1, "PAD S1 IS FLUID: CLAMP(12PX…14PX) — DRAWN AT THE 13PX MIDPOINT."],
    [2, "HEIGHT HUGS CONTENT. MIN-H = H1+H2 = 108 (SEE DENSITY TABLE)."],
    [3, "TITLE TRUNCATES ON ONE LINE. RESERVE S7 KEEPS CLEAR OF CLUSTER."],
    [4, "HEADER CLUSTER FLOATS AS ITS OWN LAYER (ABSOLUTE, Z-20)."],
    [5, "NO OUTER SHADOW DECLARED IN SOURCE. DARK: INSET 1PX TOP ONLY."],
    [6, "IN GRID: GROUP PAD 16–20, GAP 12–14 — BOTH FLUID CLAMPS."],
    [7, "WHOLE TILE IS ONE BUTTON. CLUSTER CONTROLS KEEP 44PX TARGETS."],
    [8, "DRAG SKELETON DIFFERS: R16 + DASHED 2PX BORDER (NOT DRAWN)."],
  ]);

  /* ---- PLAN VIEW 2:1 · standard density · reference W = 240 ---- */
  const k = 2;
  const PX = 760;
  const PY = 310;
  const px = (v: number) => PX + v * k;
  const py = (v: number) => PY + v * k;
  {
    mk("rect", { x: px(0), y: py(0), width: W * k, height: H * k, rx: 12 * k, class: "obj" });
    mk("line", { x1: px(1), y1: py(53), x2: px(239), y2: py(53), class: "ph" });
    mk("line", { x1: px(1), y1: py(63), x2: px(239), y2: py(63), class: "ph" });

    // end-reserve keep-out (pe-24) under the floating cluster
    const reserve = mk("rect", {
      x: px(131),
      y: py(13),
      width: 96 * k,
      height: 40 * k,
      class: "hs",
      fill: kit.hatch,
      "fill-opacity": 0.25,
    });

    void reserve;
    // top row: badge + title
    mk("rect", { x: px(13), y: py(13), width: 40 * k, height: 40 * k, rx: 8 * k, class: "hug" });
    xbox(px(23), py(23), 20 * k, 20 * k);
    mk("rect", { x: px(63), y: py(23), width: 68 * k, height: 20 * k, rx: 2 * k, class: "slot" });
    slotLabel(px(63), py(23), 68 * k, 20 * k, "Title slot · flex", "l");
    // floating header cluster (absolute layer, separate from body flow)
    mk("rect", { x: px(138), y: py(10), width: 44 * k, height: 44 * k, rx: 8 * k, class: "hug" });
    xbox(px(153), py(25), 14 * k, 14 * k);
    mk("rect", { x: px(186), y: py(10), width: 44 * k, height: 44 * k, rx: 8 * k, class: "hug" });
    xbox(px(201), py(25), 14 * k, 14 * k);
    // footer row: dot + status + pin chip + switch track
    mk("circle", { cx: px(17), cy: py(83), r: 4 * k, class: "hug" });
    mk("rect", { x: px(27), y: py(75), width: 78 * k, height: 16 * k, rx: 2 * k, class: "slot" });
    slotLabel(px(27), py(75), 78 * k, 16 * k, "Status slot", "l");
    mk("rect", { x: px(111), y: py(72), width: 30 * k, height: 22 * k, rx: 4 * k, class: "hug" });
    slotLabel(px(111), py(72), 30 * k, 22 * k, "Pin chip");
    mk("rect", { x: px(183), y: py(71), width: 44 * k, height: 24 * k, rx: 7 * k, class: "hug" });
    mk("circle", { cx: px(190), cy: py(83), r: 4 * k, class: "obj" });
    mk("line", { x1: px(-16), y1: py(33), x2: px(256), y2: py(33), class: "cl" });
    mk("line", { x1: px(-16), y1: py(83), x2: px(256), y2: py(83), class: "cl" });

    // top chain
    const ty = py(-30);
    dimH(px(1), px(13), ty, py(13), py(13), "S1", { dx: -9 });
    dimH(px(13), px(53), ty, null, py(23), "Z1");
    dimH(px(53), px(63), ty, null, py(23), "S2", { dx: 9 });
    dimH(px(63), px(131), ty, null, py(23), "FLEX", { c: "dts" });
    dimH(px(131), px(227), ty, null, py(13), "S7");
    dimH(px(227), px(240), ty, null, py(0), "S1", { dx: 9 });
    dimH(px(0), px(W), py(-62), py(-34), py(-34), "W");
    tx(px(120), py(-80), "W = GRID COLUMN · FLEX (REF 240)", "dts", { "text-anchor": "middle" });
    // bottom chain
    const by = py(H + 30);
    dimH(px(1), px(13), by, py(H), py(95), "S1", { below: true });
    dimH(px(13), px(183), by, null, py(95), "FLEX", { below: true, c: "dts" });
    dimH(px(183), px(227), by, null, py(95), "HUG", { below: true, c: "dts" });
    dimH(px(227), px(240), by, null, py(H), "S1", { below: true, dx: 6 });
    // left region chain
    dimV(py(1), py(H1), px(-58), px(0), px(0), "H1");
    dimV(py(H1), py(H), px(-58), null, px(0), "H2");
    dimV(py(0), py(H), px(-96), px(-62), px(-62), `(REF ${H})`);

    // right inner chain
    const chain: Array<readonly [number, number, string]> = [
      [0, S1, "S1"],
      [S1, S1 + Z1, "Z1"],
      [S1 + Z1, H1, "S3"],
      [H1, H1 + S6, "S6"],
      [H1 + S6, H1 + S6 + Z6, "Z6"],
      [H1 + S6 + Z6, H, "S1"],
    ];

    for (const [a, b, label] of chain) {
      dimV(py(a), py(b), px(W + 34), px(W), px(W), label, { side: "r" });
    }

    rad(px(0), py(H), 12 * k, "bl", "R1", 22);
    rad(px(13), py(13), 8 * k, "tl", "R2", 18);
    callout(px(230), py(10), px(252), py(-8), "Z4 · 92", 1);

    nb(px(97), py(6), 3);
    nb(px(208), py(32), 4);
    nb(px(120), py(58), 2);
    nb(px(14), py(100), 5);
    nb(px(150), py(-108), 6);
    nb(px(232), py(100), 7);
    nb(px(20), py(6), 1);

    detailRef(px(184), py(32), 58, "DETAIL A", px(96), py(-2));
    detailRef(px(205), py(83), 34, "DETAIL B", px(232), py(176));
    detailRef(px(33), py(33), 40, "DETAIL C", px(33), py(-24));
    title(px(120), py(H + 78), "Plan view", "Scale 2:1 · standard density · reference W = 240");
  }

  /* ---- DENSITY STRIP (under notes) ---- */
  {
    const dk = 0.6;
    const EY = 330;

    const densities: Array<readonly [string, number, number, number, number]> = [
      // label, minH, pad, badge, icon
      ["STD · 108", H, S1, Z1, 20],
      ["CMP · 96", 96, 12, 36, 18],
      ["ULT · 78", 78, 10, 32, 16],
    ];

    nb(56, EY - 12, 8);
    densities.forEach(([label, minH, pad, badge, icon], i) => {
      const EX = 50 + i * (W * dk + 18);
      const ex = (v: number) => EX + v * dk;
      const ey = (v: number) => EY + v * dk;
      mk("rect", { x: ex(0), y: ey(0), width: W * dk, height: minH * dk, rx: 12 * dk, class: "obj" });
      mk("rect", {
        x: ex(pad),
        y: ey(pad),
        width: badge * dk,
        height: badge * dk,
        rx: 8 * dk,
        class: "hug",
      });
      const iconOff = (badge - icon) / 2;
      xbox(ex(pad + iconOff), ey(pad + iconOff), icon * dk, icon * dk);
      mk("rect", {
        x: ex(pad + badge + 10),
        y: ey(pad + (badge - 20) / 2),
        width: Math.max(24, W - 2 * pad - badge - 10 - 96) * dk,
        height: 20 * dk,
        rx: 2,
        class: "slot",
      });
      mk("line", { x1: ex(1), y1: ey(minH - pad - 32), x2: ex(W - 1), y2: ey(minH - pad - 32), class: "ph" });
      tx(EX + (W * dk) / 2, EY + minH * dk + 16, label, "dts", { "text-anchor": "middle" });
    });
    // min-height chain for the standard tile
    dimV(EY, EY + H * dk, 36, 50, 50, "108");
    title(284, EY + 118, "Density strip", "Min-height 108 / 96 / 78 · schematic");
  }

  /* ---- EXPLODED VIEW (left / bottom-left) ---- */
  {
    const sc = 1.15;
    const TX = 310;
    const TY = 730;
    const gap = 42;
    const a = 0.94 * sc;
    const b = 0.17 * sc;
    const c = -0.34 * sc;
    const d = 0.47 * sc;

    const P = (x: number, y: number, z: number): readonly [number, number] => [
      TX + a * x + c * y,
      TY + b * x + d * y - z,
    ];

    const layerG = (z: number) =>
      mk("g", { transform: `matrix(${a},${b},${c},${d},${TX},${TY - z})` });

    const R2 = (g: Element, x: number, y: number, w: number, h: number, r: number, cls: string) =>
      mk(
        "rect",
        { x, y, width: w, height: h, rx: r, class: cls, "vector-effect": "non-scaling-stroke" },
        g,
      );

    const L2 = (g: Element, x1: number, y1: number, x2: number, y2: number, cls: string) =>
      mk(
        "line",
        { x1, y1, x2, y2, class: cls, "vector-effect": "non-scaling-stroke" },
        g,
      );

    for (const [x, y] of [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ] as const) {
      const p1 = P(x, y, gap);
      const p2 = P(x, y, gap * 4);
      mk("line", { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], class: "ph" });
    }

    let g = layerG(0);
    R2(g, -24, -24, W + 48, H + 48, 0, "thin");
    g = layerG(gap);
    R2(g, 0, 0, W, H, 12, "obj");
    L2(g, 1, H1, W - 1, H1, "ph");
    g = layerG(gap * 2);
    R2(g, 138, 10, 44, 44, 8, "hug");
    R2(g, 186, 10, 44, 44, 8, "hug");
    g = layerG(gap * 3);
    R2(g, 13, 13, 40, 40, 8, "hug");
    R2(g, 63, 23, 68, 20, 2, "slot");
    R2(g, 13, 63, W - 26, 32, 4, "well");
    g = layerG(gap * 4);
    mk("circle", { cx: 17, cy: 83, r: 4, class: "hug", "vector-effect": "non-scaling-stroke" }, g);
    R2(g, 27, 75, 78, 16, 2, "slot");
    R2(g, 111, 72, 30, 22, 4, "hug");
    R2(g, 183, 71, 44, 24, 7, "hug");
    mk("circle", { cx: 190, cy: 83, r: 4, class: "obj", "vector-effect": "non-scaling-stroke" }, g);

    const LX = 232;

    const layers: Array<readonly [number, readonly [number, number], string, string]> = [
      [0, [-24, H + 24], "L0 · Group surface", "Pad 16–20 · gap 12–14 fluid"],
      [gap, [0, H], "L1 · Tile shell", "R1 · B · justify-between"],
      [gap * 2, [138, 54], "L2 · Header cluster", "Absolute · Z2 ×2 + S5"],
      [gap * 3, [13, 95], "L3 · Body rows", "Top row · footer row (pt S6)"],
      [gap * 4, [13, 95], "L4 · Slots & controls", "Badge · status · chip · switch"],
    ];

    for (const [z, [x, y], t, st] of layers) {
      const p1 = P(x, y, z);
      mk("circle", { cx: p1[0], cy: p1[1], r: 1.8, class: "dot" });
      mk("polyline", { points: `${p1[0]},${p1[1]} ${LX + 10},${p1[1]} ${LX},${p1[1]}`, class: "lead" });
      tx(LX - 4, p1[1] - 2, t, "vt", { "text-anchor": "end" });
      tx(LX - 4, p1[1] + 11, st, "dts", { "text-anchor": "end" });
    }

    title(410, TY + 150, "Exploded view", "Axonometric · z gaps not to scale");
  }

  /* ---- DETAIL A · header cluster 1.5:1 ---- */
  {
    const DX = 640;
    const DY = 868;
    const q = 1.5;
    mk("rect", { x: DX, y: DY, width: 44 * q, height: 44 * q, rx: 8 * q, class: "hug" });
    xbox(DX + 15 * q, DY + 15 * q, 14 * q, 14 * q);
    mk("rect", { x: DX + 48 * q, y: DY, width: 44 * q, height: 44 * q, rx: 8 * q, class: "hug" });
    xbox(DX + 63 * q, DY + 15 * q, 14 * q, 14 * q);
    const ty = DY - 16;
    dimH(DX, DX + 44 * q, ty, DY, DY, "Z2");
    dimH(DX + 44 * q, DX + 48 * q, ty, null, DY, "S5", { dx: 8 });
    dimH(DX + 48 * q, DX + 92 * q, ty, null, DY, "Z2");
    dimV(DY, DY + 44 * q, DX - 16, DX, DX, "Z2", { side: "l" });
    const by = DY + 44 * q + 16;
    dimH(DX, DX + 15 * q, by, DY + 44 * q, DY + 29 * q, "(Z2−I2)÷2", { below: true, dx: -12 });
    dimH(DX + 15 * q, DX + 29 * q, by, null, DY + 29 * q, "I2", { below: true });
    rad(DX + 92 * q, DY + 44 * q, 8 * q, "br", "R2", 16);
    tx(DX + 22 * q, DY + 44 * q + 12, "Handle", "sl", { "text-anchor": "middle" });
    tx(DX + 70 * q, DY + 44 * q + 12, "Actions", "sl", { "text-anchor": "middle" });
    nb(DX + 92 * q + 4, DY + 6, 4);
    title(DX + 46 * q, DY + 44 * q + 62, "Detail A · header cluster", "Scale 1.5:1");
  }

  /* ---- DETAIL B · footer switch track 2.2:1 ---- */
  {
    const SX = 840;
    const SY = 880;
    const q = 2.2;
    mk("rect", { x: SX, y: SY, width: 44 * q, height: 24 * q, rx: 7 * q, class: "hug" });
    mk("circle", { cx: SX + 7 * q, cy: SY + 12 * q, r: 4 * q, class: "obj" });
    mk("circle", { cx: SX + 37 * q, cy: SY + 12 * q, r: 4 * q, class: "ph" });
    mk("line", { x1: SX - 10, y1: SY + 12 * q, x2: SX + 44 * q + 10, y2: SY + 12 * q, class: "cl" });
    dimH(SX, SX + 44 * q, SY - 16, SY, SY, "Z5");
    dimV(SY, SY + 24 * q, SX - 16, SX, SX, "Z6", { side: "l" });
    const by = SY + 24 * q + 18;
    dimH(SX, SX + 3 * q, by, SY + 24 * q, SY + 16 * q, "S9", { below: true, dx: -8 });
    dimH(SX + 3 * q, SX + 33 * q, by, null, SY + 16 * q, "Z7 = 30", { below: true });
    dimH(SX + 33 * q, SX + 44 * q, by, null, SY + 24 * q, "S9", { below: true, dx: 8 });
    tx(SX + 44 * q + 2, SY - 24, "OFF", "dts", { "text-anchor": "end" });
    tx(SX + 22 * q, SY + 24 * q + 44, "ON (PHANTOM)", "dts", { "text-anchor": "middle" });
    title(SX + 22 * q, SY + 24 * q + 72, "Detail B · switch track", "Scale 2.2:1 · grain sm");
  }

  /* ---- DETAIL C · top row 1.1:1 ---- */
  {
    const CX = 985;
    const CY = 918;
    const q = 1.1;
    mk("rect", { x: CX, y: CY, width: 40 * q, height: 40 * q, rx: 8 * q, class: "hug" });
    xbox(CX + 10 * q, CY + 10 * q, 20 * q, 20 * q);
    mk("rect", { x: CX + 50 * q, y: CY + 10 * q, width: 68 * q, height: 20 * q, rx: 2, class: "slot" });
    slotLabel(CX + 50 * q, CY + 10 * q, 68 * q, 20 * q, "Title slot · flex", "l");
    mk("rect", {
      x: CX + 118 * q,
      y: CY,
      width: 96 * q,
      height: 40 * q,
      class: "hs",
      fill: kit.hatch,
      "fill-opacity": 0.25,
    });
    tx(CX + 166 * q, CY + 22 * q, "S7", "dt", { "text-anchor": "middle" });
    const by = CY + 40 * q + 16;
    dimH(CX, CX + 40 * q, by, CY + 40 * q, CY + 30 * q, "Z1", { below: true });
    dimH(CX + 40 * q, CX + 50 * q, by, null, CY + 30 * q, "S2", { below: true, dx: -6 });
    dimH(CX + 50 * q, CX + 118 * q, by, null, CY + 30 * q, "FLEX", { below: true, c: "dts" });
    dimH(CX + 118 * q, CX + 214 * q, by, null, CY + 40 * q, "S7", { below: true });
    dimV(CY, CY + 40 * q, CX - 16, CX, CX, "Z1", { side: "l" });
    title(CX + 107 * q, CY + 40 * q + 52, "Detail C · top row", "Scale 1.1:1");
  }

  /* ---- RADIUS DETAILS ---- */
  {
    const q = 1.6;
    const y0 = 955;

    const items: Array<readonly [string, string, number]> = [
      ["R1", "Tile", 12],
      ["R2", "Badge", 8],
      ["R3", "Chip", 4],
      ["R6", "Track", 7],
    ];

    items.forEach(([code, name, r], i) => {
      const x0 = 1268 + i * 40;
      const L = 26;
      const P = (u: number, v: number): readonly [number, number] => [x0 + u * q, y0 - v * q];
      mk("path", {
        d: `M${P(0, L)} L${P(0, r)} A${r * q} ${r * q} 0 0 0 ${P(r, 0)} L${P(L, 0)}`,
        class: "obj",
        fill: "none",
      });
      const cc = P(r, r);
      mk("path", {
        d: `M${cc[0] - 4},${cc[1]} h8 M${cc[0]},${cc[1] - 4} v8`,
        class: "thin",
      });
      const ang = (225 * Math.PI) / 180;
      mk("line", {
        x1: cc[0],
        y1: cc[1],
        x2: cc[0] + r * q * Math.cos(ang),
        y2: cc[1] - r * q * Math.sin(ang),
        class: "dl",
        "marker-end": kit.arrow,
      });
      tx(x0 + (L * q) / 2 + 4, y0 - L * q + 12, code, "dt");
      tx(x0, y0 + 16, name, "dts");
    });
    // pill: full dot at r = h/2
    const x0 = 1268 + 4 * 40;
    mk("circle", { cx: x0 + 10, cy: y0 - 10, r: 6.4, class: "hug" });
    tx(x0 + 4, y0 - 26 * q + 12, "R5", "dt");
    tx(x0 - 4, y0 + 16, "Pill", "dts");
    title(1345, y0 + 44, "Radius details", "Scale 1.6:1");
  }

  /* ---- TABLES ---- */
  let y = table(1426, 86, "Spacing", SPACING);
  y = table(1426, y, "Size", SIZE);
  y = table(1426, y, "Radius", RADIUS);
  table(1426, y, "Density", DENSITY);
}

/** React host: draws the sheet once on mount into its inline SVG. */
export function SegmentTileSheet() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) drawSegmentTileSheet(ref.current);
  }, []);

  return (
    <svg
      ref={ref}
      className="dd-sheet-svg"
      viewBox="0 0 1700 1060"
      role="img"
      aria-label="Dimensional drawing of the segment tile: plan view with variable dimensions, density strip, exploded layers, header cluster, switch track and top row details, variable tables"
    />
  );
}
