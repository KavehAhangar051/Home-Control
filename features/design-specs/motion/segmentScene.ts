/**
 * Segment-tile motion scene — companion film for UI-SEGMENT-001.
 *
 * Same kit interface and beat structure as the dialog scene: header-cluster
 * close-up → plan pull-back (standard-density composition) → layers lift
 * (grid cell → shell → surface → header → body → footer) → full sheet → hold.
 * Geometry (CSS px, standard density, schematic W=240 REF): S1=14 pad,
 * Z1=40 badge, S3=12 input gap → H1=66 top zone; footer pt 8 + row 20 +
 * bottom pad 14 → H2=42; H4 = H1+H2 = 108. Two 44px header buttons, gap 4
 * (S5), inset 10 (S6). Pure function of time; see dwMotion.ts.
 *
 * 【skill original】 CC-BY-NC-4.0 by Enes Öztürk — https://github.com/enesozturk/dimensional-drawing
 */

import type { DwKit, DwSceneDef } from "./dwMotion";

const SW = 1900;
const SH = 1060;
const TW = 240;
const TH = 108;

const CAM = {
  A: [2.4, 2.4, 976, 364],
  B: [1.3, 1.3, 800, 420],
  C: [1.45, 1.45, 560, 430],
  D: [1, 1, 950, 530],
} as const;

