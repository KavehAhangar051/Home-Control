/**
 * Dissolve Toggle core engine, adapted from dissolve-ui (`toggle.core.ts`) to
 * preserve the dashboard's rounded-square track & thumb geometry.
 *
 * At rest the thumb is a solid rounded square. On flip, it breaks into a cloud
 * of grains (leading edge first) that flow across the track on a slight arc,
 * shrinking mid-flight and reassembling into the thumb in ~380 ms while the
 * track crossfades behind them. Supports both standalone interactive switches
 * (tap, horizontal swipe, keyboard) and render-only visual indicators nested
 * inside full-row/full-card dashboard toggles.
 */

import { getDisplayDpr } from "@/lib/gpuDisplay";
import { lookupSinPi } from "@/lib/gpuLut";
import {
  bezier,
  CALM,
  clamp,
  reducedMotion as dashboardMotionReduced,
  el,
  hash,
  injectStyle,
  loop,
  onDisplayChange,
  onThemeChange,
  propsOf,
  resolveCssColor,
  rgbOf,
  scope,
  token,
  vibrate,
} from "./kit";
import { capturePointer } from "@/lib/touch";
import { createToggleDitherTrack } from "./toggle-dither-track";

export const TOGGLE_SIZES = {
  xs: { width: 36, height: 20, inset: 3, radius: 7, thumbRadius: 4 },
  sm: { width: 44, height: 24, inset: 3, radius: 7, thumbRadius: 4 },
  md: { width: 44, height: 24, inset: 3, radius: 7, thumbRadius: 4 },
  lg: { width: 50, height: 28, inset: 4, radius: 8, thumbRadius: 5 },
} as const;

export type ToggleSize = keyof typeof TOGGLE_SIZES;

export type ToggleEffect = "combined" | "grain" | "block-fill" | "standard";

export type ToggleProps = {
  /** On or off (controlled). */
  value?: boolean;
  /** Initial state when uncontrolled. Default false. */
  defaultValue?: boolean;
  /** Called with the new state on every flip (interactive mode). */
  onValueChange?: (value: boolean) => void;
  /** Track size preset matching the dashboard's square toggles. Default 'md'. */
  size?: ToggleSize;
  /** Selects the thumb/track treatment. Defaults to the existing combined Dissolve effect. */
  effect?: ToggleEffect;
  /** A short vibration on every flip in interactive mode. Default true. */
  haptics?: boolean;
  /** Disables user interaction and dims the switch. Default false. */
  disabled?: boolean;
  /** Track fill when on. Default: dashboard primary accent token. */
  onColor?: string;
  /** Track fill when off. Default: dashboard surface/input token. */
  offColor?: string;
  /** Thumb & grain color when on (or both states if offThumbColor omitted). */
  thumbColor?: string;
  /** Thumb & grain color when off. Defaults to dashboard foreground token. */
  offThumbColor?: string;
  /** Forces the simple reduced-motion slide when dashboard animations are disabled. */
  reducedMotion?: boolean;
  /** When false, renders as a non-interactive indicator inside a parent button/toggle. Default true. */
  interactive?: boolean;
  /** Read by screen readers in interactive mode. */
  accessibilityLabel?: string;
};

export type ToggleInstance = {
  update: (props: Partial<ToggleProps>) => void;
  destroy: () => void;
};

const DEFAULTS = {
  defaultValue: false,
  size: "md" as const satisfies ToggleSize,
  effect: "combined" as const satisfies ToggleEffect,
  haptics: true,
  disabled: false,
  reducedMotion: false,
  interactive: true,
};

/**
 * Tuned Dissolve timing constants (ms) preserving the official choreography ratios
 * (~1.32x slower than the raw 380ms capsule baseline so the grain break, arc,
 * mid-flight shrink, and reassembly read clearly on compact 44x24 square switches).
 */
