"use client";

/**
 * UI-DIALOG-001 — dimensional drawing of the bezel modal pattern.
 *
 * Measured from `PermissionsOnboardingModal` (the bezel pattern appears in 13
 * files): full-bleed scrim, safe-area wrapper padding, `bezel-shell` padding
 * 6px / radius 20px, `bezel-core` declared radius calc(20−1−6) — but the
 * unlayered `.cn-card` rounded-xl (12px) wins the cascade over the layered
 * @utility, so R2 is drawn 12 and flagged [TBD] until rendered in a browser.
 * Panel max-w-xl 576, max-height calc(100dvh − 1rem − safe-areas), body
 * scrolls between fixed header/footer. Shadow is framework-default
 * --shadow-2xl (25/50/−12), not overridden in the theme.
 */

import { useEffect, useRef } from "react";
import { createDimensionalKit, type DwTableRow } from "../dimensional-kit";

const W = 576; // shell width max (max-w-xl)
const H = 340; // schematic reference content height

const SPACING: DwTableRow[] = [
  ["S1", "bezel-pad", "6 (≤374: 4)"],
  ["S2", "hdr-pad-x", "16 (@sm 24)"],
  ["S3", "hdr-pad-t", "16"],
  ["S4", "hdr-pad-b", "12 (@sm 16)"],
  ["S5", "row-pad-x", "12 (@sm 24)"],
  ["S6", "row-pad-y", "10 (@sm 14)"],
  ["S7", "foot-pad-x", "16 (@sm 24)"],
  ["S8", "foot-pad-y", "14 (@sm 16)"],
  ["S9", "hdr-gap", "12"],
  ["S10", "foot-gap", "10 (COL)"],
];

const SIZE: DwTableRow[] = [
  ["B", "border", "1"],
  ["Z1", "chip", "36"],
  ["Z2", "close", "44"],
  ["I1", "icon", "16"],
  ["H1", "header-min", "S1+B+S3+Z2+S4 = 79"],
  ["H2", "footer-h", "2·S8+H3+S1+B = 79"],
  ["H3", "action-h", "44"],
  ["W", "shell-w", "576 MAX"],
];

const RADIUS: DwTableRow[] = [
  ["R1", "r-shell", "20 (≤374: 16)"],
  ["R2", "r-core", "12 [TBD]"],
  ["R3", "r-close", "12"],
  ["R4", "r-control", "8"],
];

const SHADOW: DwTableRow[] = [
  ["Y", "shadow-y", "25"],
  ["BL", "shadow-blur", "50"],
  ["SP", "shadow-spread", "−12"],
  ["E1", "env-top", "BL+SP−Y = 13"],
  ["E2", "env-side", "BL+SP = 38"],
  ["E3", "env-bottom", "BL+SP+Y = 63"],
];

const VIEWPORT: DwTableRow[] = [
  ["V1", "viewport-margin", "8 (20 @sm)"],
  ["MH", "max-h", "100dvh−2·V1−env"],
];

