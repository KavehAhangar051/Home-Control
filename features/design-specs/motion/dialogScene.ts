/**
 * Dialog motion scene — faithful TS port of the skill's
 * `dimensional-drawing-motion/templates/scene-dialog.js`.
 *
 * Coordinates from the template still (W=576, R1=20, R2=12, panel regions,
 * Detail C nested corner). Beats: header close-up (t 0–1.6s) → pull-back to
 * plan (1.6–3) → lift to exploded (3–5.2) → pull-back to full sheet
 * (5.2–6.8) → hold. Scene time is `t / 0.85` against a 1920×1080 stage;
 * the SVG sheet is 1900 wide as specified by the motion skill.
 *
 * 【skill original】 CC-BY-NC-4.0 by Enes Öztürk — https://github.com/enesozturk/dimensional-drawing
 */

import type { DwKit, DwSceneDef } from "./dwMotion";

const SW = 1900;
const SH = 1060;
const DW = 576;
const DH = 340;
const BL = 72;
const SP = -16;
const YS = 32;

const CAM = {
  A: [0.7, 0.7, 630, 360],
  B: [1.3, 1.3, 900, 400],
  C: [0.75, 0.75, 850, 450],
  D: [1, 1, 940, 530],
} as const;

export function createDialogScene(): DwSceneDef {
  let mainRender: ((t: number) => void) | null = null;

  return {
    init(kit: DwKit) {
      const { seg, lerp, eo, eio, css, stage } = kit;
      css(`
        .dw-cam{position:relative;width:100%;height:100%;transform-origin:0 0}
        svg{position:absolute;inset:0;display:block}
        .obj{fill:#fff;stroke:#111;stroke-width:1.2}
        .th{fill:none;stroke:#111;stroke-width:1}
        .slot{fill:#e6e6e6;stroke:#8a8a8a;stroke-width:.8}
        .hug{fill:#ededed;stroke:#8a8a8a;stroke-width:.8}
        .ph{fill:none;stroke:#8a8a8a;stroke-width:.8;stroke-dasharray:3 3}
        .lead{stroke:#767676;stroke-width:.7}
        .dim{stroke:#767676;stroke-width:.7;fill:none}
        .wl{fill:none;stroke:#767676;stroke-width:.6}
        .lbl{fill:#111;font-family:Arimo,Arial,sans-serif;font-size:11px;letter-spacing:.1em}
        .dts{fill:#8a8a8a;font-family:Arimo,Arial,sans-serif;font-size:10px;letter-spacing:.06em}
        .vt{fill:#111;font-family:Arimo,Arial,sans-serif;font-size:15px;font-weight:700;letter-spacing:.08em}
        .nd{fill:#111;font-family:Arimo,Arial,sans-serif;font-size:13px;font-weight:700}
        .env{fill:none;stroke:#b0b0b0;stroke-width:.8;stroke-dasharray:4 4}
        .dot{fill:#111}
      `);

      const scratch = document.createElement("div");
      scratch.innerHTML = `<svg viewBox="0 0 ${SW} ${SH}" width="${SW}" height="${SH}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="mmhatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><line x1="0" y1="0" x2="0" y2="5" stroke="#111" stroke-width=".6"/></pattern>
          <marker id="mmar" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,1.7 L10,5 L0,8.3 z" fill="#767676"/></marker>
        </defs>
        <g class="dw-cam">
          <rect x="20" y="20" width="${SW - 40}" height="${SH - 40}" rx="16" fill="none" stroke="#111" stroke-width="1.2"/>
        </g>
      </svg>`;
      // SAFETY: the parsed scratch markup root is the sheet <svg>.
      stage.appendChild(scratch.firstElementChild as SVGSVGElement);

      // SAFETY: the stage markup above contains exactly one .dw-cam group.
      const cam = stage.querySelector(".dw-cam") as SVGGElement;

      const SVGNS = "http://www.w3.org/2000/svg";

      const mk = (tag: string, attrs: Record<string, string | number>, parent: Element): Element => {
        const el = document.createElementNS(SVGNS, tag);

        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
        parent.appendChild(el);

        return el;
      };

      const tx = (parent: Element, x: number, y: number, s: string, cls: string): SVGTextElement => {
        // SAFETY: mk("text", ...) creates a text element in the SVG namespace.
        const t = mk("text", { x, y, class: cls }, parent) as SVGTextElement;
        t.textContent = s;

        return t;
      };

      // SAFETY: every styled node lives in the SVG stage subtree built by this scene.
      const svgStyle = (el: Element): CSSStyleDeclaration => (el as SVGElement).style;

      const rr = (parent: Element, x: number, y: number, w: number, h: number, r: number, cls: string): Element =>
        mk("rect", { x, y, width: w, height: h, rx: r, class: cls }, parent);

      const ln = (parent: Element, x1: number, y1: number, x2: number, y2: number, cls: string): Element =>
        mk("line", { x1, y1, x2, y2, class: cls }, parent);

      const dimH = (parent: Element, x1: number, x2: number, y: number, ext: number | null, label: string) => {
        if (ext !== null) ln(parent, x1, ext, x1, y + (y > ext ? 3 : -3), "wl");
        const M = "url(#mmar)";
        ln(parent, x1, y, x2, y, "dim").setAttribute("marker-start", M);
        ln(parent, x1, y, x2, y, "dim").setAttribute("marker-end", M);
        tx(parent, (x1 + x2) / 2, y - 6, label, "dts").setAttribute("text-anchor", "middle");
      };

      const dimV = (parent: Element, y1: number, y2: number, x: number, ext: number | null, label: string, side: "l" | "r" = "l") => {
        if (side === "r" && ext !== null) ln(parent, ext, y1, x + 3, y1, "wl");

        if (side === "l" && ext !== null) ln(parent, ext, y1, x - 3, y1, "wl");
        const M = "url(#mmar)";
        ln(parent, x, y1, x, y2, "dim").setAttribute("marker-start", M);
        ln(parent, x, y1, x, y2, "dim").setAttribute("marker-end", M);
        const t = tx(parent, x - 7, (y1 + y2) / 2, label, "dts");
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("transform", `rotate(-90 ${x - 7} ${(y1 + y2) / 2})`);
      };

      /* plan (cam coords, sheet 1900) */
      const plan = mk("g", {}, cam);
      rr(plan, 0, 0, DW, DH, 20, "obj");
      rr(plan, 7, 7, DW - 14, DH - 14, 12, "th");
      ln(plan, 8, 79, DW - 8, 79, "ph");
      ln(plan, 8, 261, DW - 8, 261, "ph");
      const hdr = mk("g", { id: "mmhdr" }, plan);
      rr(hdr, 23, 23, 430, 20, 2, "slot");
      rr(hdr, 23, 47, 380, 18, 2, "slot");
      rr(hdr, 509, 23, 44, 44, 12, "hug");
      ln(hdr, 520, 34, 542, 56, "wl");
      ln(hdr, 520, 56, 542, 34, "wl");
      const rows = mk("g", { id: "mmrows" }, plan);

      for (let i = 0; i < 3; i++) {
        const ry = 79 + i * 56;
        rr(rows, 23, ry + 10, 36, 36, 8, "hug");
        ln(rows, 33, ry + 20, 49, ry + 36, "wl");
        ln(rows, 33, ry + 36, 49, ry + 20, "wl");
        rr(rows, 71, ry + 14, 300, 16, 2, "slot");
        rr(rows, 71, ry + 33, 330, 14, 2, "slot");
        rr(rows, 461, ry + 18, 92, 20, 4, "hug");
      }

      const foot = mk("g", { id: "mmfoot" }, plan);
      rr(foot, 23, 275, 150, 44, 8, "hug");
      rr(foot, 383, 275, 170, 44, 8, "hug");
      tx(foot, 98, 301, "Secondary", "dts").setAttribute("text-anchor", "middle");
      tx(foot, 468, 301, "Primary", "dts").setAttribute("text-anchor", "middle");

      const dims = mk("g", { id: "mmdims" }, plan);
      dimH(dims, 0, 6, -14, 0, "S1");
      dimH(dims, 6, 7, -14, null, "B");
      dimH(dims, 7, 23, -14, null, "S2");
      dimH(dims, 509, 553, -14, null, "Z2");
      dimH(dims, 0, DW, -46, -20, "W");
      dimV(dims, 0, 79, -26, 0, "H1");
      dimV(dims, 261, 340, -26, null, "H2");
      dimV(dims, 79, 261, -26, null, "HUG");
      dimV(dims, 23, 67, DW + 26, DW, "Z2", "r");
      dimV(dims, 275, 319, DW + 26, null, "H3", "r");

      const cl = mk("g", { id: "mmcl" }, plan);
      ln(cl, -14, 45, DW + 14, 45, "wl");
      ln(cl, 288, -20, 288, DH + 20, "wl");
      mk("circle", { cx: 288, cy: 45, r: 2.5, class: "wl" }, plan).setAttribute("fill", "none");
      const cl2 = mk("g", { id: "mmcl2" }, plan);
      ln(cl2, DW + 2, DH + 2, DW + 40, DH + 40, "wl");

      /* exploded: shadow envelope + layers */
      const gExp = mk("g", { id: "mmexp", style: "display:none" }, cam);
      const GAP = 46;
      const sc = 0.42;
      const TX = 330;
      const TY = 560;
      const a = 0.94 * sc;
      const b = 0.17 * sc;
      const c = -0.34 * sc;
      const d = 0.47 * sc;

      const P = (x: number, y: number, z: number): readonly [number, number] => [
        TX + a * x + c * y,
        TY + b * x + d * y - z,
      ];

      const layers: Array<{ el: Element; z: number }> = [];

      const layerG = (z: number) => {
        const g = mk("g", { transform: `matrix(${a},${b},${c},${d},${TX},${TY - z})` }, gExp);
        layers.push({ el: g, z });

        return g;
      };

      const R2 = (g: Element, x: number, y: number, w: number, h: number, r: number, cls: string, extra?: Record<string, string | number>) => {
        const el = mk(
          "rect",
          { x, y, width: w, height: h, rx: r, class: cls, "vector-effect": "non-scaling-stroke", ...extra },
          g,
        );

        return el;
      };

      const L2 = (g: Element, x1: number, y1: number, x2: number, y2: number, cls: string) =>
        mk("line", { x1, y1, x2, y2, class: cls, "vector-effect": "non-scaling-stroke" }, g);

      const envTop = BL + SP - YS;
      R2(layerG(0), 0, -envTop, DW + 2 * (BL + SP), DH + envTop + BL + SP + YS, 20 + BL + SP, "env");
      R2(layerG(GAP), -80, -24, 640, 420, 0, "th");
      const g2 = layerG(GAP * 2);
      R2(g2, -5, 20, DW + 10, DH - 40, 16, "th", { fill: "url(#mmhatch)", "fill-opacity": 0.35 });
      const g3 = layerG(GAP * 3);
      R2(g3, 0, 0, DW, DH, 20, "obj");
      R2(g3, 7, 7, DW - 14, DH - 14, 12, "th");
      L2(g3, 8, 79, DW - 8, 79, "ph");
      L2(g3, 8, 261, DW - 8, 261, "ph");
      const g4 = layerG(GAP * 4);
      R2(g4, 7, 7, DW - 14, DH - 14, 12, "slot");
      const g5 = layerG(GAP * 5);
      R2(g5, 509, 23, 44, 44, 12, "hug");
      R2(g5, 23, 23, 430, 20, 2, "slot");
      R2(g5, 23, 47, 380, 18, 2, "slot");

      for (let i = 0; i < 3; i++) {
        const ry = 79 + i * 56;
        R2(g5, 23, ry + 10, 36, 36, 8, "hug");
        R2(g5, 461, ry + 18, 92, 20, 4, "hug");
      }

      R2(g5, 23, 275, 150, 44, 8, "hug");
      R2(g5, 383, 275, 170, 44, 8, "hug");

      const labels: Array<readonly [number, string, string]> = [
        [0, "L0 · Viewport", "Reference frame"],
        [GAP, "L1 · Scrim", "Full-bleed · black 65%"],
        [GAP * 2, "L2 · Shadow", "Y 25 · BL 50 · SP −12"],
        [GAP * 3, "L3 · Shell + core", "R1 · S1 · B · regions"],
        [GAP * 4, "L4 · Core surface", "R2 · header / body / footer"],
        [GAP * 5, "L5 · Slots & controls", "Close · rows · actions"],
      ];

      for (const [z, t, st] of labels) {
        const p1 = P(-80, 396, z);
        mk("circle", { cx: p1[0], cy: p1[1], r: 1.8, class: "dot" }, gExp);
        mk("polyline", { points: `${p1[0]},${p1[1]} 225,${p1[1]} 215,${p1[1]}`, class: "lead" }, gExp);
        tx(gExp, 211, p1[1] - 2, t, "vt").setAttribute("text-anchor", "end");
        tx(gExp, 211, p1[1] + 11, st, "dts").setAttribute("text-anchor", "end");
      }

      /* Detail C · nested corner */
      const det = mk("g", { id: "mmdet" }, cam);
      const K = 3.2;
      const P2 = (u: number, v: number): readonly [number, number] => [860 + u * K, 330 - v * K];

      const arc = (o: number, r: number) =>
        `M${P2(o, 36)} L${P2(o, o + r)} A${r * K} ${r * K} 0 0 0 ${P2(o + r, o)} L${P2(36, o)}`;

      mk("path", { d: arc(0, 20), class: "obj", fill: "none" }, det);
      mk("path", { d: arc(7, 13), class: "ph" }, det);
      mk("path", { d: arc(7, 12), class: "th" }, det);
      const ccx = P2(20, 20);
      mk("path", { d: `M${ccx[0] - 6},${ccx[1]} h12 M${ccx[0]},${ccx[1] - 6} v12`, class: "th" }, det);

      for (const [r, label, deg] of [
        [20, "R1", 205],
        [12, "R2 = 12", 250],
      ] as const) {
        const center = P2(20, 20);
        const ang = (deg * Math.PI) / 180;
        const ex = center[0] + r * K * Math.cos(ang);
        const ey = center[1] - r * K * Math.sin(ang);
        ln(det, center[0], center[1], ex, ey, "dim").setAttribute("marker-end", "url(#mmar)");
        tx(det, (center[0] + ex) / 2 - 6, (center[1] + ey) / 2 + 2, label, "lbl").setAttribute("text-anchor", "end");
      }

      tx(det, P2(8, 30)[0], P2(8, 30)[1], "R2 = R1−B−S1 = 13 DECLARED · 12 RENDERED", "lbl");

      /* notes */
      const notes = mk("g", {}, cam);

      const nts: readonly (readonly [number, string])[] = [
        [1, "TITLE SLOT FLEXES AND WRAPS. HEADER MIN H1 = S1+B+S3+Z2+S4."],
        [2, "BEZEL DECLARES R2 = R1−B−S1 = 13. CN-CARD ROUNDED-XL WINS: 12."],
        [3, "CLOSE, CHIPS, ACTIONS NEVER SHRINK. MIN TOUCH TARGET 44."],
        [4, "FOOTER: COLUMN (PRIMARY ON TOP) → ROW SPACE-BETWEEN @SM."],
        [5, "SCRIM IS FULL-BLEED. PANEL BOTTOM-ANCHORED, CENTERED @SM+."],
        [6, "MH = 100DVH − 2·V1 − ENV. BODY SCROLLS; HEADER/FOOTER FIXED."],
      ];

      for (const [n, s] of nts) {
        tx(notes, 50, 58 + (n - 1) * 24, `${n} `, "nd");
        tx(notes, 78, 58 + (n - 1) * 24, s, "dts");
      }

      /* tables */
      const tbl = mk("g", { id: "mmtbl" }, cam);

      const table = (x0: number, y0: number, t: string, rows: readonly (readonly [string, string, string])[]): number => {
        tx(tbl, x0, y0, t, "vt");
        let y = y0 + 20;

        for (const [c, n, v] of rows) {
          tx(tbl, x0, y, c, "lbl");
          tx(tbl, x0 + 40, y, n, "dts");
          tx(tbl, x0 + 148, y, v, "lbl").setAttribute("text-anchor", "end");
          y += 17;
        }

        return y + 18;
      };

      let ty = table(1426, 110, "Spacing", [
        ["S1", "bezel-pad", "6 (≤374: 4)"],
        ["S2", "hdr-pad-x", "16 (@sm 24)"],
        ["S3", "hdr-pad-t", "16"],
        ["S4", "hdr-pad-b", "12 (@sm 16)"],
        ["S5", "row-pad-x", "12 (@sm 24)"],
        ["S6", "row-pad-y", "10 (@sm 14)"],
        ["S7", "foot-pad-x", "16 (@sm 24)"],
        ["S8", "foot-pad-y", "14 (@sm 16)"],
      ]);

      ty = table(1426, ty, "Size", [
        ["B", "border", "1"],
        ["Z1", "chip", "36"],
        ["Z2", "close", "44"],
        ["I1", "icon", "16"],
        ["H1", "header-min", "S1+B+S3+Z2+S4 = 79"],
        ["H2", "footer-h", "2·S8+H3+S1+B = 79"],
        ["H3", "action-h", "44"],
        ["W", "shell-w", "576 MAX"],
      ]);
      ty = table(1426, ty, "Radius", [
        ["R1", "r-shell", "20 (≤374: 16)"],
        ["R2", "r-core", "12 [TBD]"],
        ["R3", "r-close", "12"],
        ["R4", "r-control", "8"],
      ]);
      table(1426, ty, "Shadow", [
        ["Y", "shadow-y", "25"],
        ["BL", "shadow-blur", "50"],
        ["SP", "shadow-spread", "−12"],
        ["E1", "env-top", "BL+SP−Y = 13"],
        ["E2", "env-side", "BL+SP = 38"],
        ["E3", "env-bottom", "BL+SP+Y = 63"],
      ]);

      /* viewport × phone */
      const vp = mk("g", { id: "mmvp" }, cam);
      const s3 = 0.3;
      const VX = 70;
      const VY = 740;
      const vw = 390 * s3;
      const vh = 844 * s3;
      const dwv = 374 * s3;
      const dhv = DH * s3;
      const mv = 8 * s3;
      const dxv = VX + (vw - dwv) / 2;
      const dyv = VY + vh - mv - dhv;
      mk("rect", { x: VX, y: VY, width: vw, height: vh, fill: "url(#mmhatch)", "fill-opacity": 0.35, class: "th" }, vp);
      rr(vp, dxv - 14, dyv - 6, dwv + 28, dhv + 12, 0, "env");
      rr(vp, dxv, dyv, dwv, dhv, 20 * s3, "obj");
      ln(vp, VX - 8, VY + vh / 2, VX + vw + 8, VY + vh / 2, "wl");
      ln(vp, VX + vw / 2, VY - 8, VX + vw / 2, VY + vh + 8, "wl");
      tx(vp, VX + 5, VY + 13, "SCRIM", "dts");
      dimH(vp, VX, VX + vw, VY - 16, VY, "100VW");
      dimV(vp, VY, VY + vh, VX - 16, VX, "100VH");
      dimV(vp, VY, VY + mv, VX + vw + 16, VX + vw / 2 + dwv / 2, "V1", "r");
      dimV(vp, VY + vh - mv, VY + vh, VX + vw + 16, VX + vw / 2 + dwv / 2, "V1", "r");

      // SAFETY: queried ids are groups created by this scene in the stage subtree.
      const by = (id: string) => stage.querySelector(`#${id}`) as SVGGElement;
      const hdrG = by("mmhdr");
      const rowsG = by("mmrows");
      const footG = by("mmfoot");
      const dimsG = by("mmdims");
      const expG = by("mmexp");
      const detG = by("mmdet");
      const tblG = by("mmtbl");
      const vpG = by("mmvp");
      const clG = by("mmcl");
      const cl2G = by("mmcl2");

      const FADE = new Set(["text", "slot", "ph", "cl", "env", "hs", "hatch"]);

      const kind = (el: Element): string => {
        const cn = (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);

        for (const c of cn) if (FADE.has(c)) return "fade";
        const cls = (el.getAttribute("class") ?? "").trim();

        if (cls === "wl" || cls === "dim" || cls === "lead" || cls === "dts" || cls === "lbl" || cls === "vt") return "fade";
        const tag = el.tagName.toLowerCase();

        if (tag === "text" || tag === "line" || tag === "circle" || tag === "polyline") return "fade";

        return "drawn";
      };

      const DRAWABLE = new Set(["rect", "path", "line", "circle", "polyline", "polygon"]);

      const prep = (root: Element) => {
        root.querySelectorAll("*").forEach((el) => {
          if (kind(el) === "drawn" && DRAWABLE.has(el.tagName.toLowerCase())) {
            el.setAttribute("pathLength", "1");
            el.setAttribute("stroke-dasharray", "1");
            el.setAttribute("stroke-dashoffset", "1");
          }
        });
      };

      prep(cam);

      const at = (start: number, stagger: number, dur: number) => {
        let n = -1;

        return () => {
          n++;

          return [start + n * stagger, dur] as const;
        };
      };

      const drawGroup = (root: Element, start: number, stagger: number, dur: number) => {
        const g = at(start, stagger, dur);
        root.querySelectorAll("*").forEach((el) => {
          const [s0, d0] = g();
          el.setAttribute("data-s", String(s0));
          el.setAttribute("data-d", String(d0));
        });
      };

      drawGroup(hdrG, 2.2, 0.12, 0.5);
      drawGroup(rowsG, 3.4, 0.1, 0.45);
      drawGroup(footG, 4.6, 0.15, 0.45);
      drawGroup(dimsG, 3.0, 0.06, 0.4);
      drawGroup(detG, 2.8, 0.1, 0.4);
      drawGroup(tblG, 2.4, 0.03, 0.3);
      drawGroup(vpG, 5.0, 0.08, 0.4);
      drawGroup(clG, 1.8, 0.1, 0.4);
      drawGroup(cl2G, 1.8, 0.1, 0.4);

      mainRender = (tRaw: number) => {
          const t = tRaw / 0.85;

          const camK = (from: readonly number[], to: readonly number[], s: number, e: number) => {
            const p = eio(seg(t, s, e));

            return [0, 1, 2, 3].map((i) => lerp(from[i]!, to[i]!, p));
          };

          let C: readonly number[] = CAM.A.map((v) => v);

          if (t < 1.6) C = CAM.A.map((v) => v);
          else if (t < 3.0) C = camK(CAM.A, CAM.B, 1.6, 3.0);
          else if (t < 5.2) C = camK(CAM.B, CAM.C, 3.0, 5.2);
          else if (t < 6.8) C = camK(CAM.C, CAM.D, 5.2, 6.8);
          else C = CAM.D.map((v) => v);
          const ox = 960 - C[2]! * C[0]!;
          const oy = 540 - C[3]! * C[0]!;
          cam.setAttribute("transform", `translate(${ox},${oy}) scale(${C[0]},${C[1]})`);

          const all = cam.querySelectorAll("*");
          all.forEach((el) => {
            const ds = el.getAttribute("data-s");
            const dd = el.getAttribute("data-d");
            const s0 = ds === null ? 0 : Number(ds);
            const d0 = dd === null ? 0.3 : Number(dd);
            const p = eo(seg(t, s0, s0 + d0));

            if (kind(el) === "drawn") {
              el.setAttribute("stroke-dashoffset", String(1 - p));
            } else {
              svgStyle(el).opacity = String(p);
            }
          });

          const lift = eo(seg(t, 3.0, 5.2));
          const sp = eo(seg(t, 3.0, 5.2));

          for (const L of layers) {
            const z = L.z * sp + 3 * L.z * lift;
            L.el.setAttribute(
              "transform",
              `matrix(${a},${b},${c},${d},${TX},${TY - z})`,
            );
          }

          const expl = seg(t, 3.0, 5.2);
          svgStyle(expG).display = expl > 0 ? "" : "none";
          svgStyle(plan).opacity = String(1 - expl);

          const fadeIn = (el: Element, s: number) => {
            if (expl > 0) {
              svgStyle(el).opacity = String(eo(seg(t, s, s + 0.4)));
            }
          };

          fadeIn(hdrG, 2.2);
          fadeIn(rowsG, 3.4);
          fadeIn(footG, 4.6);
          fadeIn(dimsG, 3.0);
          fadeIn(detG, 2.8);
          fadeIn(tblG, 2.4);
          fadeIn(vpG, 5.0);
          fadeIn(clG, 1.8);
        };
      kit.scene("main", {
        init() {},
        render: (t: number) => {
          mainRender?.(t);
        },
      });
    },
    render(t: number) {
      mainRender?.(t);
    },
  };
}
