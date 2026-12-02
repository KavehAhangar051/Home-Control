/**
 * Toast for the web, framework free, from dissolve (dissolve-ui). This file is yours.
 * The React provider (toast.tsx) wraps it; it also runs on its own:
 *
 *   const toasts = createToast(document.body.appendChild(document.createElement('div')));
 *   toasts.show({ title: 'Message deleted', action: { label: 'Undo', onPress: restore } });
 *
 * A stack of toasts that arrive in grains ('gather') and leave as dust ('dust'). Each card is
 * drawn on a DPR canvas, so the snapshot handed to the grain engine is pixel-exact. Adapted for
 * this dashboard to default to the bottom-right corner with full Persian RTL canvas alignment,
 * mobile bottom-dock clearance, semantic tones, and `animationsEnabled` reduced-motion gating.
 */
import type { DissolvePreset } from "./engine";
import { snapshot } from "./engine.snapshot";
import {
  el,
  fontOf,
  frame,
  injectStyle,
  propsOf,
  rectOf,
  reducedMotion as dashboardMotionReduced,
  resolveCssColor,
  resolveTokenColor,
  rgbOf,
  rr,
  scope,
} from "./kit";

export type ToastTone = "default" | "neutral" | "info" | "success" | "warning" | "error";

export type ToastPosition =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left"
  | "top-center";

export type ToastAction = {
  label: string;
  onPress?: () => void;
  /** Alias for onPress for ergonomic compatibility with React click handlers. */
  onClick?: () => void;
};

export type ToastOptions = {
  title: string;
  message?: string;
  tone?: ToastTone;
  /** A single action, typically Undo. The toast leaves as dust after it runs. */
  action?: ToastAction;
  /** Time on screen before it leaves on its own, ms. Default 2400 (3400 error, 4200 action). 0 keeps it until dismissed. */
  duration?: number;
  /** Entrance grain variant. Default 'gather'. */
  enter?: DissolvePreset | (string & {});
  /** Exit grain variant. Default 'dust'. */
  exit?: DissolvePreset | (string & {});
};

export type ToastProps = {
  /** Corner or edge anchor for the stack. Default 'bottom-right'. */
  position?: ToastPosition;
  /** Distance from the bottom edge (px) when bottom-anchored. Default 20. */
  bottom?: number;
  /** Distance from the right/left side edge (px). Default 20. */
  inset?: number;
  /** Distance from the top edge (px) when top-anchored (passing top alone switches to top-center). */
  top?: number;
  /** Toasts on screen at once; over it, the oldest non-expanded toast leaves as dust. Default 3. */
  max?: number;
  /** Disable motion when the dashboard-level animation preference is off. */
  reducedMotion?: boolean;
  /** Keep lightweight CSS toast motion while skipping the full-viewport grain/WebGL burst. */
  disableGrain?: boolean;
  /** Card classes (background, text color, radius, shadow). */
  cardClassName?: string;
};

export type ToastInstance = {
  /** Shows a toast, returns its numeric id. */
  show: (o: ToastOptions | string) => number;
  /** Sends a toast away as dust. */
  hide: (id: number) => void;
  /** Clears every active toast immediately. */
  clear: () => void;
  update: (props: Partial<ToastProps>) => void;
  destroy: () => void;
};

const DEFAULTS = {
  bottom: 20,
  inset: 20,
  max: 3,
  reducedMotion: false,
  disableGrain: false,
};

const COMPACT_WIDTH = 340;
const MORE_LABEL = "بیشتر";
const CLOSE_LABEL = "بستن";

const DOT: Record<ToastTone, [string, string, string?]> = {
  default: ["muted", "rgb(142 142 147)"],
  neutral: ["muted", "rgb(142 142 147)"],
  info: ["accent", "rgb(59 130 246)", "--info"],
  success: ["success", "rgb(52 199 89)"],
  warning: ["chart-3", "rgb(245 158 11)", "--warning"],
  error: ["danger", "rgb(255 59 48)"],
};

