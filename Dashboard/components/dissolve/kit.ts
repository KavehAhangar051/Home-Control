/**
 * Shared helpers of the dissolve web components, from dissolve (dissolve-ui). This file is yours.
 * Curves, springs, a disposal scope, theme tokens, and small DOM and canvas helpers. Nothing here
 * touches the DOM at import, so it is safe during server rendering.
 */

import { getDisplayDpr, subscribeDisplayDpr } from "@/lib/gpuDisplay";
import { createBezierLut } from "@/lib/gpuLut";

/* ---------- environment ---------- */

/** Reads the explicit dashboard motion preference for imperative animation cores. */
export const reducedMotion = () =>
  typeof document !== "undefined" && document.documentElement.dataset.dashboardMotion === "reduced";

/** A haptic where the browser has one (Android Chrome). Silent elsewhere and before the first tap. */
export function vibrate(pattern: number | number[]) {
  if (typeof navigator === "undefined" || !navigator.userActivation?.hasBeenActive) return;
  navigator.vibrate?.(pattern);
}

/**
 * Adds a stylesheet once per document, keyed by id. Components ship their base CSS this way, with
 * :where() selectors so any class of yours wins over it.
 */
export function injectStyle(id: string, css: string) {
  if (typeof document === "undefined") return;
  const existing = document.getElementById(id);

  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;

    return;
  }

  const s = document.createElement("style");
  s.id = id;
  s.textContent = css;
  document.head.appendChild(s);
}

/** A dissolve theme token (--dissolve-<name>, see theme.css) as resolved on node, or the fallback. */
export function token(node: Element, name: string, fallback: string) {
  return getComputedStyle(node).getPropertyValue(`--dissolve-${name}`).trim() || fallback;
}

let colorProbe: HTMLSpanElement | null = null;

/**
 * Resolves any CSS color expression (including nested `var(--dissolve-*)` chains,
 * `color-mix()`, or `oklch()`) on `host` into a Canvas 2D-safe computed color string.
 */
export function resolveCssColor(host: Element, cssColor: string, fallback: string): string {
  const trimmed = cssColor.trim();

  if (!trimmed) return fallback;

  if (!trimmed.includes("var(") && !trimmed.includes("color-mix(")) return trimmed;

  if (!colorProbe) {
    colorProbe = document.createElement("span");
    colorProbe.style.cssText =
      "position:absolute;visibility:hidden;pointer-events:none;contain:strict;";
  }

  colorProbe.style.color = "";
  colorProbe.style.color = trimmed;
  host.append(colorProbe);
  const resolved = getComputedStyle(colorProbe).color;
  colorProbe.remove();

  return resolved || fallback;
}

/** Resolves `--dissolve-<name>` on `host` into a Canvas 2D-safe computed color string. */
export function resolveTokenColor(host: Element, name: string, fallback: string): string {
  return resolveCssColor(host, `var(--dissolve-${name}, ${fallback})`, fallback);
}

/** The font family node renders with, for text drawn on a canvas. */
export const fontOf = (node: Element) =>
  getComputedStyle(node).fontFamily || "system-ui, sans-serif";

const themeListeners = new Set<() => void>();
let themeObserver: MutationObserver | null = null;
let themeMedia: MediaQueryList | null = null;
let themeRaf = 0;

function flushThemeListeners() {
  themeRaf = 0;

  for (const listener of themeListeners) {
    listener();
  }
}

function scheduleThemeFlush() {
  if (themeRaf || themeListeners.size === 0) return;
  themeRaf = requestAnimationFrame(flushThemeListeners);
}

function detachSharedThemeWatchers() {
  if (themeListeners.size > 0) return;
  themeObserver?.disconnect();
  themeObserver = null;
  themeMedia?.removeEventListener("change", scheduleThemeFlush);
  themeMedia = null;

  if (themeRaf) {
    cancelAnimationFrame(themeRaf);
    themeRaf = 0;
  }
}

/**
 * Calls fn (coalesced to one animation frame) when the theme may have changed: the system color
 * scheme, or a class, data-theme or style change on <html>. Shares one observer across all mounted
 * dissolve components and auto-cleans up when the last scope disposes.
 */
export function onThemeChange(sc: Scope, fn: () => void) {
  const guarded = () => {
    if (sc.alive) fn();
  };

  themeListeners.add(guarded);

  if (!themeObserver) {
    themeObserver = new MutationObserver(scheduleThemeFlush);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    themeMedia = matchMedia("(prefers-color-scheme: dark)");
    themeMedia.addEventListener("change", scheduleThemeFlush);
  }

  sc.onDispose(() => {
    themeListeners.delete(guarded);
    detachSharedThemeWatchers();
  });
}

