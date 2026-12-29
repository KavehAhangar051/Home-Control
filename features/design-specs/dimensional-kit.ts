/**
 * Dimensional drawing kit — TypeScript port of the drawing helpers from the
 * enesozturk/dimensional-drawing skill examples (card-sheet / dialog-sheet).
 *
 * One kit instance is bound to one <svg> sheet. Helpers draw in sheet units:
 * object outline 1.6px, dim lines 0.7px, extension lines 0.55px, 7px arrows,
 * dim text 11px with a paper knockout, slot labels 9px caps letter-spaced.
 * Styles live in dimensional.css under the `.dd-root` scope; class names match
 * the reference examples so the sheets read the same as the skill's.
 */

export type DwAttrs = Record<string, string | number | null | undefined>;

export interface DwDimOptions {
  below?: boolean;
  dx?: number;
  dy?: number;
  c?: string;
  side?: "l" | "r";
}

export type DwNote = readonly [number, string];

export type DwTableRow = readonly [string, string, string];

export interface DimensionalKit {
  /** SVG marker reference for dimension arrows, e.g. `url(#ar0)`. */
  readonly arrow: string;
  /** SVG pattern reference for the 45° hatch, e.g. `url(#hat0)`. */
  readonly hatch: string;
  mk(tag: string, attrs?: DwAttrs, parent?: Element): SVGElement;
  tx(
    x: number,
    y: number,
    text: string,
    cls?: string,
    attrs?: DwAttrs,
    parent?: Element,
  ): SVGTextElement;
  rr(x: number, y: number, w: number, h: number, r: number, cls: string): SVGRectElement;
  dimH(
    x1: number,
    x2: number,
    y: number,
    e1: number | null,
    e2: number | null,
    label: string,
    o?: DwDimOptions,
  ): void;
  dimV(
    y1: number,
    y2: number,
    x: number,
    e1: number | null,
    e2: number | null,
    label: string,
    o?: DwDimOptions,
  ): void;
  callout(px: number, py: number, ex: number, ey: number, label: string, dir?: number, c?: string): void;
  rad(cornerX: number, cornerY: number, r: number, corner: string, label: string, len: number): void;
  nb(x: number, y: number, n: number): void;
  slotLabel(x: number, y: number, w: number, h: number, label: string, align?: "l" | "c"): void;
  title(x: number, y: number, text: string, sub?: string): void;
  notes(list: readonly DwNote[]): void;
  table(x: number, y: number, titleText: string, rows: readonly DwTableRow[]): number;
  detailRef(cx: number, cy: number, r: number, label: string, lx: number, ly: number): void;
  xbox(x: number, y: number, w: number, h: number): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
let sheetUid = 0;

/**
 * Bind a kit to an SVG element: clears it, installs a unique arrow marker and
 * hatch pattern, and draws the rounded sheet border (20px inset).
 */
export function createDimensionalKit(svg: SVGElement, sheetWidth = 1700): DimensionalKit {
  const doc = svg.ownerDocument;
  svg.textContent = "";
  const uid = sheetUid++;
  const arrow = `url(#ar${uid})`;
  const hatch = `url(#hat${uid})`;

  function mk(tag: string, attrs?: DwAttrs, parent?: Element): SVGElement {
    // SAFETY: createElementNS in the SVG namespace returns an SVGElement.
    const el = doc.createElementNS(SVG_NS, tag) as SVGElement;

    if (attrs) {
      for (const key in attrs) {
        const value = attrs[key];

        if (value != null) el.setAttribute(key, String(value));
      }
    }

    (parent ?? svg).appendChild(el);

    return el;
  }

  function tx(x: number, y: number, text: string, cls?: string, attrs?: DwAttrs, parent?: Element): SVGTextElement {
    // SAFETY: mk("text", ...) creates a text element in the SVG namespace.
    const t = mk("text", { x, y, class: cls || "dt", ...attrs }, parent) as SVGTextElement;
    t.textContent = text;

    return t;
  }

  function rr(x: number, y: number, w: number, h: number, r: number, cls: string): SVGRectElement {
    // SAFETY: mk("rect", ...) creates a rect element in the SVG namespace.
    return mk("rect", { x, y, width: w, height: h, rx: r, class: cls }) as SVGRectElement;
  }

  function dimH(
    x1: number,
    x2: number,
    y: number,
    e1: number | null,
    e2: number | null,
    label: string,
    o: DwDimOptions = {},
  ): void {
    const ends: Array<readonly [number, number | null]> = [
      [x1, e1],
      [x2, e2],
    ];

    for (const [x, e] of ends) {
      if (e == null) continue;
      const s = Math.sign(y - e) || 1;
      mk("line", { x1: x, y1: e + s * 3, x2: x, y2: y + s * 5, class: "ext" });
    }

    if (x2 - x1 >= 28) {
      mk("line", { x1, y1: y, x2, y2: y, class: "dl", "marker-start": arrow, "marker-end": arrow });
    } else {
      mk("line", { x1: x1 - 13, y1: y, x2: x1, y2: y, class: "dl", "marker-end": arrow });
      mk("line", { x1: x2 + 13, y1: y, x2: x2, y2: y, class: "dl", "marker-end": arrow });
      mk("line", { x1, y1: y, x2, y2: y, class: "dl" });
    }

    tx((x1 + x2) / 2 + (o.dx || 0), (o.below ? y + 13 : y - 4) + (o.dy || 0), label, o.c || "dt", {
      "text-anchor": "middle",
    });
  }

  function dimV(
    y1: number,
    y2: number,
    x: number,
    e1: number | null,
    e2: number | null,
    label: string,
    o: DwDimOptions = {},
  ): void {
    const ends: Array<readonly [number, number | null]> = [
      [y1, e1],
      [y2, e2],
    ];

    for (const [y, e] of ends) {
      if (e == null) continue;
      const s = Math.sign(x - e) || 1;
      mk("line", { x1: e + s * 3, y1: y, x2: x + s * 5, y2: y, class: "ext" });
    }

    if (y2 - y1 >= 28) {
      mk("line", { x1: x, y1, x2: x, y2, class: "dl", "marker-start": arrow, "marker-end": arrow });
    } else {
      mk("line", { x1: x, y1: y1 - 13, x2: x, y2: y1, class: "dl", "marker-end": arrow });
      mk("line", { x1: x, y1: y2 + 13, x2: x, y2, class: "dl", "marker-end": arrow });
      mk("line", { x1: x, y1, x2: x, y2, class: "dl" });
    }

    const c = (y1 + y2) / 2;

    if (o.side) {
      const right = o.side === "r";
      tx(right ? x + 6 : x - 6, c + 4, label, o.c || "dt", { "text-anchor": right ? "start" : "end" });
    } else {
      tx(x - 5, c, label, o.c || "dt", {
        "text-anchor": "middle",
        transform: `rotate(-90 ${x - 5} ${c})`,
      });
    }
  }

  function callout(
    px: number,
    py: number,
    ex: number,
    ey: number,
    label: string,
    dir?: number,
    c?: string,
  ): void {
    const s = dir || (ex >= px ? 1 : -1);
    mk("circle", { cx: px, cy: py, r: 1.8, class: "dot" });
    mk("polyline", { points: `${px},${py} ${ex},${ey} ${ex + s * 10},${ey}`, class: "lead" });
    tx(ex + s * 14, ey + 4, label, c || "dt", { "text-anchor": s > 0 ? "start" : "end" });
  }

  function rad(cornerX: number, cornerY: number, r: number, corner: string, label: string, len: number): void {
    const sx = corner.includes("l") ? -1 : 1;
    const sy = corner.includes("t") ? -1 : 1;
    const ox = cornerX - sx * r;
    const oy = cornerY - sy * r;
    const px = ox + sx * r * Math.SQRT1_2;
    const py = oy + sy * r * Math.SQRT1_2;
    callout(px, py, px + sx * len, py + sy * len, label, sx);
  }

  function nb(x: number, y: number, n: number): void {
    mk("rect", { x: x - 6, y: y - 6, width: 12, height: 12, class: "nb" });
    tx(x, y + 3.5, String(n), "nbt", { "text-anchor": "middle" });
  }

  function slotLabel(x: number, y: number, w: number, h: number, label: string, align?: "l" | "c"): void {
    tx(align === "l" ? x + 6 : x + w / 2, y + h / 2 + 3.2, label, "sl", {
      "text-anchor": align === "l" ? "start" : "middle",
    });
  }

  function title(x: number, y: number, text: string, sub?: string): void {
    tx(x, y, text, "vt", { "text-anchor": "middle" });

    if (sub) tx(x, y + 14, sub, "dts", { "text-anchor": "middle" });
  }

  function notes(list: readonly DwNote[]): void {
    const NX = 50;
    const NY = 58;
    tx(NX, NY, "NOTES:", "nth");
    tx(NX + 62, NY, "(UNLESS OTHERWISE SPECIFIED)", "nt");
    list.forEach(([n, text], i) => {
      const y = NY + 30 + i * 24;

      if (n) {
        nb(NX + 6, y - 4, n);
        tx(NX + 22, y, text, "nt");
      } else {
        tx(NX, y, text, "nt");
      }
    });
  }

  function table(x: number, y: number, titleText: string, rows: readonly DwTableRow[]): number {
    const widths = [40, 88, 96];
    const rowH = 17;
    tx(x, y - 8, titleText, "vt");
    const all: Array<readonly string[]> = [["Code", "Variable", "Value"], ...rows];
    all.forEach((row, i) => {
      let cx = x;
      row.forEach((cell, j) => {
        const w = widths[j] ?? 88;
        mk("rect", { x: cx, y: y + i * rowH, width: w, height: rowH, class: "thin" });
        tx(cx + (j ? w / 2 : 6), y + i * rowH + 12, cell, i ? "tc" : "th", {
          "text-anchor": j ? "middle" : "start",
        });
        cx += w;
      });
    });

    return y + all.length * rowH + 36;
  }

  function detailRef(cx: number, cy: number, r: number, label: string, lx: number, ly: number): void {
    mk("circle", { cx, cy, r, class: "ph" });
    const a = Math.atan2(ly - cy, lx - cx);
    mk("line", { x1: cx + r * Math.cos(a), y1: cy + r * Math.sin(a), x2: lx, y2: ly, class: "lead" });
    tx(lx + (lx < cx ? -4 : 4), ly + 4, label, "dts", { "text-anchor": lx < cx ? "end" : "start" });
  }

  function xbox(x: number, y: number, w: number, h: number): void {
    mk("rect", { x, y, width: w, height: h, class: "thin" });
    mk("path", { d: `M${x},${y} l${w},${h} M${x + w},${y} l${-w},${h}`, class: "thin" });
  }

  // defs: unique arrow marker + 45° hatch, then the sheet border.
  const defs = mk("defs", {});

  const marker = mk(
    "marker",
    {
      id: `ar${uid}`,
      viewBox: "0 0 10 10",
      refX: 10,
      refY: 5,
      markerWidth: 7,
      markerHeight: 7,
      orient: "auto-start-reverse",
      markerUnits: "userSpaceOnUse",
    },
    defs,
  );

  mk("path", { d: "M0,1.7 L10,5 L0,8.3 z", class: "arrow" }, marker);

  const pattern = mk(
    "pattern",
    { id: `hat${uid}`, width: 5, height: 5, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
    defs,
  );

  mk("line", { x1: 0, y1: 0, x2: 0, y2: 5, class: "hl" }, pattern);
  rr(20, 20, sheetWidth - 40, 1020, 16, "border");

  return {
    arrow,
    hatch,
    mk,
    tx,
    rr,
    dimH,
    dimV,
    callout,
    rad,
    nb,
    slotLabel,
    title,
    notes,
    table,
    detailRef,
    xbox,
  };
}