const CSS = `
:where([data-dissolve="toast"]) {
  position: fixed;
  z-index: 120;
  width: min(340px, calc(100vw - 24px));
  display: flex;
  flex-direction: column;
  pointer-events: none;
  transform: translate3d(0, 0, 0);
  backface-visibility: hidden;
}
:where([data-dissolve="toast"][data-pos="bottom-right"]) {
  right: var(--dissolve-toast-inset, 20px);
  bottom: var(--dissolve-toast-bottom, 20px);
  left: auto;
  top: auto;
}
:where([data-dissolve="toast"][data-pos="bottom-left"]) {
  left: var(--dissolve-toast-inset, 20px);
  bottom: var(--dissolve-toast-bottom, 20px);
  right: auto;
  top: auto;
}
:where([data-dissolve="toast"][data-pos="top-right"]) {
  right: var(--dissolve-toast-inset, 20px);
  top: var(--dissolve-toast-top, 20px);
  left: auto;
  bottom: auto;
}
:where([data-dissolve="toast"][data-pos="top-left"]) {
  left: var(--dissolve-toast-inset, 20px);
  top: var(--dissolve-toast-top, 20px);
  right: auto;
  bottom: auto;
}
:where([data-dissolve="toast"][data-pos="top-center"]) {
  top: var(--dissolve-toast-top, 56px);
  left: 12px;
  right: 12px;
  bottom: auto;
  max-width: 380px;
  width: auto;
  margin: 0 auto;
}
@media (max-width: 767px) {
  :where([data-dissolve="toast"][data-pos="bottom-right"]),
  :where([data-dissolve="toast"][data-pos="bottom-left"]) {
    bottom: max(var(--dissolve-toast-bottom, 20px), 92px);
  }
  :where([data-dissolve="toast"][data-pos="bottom-right"]) {
    right: 12px;
  }
  :where([data-dissolve="toast"][data-pos="bottom-left"]) {
    left: 12px;
  }
}
:where(.dissolve-toast-slot) {
  margin-bottom: 6px;
  transition: height .32s cubic-bezier(0.32, 0.72, 0, 1), margin .32s cubic-bezier(0.32, 0.72, 0, 1);
}
:where([data-dissolve="toast"][data-pos^="bottom"] .dissolve-toast-slot:last-child) {
  margin-bottom: 0;
}
:where(.dissolve-toast-slot[data-gone]) {
  height: 0 !important;
  margin-bottom: 0 !important;
}
:where(.dissolve-toast-card) {
  display: block;
  border-radius: 14px;
  cursor: pointer;
  pointer-events: auto;
  background-color: var(--dissolve-primary, rgb(28 28 30));
  color: var(--dissolve-primary-foreground, rgb(255 255 255));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.24);
  -webkit-user-select: none;
  user-select: none;
  outline: none;
  transform: translate3d(0, 0, 0);
  backface-visibility: hidden;
  transition: opacity .2s cubic-bezier(0.2, 0, 0, 1);
}
:where(.dissolve-toast-card:focus-visible) {
  outline: 2px solid var(--dissolve-accent, currentColor);
  outline-offset: 2px;
}
:where(.dissolve-toast-sr) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
:where([data-dissolve="toast"][data-reduced] .dissolve-toast-slot),
:where([data-dissolve="toast"][data-reduced] .dissolve-toast-card) {
  transition: none;
}
`;

type HitBox = { x: number; y: number; w: number; h: number };

type Layout = {
  w: number;
  h: number;
  rtl: boolean;
  expanded: boolean;
  hasOverflow: boolean;
  titleOverflow: boolean;
  messageOverflow: boolean;
  textLeft: number;
  textRight: number;
  titleLines: string[];
  messageLines: string[];
  dividerY: number;
  action: HitBox | null;
  more: HitBox | null;
  close: HitBox | null;
};

function compactLine(text: string): string {
  return text.replace(/\r?\n+/g, " ").trim();
}