export function drawDialogSheet(svg: SVGSVGElement): void {
  const kit = createDimensionalKit(svg, 1700);
  const { mk, tx, dimH, dimV, callout, rad, nb, slotLabel, title, notes, table, detailRef, xbox } = kit;

  notes([
    [1, "TITLE SLOT FLEXES AND WRAPS. HEADER MIN H1 = S1+B+S3+Z2+S4."],
    [2, "BEZEL DECLARES R2 = R1−B−S1 = 13. CN-CARD ROUNDED-XL WINS: 12."],
    [3, "CLOSE, CHIPS, ACTIONS NEVER SHRINK. MIN TOUCH TARGET 44."],
    [4, "FOOTER: COLUMN (PRIMARY ON TOP) → ROW SPACE-BETWEEN @SM."],
    [5, "SCRIM IS FULL-BLEED. PANEL BOTTOM-ANCHORED, CENTERED @SM+."],
    [6, "MH = 100DVH − 2·V1 − ENV. BODY SCROLLS; HEADER/FOOTER FIXED."],
    [7, "CLOSE ICON CENTERED: (Z2−I1)÷2 = 14PX PER SIDE."],
    [8, "W = MIN(576, 100VW − 2·V1). AT ≤374PX: S1 = 4, R1 = 16."],
  ]);

  /* ---- PLAN VIEW 0.8:1 · bezel shell + core ---- */
  const k = 0.8;
  const PX = 730;
  const PY = 248;
  const px = (v: number) => PX + v * k;
  const py = (v: number) => PY + v * k;

  const r = (x: number, y: number, w: number, h: number, rx: number, c: string, l?: string, al?: "l" | "c") => {
    mk("rect", { x: px(x), y: py(y), width: w * k, height: h * k, rx: rx * k, class: c });

    if (l) slotLabel(px(x), py(y), w * k, h * k, l, al);
  };

  {
    mk("rect", { x: px(0), y: py(0), width: W * k, height: H * k, rx: 20 * k, class: "obj" });
    mk("rect", { x: px(7), y: py(7), width: (W - 14) * k, height: (H - 14) * k, rx: 12 * k, class: "obj" });
    mk("line", { x1: px(8), y1: py(79), x2: px(568), y2: py(79), class: "ph" });
    mk("line", { x1: px(8), y1: py(261), x2: px(568), y2: py(261), class: "ph" });
    // header
    r(23, 23, 430, 20, 2, "slot", "Title slot · flex", "l");
    r(23, 47, 380, 18, 2, "slot", "Description slot · flex · wraps", "l");
    r(509, 23, 44, 44, 12, "hug");
    xbox(px(523), py(37), 16 * k, 16 * k);

    // body rows ×3 (schematic repetition)
    for (let i = 0; i < 3; i++) {
      const ry = 79 + i * 56;
      r(23, ry + 10, 36, 36, 8, "hug");
      xbox(px(33), py(ry + 20), 16 * k, 16 * k);
      r(71, ry + 14, 300, 16, 2, "slot", "Label slot", "l");
      r(71, ry + 33, 330, 14, 2, "slot", "Meta slot · flex", "l");
      r(461, ry + 18, 92, 20, 4, "hug", "Status");
    }

    // footer actions
    r(23, 275, 150, 44, 8, "hug", "Secondary");
    r(383, 275, 170, 44, 8, "hug", "Primary");
    mk("line", { x1: px(-16), y1: py(45), x2: px(592), y2: py(45), class: "cl" });
    mk("line", { x1: px(-16), y1: py(297), x2: px(592), y2: py(297), class: "cl" });

    // top chain
    const ty = py(-30);
    dimH(px(0), px(6), ty, py(0), py(23), "S1", { dx: -9 });
    dimH(px(6), px(7), ty, null, py(23), "", { dx: -10 });
    dimH(px(7), px(23), ty, null, py(23), "S2");
    dimH(px(23), px(497), ty, null, py(23), "FLEX", { c: "dts" });
    dimH(px(497), px(509), ty, null, py(23), "S9", { dx: 9 });
    dimH(px(509), px(553), ty, null, py(23), "Z2");
    dimH(px(553), px(569), ty, null, py(23), "S2");
    dimH(px(569), px(576), ty, null, py(0), "S1", { dx: 9 });
    dimH(px(0), px(W), py(-62), py(-34), py(-34), "W");
    tx(px(288), py(-80), "W = 576 MAX · MIN(100VW − 2·V1)", "dts", { "text-anchor": "middle" });
    // bottom chain
    const by = py(H + 30);
    dimH(px(7), px(23), by, py(H), py(319), "S7", { below: true });
    dimH(px(23), px(173), by, null, py(319), "HUG", { below: true, c: "dts" });
    dimH(px(173), px(383), by, null, py(319), "FLEX", { below: true, c: "dts" });
    dimH(px(383), px(553), by, null, py(319), "HUG", { below: true, c: "dts" });
    dimH(px(553), px(569), by, null, py(319), "S7", { below: true });
    dimH(px(569), px(576), by, null, py(H), "S1", { below: true, dx: 6 });
    // left region chain
    dimV(py(0), py(79), px(-58), px(0), px(0), "H1");
    dimV(py(79), py(261), px(-58), null, px(7), "HUG", { c: "dts" });
    dimV(py(261), py(H), px(-58), null, px(0), "H2");
    dimV(py(0), py(H), px(-96), px(-62), px(-62), `(REF ${H})`);

    // right inner chain
    const chain: Array<readonly [number, number, string]> = [
      [0, 7, ""],
      [7, 23, "S3"],
      [23, 67, "Z2"],
      [67, 79, ""],
      [79, 89, "S6"],
      [89, 125, "Z1"],
      [125, 135, "S6"],
      [261, 275, "S8"],
      [275, 319, "H3"],
      [319, 333, "S8"],
      [333, 339, ""],
    ];

    for (const [a, b, label] of chain) {
      dimV(py(a), py(b), px(W + 32), px(W), px(W), label, {
        side: "r",
        ...(label === "EDGE" ? { c: "dts" } : {}),
      });
    }

    rad(px(0), py(H), 20 * k, "bl", "R1", 14);
    rad(px(7), py(H - 7), 12 * k, "bl", "R2", 32);
    rad(px(553), py(67), 12 * k, "br", "R3", 18);

    nb(px(200), py(33), 1);
    nb(px(531), py(45), 3);
    nb(px(30), py(281), 4);
    nb(px(430), py(-80), 8);

    detailRef(px(9), py(331), 12, "DETAIL C", px(46), py(316));
    detailRef(px(531), py(45), 28, "DETAIL D", px(466), py(74));
    detailRef(px(41), py(107), 24, "DETAIL E", px(118), py(142));
    detailRef(px(468), py(297), 28, "DETAIL F", px(372), py(297));
    title(px(288), py(H + 82), "Plan view", "Scale 0.8:1 · schematic content");
  }

  /* ---- EXPLODED VIEW (viewport → scrim → shadow → shell → core → slots) ---- */
  {
    const sc = 0.42;
    const TX = 330;
    const TY = 560;
    const gap = 46;
    const a = 0.94 * sc;
    const b = 0.17 * sc;
    const c = -0.34 * sc;
    const d = 0.47 * sc;

    const P = (x: number, y: number, z: number): readonly [number, number] => [
      TX + a * x + c * y,
      TY + b * x + d * y - z,
    ];

    const layerG = (z: number) => mk("g", { transform: `matrix(${a},${b},${c},${d},${TX},${TY - z})` });

    const R2 = (g: Element, x: number, y: number, w: number, h: number, r: number, cls: string, extra?: Record<string, string | number>) =>
      mk(
        "rect",
        { x, y, width: w, height: h, rx: r, class: cls, "vector-effect": "non-scaling-stroke", ...extra },
        g,
      );

    const L2 = (g: Element, x1: number, y1: number, x2: number, y2: number, cls: string) =>
      mk("line", { x1, y1, x2, y2, class: cls, "vector-effect": "non-scaling-stroke" }, g);

    for (const [x, y] of [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ] as const) {
      const p1 = P(x, y, gap * 2);
      const p2 = P(x, y, gap * 5);
      mk("line", { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], class: "ph" });
    }

    let g = layerG(0);
    R2(g, -80, -24, 640, 420, 0, "thin");
    g = layerG(gap);
    R2(g, -80, -24, 640, 420, 0, "hs", { fill: kit.hatch, "fill-opacity": 0.35 });
    g = layerG(gap * 2);
    R2(g, -5, 20, 586, 350, 16, "hs", { fill: kit.hatch });
    g = layerG(gap * 3);
    R2(g, 0, 0, W, H, 20, "obj");
    R2(g, 7, 7, W - 14, H - 14, 12, "thin");
    L2(g, 8, 79, 568, 79, "ph");
    L2(g, 8, 261, 568, 261, "ph");
    g = layerG(gap * 4);
    R2(g, 7, 7, W - 14, H - 14, 12, "well");
    g = layerG(gap * 5);
    R2(g, 509, 23, 44, 44, 12, "hug");
    R2(g, 23, 23, 430, 20, 2, "slot");
    R2(g, 23, 47, 380, 18, 2, "slot");

    for (let i = 0; i < 3; i++) {
      const ry = 79 + i * 56;
      R2(g, 23, ry + 10, 36, 36, 8, "hug");
      R2(g, 461, ry + 18, 92, 20, 4, "hug");
    }

    R2(g, 23, 275, 150, 44, 8, "hug");
    R2(g, 383, 275, 170, 44, 8, "hug");

    const LX = 215;

    const layers: Array<readonly [number, readonly [number, number], string, string]> = [
      [0, [-80, 396], "L0 · Viewport", "Reference frame"],
      [gap, [-80, 396], "L1 · Scrim", "Full-bleed · black 65% · blur 2"],
      [gap * 2, [-5, 370], "L2 · Shadow", "Y 25 · BL 50 · SP −12"],
      [gap * 3, [0, H], "L3 · Shell + core", "R1 · S1 · B · regions"],
      [gap * 4, [7, H - 7], "L4 · Core surface", "R2 · header / body / footer"],
      [gap * 5, [23, 319], "L5 · Slots & controls", "Close · rows · actions"],
    ];

    for (const [z, [x, y], t, st] of layers) {
      const p1 = P(x, y, z);
      mk("circle", { cx: p1[0], cy: p1[1], r: 1.8, class: "dot" });
      mk("polyline", { points: `${p1[0]},${p1[1]} ${LX + 10},${p1[1]} ${LX},${p1[1]}`, class: "lead" });
      tx(LX - 4, p1[1] - 2, t, "vt", { "text-anchor": "end" });
      tx(LX - 4, p1[1] + 11, st, "dts", { "text-anchor": "end" });
    }

    title(390, TY + 168, "Exploded view", "Axonometric · z gaps not to scale");
  }

  /* ---- DETAIL D · close control 2:1 ---- */
  {
    const DX = 1246;
    const DY = 566;
    mk("rect", { x: DX, y: DY, width: 88, height: 88, rx: 24, class: "slot" });
    xbox(DX + 28, DY + 28, 32, 32);
    dimH(DX, DX + 88, DY - 16, DY, DY, "Z2");
    dimV(DY, DY + 88, DX - 16, DX, DX, "Z2", { side: "l" });
    dimH(DX + 28, DX + 60, DY + 104, DY + 60, DY + 60, "I1", { below: true });
    dimH(DX, DX + 28, DY + 122, null, DY + 88, "(Z2−I1)÷2", { below: true, dy: 10 });
    rad(DX + 88, DY + 88, 24, "br", "R3", 14);
    tx(DX + 98, DY + 48, "Close", "sl");
    nb(DX + 94, DY + 6, 7);
    title(DX + 44, DY + 164, "Detail D · close control", "Scale 2:1");
  }

  /* ---- DETAIL F · footer actions 1:1 ---- */
  {
    const FX = 1080;
    const FY = 784;
    mk("line", { x1: FX + 326, y1: FY - 34, x2: FX + 326, y2: FY + 62, class: "ph" });
    tx(FX + 318, FY - 40, "CORE EDGE", "dts", { "text-anchor": "end" });
    mk("rect", { x: FX, y: FY, width: 140, height: 44, rx: 8, class: "hug" });
    mk("rect", { x: FX + 150, y: FY, width: 160, height: 44, rx: 8, class: "hug" });
    slotLabel(FX, FY, 140, 44, "Secondary");
    slotLabel(FX + 150, FY, 160, 44, "Primary");
    const t = FY - 14;
    dimH(FX, FX + 140, t, FY, FY, "HUG", { c: "dts" });
    dimH(FX + 140, FX + 150, t, null, FY, "S10");
    dimH(FX + 150, FX + 310, t, null, FY, "HUG", { c: "dts" });
    dimH(FX + 310, FX + 326, t, null, null, "S7", { dx: 8 });
    dimV(FY, FY + 44, FX - 16, FX, FX, "H3", { side: "l" });
    const by = FY + 62;
    dimH(FX, FX + 16, by, FY + 44, FY + 44, "S11", { below: true, dx: -6 });
    dimH(FX + 150, FX + 166, by, null, FY + 44, "S11", { below: true, dx: -4 });
    tx(FX + 196, FY + 74, "R4", "dts");
    nb(FX + 60, FY + 92, 4);
    title(FX + 155, FY + 104, "Detail F · footer actions", "Scale 1:1 · pads S11");
  }

  /* ---- VIEWPORT PLACEMENT 0.3:1 · phone 390 × 844 · bottom sheet ---- */
  {
    const s = 0.3;
    const VX = 70;
    const VY = 740;
    const vw = 390 * s;
    const vh = 844 * s;
    const dw = 374 * s;
    const dh = H * s;
    const m = 8 * s;
    const dx = VX + (vw - dw) / 2;
    const dy = VY + vh - m - dh;
    mk("rect", { x: VX, y: VY, width: vw, height: vh, class: "hs", fill: kit.hatch, "fill-opacity": 0.35 });
    mk("rect", { x: VX + m, y: VY + m, width: vw - 2 * m, height: vh - 2 * m, class: "ph" });
    mk("rect", { x: dx - 14, y: dy - 6, width: dw + 28, height: dh + 12, class: "env" });
    mk("rect", { x: dx, y: dy, width: dw, height: dh, rx: 20 * s, class: "obj" });
    mk("rect", { x: dx + 2.1, y: dy + 2.1, width: dw - 4.2, height: dh - 4.2, rx: 12 * s, class: "thin" });
    mk("line", { x1: VX - 8, y1: VY + vh / 2, x2: VX + vw + 8, y2: VY + vh / 2, class: "cl" });
    mk("line", { x1: VX + vw / 2, y1: VY - 8, x2: VX + vw / 2, y2: VY + vh + 8, class: "cl" });
    tx(VX + 5, VY + 13, "SCRIM", "dts");
    dimH(VX, VX + vw, VY - 16, VY, VY, "100VW");
    dimV(VY, VY + vh, VX - 16, VX, VX, "100VH");
    dimV(VY, VY + m, VX + vw + 16, VX + vw / 2 + dw / 2, VX + vw / 2 + dw / 2, "V1", { side: "r" });
    dimV(VY + vh - m, VY + vh, VX + vw + 16, VX + vw / 2 + dw / 2, VX + vw / 2 + dw / 2, "V1", { side: "r" });
    dimV(VY + m, VY + vh - m, VX + vw + 48, VX + vw / 2 + dw / 2 + 4, VX + vw / 2 + dw / 2 + 4, "MH", { side: "r" });
    callout(dx + dw + 4, dy + dh + 2, VX + vw + 30, VY + vh - 8, "E1·E2·E3", 1, "dts");
    nb(dx - 8, dy - 8, 5);
    nb(VX + vw - 8, VY + 14, 6);
    title(VX + vw / 2, VY + vh + 28, "Viewport placement", "Scale 0.3:1 · phone 390 × 844 · bottom sheet");
  }

  /* ---- DETAIL C · nested corner (bezel) 3.2:1 ---- */
  {
    const K = 3.2;
    const CX = 560;
    const CY = 950;
    const P = (u: number, v: number): readonly [number, number] => [CX + u * K, CY - v * K];

    const arc = (o: number, r: number) => {
      const a1 = P(o, 36);
      const a2 = P(o, o + r);
      const a3 = P(o + r, o);
      const a4 = P(36, o);

      return `M${a1} L${a2} A${r * K} ${r * K} 0 0 0 ${a3} L${a4}`;
    };

    mk("path", { d: arc(0, 20), class: "obj", fill: "none" });
    mk("path", { d: arc(7, 13), class: "ph" });
    mk("path", { d: arc(7, 12), class: "thin" });
    const cc = P(20, 20);
    mk("path", { d: `M${cc[0] - 6},${cc[1]} h12 M${cc[0]},${cc[1] - 6} v12`, class: "thin" });

    const leaders: Array<readonly [number, string, number, readonly [number, number], number, number]> = [
      [20, "R1", 205, P(20, 20), -6, 2],
      [12, "R2 = 12", 250, P(20, 20), -10, 16],
    ];

    for (const [r, label, deg, center, dxo, dyo] of leaders) {
      const ang = (deg * Math.PI) / 180;
      const ex = center[0] + r * K * Math.cos(ang);
      const ey = center[1] - r * K * Math.sin(ang);
      mk("line", { x1: center[0], y1: center[1], x2: ex, y2: ey, class: "dl", "marker-end": kit.arrow });
      tx((center[0] + ex) / 2 + dxo, (center[1] + ey) / 2 + dyo, label, "dt", { "text-anchor": "end" });
    }

    const declPt = P(7, 20);
    mk("line", { x1: declPt[0], y1: declPt[1], x2: declPt[0] - 14, y2: declPt[1] - 16, class: "lead" });
    tx(declPt[0] - 18, declPt[1] - 20, "13 DECLARED", "dts", { "text-anchor": "end" });
    dimH(P(0, 0)[0], P(1, 0)[0], P(0, 32)[1], P(0, 36)[1], P(1, 36)[1], "B", { dx: -10 });
    dimH(P(1, 0)[0], P(7, 0)[0], P(0, 32)[1], null, P(7, 36)[1], "S1", { dx: 12 });
    tx(P(8, 30)[0], P(8, 30)[1], "R2 = R1−B−S1 = 13 DECLARED · 12 RENDERED", "dt");
    title(CX + 72, CY + 38, "Detail C · nested corner (bezel)", "Scale 3.2:1");
  }

  /* ---- DETAIL E · body row 1.2:1 ---- */
  {
    const EX = 800;
    const EY = 880;
    const q = 1.2;
    mk("rect", { x: EX - 14, y: EY - 14, width: 292, height: 56 * q + 28, rx: 2, class: "ph" });
    mk("rect", { x: EX, y: EY, width: 36 * q, height: 36 * q, rx: 8 * q, class: "hug" });
    xbox(EX + 10 * q, EY + 10 * q, 16 * q, 16 * q);
    mk("rect", { x: EX + 48 * q, y: EY + 5 * q, width: 205 * q, height: 19 * q, rx: 2, class: "slot" });
    slotLabel(EX + 48 * q, EY + 5 * q, 205 * q, 19 * q, "Label slot", "l");
    mk("rect", { x: EX + 48 * q, y: EY + 28 * q, width: 205 * q, height: 17 * q, rx: 2, class: "slot" });
    slotLabel(EX + 48 * q, EY + 28 * q, 205 * q, 17 * q, "Meta slot · flex", "l");
    dimV(EY - 12 * q, EY, EX - 8, EX, EX, "S6", { side: "l" });
    dimV(EY, EY + 36 * q, EX - 8, EX, EX, "Z1", { side: "l" });
    dimV(EY + 36 * q, EY + 48 * q, EX - 8, null, EX, "S6", { side: "l" });
    const by = EY + 56 * q + 12;
    dimH(EX + 36 * q, EX + 48 * q, by, EY + 48 * q, EY + 36 * q, "S9", { below: true });
    dimH(EX + 48 * q, EX + 253 * q, by, null, EY + 48 * q, "FLEX", { below: true, c: "dts" });
    title(EX + 120, EY + 112, "Detail E · body row", "Scale 1.2:1");
  }

  /* ---- RADIUS DETAILS 2:1 ---- */
  {
    const q = 2;
    const y0 = 975;

    const items: Array<readonly [string, string, number]> = [
      ["R1", "Shell", 20],
      ["R2", "Core", 12],
      ["R3", "Close", 12],
      ["R4", "Control", 8],
    ];

    items.forEach(([code, name, r], i) => {
      const x0 = 1120 + i * 76;
      const L = 30;
      const P = (u: number, v: number): readonly [number, number] => [x0 + u * q, y0 - v * q];
      mk("path", {
        d: `M${P(0, L)} L${P(0, r)} A${r * q} ${r * q} 0 0 0 ${P(r, 0)} L${P(L, 0)}`,
        class: "obj",
        fill: "none",
      });
      const cc = P(r, r);
      mk("path", { d: `M${cc[0] - 4},${cc[1]} h8 M${cc[0]},${cc[1] - 4} v8`, class: "thin" });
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
    title(1250, y0 + 44, "Radius details", "Scale 2:1");
  }

  /* ---- TABLES ---- */
  let y = table(1426, 86, "Spacing", SPACING);
  y = table(1426, y, "Size", SIZE);
  y = table(1426, y, "Radius", RADIUS);
  y = table(1426, y, "Shadow", SHADOW);
  table(1426, y, "Viewport", VIEWPORT);
}

/** React host: draws the sheet once on mount into its inline SVG. */
export function DialogSheet() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) drawDialogSheet(ref.current);
  }, []);

  return (
    <svg
      ref={ref}
      className="dd-sheet-svg"
      viewBox="0 0 1700 1060"
      role="img"
      aria-label="Dimensional drawing of the bezel dialog: plan view with variable dimensions, exploded layers with scrim and shadow, close control, footer actions, phone viewport placement, nested bezel corner, body row and radius details, variable tables"
    />
  );
}