export function createSegmentScene(): DwSceneDef {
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
          <pattern id="sghatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><line x1="0" y1="0" x2="0" y2="5" stroke="#111" stroke-width=".6"/></pattern>
          <marker id="sgar" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,1.7 L10,5 L0,8.3 z" fill="#767676"/></marker>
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

      const xbox = (parent: Element, x: number, y: number, s: number) => {
        ln(parent, x, y, x + s, y + s, "wl");
        ln(parent, x, y + s, x + s, y, "wl");
      };

      const dimH = (parent: Element, x1: number, x2: number, y: number, ext: number | null, label: string, cls = "dts") => {
        if (ext !== null) ln(parent, x1, ext, x1, y + (y > ext ? 3 : -3), "wl");
        const M = "url(#sgar)";
        ln(parent, x1, y, x2, y, "dim").setAttribute("marker-start", M);
        ln(parent, x1, y, x2, y, "dim").setAttribute("marker-end", M);
        tx(parent, (x1 + x2) / 2, y - 6, label, cls).setAttribute("text-anchor", "middle");
      };

      const dimV = (parent: Element, y1: number, y2: number, x: number, ext: number | null, label: string, side: "l" | "r" = "l") => {
        if (ext !== null) {
          if (side === "r") ln(parent, ext, y1, x + 3, y1, "wl");
          else ln(parent, ext, y1, x - 3, y1, "wl");
        }

        const M = "url(#sgar)";
        ln(parent, x, y1, x, y2, "dim").setAttribute("marker-start", M);
        ln(parent, x, y1, x, y2, "dim").setAttribute("marker-end", M);
        const t = tx(parent, x - 7, (y1 + y2) / 2, label, "dts");
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("transform", `rotate(-90 ${x - 7} ${(y1 + y2) / 2})`);
      };

      /* plan campaign: tile at translate(560,300) scale(2) */
      const plan = mk("g", { id: "sgplan", transform: "translate(560,300) scale(2)" }, cam);
      rr(plan, 0, 0, TW, TH, 12, "obj");
      rr(plan, 1, 1, TW - 2, TH - 2, 11, "th");
      ln(plan, 8, 66, TW - 8, 66, "ph");

      const hdr = mk("g", { id: "sghdr" }, plan);
      rr(hdr, 138, 10, 44, 44, 8, "hug");
      rr(hdr, 186, 10, 44, 44, 8, "hug");
      xbox(hdr, 153, 25, 14);
      xbox(hdr, 201, 25, 14);

      const body = mk("g", { id: "sgbody" }, plan);
      rr(body, 14, 14, 40, 40, 8, "hug");
      xbox(body, 24, 24, 20);
      rr(body, 66, 14, 160, 17, 2, "slot");
      rr(body, 66, 35, 110, 14, 2, "slot");

      const foot = mk("g", { id: "sgfoot" }, plan);
      mk("circle", { cx: 18, cy: 84, r: 4, class: "dot" }, foot);
      rr(foot, 26, 77, 60, 14, 2, "slot");
      rr(foot, 92, 76, 52, 16, 4, "hug");
      rr(foot, 150, 76, 34, 16, 4, "hug");
      rr(foot, 190, 74, 36, 20, 10, "hug");
      mk("circle", { cx: 200, cy: 84, r: 5, class: "dot" }, foot);

      const dims = mk("g", { id: "sgdims" }, plan);
      dimH(dims, 0, TW, -48, -20, "W");
      tx(dims, TW / 2, -62, "W = GRID COLUMN · REF 240", "dts").setAttribute("text-anchor", "middle");
      dimH(dims, 0, 14, -16, 0, "S1");
      dimH(dims, 14, 138, -16, null, "FLEX");
      dimH(dims, 138, 182, -16, null, "Z2");
      dimH(dims, 182, 186, -16, null, "S5", "lbl");
      dimH(dims, 186, 230, -16, null, "Z2");
      dimH(dims, 230, 240, -16, 0, "S6");
      dimV(dims, 0, 66, -28, 0, "H1");
      dimV(dims, 66, TH, -28, null, "H2");
      dimV(dims, 0, TH, -56, -32, "H4");
      dimV(dims, 10, 54, TW + 28, TW, "Z2", "r");
      dimH(dims, 0, 14, TH + 16, TH, "S1");
      dimH(dims, 14, 190, TH + 16, null, "FLEX");
      dimH(dims, 190, 226, TH + 16, null, "Z3");
      dimH(dims, 226, 240, TH + 16, TH, "S1");

      const cl = mk("g", { id: "sgcl" }, plan);
      ln(cl, TW / 2, -20, TW / 2, TH + 20, "wl");
      ln(cl, -20, 32, TW + 20, 32, "wl");

      /* exploded: cell → shell → surface → header → body → footer */
      const gExp = mk("g", { id: "sgexp", style: "display:none" }, cam);
      const GAP = 46;
      const sc = 0.95;
      const TX = 430;
      const TY = 470;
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

      const R2 = (g: Element, x: number, y: number, w: number, h: number, r: number, cls: string) =>
        mk("rect", { x, y, width: w, height: h, rx: r, class: cls, "vector-effect": "non-scaling-stroke" }, g);

      R2(layerG(0), -20, -16, 280, 140, 0, "th");
      const g1 = layerG(GAP);
      R2(g1, 0, 0, TW, TH, 12, "obj");
      R2(g1, 1, 1, TW - 2, TH - 2, 11, "th");
      R2(layerG(GAP * 2), 1, 1, TW - 2, TH - 2, 11, "slot");
      const g3 = layerG(GAP * 3);
      R2(g3, 138, 10, 44, 44, 8, "hug");
      R2(g3, 186, 10, 44, 44, 8, "hug");
      const g4 = layerG(GAP * 4);
      R2(g4, 14, 14, 40, 40, 8, "hug");
      R2(g4, 66, 14, 160, 17, 2, "slot");
      R2(g4, 66, 35, 110, 14, 2, "slot");
      const g5 = layerG(GAP * 5);
      mk("circle", { cx: 18, cy: 84, r: 4, class: "dot", "vector-effect": "non-scaling-stroke" }, g5);
      R2(g5, 92, 76, 52, 16, 4, "hug");
      R2(g5, 190, 74, 36, 20, 10, "hug");

      const labels: Array<readonly [number, string, string]> = [
        [0, "L0 · Grid cell", "2-col ≥340px · gap 12–14"],
        [GAP, "L1 · Tile shell", "R1 · B · S1"],
        [GAP * 2, "L2 · Inner surface", "Header / body / footer"],
        [GAP * 3, "L3 · Header cluster", "Absolute · 2× Z2"],
        [GAP * 4, "L4 · Input body", "Badge · title · status"],
        [GAP * 5, "L5 · Footer row", "Dot · meta · switch"],
      ];

      for (const [z, t, st] of labels) {
        const p1 = P(-20, 140, z);
        mk("circle", { cx: p1[0], cy: p1[1], r: 1.8, class: "dot" }, gExp);
        mk("polyline", { points: `${p1[0]},${p1[1]} 310,${p1[1]} 300,${p1[1]}`, class: "lead" }, gExp);
        tx(gExp, 296, p1[1] - 2, t, "vt").setAttribute("text-anchor", "end");
        tx(gExp, 296, p1[1] + 11, st, "dts").setAttribute("text-anchor", "end");
      }

      /* Detail A · header cluster 1.5:1 */
      const det = mk("g", { id: "sgdet", transform: "translate(1180,250) scale(1.5)" }, cam);
      rr(det, 0, 0, 44, 44, 8, "hug");
      rr(det, 48, 0, 44, 44, 8, "hug");
      rr(det, 15, 15, 14, 14, 0, "th");
      rr(det, 63, 15, 14, 14, 0, "th");
      dimH(det, 0, 44, -12, 0, "Z2");
      dimH(det, 44, 48, -12, null, "S5", "lbl");
      dimH(det, 48, 92, -12, 0, "Z2");
      dimV(det, 0, 44, -12, 0, "Z2", "l");
      dimH(det, 15, 29, 56, 44, "I1");
      ln(det, 84, 36, 102, 54, "dim").setAttribute("marker-end", "url(#sgar)");
      tx(det, 106, 52, "R2", "lbl");
      tx(det, 0, 88, "Header cluster", "vt");
      tx(det, 0, 102, "Scale 1.5:1", "dts");

      /* notes */
      const notesG = mk("g", {}, cam);

      const nts: readonly (readonly [number, string])[] = [
        [1, "TILE PAD S1 = 14 @SM (12–14). MIN-H PER DENSITY."],
        [2, "HEADER CLUSTER ABSOLUTE: 2× Z2, NEVER SHRINKS."],
        [3, "TITLE TRUNCATES; STATUS SLOTS FLEX. ICONS FIXED."],
        [4, "FOOTER: DOT · STATUS · META · SWITCH. NEVER WRAPS."],
      ];

      for (const [n, s] of nts) {
        tx(notesG, 50, 58 + (n - 1) * 24, `${n} `, "nd");
        tx(notesG, 78, 58 + (n - 1) * 24, s, "dts");
      }

      /* density strip */
      const strip = mk("g", { id: "sgstrip" }, cam);
      tx(strip, 560, 706, "Density strip", "vt");

      const densities: Array<readonly [number, number, string]> = [
        [560, 39, "ULTRA · 78"],
        [740, 48, "COMPACT · 96"],
        [920, 54, "STANDARD · 108"],
      ];

      for (const [x, h, label] of densities) {
        rr(strip, x, 830 - h, 150, h, 6, "obj");
        rr(strip, x + 8, 830 - h + 8, 20, 20, 4, "hug");
        tx(strip, x, 848, label, "dts");
      }

      dimV(strip, 776, 830, 906, 920, "H4 = 108", "l");
      tx(strip, 560, 566, "MIN-HEIGHT PER DENSITY · CONTENT MAY EXCEED", "dts");

      /* grid cell (bottom-left) */
      const grid = mk("g", { id: "sggrid" }, cam);
      tx(grid, 70, 712, "Grid cell", "vt");
      rr(grid, 70, 730, 240, 120, 0, "ph");
      rr(grid, 78, 738, 106, 104, 6, "obj");
      rr(grid, 192, 738, 106, 104, 6, "obj");
      tx(grid, 131, 864, "TILE", "dts").setAttribute("text-anchor", "middle");
      tx(grid, 245, 864, "TILE", "dts").setAttribute("text-anchor", "middle");
      tx(grid, 70, 882, "2-COL ≥340PX · GAP 12–14", "dts");

      /* tables */
      const tbl = mk("g", { id: "sgtbl" }, cam);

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

      let ty = table(1400, 110, "Spacing", [
        ["S1", "tile-pad", "14 (12–14)"],
        ["S3", "input-gap", "12 (@sm 10)"],
        ["S5", "hdr-gap", "4"],
        ["S6", "hdr-inset", "10"],
        ["S7", "foot-pt", "8"],
      ]);

      ty = table(1400, ty, "Size", [
        ["B", "border", "1"],
        ["Z1", "badge", "40"],
        ["Z2", "hdr-btn", "44"],
        ["Z3", "switch-w", "36"],
        ["I1", "icon", "20"],
        ["H1", "top-zone", "S1+Z1+S3 = 66"],
        ["H2", "foot-zone", "108−H1 = 42"],
        ["H4", "min-h", "H1+H2 = 108"],
      ]);
      table(1400, ty, "Radius", [
        ["R1", "r-tile", "12"],
        ["R2", "r-btn", "8"],
        ["R3", "r-switch", "h÷2"],
      ]);

      // SAFETY: queried ids are groups created by this scene in the stage subtree.
      const by = (id: string) => stage.querySelector(`#${id}`) as SVGGElement;
      const hdrG = by("sghdr");
      const bodyG = by("sgbody");
      const footG = by("sgfoot");
      const dimsG = by("sgdims");
      const expG = by("sgexp");
      const detG = by("sgdet");
      const tblG = by("sgtbl");
      const stripG = by("sgstrip");
      const gridG = by("sggrid");
      const clG = by("sgcl");
      const planG = by("sgplan");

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
      cam.querySelectorAll("*").forEach((el) => {
        if (kind(el) === "drawn" && DRAWABLE.has(el.tagName.toLowerCase())) {
          el.setAttribute("pathLength", "1");
          el.setAttribute("stroke-dasharray", "1");
          el.setAttribute("stroke-dashoffset", "1");
        }
      });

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

      drawGroup(hdrG, 0.7, 0.12, 0.5);
      drawGroup(bodyG, 1.7, 0.1, 0.45);
      drawGroup(footG, 2.7, 0.12, 0.45);
      drawGroup(dimsG, 2.0, 0.06, 0.4);
      drawGroup(detG, 3.1, 0.1, 0.4);
      drawGroup(tblG, 2.4, 0.03, 0.3);
      drawGroup(stripG, 4.3, 0.12, 0.4);
      drawGroup(gridG, 4.6, 0.1, 0.4);
      drawGroup(clG, 1.2, 0.1, 0.4);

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

        cam.querySelectorAll("*").forEach((el) => {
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
          L.el.setAttribute("transform", `matrix(${a},${b},${c},${d},${TX},${TY - z})`);
        }

        const expl = seg(t, 3.0, 5.2);
        svgStyle(expG).display = expl > 0 ? "" : "none";
        svgStyle(planG).opacity = String(1 - expl);

        const fadeIn = (el: Element, s: number) => {
          if (expl > 0) {
            svgStyle(el).opacity = String(eo(seg(t, s, s + 0.4)));
          }
        };

        fadeIn(hdrG, 0.7);
        fadeIn(bodyG, 1.7);
        fadeIn(footG, 2.7);
        fadeIn(dimsG, 2.0);
        fadeIn(detG, 3.1);
        fadeIn(tblG, 2.4);
        fadeIn(stripG, 4.3);
        fadeIn(gridG, 4.6);
        fadeIn(clG, 1.2);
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
