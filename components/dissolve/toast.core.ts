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
  fit,
  fontOf,
  frame,
  injectStyle,
  propsOf,
  rectOf,
  reducedMotion as osReducedMotion,
  resolveCssColor,
  resolveTokenColor,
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
  /** Time on screen before it leaves on its own, ms. Default 3600. 0 keeps it until tapped. */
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
  /** Toasts on screen at once; over it, the oldest leaves as dust. Default 3. */
  max?: number;
  /** Disable grain bursts when app-level animations are off (OS reduced motion is also checked). */
  reducedMotion?: boolean;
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
};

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
  width: min(368px, calc(100vw - 24px));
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
  max-width: 420px;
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
  margin-bottom: 8px;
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
  border-radius: 16px;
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
@media (prefers-reduced-motion: reduce) {
  :where(.dissolve-toast-slot) {
    transition: none;
  }
}
:where([data-dissolve="toast"][data-reduced] .dissolve-toast-slot) {
  transition: none;
}
`;

type Layout = {
  w: number;
  h: number;
  rtl: boolean;
  action: { x: number; y: number; w: number; h: number } | null;
};

function layoutOf(
  ctx: CanvasRenderingContext2D,
  w: number,
  o: ToastOptions,
  font: string,
  rtl: boolean,
): Layout {
  const h = o.message ? 64 : 48;
  if (!o.action) return { w, h, rtl, action: null };
  ctx.font = `600 13px ${font}`;
  const aw = Math.ceil(ctx.measureText(o.action.label).width) + 24;
  const ah = 30;
  const ax = rtl ? 12 : w - 12 - aw;
  return { w, h, rtl, action: { x: ax, y: (h - ah) / 2, w: aw, h: ah } };
}

type Look = { bg: string; fg: string; dot: string; radius: number; font: string };

function draw(
  ctx: CanvasRenderingContext2D,
  { w, h, rtl, action }: Layout,
  o: ToastOptions,
  k: Look,
) {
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
  const dotX = rtl ? w - 18 : 18;
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = k.fg;
  ctx.beginPath();
  ctx.arc(dotX, h / 2, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = k.dot;
  ctx.beginPath();
  ctx.arc(dotX, h / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  // Title & optional message
  const align: CanvasTextAlign = rtl ? "right" : "left";
  const tx = rtl ? w - 34 : 34;
  const maxW = rtl
    ? tx - (action ? action.x + action.w + 12 : 14)
    : (action ? action.x - 12 : w - 14) - tx;

  ctx.font = `600 13.5px ${k.font}`;
  drawText(
    fit(ctx, o.title, Math.max(40, maxW)),
    tx,
    o.message ? h / 2 - 3 : h / 2 + 5,
    13.5,
    600,
    1,
    align,
  );

  if (o.message) {
    ctx.font = `400 12px ${k.font}`;
    drawText(fit(ctx, o.message, Math.max(40, maxW)), tx, h / 2 + 15, 12, 400, 0.76, align);
  }

  // Optional trailing action pill
  if (action && o.action) {
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = k.fg;
    rr(ctx, action.x, action.y, action.w, action.h, action.h / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    drawText(o.action.label, action.x + action.w / 2, action.y + 19.5, 12.5, 600, 1, "center");
  }
}

type Item = {
  id: number;
  o: ToastOptions;
  slot: HTMLElement;
  gone: boolean;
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

  const skipMotion = () => p().reducedMotion || osReducedMotion();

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
    const o: ToastOptions = typeof input === "string" ? { title: input } : input;
    const id = next++;
    if (!sc.alive || !o.title.trim()) return id;

    const w = Math.max(220, Math.round(host.clientWidth || Math.min(368, window.innerWidth - 24)));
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
      radius: parseFloat(cs.borderTopLeftRadius) || 16,
      font,
    };

    const probeCtx = probe.getContext("2d");
    if (!probeCtx) {
      slot.remove();
      return id;
    }

    const L = layoutOf(probeCtx, w, o, font, rtl);
    const card = snapshot(w, L.h, (ctx) => draw(ctx, L, o, look));
    card.className = cls;
    Object.assign(card.style, {
      width: `${w}px`,
      height: `${L.h}px`,
      opacity: "0",
      backgroundColor: "transparent",
    });
    probe.replaceWith(card);
    const srText = [o.title, o.message].filter(Boolean).join(" — ");
    const sr = el("span", "dissolve-toast-sr");
    sr.setAttribute("role", tone === "error" ? "alert" : "status");
    sr.setAttribute("aria-live", tone === "error" ? "assertive" : "polite");
    sr.setAttribute("aria-atomic", "true");
    sr.textContent = srText;
    slot.append(sr);

    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute(
      "aria-label",
      o.action
        ? `${srText} — کلید Enter برای ${o.action.label}، کلید Escape برای بستن`
        : `${srText} — کلیک یا کلید Escape برای بستن`,
    );

    const defaultDuration = o.action ? 7000 : tone === "error" ? 6000 : 3600;
    const totalMs = o.duration ?? defaultDuration;
    let hovered = false;
    let focused = false;
    let entered = false;

    const it: Item = {
      id,
      o,
      slot,
      gone: false,
      timer: undefined,
      remaining: totalMs,
      startedAt: 0,
      async leave() {
        if (it.gone) return;
        it.gone = true;
        clearTimeout(it.timer);
        it.timer = undefined;
        const r = rectOf(card);
        card.style.opacity = "0";
        if (!skipMotion()) {
          try {
            const { play } = await import("./engine");
            await sc.track(
              play({ source: card, ...r, preset: o.exit ?? "dust", duration: 1100, fixed }),
            ).done;
          } catch {
            // Keep closing the toast if the optional animation chunk cannot be loaded.
          }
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

    card.addEventListener("pointerenter", () => {
      hovered = true;
      pauseTimer();
    });
    card.addEventListener("pointerleave", () => {
      hovered = false;
      resumeTimer();
    });
    card.addEventListener("focus", () => {
      focused = true;
      pauseTimer();
    });
    card.addEventListener("blur", () => {
      focused = false;
      resumeTimer();
    });

    card.addEventListener("click", (e) => {
      const b = card.getBoundingClientRect();
      const s = b.width / card.offsetWidth || 1;
      const x = (e.clientX - b.left) / s;
      const y = (e.clientY - b.top) / s;
      const a = L.action;
      if (a && x >= a.x - 8 && x <= a.x + a.w + 8 && y >= a.y - 8 && y <= a.y + a.h + 8) {
        triggerAction();
      }
      void it.leave();
    });

    card.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (e.key === "Enter" && o.action) {
          triggerAction();
        }
        void it.leave();
      }
    });

    // Over the limit, the oldest leaves as dust instead of vanishing.
    const live = items.filter((x) => !x.gone);
    for (const old of live.slice(0, Math.max(0, live.length - p().max))) {
      void old.leave();
    }

    void (async () => {
      await frame();
      if (!sc.alive || it.gone) return;
      if (!skipMotion()) {
        try {
          const { play } = await import("./engine");
          await sc.track(
            play({
              source: card,
              ...rectOf(card),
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
      card.style.opacity = "1";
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