/**
 * Calls fn when the native display DPR changes (e.g., dragging the window between a 1080p 1x
 * monitor and a HiDPI/4K display), sharing the single root observer.
 */
export function onDisplayChange(sc: Scope, fn: (dpr: number) => void) {
  const unsub = subscribeDisplayDpr((dpr) => {
    if (sc.alive) fn(dpr);
  });

  sc.onDispose(unsub);
}

let probe: CanvasRenderingContext2D | null = null;

/** Any CSS color (hex, rgb(), hsl(), oklch()...) as [r, g, b, a], 0..255 and 0..1. */
export function rgbOf(color: string): [number, number, number, number] {
  probe ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext(
    "2d",
    { willReadFrequently: true },
  )!;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;

  return [r, g, b, a / 255];
}

/* ---------- props ---------- */

/** Props once their defaults are applied: every defaulted key is set. */
export type Resolved<P, D> = Omit<P, keyof D> & {
  [K in keyof D & keyof P]-?: Exclude<P[K], undefined>;
};

/**
 * The props of a component instance over its defaults. update() takes a partial set, where an
 * undefined value puts the default back, and returns the names whose value changed.
 */
export function propsOf<P extends object, D extends Partial<P>>(defaults: D, initial: P) {
  let raw: Partial<P> = { ...initial };

  const resolve = () => {
    const out = { ...defaults };

    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined) Object.assign(out, { [key]: value });
    }

    // SAFETY: defaults and raw are constrained to P; defined own properties from raw complete the defaulted P shape.
    return out as Resolved<P, D>;
  };

  const box = {
    current: resolve(),
    update(next: Partial<P>) {
      raw = { ...raw, ...next };
      const previous = new Map<string, unknown>(Object.entries(box.current));
      box.current = resolve();
      const current = new Map<string, unknown>(Object.entries(box.current));
      const changed = new Set<keyof P>();

      for (const key of new Set([...previous.keys(), ...current.keys()])) {
        if (previous.get(key) !== current.get(key)) {
          // SAFETY: Object.entries enumerates own string keys of the typed P props snapshot.
          changed.add(key as keyof P);
        }
      }

      return changed;
    },
  };

  return box;
}

/* ---------- curves ---------- */

export type Ease = (t: number) => number;

export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  return createBezierLut(x1, y1, x2, y2);
}

/** iOS sheet curve, the dissolve default. */
export const CALM = bezier(0.32, 0.72, 0, 1);

/** SplitButton SOFT. */


/** Reanimated withTiming default. */




/* ---------- numbers and colors ---------- */

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** Stable pseudo random 0..1 from two integers (the native motion.ts hash). */
export const hash = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;

  return x - Math.floor(x);
};

/** '#RRGGBB' to [r, g, b], 0..255. */
/** Blend of two '#RRGGBB' colors, as an rgb() string. */


/* ---------- lifetime ---------- */

/** Anything with a done promise that can be cut short (an engine burst). */
type Cancelable = { done: Promise<unknown>; cancel: () => void };

/** Timers, frames and bursts of one mounted component. dispose() stops all of it. */
export type Scope = {
  alive: boolean;
  /** Resolves after ms, never once the scope is disposed. */
  wait: (ms: number) => Promise<void>;
  track: <T extends Cancelable>(h: T) => T;
  onDispose: (fn: () => void) => void;
  dispose: () => void;
};

export function scope(): Scope {
  const timers = new Set<ReturnType<typeof setTimeout>>(),
    handles = new Set<Cancelable>(),
    fns: (() => void)[] = [];

  const sc: Scope = {
    alive: true,
    wait: (ms) =>
      new Promise((res) => {
        const t = setTimeout(() => {
          timers.delete(t);

          if (sc.alive) res();
        }, ms);

        timers.add(t);
      }),
    track(h) {
      handles.add(h);
      h.done.then(() => handles.delete(h));

      return h;
    },
    onDispose(fn) {
      fns.push(fn);
    },
    dispose() {
      if (!sc.alive) return;
      sc.alive = false;
      timers.forEach(clearTimeout);
      handles.forEach((h) => {
        h.cancel();
      });
      fns.forEach((f) => {
        f();
      });
    },
  };

  return sc;
}

export type Spring = { stiffness?: number; damping?: number; mass?: number; eps?: number };

export type Value = {
  v: number;
  vel: number;
  set: (x: number) => void;
  /** A timed curve. Resolves true at the end, false when a newer animation took over. */
  to: (to: number, ms: number, ease?: Ease, delay?: number) => Promise<boolean>;
  /** A damped spring (semi implicit Euler, small fixed steps). */
  spring: (to: number, cfg?: Spring) => Promise<boolean>;
};