const STAGGER = 125;
const RUN = 340;
const GHOST_OUT = 105;
const THUMB_AT = 330;
const THUMB_IN = 120;
const FADE_AT = 395;
const FADE = 105;
const END = FADE_AT + FADE;
const TRACK = 390;
const DITHER_DELAY = 135;
const DITHER_RUN = 520;
const SLIDE = 260;

/** Mid-flight grain physics constants matching official Dissolve proportions. */
const SHRINK = 0.46;
const SCATTER = 4.2;
const ARC = 5.4;
const MAX_GRAINS = 64;
const PITCH = 0.175;
const OVERLAP = 1.28;
const SWIPE = 8;
const PAD = 10;

const THUMB_SHADOW =
  "0 3px 8px rgba(0, 0, 0, 0.16), 0 1px 1px rgba(0, 0, 0, 0.08), 0 0 0 0.5px rgba(0, 0, 0, 0.05)";

/** Leaves fast, lands soft: grains break off with intent instead of jumping. */
const FLOW = bezier(0.42, 0, 0.12, 1);

type RGBA = [number, number, number, number];

function relativeLuminance(rgb: RGBA): number {
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

/**
 * Samples an overlapping grid of bold grains strictly inside the rounded-square
 * thumb footprint so the cloud breaks cleanly from and reassembles into our square thumb.
 */
function grainGrid(d: number, thumbRadius: number) {
  let pitch = Math.max(2.75, d * PITCH);
  const r = d / 2;
  const cr = Math.min(thumbRadius, r);

  for (;;) {
    const cols = Math.max(4, Math.min(7, Math.round(d / pitch)));
    const p = d / cols;
    const innerCr = Math.max(0, cr - p * 0.25);
    const out: [number, number, number, number][] = [];

    for (let j = 0; j < cols; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.5) * p;
        const y = (j + 0.5) * p;
        const dx = Math.max(Math.abs(x - r) - (r - cr), 0);
        const dy = Math.max(Math.abs(y - r) - (r - cr), 0);

        if (cr > 0 && dx * dx + dy * dy > innerCr * innerCr) continue;
        const k = out.length;
        // Top rows arc up, bottom rows down: the cloud breathes open in flight, then closes.
        out.push([x, y, ((y - r) / r) * 0.8 + (hash(k, 3) - 0.5) * 0.7, hash(k, 4)]);
      }
    }

    if (out.length <= MAX_GRAINS) return { grid: out, dot: p * OVERLAP };
    pitch *= 1.15;
  }
}

type ToggleGrainPreset = {
  grid: [number, number, number, number][];
  dot: number;
  grainU: Float32Array;
  grainRun: Float32Array;
  grainScatter: Float32Array;
  grainArc: Float32Array;
  grainJitter: Float32Array;
};

const TOGGLE_GRAIN_PRESET_CACHE = new Map<ToggleSize, ToggleGrainPreset>();

function getToggleGrainPreset(sizeKey: ToggleSize): ToggleGrainPreset {
  const cached = TOGGLE_GRAIN_PRESET_CACHE.get(sizeKey);

  if (cached) return cached;

  const s = TOGGLE_SIZES[sizeKey] ?? TOGGLE_SIZES.md;
  const d = s.height - s.inset * 2;
  const { grid, dot } = grainGrid(d, s.thumbRadius);
  const count = grid.length;
  const grainU = new Float32Array(count);
  const grainRun = new Float32Array(count);
  const grainScatter = new Float32Array(count);
  const grainArc = new Float32Array(count);
  const grainJitter = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const g = grid[i];
    grainU[i] = g[0] / d;
    grainRun[i] = RUN * (0.85 + 0.3 * hash(i, 9));
    grainScatter[i] = (hash(i, 5) - 0.5) * SCATTER;
    grainArc[i] = g[2] * ARC;
    grainJitter[i] = g[3] * STAGGER * 0.4;
  }

  const preset: ToggleGrainPreset = {
    grid,
    dot,
    grainU,
    grainRun,
    grainScatter,
    grainArc,
    grainJitter,
  };

  TOGGLE_GRAIN_PRESET_CACHE.set(sizeKey, preset);

  return preset;
}