/**
 * Wraps multi-paragraph text to fit maxW on canvas, breaking overly long tokens
 * (such as URLs) character-by-character so no text is ever truncated with ellipsis.
 */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const limit = Math.max(40, maxW);
  const out: string[] = [];
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");

  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.trim();

    if (!paragraph) continue;

    const words = paragraph.split(/\s+/);
    let current = "";

    const flushWordByChar = (word: string) => {
      let chunk = "";

      for (const ch of Array.from(word)) {
        const next = chunk + ch;

        if (chunk && ctx.measureText(next).width > limit) {
          out.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }

      current = chunk;
    };

    for (const word of words) {
      if (!current) {
        if (ctx.measureText(word).width <= limit) {
          current = word;
        } else {
          flushWordByChar(word);
        }

        continue;
      }

      const candidate = `${current} ${word}`;

      if (ctx.measureText(candidate).width <= limit) {
        current = candidate;
      } else {
        out.push(current);

        if (ctx.measureText(word).width <= limit) {
          current = word;
        } else {
          flushWordByChar(word);
        }
      }
    }

    if (current) out.push(current);
  }

  return out.length > 0 ? out : [text.trim()];
}

function hitTest(box: HitBox | null, x: number, y: number, padX = 3, padY = 6): boolean {
  return (
    box !== null &&
    x >= box.x - padX &&
    x <= box.x + box.w + padX &&
    y >= box.y - padY &&
    y <= box.y + box.h + padY
  );
}

function layoutOf(
  ctx: CanvasRenderingContext2D,
  w: number,
  o: ToastOptions,
  font: string,
  rtl: boolean,
  expanded: boolean,
): Layout {
  const pillH = 26;
  const edgePad = 10;
  const dotClearance = 30;
  const pillGap = 6;

  if (expanded) {
    const textLeft = rtl ? 14 : dotClearance;
    const textRight = rtl ? w - dotClearance : w - 14;
    const textMaxW = Math.max(80, textRight - textLeft);

    ctx.font = `600 13px ${font}`;
    const titleLines = wrapLines(ctx, o.title, textMaxW);

    let messageLines: string[] = [];

    if (o.message) {
      ctx.font = `400 12px ${font}`;
      messageLines = wrapLines(ctx, o.message, textMaxW);
    }

    const topPad = 12;
    const titleBlockH = titleLines.length * 20;
    const messageGap = messageLines.length > 0 ? 4 : 0;
    const messageBlockH = messageLines.length * 18;
    const dividerY = topPad + titleBlockH + messageGap + messageBlockH + 8;
    const footerY = dividerY + 8;
    const h = footerY + pillH + 10;

    ctx.font = `600 11.5px ${font}`;
    const closeW = Math.ceil(ctx.measureText(CLOSE_LABEL).width) + 20;
    const closeX = rtl ? edgePad : w - edgePad - closeW;
    const close: HitBox = { x: closeX, y: footerY, w: closeW, h: pillH };

    let action: HitBox | null = null;

    if (o.action) {
      const actionW = Math.ceil(ctx.measureText(o.action.label).width) + 20;
      const actionX = rtl ? close.x + close.w + pillGap : close.x - pillGap - actionW;
      action = { x: actionX, y: footerY, w: actionW, h: pillH };
    }

    return {
      w,
      h,
      rtl,
      expanded: true,
      hasOverflow: true,
      titleOverflow: false,
      messageOverflow: false,
      textLeft,
      textRight,
      titleLines,
      messageLines,
      dividerY,
      action,
      more: null,
      close,
    };
  }

  const h = o.message ? 54 : 40;
  const pillY = (h - pillH) / 2;

  let action: HitBox | null = null;

  if (o.action) {
    ctx.font = `600 11.5px ${font}`;
    const aw = Math.ceil(ctx.measureText(o.action.label).width) + 20;
    const ax = rtl ? edgePad : w - edgePad - aw;
    action = { x: ax, y: pillY, w: aw, h: pillH };
  }

  const availTextLeftNoMore = rtl ? (action ? action.x + action.w + 8 : 12) : dotClearance;
  const availTextRightNoMore = rtl ? w - dotClearance : action ? action.x - 8 : w - 12;
  const availWithoutMore = Math.max(40, availTextRightNoMore - availTextLeftNoMore);

  const singleTitle = compactLine(o.title);
  const singleMessage = o.message ? compactLine(o.message) : "";

  ctx.font = `600 12.5px ${font}`;
  const titleW = ctx.measureText(singleTitle).width;
  const titleNeedsMore = /\r|\n/.test(o.title) || titleW > availWithoutMore;

  let messageW = 0;
  let messageNeedsMore = false;

  if (o.message) {
    ctx.font = `400 11.5px ${font}`;
    messageW = ctx.measureText(singleMessage).width;
    messageNeedsMore = /\r|\n/.test(o.message) || messageW > availWithoutMore;
  }

  const hasOverflow = titleNeedsMore || messageNeedsMore;
  let more: HitBox | null = null;

  if (hasOverflow) {
    ctx.font = `600 11.5px ${font}`;
    const mw = Math.ceil(ctx.measureText(MORE_LABEL).width) + 18;

    const mx = rtl
      ? action
        ? action.x + action.w + pillGap
        : edgePad
      : action
        ? action.x - pillGap - mw
        : w - edgePad - mw;

    more = { x: mx, y: pillY, w: mw, h: pillH };
  }

  const textLeft = rtl
    ? more
      ? more.x + more.w + 8
      : action
        ? action.x + action.w + 8
        : 12
    : dotClearance;

  const textRight = rtl ? w - dotClearance : more ? more.x - 8 : action ? action.x - 8 : w - 12;
  const textMaxW = Math.max(36, textRight - textLeft);

  return {
    w,
    h,
    rtl,
    expanded: false,
    hasOverflow,
    titleOverflow: /\r|\n/.test(o.title) || titleW > textMaxW,
    messageOverflow: Boolean(o.message) && (/\r|\n/.test(o.message ?? "") || messageW > textMaxW),
    textLeft,
    textRight,
    titleLines: [singleTitle],
    messageLines: singleMessage ? [singleMessage] : [],
    dividerY: 0,
    action,
    more,
    close: null,
  };
}