/** An animated number. A newer animation supersedes the running one. onChange runs every frame. */
export function value(sc: Scope, v0: number, onChange: () => void): Value {
  let id = 0;

  const a: Value = {
    v: v0,
    vel: 0,
    set(x) {
      id++;
      a.v = x;
      a.vel = 0;
      onChange();
    },
    to(to, ms, ease = CALM, delay = 0) {
      const my = ++id,
        from = a.v;

      return new Promise((res) => {
        const t0 = performance.now() + delay;
        let lastT = t0;

        const f = (now: number) => {
          if (my !== id) return res(false);

          if (!sc.alive) return;

          if (now < t0) return void requestAnimationFrame(f);
          const k = ms > 0 ? Math.min(1, (now - t0) / ms) : 1;
          const prev = a.v;
          a.v = from + (to - from) * ease(k);
          const dt = (now - lastT) / 1000;
          a.vel = dt > 0 ? (a.v - prev) / dt : 0;
          lastT = now;
          onChange();

          if (k < 1) requestAnimationFrame(f);
          else {
            a.vel = 0;
            res(true);
          }
        };

        requestAnimationFrame(f);
      });
    },
    spring(to, { stiffness = 260, damping = 31, mass = 1, eps = 0.02 } = {}) {
      const my = ++id;

      return new Promise((res) => {
        let last = performance.now();

        const f = (now: number) => {
          if (my !== id) return res(false);

          if (!sc.alive) return;
          let dt = Math.min(0.064, (now - last) / 1000);
          last = now;

          while (dt > 0) {
            const h = Math.min(1 / 480, dt);
            a.vel += ((-stiffness * (a.v - to) - damping * a.vel) / mass) * h;
            a.v += a.vel * h;
            dt -= h;
          }

          if (Math.abs(a.v - to) < eps && Math.abs(a.vel) < eps * 10) {
            a.v = to;
            a.vel = 0;
            onChange();

            return res(true);
          }

          onChange();
          requestAnimationFrame(f);
        };

        requestAnimationFrame(f);
      });
    },
  };

  return a;
}

/* ---------- DOM ---------- */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  html = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);

  if (cls) e.className = cls;

  if (html) e.innerHTML = html;

  return e;
}



export const rectOf = (node: Element) => {
  const r = node.getBoundingClientRect();

  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** rectOf with the canvas itself as the source: what play() takes for a canvas already on screen. */

export const frame = () => new Promise<number>(requestAnimationFrame);

/** Tracks whether node is on screen. on: the current state; shown() resolves once it is. */
function onScreen(sc: Scope, node: Element, onChange?: (on: boolean) => void) {
  let waiting: (() => void)[] = [];

  const st = {
    on: true,
    shown: () => (st.on ? Promise.resolve() : new Promise<void>((res) => waiting.push(res))),
  };

  const io = new IntersectionObserver(([e]) => {
    st.on = e.isIntersecting;

    if (st.on) {
      waiting.forEach((res) => {
        res();
      });
      waiting = [];
    }

    onChange?.(st.on);
  });

  io.observe(node);
  sc.onDispose(() => io.disconnect());

  return st;
}



/** rAF loop that sleeps while the node is off screen or while active() is false. kick() wakes it. */
export function loop(sc: Scope, node: Element, fn: (now: number) => void, active = () => true) {
  let raf = 0;

  const tick = (now: number) => {
    raf = 0;

    if (!sc.alive) return;
    fn(now);

    if (seen.on && active()) raf = requestAnimationFrame(tick);
  };

  const kick = () => {
    if (!raf && sc.alive) raf = requestAnimationFrame(tick);
  };

  const seen = onScreen(sc, node, (on) => on && kick());
  kick();
  sc.onDispose(() => cancelAnimationFrame(raf));

  return { kick };
}

/* ---------- canvas ---------- */

export function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Words of text broken into lines no wider than maxW, in the context's current font. */


/** str, cut with an ellipsis to fit maxW in the context's current font. */


/* ---------- DOM capture ---------- */

const radiusOf = (v: string, w: number, h: number, s: number) => {
  const n = parseFloat(v) || 0;

  return Math.min(v.endsWith("%") ? (n / 100) * Math.min(w, h) : n * s, w / 2, h / 2);
};

const painted = (c: string) => c !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(c);

/**
 * A canvas replica of node as it looks now, at its on screen size, for the grain engine:
 * backgrounds, borders, text, images, canvases and inline SVG (no shadows, gradients or pseudo
 * elements). The node's own opacity is ignored, so a node kept hidden for its entrance captures
 * as it will show. Returns what play() and morph() take: { source, x, y, w, h }.
 */
async 