const CSS = `
:where([data-dissolve="toggle"]) { -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
:where([data-dissolve="toggle"]:focus-visible) { outline: 2px solid var(--dissolve-accent, var(--accent3, rgb(10 132 255))); outline-offset: 2px; }
:where(.dissolve-toggle-on) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; border-radius: inherit; pointer-events: none; }
:where(.dissolve-toggle-thumb) { position: absolute; left: 0; pointer-events: none; }
:where(.dissolve-toggle-grains) { position: absolute; pointer-events: none; z-index: 2; }
:where([data-dissolve="toggle"][data-flying]) :where(.dissolve-toggle-thumb) { will-change: transform, opacity; backface-visibility: hidden; }
:where([data-dissolve="toggle"][data-flying]) :where(.dissolve-toggle-grains) { will-change: transform; backface-visibility: hidden; }
`;

function lerpRgbString(from: RGBA, to: RGBA, t: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * t);
  const g = Math.round(from[1] + (to[1] - from[1]) * t);
  const b = Math.round(from[2] + (to[2] - from[2]) * t);
  const a = from[3] + (to[3] - from[3]) * t;

  return a >= 0.995 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

/**
 * Mounts the Dissolve Toggle canvas + DOM layer stack onto `host`.
 */
export function createToggle(host: HTMLElement, initial: ToggleProps = {}): ToggleInstance {
  injectStyle("dissolve-toggle", CSS);
  const props = propsOf(DEFAULTS, initial);
  const p = () => props.current;
  const sc = scope();
  const isInteractive = p().interactive !== false;

  host.dataset.dissolve = "toggle";

  if (isInteractive) {
    host.setAttribute("role", "switch");

    if (!host.hasAttribute("tabindex") && !(host instanceof HTMLButtonElement)) host.tabIndex = 0;
  } else {
    host.setAttribute("aria-hidden", "true");
  }

  Object.assign(host.style, {
    position: "relative",
    display: "inline-flex",
    flex: "none",
    direction: "ltr",
    border: "0",
    padding: "0",
    margin: "0",
    touchAction: isInteractive ? "pan-y" : "",
    cursor: isInteractive ? "pointer" : "",
    pointerEvents: isInteractive ? "" : "none",
    boxSizing: "border-box",
    overflow: "visible",
  });

  const initialOn = Boolean(p().value ?? p().defaultValue);
  const ditherTrack = createToggleDitherTrack(initialOn);
  const ghost = el("div", "dissolve-toggle-thumb");
  const thumb = el("div", "dissolve-toggle-thumb");
  const cv = el("canvas", "dissolve-toggle-grains");
  cv.width = 0;
  cv.height = 0;
  let ctx: CanvasRenderingContext2D | null = null;
  host.append(ditherTrack.canvas, ghost, thumb, cv);

  // Track & thumb geometry from preset
  let W = 0;
  let H = 0;
  let d = 0;
  let inset = 0;
  let offX = 0;
  let onX = 0;
  let dpr = 1;
  let grid: [number, number, number, number][] = [];
  let dot = 0;
  let N = 0;
  let D: Float32Array | null = null;
  let F: Float32Array | null = null;
  let grainU: Float32Array = new Float32Array(0);
  let grainRun: Float32Array = new Float32Array(0);
  let grainScatter: Float32Array = new Float32Array(0);
  let grainArc: Float32Array = new Float32Array(0);
  let grainJitter: Float32Array = new Float32Array(0);

  const ensureFlightBuffers = () => {
    const needed = N * 4;

    if (!D || D.length !== needed) {
      D = new Float32Array(needed);
      F = new Float32Array(needed);
    }
  };

  const ensureCanvasReady = () => {
    dpr = Math.min(2, getDisplayDpr());
    const cw = Math.round((W + PAD * 2) * dpr);
    const ch = Math.round((H + PAD * 2) * dpr);

    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
    }

    if (!ctx) {
      ctx = cv.getContext("2d");
    }

    return ctx;
  };

  const releaseCanvas = () => {
    if (cv.width || cv.height) {
      cv.width = 0;
      cv.height = 0;
    }
  };

  const setFlyingState = (nextFlying: boolean) => {
    flying = nextFlying;
    host.toggleAttribute("data-flying", nextFlying);
  };

  // Flight animation state
  let target = initialOn ? 1 : 0;
  let req = false;
  let flying = false;
  let covSettled = true;
  let animating = false;
  let lastFrameAt = 0;
  let startAt = 0;
  let thumbX = 0;
  let thumbA = 1;
  let ghostX = 0;
  let ghostA = 0;
  let ghostA0 = 0;
  let slideFrom = 0;
  let onA = target;
  let onFrom = 0;

  // Live theme-aware thumb colors
  let onThumbCss = "#ffffff";
  let offThumbCss = "#ededed";
  let lastResolvedOnColor = "";
  let lastResolvedOnThumb = "";
  let lastResolvedOffThumb = "";
  let onThumbRgb: RGBA = [255, 255, 255, 1];
  let offThumbRgb: RGBA = [237, 237, 237, 1];
  const flightFromRgb: RGBA = [237, 237, 237, 1];
  let flightToRgb: RGBA = [255, 255, 255, 1];
  const currentGrainRgb: RGBA = [237, 237, 237, 1];

  const apply = () => {
    thumb.style.transform = `translate3d(${thumbX}px, 0, 0)`;
    thumb.style.opacity = String(thumbA);
    ghost.style.transform = `translate3d(${ghostX}px, 0, 0)`;
    ghost.style.opacity = String(ghostA);
  };

  const systemMotionReduced = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const paintTrack = () => {
    const o = p();

    const onColorCss =
      o.onColor ?? (token(host, "primary", "") ? "var(--dissolve-primary)" : "var(--accent3)");

    const offColorCss = o.offColor ?? "var(--dissolve-surface, var(--input))";
    const effect = o.effect ?? "combined";
    const usesDitherTrack = effect === "combined" || effect === "block-fill";
    const motionEnabled = !o.reducedMotion && !dashboardMotionReduced() && !systemMotionReduced();

    host.style.background = usesDitherTrack ? offColorCss : target === 1 ? onColorCss : offColorCss;
    host.style.boxShadow = "inset 0 0 0 1px var(--dissolve-border, var(--border-color))";
    host.style.transitionProperty =
      effect === "standard" && !dashboardMotionReduced() && !systemMotionReduced()
        ? "background-color, transform"
        : "none";
    host.style.transitionDuration = motionEnabled ? "220ms" : "0ms";
    host.style.transitionTimingFunction = "ease-out";
    ditherTrack.canvas.style.visibility = usesDitherTrack ? "visible" : "hidden";
    ditherTrack.canvas.style.transform =
      usesDitherTrack &&
      typeof window !== "undefined" &&
      window.getComputedStyle(host).direction === "rtl"
        ? "scaleX(-1)"
        : "";
  };

  function paint() {
    const o = p();

    const onColorCss =
      o.onColor ?? (token(host, "primary", "") ? "var(--dissolve-primary)" : "var(--accent3)");

    paintTrack();
    const resolvedOnColor = resolveCssColor(host, onColorCss, "#ededed");

    if (resolvedOnColor !== lastResolvedOnColor) {
      lastResolvedOnColor = resolvedOnColor;
      ditherTrack.setColor(resolvedOnColor);
    }

    onThumbCss =
      o.thumbColor ?? "var(--dissolve-primary-foreground, var(--accent3-foreground, #ffffff))";
    offThumbCss =
      o.offThumbColor ?? o.thumbColor ?? "var(--dissolve-foreground, var(--text-primary, #ededed))";

    const resolvedOnThumb = resolveCssColor(host, onThumbCss, "#ffffff");
    const resolvedOffThumb = resolveCssColor(host, offThumbCss, "#ededed");

    if (resolvedOnThumb !== lastResolvedOnThumb) {
      lastResolvedOnThumb = resolvedOnThumb;
      onThumbRgb = rgbOf(resolvedOnThumb);
    }

    if (resolvedOffThumb !== lastResolvedOffThumb) {
      lastResolvedOffThumb = resolvedOffThumb;
      offThumbRgb = rgbOf(resolvedOffThumb);
    }

    thumb.style.background = target === 1 ? onThumbCss : offThumbCss;
    ghost.style.background = target === 1 ? offThumbCss : onThumbCss;
    ghost.style.boxShadow = thumb.style.boxShadow = THUMB_SHADOW;

    if (!flying) {
      const restRgb = target === 1 ? onThumbRgb : offThumbRgb;
      currentGrainRgb[0] = restRgb[0];
      currentGrainRgb[1] = restRgb[1];
      currentGrainRgb[2] = restRgb[2];
      currentGrainRgb[3] = restRgb[3];
    }
  }

  /** Sizes the square track, square thumb, and grain metadata, keeping the canvas 0x0 at rest. */
  function layout() {
    const sizeKey = p().size;
    const s = TOGGLE_SIZES[sizeKey] ?? TOGGLE_SIZES.md;
    W = s.width;
    H = s.height;
    inset = s.inset;
    d = H - inset * 2;
    offX = inset;
    onX = W - inset - d;

    Object.assign(host.style, {
      width: `${W}px`,
      height: `${H}px`,
      borderRadius: `${s.radius}px`,
    });

    for (const t of [ghost, thumb]) {
      Object.assign(t.style, {
        width: `${d}px`,
        height: `${d}px`,
        top: `${inset}px`,
        borderRadius: `${s.thumbRadius}px`,
      });
    }

    const preset = getToggleGrainPreset(sizeKey);
    grid = preset.grid;
    dot = preset.dot;
    N = grid.length;
    grainU = preset.grainU;
    grainRun = preset.grainRun;
    grainScatter = preset.grainScatter;
    grainArc = preset.grainArc;
    grainJitter = preset.grainJitter;
    D = null;
    F = null;

    dpr = Math.min(2, getDisplayDpr());
    cv.style.cssText = `left:${-PAD}px;top:${-PAD}px;width:${W + PAD * 2}px;height:${H + PAD * 2}px`;
    releaseCanvas();

    req = false;
    setFlyingState(false);
    covSettled = true;
    animating = false;
    thumbX = target ? onX : offX;
    thumbA = 1;
    ghostA = 0;
    onA = target;
    ditherTrack.resize(W, H, target);
    apply();
  }

  function frame(now: number) {
    if (!req && !flying && covSettled) return;

    const dt =
      animating && lastFrameAt > 0
        ? Math.min(1 / 30, Math.max(0.001, (now - lastFrameAt) / 1000))
        : 1 / 60;

    lastFrameAt = now;
    animating = true;

    const dashboardMotionDisabled = dashboardMotionReduced();

    const motionDisabled =
      dashboardMotionDisabled || Boolean(p().reducedMotion) || systemMotionReduced();

    const reduced = motionDisabled;
    const effect = p().effect ?? "combined";
    const usesGrains = effect === "combined" || effect === "grain";
    const usesDitherTrack = effect === "combined" || effect === "block-fill";
    const toX = target ? onX : offX;
    const CW = W + PAD * 2;
    const CH = H + PAD * 2;

    if (req) {
      req = false;

      const wasFlying = flying;
      onFrom = onA;

      const fromSrc =
        wasFlying && !reduced ? currentGrainRgb : target === 1 ? offThumbRgb : onThumbRgb;

      flightFromRgb[0] = fromSrc[0];
      flightFromRgb[1] = fromSrc[1];
      flightFromRgb[2] = fromSrc[2];
      flightFromRgb[3] = fromSrc[3];
      flightToRgb = target === 1 ? onThumbRgb : offThumbRgb;

      ghost.style.background = target === 1 ? offThumbCss : onThumbCss;
      thumb.style.background = target === 1 ? onThumbCss : offThumbCss;

      if (!reduced && usesGrains) {
        ensureFlightBuffers();

        if (wasFlying && D && F) {
          F.set(D);
        } else if (F) {
          for (let i = 0; i < N; i++) {
            F[i * 4] = thumbX + grid[i][0];
            F[i * 4 + 1] = inset + grid[i][1];
            F[i * 4 + 2] = 1;
            F[i * 4 + 3] = 1;
          }
        }
      }

      ghostX = thumbX;
      ghostA0 = thumbA;
      slideFrom = thumbX;
      startAt = now;
      covSettled = !usesDitherTrack;
      setFlyingState(true);

      if (!reduced && usesGrains) {
        thumbX = toX;
        thumbA = 0;
      }
    }

    const since = now - startAt;
    const trackProgress = flying ? FLOW(clamp(since / (reduced ? SLIDE : TRACK))) : 1;
    onA = flying ? onFrom + (target - onFrom) * trackProgress : target;

    if (motionDisabled) {
      thumbX = toX;
      thumbA = 1;
      ghostA = 0;
      onA = target;
      covSettled = true;
      animating = false;
      setFlyingState(false);
      releaseCanvas();
      ditherTrack.snap(target);

      return apply();
    }

    const activeCtx = !flying || reduced || !usesGrains ? null : ensureCanvasReady();

    if (!flying) {
      if (usesDitherTrack) {
        const ditherProgress = FLOW(clamp((since - DITHER_DELAY) / DITHER_RUN));
        const ditherTarget = onFrom + (target - onFrom) * ditherProgress;
        covSettled = ditherTrack.step(dt, ditherTarget, reduced, false);
      } else {
        covSettled = true;
      }

      if (covSettled) {
        animating = false;
      }

      return apply();
    }

    if (reduced || !activeCtx || !D || !F) {
      const calmT = CALM(clamp(since / SLIDE));
      thumbX = slideFrom + (toX - slideFrom) * calmT;
      thumbA = 1;
      ghostA = 0;
      onA = onFrom + (target - onFrom) * calmT;
      covSettled = usesDitherTrack ? ditherTrack.step(dt, onA, reduced, false) : true;

      if (since >= SLIDE) {
        setFlyingState(false);
        releaseCanvas();
        covSettled = usesDitherTrack ? ditherTrack.step(dt, target, reduced, false) : true;

        if (covSettled) {
          animating = false;
        }
      }

      return apply();
    }

    activeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    activeCtx.clearRect(0, 0, CW, CH);

    // Leading edge first: grains at the front of the thumb in the travel direction depart first.
    const dir = toX >= ghostX ? 1 : -1;
    const out = clamp((since - FADE_AT) / FADE);
    const fromLum = relativeLuminance(flightFromRgb);
    const toLum = relativeLuminance(flightToRgb);
    const polarityFlips = Math.abs(fromLum - toLum) > 0.45;

    // When thumb polarity flips (e.g. light thumb -> dark thumb on monochrome accents),
    // ease the grain tint slightly later than the track midpoint and add a crisp hairline rim
    // so flying grains never wash out into matching mid-gray over the transitioning track.
    const colorT = polarityFlips
      ? clamp((since - GHOST_OUT * 0.8) / (THUMB_AT - GHOST_OUT * 0.4))
      : trackProgress;

    const easedColorT = colorT * colorT * (3 - 2 * colorT);

    currentGrainRgb[0] = flightFromRgb[0] + (flightToRgb[0] - flightFromRgb[0]) * easedColorT;
    currentGrainRgb[1] = flightFromRgb[1] + (flightToRgb[1] - flightFromRgb[1]) * easedColorT;
    currentGrainRgb[2] = flightFromRgb[2] + (flightToRgb[2] - flightFromRgb[2]) * easedColorT;
    currentGrainRgb[3] = flightFromRgb[3] + (flightToRgb[3] - flightFromRgb[3]) * easedColorT;
    activeCtx.fillStyle = lerpRgbString(flightFromRgb, flightToRgb, easedColorT);

    const midPeak = polarityFlips ? lookupSinPi(easedColorT) : 0;
    const hasRim = midPeak > 0.08;
    const grainLum = relativeLuminance(currentGrainRgb);

    if (hasRim) {
      activeCtx.lineWidth = 0.75;
      activeCtx.strokeStyle =
        grainLum > 0.5
          ? `rgba(0,0,0,${(0.32 * midPeak).toFixed(3)})`
          : `rgba(255,255,255,${(0.34 * midPeak).toFixed(3)})`;
    }

    const fadeIn50 = clamp(since / 50);
    const keepOut = 1 - out;
    const staggerBase = STAGGER * 0.6;
    const halfDot = dot * 0.5;
    const tau = Math.PI * 2;

    for (let i = 0; i < N; i++) {
      const g = grid[i];
      const o = i * 4;
      const u = grainU[i];
      const lead = dir > 0 ? u : 1 - u;
      const delay = (1 - lead) * staggerBase + grainJitter[i];
      const e = FLOW(clamp((since - delay) / grainRun[i]));
      const bump = lookupSinPi(e);

      D[o] = F[o] + (toX + g[0] - F[o]) * e + grainScatter[i] * bump;
      D[o + 1] = F[o + 1] + (inset + g[1] - F[o + 1]) * e + grainArc[i] * bump;
      D[o + 2] = (F[o + 2] + (1 - F[o + 2]) * fadeIn50) * keepOut;
      D[o + 3] = (F[o + 3] + (1 - F[o + 3]) * e) * (1 - SHRINK * bump);

      if (D[o + 2] <= 0.003) continue;
      activeCtx.globalAlpha = D[o + 2];
      activeCtx.beginPath();
      activeCtx.arc(D[o] + PAD, D[o + 1] + PAD, halfDot * D[o + 3], 0, tau);
      activeCtx.fill();

      if (hasRim) activeCtx.stroke();
    }

    activeCtx.globalAlpha = 1;
    ghostA = ghostA0 * (1 - clamp(since / GHOST_OUT));
    thumbA = clamp((since - THUMB_AT) / THUMB_IN);

    if (since >= END) {
      setFlyingState(false);

      for (let i = 0; i < N; i++) D[i * 4 + 2] = 0;
      releaseCanvas();
      thumbA = 1;
      ghostA = 0;
    }

    if (usesDitherTrack) {
      const ditherProgress = FLOW(clamp((since - DITHER_DELAY) / DITHER_RUN));
      const ditherTarget = flying ? onFrom + (target - onFrom) * ditherProgress : target;
      covSettled = ditherTrack.step(dt, ditherTarget, false, false);
    } else {
      covSettled = true;
    }

    if (!flying && covSettled) {
      animating = false;
    }

    apply();
  }

  const { kick } = loop(sc, host, frame, () => req || flying || !covSettled);

  const syncAria = () => {
    if (isInteractive) host.setAttribute("aria-checked", String(target === 1));
  };

  function set(t: number, user = true) {
    if (user && p().disabled) return;

    if (t === target) return;
    target = t;
    req = true;
    paintTrack();
    syncAria();
    kick();

    if (!user) return;

    if (p().haptics) vibrate(4);
    p().onValueChange?.(t === 1);
  }

  // Interactive gesture + keyboard handlers (only attached in standalone mode)
  let ptr: { id: number; x: number; y: number; drag: boolean } | null = null;

  const onDown = (e: PointerEvent) => {
    if (e.button > 0 || p().disabled) return;
    ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false };
  };

  const onMove = (e: PointerEvent) => {
    if (!ptr || ptr.id !== e.pointerId || ptr.drag) return;
    const dx = Math.abs(e.clientX - ptr.x);
    const dy = Math.abs(e.clientY - ptr.y);

    if (dy > 12 && dy > dx) {
      ptr = null;

      return;
    }

    if (dx < 6) return;
    ptr.drag = true;

    capturePointer(host, e.pointerId);
  };

  const onEnd = (e: PointerEvent) => {
    if (!ptr || ptr.id !== e.pointerId) return;
    const dx = e.clientX - ptr.x;

    if (e.type === "pointerup") {
      if (ptr.drag) {
        if (dx > SWIPE) set(1);
        else if (dx < -SWIPE) set(0);
      } else {
        set(1 - target);
      }
    }

    ptr = null;
  };

  const onClick = (e: MouseEvent) => {
    if (e.detail === 0) set(1 - target);
  };

  const onKey = (e: KeyboardEvent) => {
    if (host instanceof HTMLButtonElement) return;

    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    set(1 - target);
  };

  if (isInteractive) {
    host.addEventListener("pointerdown", onDown);
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerup", onEnd);
    host.addEventListener("pointercancel", onEnd);
    host.addEventListener("click", onClick);
    host.addEventListener("keydown", onKey);
  }

  onThemeChange(sc, () => {
    paint();
    kick();
  });
  onDisplayChange(sc, layout);

  const disable = () => {
    if (!isInteractive) return;
    host.style.opacity = p().disabled ? "0.5" : "";
    host.setAttribute("aria-disabled", String(p().disabled));
  };

  const label = () => {
    if (!isInteractive) return;

    if (p().accessibilityLabel) host.setAttribute("aria-label", p().accessibilityLabel!);
    else host.removeAttribute("aria-label");
  };

  syncAria();
  paint();
  disable();
  label();
  layout();

  return {
    update(next) {
      const changed = props.update(next);

      if (changed.has("size")) layout();

      if (changed.has("effect")) {
        ditherTrack.snap(target);
        paint();
      }

      if (changed.has("reducedMotion")) paintTrack();

      if (changed.has("value") && p().value !== undefined) set(p().value ? 1 : 0, false);

      if (
        changed.has("onColor") ||
        changed.has("offColor") ||
        changed.has("thumbColor") ||
        changed.has("offThumbColor")
      ) {
        paint();
        kick();
      }

      if (changed.has("disabled")) disable();

      if (changed.has("accessibilityLabel")) label();
    },
    destroy() {
      sc.dispose();

      if (isInteractive) {
        host.removeEventListener("pointerdown", onDown);
        host.removeEventListener("pointermove", onMove);
        host.removeEventListener("pointerup", onEnd);
        host.removeEventListener("pointercancel", onEnd);
        host.removeEventListener("click", onClick);
        host.removeEventListener("keydown", onKey);
      }

      releaseCanvas();
      ditherTrack.destroy();
      ghost.remove();
      thumb.remove();
      cv.remove();

      for (const k of [
        "position",
        "display",
        "flex",
        "direction",
        "border",
        "padding",
        "margin",
        "touch-action",
        "cursor",
        "pointer-events",
        "box-sizing",
        "overflow",
        "background",
        "box-shadow",
        "transition-property",
        "transition-duration",
        "transition-timing-function",
        "width",
        "height",
        "border-radius",
        "opacity",
      ]) {
        host.style.removeProperty(k);
      }

      for (const a of [
        "role",
        "aria-checked",
        "aria-disabled",
        "aria-label",
        "aria-hidden",
        "data-dissolve",
        "data-flying",
      ]) {
        host.removeAttribute(a);
      }

      if (isInteractive && !(host instanceof HTMLButtonElement)) host.removeAttribute("tabindex");
    },
  };
}