type Look = { bg: string; fg: string; dot: string; radius: number; font: string };

function drawPill(
  ctx: CanvasRenderingContext2D,
  box: HitBox,
  label: string,
  k: Look,
  rtl: boolean,
  fillAlpha: number,
  borderAlpha = 0,
) {
  ctx.save();
  ctx.globalAlpha = fillAlpha;
  ctx.fillStyle = k.fg;
  rr(ctx, box.x, box.y, box.w, box.h, box.h / 2);
  ctx.fill();

  if (borderAlpha > 0) {
    ctx.globalAlpha = borderAlpha;
    ctx.strokeStyle = k.fg;
    ctx.lineWidth = 1;
    rr(ctx, box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1, Math.max(0, (box.h - 1) / 2));
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.font = `600 11.5px ${k.font}`;
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.fillStyle = k.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, box.x + box.w / 2, box.y + box.h / 2 + 0.5);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, L: Layout, o: ToastOptions, k: Look) {
  const { w, h, rtl, expanded, textLeft, textRight, action, more, close } = L;

  const drawText = (
    str: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    alpha: number,
    align: CanvasTextAlign,
  ) => {
    ctx.font = `${weight} ${size}px ${k.font}`;
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.globalAlpha = alpha;
    ctx.fillStyle = k.fg;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, x, y);
    ctx.globalAlpha = 1;
  };

  // Card background + subtle hairline rim for crisp separation across dark/light themes
  ctx.fillStyle = k.bg;
  rr(ctx, 0, 0, w, h, k.radius);
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = k.fg;
  ctx.lineWidth = 1;
  rr(ctx, 0.5, 0.5, w - 1, h - 1, Math.max(0, k.radius - 0.5));
  ctx.stroke();
  ctx.restore();

  // Status dot (leading side: right in RTL, left in LTR) with subtle contrast halo
  const dotX = rtl ? w - 16 : 16;
  const dotY = expanded ? 21 : h / 2;
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = k.fg;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = k.dot;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 3.5, 0, Math.PI * 2);
  ctx.fill();

  const align: CanvasTextAlign = rtl ? "right" : "left";
  const tx = rtl ? textRight : textLeft;

  if (expanded) {
    let cursorY = 12 + 14;

    for (const line of L.titleLines) {
      drawText(line, tx, cursorY, 13, 600, 1, align);
      cursorY += 20;
    }

    if (L.messageLines.length > 0) {
      cursorY += 4;

      for (const line of L.messageLines) {
        drawText(line, tx, cursorY, 12, 400, 0.82, align);
        cursorY += 18;
      }
    }

    // Subtle divider above footer controls
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = k.fg;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, L.dividerY + 0.5);
    ctx.lineTo(w - 12, L.dividerY + 0.5);
    ctx.stroke();
    ctx.restore();

    if (close) {
      drawPill(ctx, close, CLOSE_LABEL, k, rtl, 0.18, 0.24);
    }

    if (action && o.action) {
      drawPill(ctx, action, o.action.label, k, rtl, 0.14, 0.18);
    }

    return;
  }

  // Collapsed single-line preview: smooth edge fade instead of '...' ellipsis when overflowing
  const [bgR, bgG, bgB, bgA] = rgbOf(k.bg);
  const fadeW = Math.min(20, Math.max(10, (textRight - textLeft) * 0.22));

  const drawClippedLine = (
    str: string,
    y: number,
    size: number,
    weight: number,
    alpha: number,
    overflows: boolean,
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(textLeft, y - size - 4, Math.max(1, textRight - textLeft), size + 10);
    ctx.clip();
    drawText(str, tx, y, size, weight, alpha, align);

    if (overflows) {
      const grad = rtl
        ? ctx.createLinearGradient(textLeft, 0, textLeft + fadeW, 0)
        : ctx.createLinearGradient(textRight - fadeW, 0, textRight, 0);

      grad.addColorStop(rtl ? 0 : 1, `rgba(${bgR}, ${bgG}, ${bgB}, ${bgA})`);
      grad.addColorStop(rtl ? 1 : 0, `rgba(${bgR}, ${bgG}, ${bgB}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(rtl ? textLeft : textRight - fadeW, y - size - 4, fadeW, size + 10);
    }

    ctx.restore();
  };

  drawClippedLine(
    L.titleLines[0] ?? "",
    o.message ? h / 2 - 4 : h / 2 + 4.5,
    12.5,
    600,
    1,
    L.titleOverflow,
  );

  if (o.message && L.messageLines[0]) {
    drawClippedLine(L.messageLines[0], h / 2 + 13, 11.5, 400, 0.78, L.messageOverflow);
  }

  if (more) {
    drawPill(ctx, more, MORE_LABEL, k, rtl, 0.14, 0.22);
  }

  if (action && o.action) {
    drawPill(ctx, action, o.action.label, k, rtl, 0.16);
  }
}

type Item = {
  id: number;
  o: ToastOptions;
  slot: HTMLElement;
  gone: boolean;
  expanded: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  remaining: number;
  startedAt: number;
  leave: () => Promise<void>;
};

function resolveDotColor(probe: Element, tone: ToastTone): string {
  const [dissolveToken, fallback, cssVar] = DOT[tone] ?? DOT.default;

  if (cssVar) {
    const custom = getComputedStyle(probe).getPropertyValue(cssVar).trim();

    if (custom) return resolveCssColor(probe, custom, fallback);
  }

  return resolveTokenColor(probe, dissolveToken, fallback);
}

/** A toast stack in host, pinned to the bottom-right corner by default. */
export function isToastMessage(input: ToastOptions | string): input is string {
  return typeof input === "string";
}

export function createToast(host: HTMLElement, initial: ToastProps = {}): ToastInstance {
  injectStyle("dissolve-toast", CSS);
  const props = propsOf(DEFAULTS, initial);
  const p = () => props.current;
  const sc = scope();
  const items: Item[] = [];
  let next = 1;

  host.dataset.dissolve = "toast";
  host.setAttribute("role", "region");
  host.setAttribute("aria-label", "اعلان‌ها");

  const skipMotion = () => p().reducedMotion || dashboardMotionReduced();

  const place = () => {
    const cur = p();

    const effectivePosition: ToastPosition =
      cur.position ?? (cur.top !== undefined ? "top-center" : "bottom-right");

    host.dataset.pos = effectivePosition;
    host.toggleAttribute("data-reduced", skipMotion());
    host.style.setProperty("--dissolve-toast-bottom", `${cur.bottom}px`);
    host.style.setProperty("--dissolve-toast-inset", `${cur.inset}px`);

    if (cur.top !== undefined) {
      host.style.setProperty("--dissolve-toast-top", `${cur.top}px`);
    } else {
      host.style.removeProperty("--dissolve-toast-top");
    }
  };

  place();

  function show(input: ToastOptions | string) {
    const o: ToastOptions = isToastMessage(input) ? { title: input } : input;
    const id = next++;

    if (!sc.alive || !o.title.trim()) return id;

    const w = Math.max(
      220,
      Math.round(host.clientWidth || Math.min(COMPACT_WIDTH, window.innerWidth - 24)),
    );

    const fixed = getComputedStyle(host).position === "fixed";
    const rtl = getComputedStyle(host).direction === "rtl";

    // The card's CSS gives the colors and the radius; the canvas, drawn off the document so page
    // font smoothing does not thin its text, paints them.
    const cls = `dissolve-toast-card${p().cardClassName ? ` ${p().cardClassName}` : ""}`;
    const probe = el("canvas", cls);
    const slot = el("div", "dissolve-toast-slot");
    slot.append(probe);
    host.append(slot);

    const cs = getComputedStyle(probe);
    const font = fontOf(host);
    const tone: ToastTone = o.tone ?? "default";

    const look: Look = {
      bg: cs.backgroundColor,
      fg: cs.color,
      dot: resolveDotColor(probe, tone),
      radius: parseFloat(cs.borderTopLeftRadius) || 14,
      font,
    };

    const probeCtx = probe.getContext("2d");

    if (!probeCtx) {
      slot.remove();

      return id;
    }

    let currentLayout = layoutOf(probeCtx, w, o, font, rtl, false);

    const createCardCanvas = (layout: Layout, initialOpacity: string) => {
      const c = snapshot(w, layout.h, (ctx) => draw(ctx, layout, o, look));
      c.className = cls;
      Object.assign(c.style, {
        width: `${w}px`,
        height: `${layout.h}px`,
        opacity: initialOpacity,
        backgroundColor: "transparent",
        cursor: layout.expanded ? "default" : "pointer",
      });
      c.tabIndex = 0;
      c.setAttribute("role", layout.expanded ? "dialog" : "button");

      return c;
    };

    let currentCard = createCardCanvas(currentLayout, "0");
    probe.replaceWith(currentCard);

    const srText = [o.title, o.message].filter(Boolean).join(" — ");
    const sr = el("span", "dissolve-toast-sr");
    sr.setAttribute("role", tone === "error" ? "alert" : "status");
    sr.setAttribute("aria-live", tone === "error" ? "assertive" : "polite");
    sr.setAttribute("aria-atomic", "true");
    sr.textContent = srText;
    slot.append(sr);

    const syncAriaLabel = (cardEl: HTMLCanvasElement, layout: Layout) => {
      if (layout.expanded) {
        cardEl.setAttribute(
          "aria-label",
          o.action
            ? `${srText} — حالت بیشتر باز است؛ برای بستن روی ${CLOSE_LABEL} کلیک کنید یا Escape بزنید، Enter برای ${o.action.label}`
            : `${srText} — حالت بیشتر باز است؛ برای بستن روی ${CLOSE_LABEL} کلیک کنید یا Escape بزنید`,
        );

        return;
      }

      if (layout.more) {
        cardEl.setAttribute(
          "aria-label",
          `${srText} — روی ${MORE_LABEL} کلیک کنید یا کلید Space بزنید برای متن کامل، کلید Escape برای بستن`,
        );

        return;
      }

      cardEl.setAttribute(
        "aria-label",
        o.action
          ? `${srText} — کلید Enter برای ${o.action.label}، کلید Escape برای بستن`
          : `${srText} — کلیک یا کلید Escape برای بستن`,
      );
    };

    syncAriaLabel(currentCard, currentLayout);

    const defaultDuration = o.action ? 4200 : tone === "error" ? 3400 : 2400;
    const totalMs = o.duration ?? defaultDuration;
    let hovered = false;
    let focused = false;
    let entered = false;

    const it: Item = {
      id,
      o,
      slot,
      gone: false,
      expanded: false,
      timer: undefined,
      remaining: totalMs,
      startedAt: 0,
      async leave() {
        if (it.gone) return;
        it.gone = true;
        clearTimeout(it.timer);
        it.timer = undefined;
        const target = currentCard;
        const r = rectOf(target);
        target.style.opacity = "0";

        if (!skipMotion() && !p().disableGrain) {
          try {
            const { play } = await import("./engine");
            await sc.track(
              play({ source: target, ...r, preset: o.exit ?? "dust", duration: 1100, fixed }),
            ).done;
          } catch {
            // Keep closing the toast if the optional animation chunk cannot be loaded.
          }
        } else if (!skipMotion()) {
          await sc.wait(200);
        }

        if (!sc.alive) return;
        // The stack closes up smoothly (320 ms cubic-bezier).
        slot.style.height = `${slot.offsetHeight}px`;
        void slot.offsetHeight;
        slot.dataset.gone = "";
        await sc.wait(skipMotion() ? 0 : 330);
        slot.remove();
        const idx = items.indexOf(it);

        if (idx >= 0) items.splice(idx, 1);
      },
    };

    items.push(it);

    const pauseTimer = () => {
      if (it.timer === undefined) return;
      clearTimeout(it.timer);
      it.timer = undefined;
      it.remaining = Math.max(400, it.remaining - (performance.now() - it.startedAt));
    };

    const resumeTimer = () => {
      if (
        !entered ||
        it.gone ||
        it.expanded ||
        hovered ||
        focused ||
        it.remaining <= 0 ||
        it.timer !== undefined
      ) {
        return;
      }

      it.startedAt = performance.now();
      it.timer = setTimeout(() => {
        it.timer = undefined;
        void it.leave();
      }, it.remaining);
    };

    const triggerAction = () => {
      o.action?.onPress?.();
      o.action?.onClick?.();
    };

    const coordsOf = (cardEl: HTMLCanvasElement, e: MouseEvent) => {
      const b = cardEl.getBoundingClientRect();
      const s = b.width / cardEl.offsetWidth || 1;

      return { x: (e.clientX - b.left) / s, y: (e.clientY - b.top) / s };
    };

    const expand = () => {
      if (it.gone || it.expanded) return;
      it.expanded = true;
      clearTimeout(it.timer);
      it.timer = undefined;
      it.remaining = 0;

      const prevCard = currentCard;
      const prevH = prevCard.offsetHeight || currentLayout.h;
      const wasFocused = document.activeElement === prevCard;

      const measureCtx = document.createElement("canvas").getContext("2d");

      if (!measureCtx) return;

      const nextLayout = layoutOf(measureCtx, w, o, font, rtl, true);
      const nextCard = createCardCanvas(nextLayout, "1");
      syncAriaLabel(nextCard, nextLayout);
      bindCardEvents(nextCard);

      currentLayout = nextLayout;
      currentCard = nextCard;
      slot.dataset.expanded = "";

      if (skipMotion()) {
        prevCard.replaceWith(nextCard);
      } else {
        slot.style.height = `${prevH}px`;
        void slot.offsetHeight;
        prevCard.replaceWith(nextCard);
        slot.style.height = `${nextLayout.h}px`;
        void sc.wait(330).then(() => {
          if (sc.alive && !it.gone) {
            slot.style.height = "";
          }
        });
      }

      if (wasFocused) nextCard.focus({ preventScroll: true });
    };

    function bindCardEvents(cardEl: HTMLCanvasElement) {
      cardEl.addEventListener("pointerenter", () => {
        hovered = true;
        pauseTimer();
      });
      cardEl.addEventListener("pointerleave", () => {
        hovered = false;
        resumeTimer();
      });
      cardEl.addEventListener("focus", () => {
        focused = true;
        pauseTimer();
      });
      cardEl.addEventListener("blur", () => {
        focused = false;
        resumeTimer();
      });

      cardEl.addEventListener("pointermove", (e) => {
        if (!currentLayout.expanded) return;
        const { x, y } = coordsOf(cardEl, e);

        const overButton =
          hitTest(currentLayout.close, x, y) || hitTest(currentLayout.action, x, y);

        cardEl.style.cursor = overButton ? "pointer" : "default";
      });

      cardEl.addEventListener("click", (e) => {
        const { x, y } = coordsOf(cardEl, e);

        if (currentLayout.expanded) {
          if (hitTest(currentLayout.close, x, y)) {
            void it.leave();

            return;
          }

          if (hitTest(currentLayout.action, x, y)) {
            triggerAction();
            void it.leave();
          }

          return;
        }

        if (hitTest(currentLayout.more, x, y)) {
          expand();

          return;
        }

        if (hitTest(currentLayout.action, x, y)) {
          triggerAction();
        }

        void it.leave();
      });

      cardEl.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          void it.leave();

          return;
        }

        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();

          if (!currentLayout.expanded && currentLayout.more && (e.key === " " || !o.action)) {
            expand();

            return;
          }

          if (e.key === "Enter" && o.action) {
            triggerAction();
            void it.leave();

            return;
          }

          if (!currentLayout.expanded) {
            void it.leave();
          }
        }
      });
    }

    bindCardEvents(currentCard);

    // Over the limit, the oldest non-expanded toast leaves as dust instead of vanishing.
    const live = items.filter((x) => !x.gone);
    const excess = Math.max(0, live.length - p().max);

    if (excess > 0) {
      const evictable = live.filter((x) => !x.expanded && x.id !== id);

      for (const old of evictable.slice(0, excess)) {
        void old.leave();
      }
    }

    void (async () => {
      await frame();

      if (!sc.alive || it.gone) return;

      if (!skipMotion() && !p().disableGrain) {
        try {
          const { play } = await import("./engine");
          await sc.track(
            play({
              source: currentCard,
              ...rectOf(currentCard),
              preset: o.enter ?? "gather",
              direction: "in",
              duration: 900,
              fixed,
            }),
          ).done;
        } catch {
          // Keep the toast visible if the optional animation chunk cannot be loaded.
        }
      }

      if (!sc.alive || it.gone) return;
      currentCard.style.opacity = "1";
      entered = true;
      resumeTimer();
    })();

    return id;
  }

  return {
    show,
    hide: (id) => {
      void items.find((x) => x.id === id)?.leave();
    },
    clear: () => {
      for (const x of [...items]) {
        clearTimeout(x.timer);
        x.gone = true;
        x.slot.remove();
      }

      items.length = 0;
    },
    update(nextProps) {
      const changed = props.update(nextProps);

      if (
        changed.has("top") ||
        changed.has("bottom") ||
        changed.has("inset") ||
        changed.has("position") ||
        changed.has("reducedMotion")
      ) {
        place();
      }
    },
    destroy() {
      sc.dispose();

      for (const x of items) {
        clearTimeout(x.timer);
        x.slot.remove();
      }

      items.length = 0;
      delete host.dataset.dissolve;
      delete host.dataset.pos;
      delete host.dataset.reduced;
      host.removeAttribute("role");
      host.removeAttribute("aria-label");
      host.style.removeProperty("--dissolve-toast-top");
      host.style.removeProperty("--dissolve-toast-bottom");
      host.style.removeProperty("--dissolve-toast-inset");
    },
  };
}
