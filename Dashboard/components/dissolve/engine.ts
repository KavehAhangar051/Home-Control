/**
 * dissolve grain engine for the web, from dissolve-ui. This file is yours.
 *
 * The CPU variant math (timing, prepare, step) follows the React Native Atlas engine. Supported
 * grain steps are mirrored in WGSL for WebGPU compute; WebGL2 and Canvas2D keep compatible fallback
 * paths. Complex peel and goo effects continue to use Canvas2D so their existing appearance remains.
 *
 * Safe to import during server rendering: nothing touches the DOM until play() or morph() runs.
 *
 * const h = play({ source: canvas, ...rect, preset: 'dust', origin: { x, y } });
 * await h.done;
 */
import {
  DASHBOARD_EVENTS,
  readDashboardPageVisibilityDetail,
} from "@/lib/contracts/dashboardEvents";
import { supportsImageBitmapDecoding } from "@/lib/capabilityProbe";
import { getDisplayDpr, subscribeDisplayDpr } from "@/lib/gpuDisplay";
import { lookupCos, lookupSin, lookupSinPi } from "@/lib/gpuLut";
import { MAX_GRAINS } from "./engine.constants";
import { snapshot } from "./engine.snapshot";
import { reducedMotion } from "./kit";
import { type BurstGpuTextures, INSTANCE_FLOATS, WebGLDissolveStage } from "./webgl-stage";
import {
  type WebGPUBurstResourcesHandle,
  type WebGPUFrameParams,
  type WebGPUGrainStep,
  WebGPUDissolveStage,
} from "./webgpu-stage";

export { MAX_GRAINS, snapshot };

export const DPR = getDisplayDpr();
const getStageDpr = () => Math.min(2, getDisplayDpr());
const STAGE_IDLE_DISPOSE_MS = 4500;
const DEFAULT_END = 1.2;

/** Per grain: lx, ly, r1, r2, r3, r4, delay, life, then the variant's extra slots. */
const BASE = 8;

export type DissolvePreset =
  | "dust"
  | "sand"
  | "ember"
  | "pixel"
  | "vortex"
  | "snap"
  | "fling"
  | "stream"
  | "gather"
  | "rain"
  | "print"
  | "charge"
  | "peel"
  | "melt"
  | "morph"
  | "shatter";

export type Point = { x: number; y: number };

export type Origin = "left" | "right" | "top" | "bottom" | "center" | Point;

export type Box = { x: number; y: number; width: number; height: number };

type Tint = "dominant" | "paper" | [number, number, number];

/** A snapshot on screen: a DPR canvas of w x h css px, drawn at (x, y) in viewport px. */
export type Snapshot = { source: HTMLCanvasElement; x: number; y: number; w: number; h: number };

export type PlayOptions = Snapshot & {
  preset?: DissolvePreset | (string & {});
  grain?: number;
  duration?: number;
  direction?: "in" | "out";
  origin?: Origin;
  velocity?: Point;
  /** Where stream flies to, in viewport px. */
  target?: Box;
  /** Variant knobs, as the native n uniforms. */
  n?: number[];
  /** Keep progress at 0 (aux driven pre phase, used by charge) until release(). */
  hold?: boolean;
  /** The element is position: fixed, grains ignore page scroll. */
  fixed?: boolean;
  field?: "cascade";
  /** Row bounds for the cascade field, in local px. */
  rows?: number[];
};

export type Aux = { a0: number; a1: number };

export type BurstHandle = {
  done: Promise<void>;
  aux: Aux;
  /** Drives the raw progress by hand (scrub). */
  set: (p: number) => void;
  /** Plays on from the held or scrubbed progress. */
  release: () => void;
  cancel: () => void;
  end?: number;
};

type Params = {
  x: number;
  y: number;
  w: number;
  h: number;
  grain: number;
  cols: number;
  rows: number;
  maxR: number;
  dir: number;
  sec: number;
  hasOrigin: number;
  ox: number;
  oy: number;
  maxD: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  tw: number;
  th: number;
  n0: number;
  n1: number;
  n2: number;
  n3: number;
};

type Grain = {
  i: number;
  col: number;
  row: number;
  lx: number;
  ly: number;
  r1: number;
  r2: number;
  r3: number;
  r4: number;
};

/** What a variant's step() writes for one grain. */
type Out = {
  cx: number;
  cy: number;
  s: number;
  rot: number;
  a: number;
  k: number;
  shade: number;
  dark: number;
  paper: number;
};

type GrainVariant = {
  custom?: false;
  grain: number;
  spread?: number;
  jitter?: number;
  tint?: Tint;
  end?: number;
  ownsOrigin?: boolean;
  extra?: number;
  natural?: "in" | "out" | "both";
  /** Liquid look: blur radius before the alpha threshold. */
  goo?: number;
  duration?: (P: Params) => number;
  timing: (g: Grain, P: Params) => { delay: number; life: number };
  prepare?: (d: Float32Array, stride: number, count: number, P: Params) => void;
  /** `step` cannot raise an already-invisible base alpha above the renderer's 0.01 threshold. */
  skipInvisibleBaseAlpha?: true;
  /** Variant math implemented by the WebGPU compute path; complex post/goo variants stay on Canvas2D. */
  webgpuStep?: WebGPUGrainStep;
  step: (o: Out, t: number, d: Float32Array, k: number, P: Params, a0: number, a1: number) => void;
  post?: (b: GrainBurst, p: number, offX: number, offY: number) => void;
};

type CustomVariant = {
  custom: true;
  grain: number;
  end?: number;
  start?: (opts: PlayOptions, finish: () => void, aux: Aux) => DrawBurst;
};

export type Variant = GrainVariant | CustomVariant;

type BurstBase = {
  end: number;
  rev: boolean;
  duration: number;
  start: number | null;
  sx0: number | null;
  sy0: number | null;
  aux: Aux;
  manual: number | null;
  finish: () => void;
};

type GrainBurst = BurstBase & {
  v: GrainVariant;
  P: Params;
  d: Float32Array;
  stride: number;
  count: number;
  /** Pre-filtered indices of non-transparent cells for Canvas 2D rendering (null = all cells). */
  activeIndices: Uint32Array | null;
  source: HTMLCanvasElement;
  tinted: HTMLCanvasElement | null;
  sourceBitmap?: ImageBitmap | null;
  tintedBitmap?: ImageBitmap | null;
  disposed?: boolean;
  srcDpr: number;
  gpuTextures?: BurstGpuTextures | null;
  webglUploadAttempted?: boolean;
  webgpuResources: WebGPUBurstResourcesHandle | null;
};

type DrawBurst = BurstBase & { draw: (p: number, offX: number, offY: number) => void };

type Burst = GrainBurst | DrawBurst;

/* ---------- easing (core.ts) ---------- */

const ss = (t: number) => t * t * (3 - 2 * t);

const eo = (t: number) => {
  const u = 1 - t;

  return 1 - u * u * u;
};

const backOut = (t: number) => {
  const u = t - 1;

  return 1 + 2.7 * u * u * u + 1.7 * u * u;
};

/* ---------- overlay ---------- */

type DirtyRect = { x: number; y: number; w: number; h: number };

type Stage = {
  overlay: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Hardware-accelerated WebGPU compute/render stage (null when WebGPU is unavailable). */
  gpu: WebGPUDissolveStage | null;
  /** Hardware-accelerated WebGL2 instanced stage, retained as the compatibility fallback. */
  gl: WebGLDissolveStage | null;
  /** Liquid layer for goo variants: allocated at the overlay size while a goo burst runs. */
  goo: HTMLCanvasElement;
  gctx: CanvasRenderingContext2D;
  flap: HTMLCanvasElement;
  fctx: CanvasRenderingContext2D;
  /** Bounding box (physical canvas px) drawn on the overlay during the previous 2D frame. */
  dirtyRect: DirtyRect | null;
  /** Forces a full overlay clear on the next 2D frame (e.g., after resize or custom full-frame draw). */
  needsFullClear: boolean;
  ensureOverlaySized: () => number;
  shrink2dLayers: () => void;
  cleanup: () => void;
};

let stage: Stage | null = null;
let idleDisposeTimer: ReturnType<typeof setTimeout> | null = null;
let hiddenAt: number | null = null;

function isPageHidden(): boolean {
  return document.hidden || document.documentElement.dataset["pageHidden"] === "true";
}

function cancelIdleStageDispose() {
  if (idleDisposeTimer !== null) {
    clearTimeout(idleDisposeTimer);
    idleDisposeTimer = null;
  }
}

function scheduleIdleStageDispose() {
  cancelIdleStageDispose();

  if (!stage || bursts.size > 0) return;

  idleDisposeTimer = setTimeout(() => {
    idleDisposeTimer = null;

    if (bursts.size === 0) {
      disposeEngine();
    }
  }, STAGE_IDLE_DISPOSE_MS);
}

const canvas2d = (
  canvas: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings,
): CanvasRenderingContext2D => {
  let context: CanvasRenderingContext2D | null = null;

  try {
    context = canvas.getContext("2d", options);
  } catch {
    context = null;
  }

  if (!context && options?.desynchronized) {
    const fallbackOptions: CanvasRenderingContext2DSettings = { ...options };
    delete fallbackOptions.desynchronized;
    context = canvas.getContext("2d", fallbackOptions);
  }

  if (!context) {
    throw new Error("Canvas2D context is unavailable for the Dissolve renderer.");
  }

  return context;
};

/**
 * The full viewport stage every burst draws on: WebGPU compute/render when available, WebGL2 as
 * the compatibility GPU fallback, and an on-demand 2D overlay for goo/custom variants. All backing
 * stores shrink to 0x0 as soon as bursts settle and the stage is reclaimed after brief idleness or
 * tab hide so resting VRAM/RAM usage stays at 0.
 */
function ensureStage(): Stage {
  cancelIdleStageDispose();

  if (stage) return stage;
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";

  const isAndroidChrome =
    /Android/i.test(userAgent) &&
    /Chrome\/[\d.]+/i.test(userAgent) &&
    !/(EdgA|OPR|SamsungBrowser|MiuiBrowser)/i.test(userAgent);

  // Android Chrome uses Canvas2D/WebGPU to avoid the affected full-screen WebGL compositor path.
  const gl = isAndroidChrome ? null : WebGLDissolveStage.create(MAX_GRAINS);
  const gpu = WebGPUDissolveStage.create();
  const overlay = document.createElement("canvas");
  overlay.className = "dissolve-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.width = 0;
  overlay.height = 0;

  const overlayStyle: Partial<CSSStyleDeclaration> = {
    position: "fixed",
    left: "0",
    top: "0",
    pointerEvents: "none",
    zIndex: "var(--dissolve-overlay-z, 2147483000)",
  };

  Object.assign(overlay.style, overlayStyle);
  document.body.appendChild(overlay);

  const ensureOverlaySized = () => {
    const stageDpr = getStageDpr();
    const pw = Math.round(innerWidth * stageDpr);
    const ph = Math.round(innerHeight * stageDpr);

    if (overlay.width !== pw || overlay.height !== ph) {
      overlay.width = pw;
      overlay.height = ph;

      if (stage) {
        stage.dirtyRect = null;
        stage.needsFullClear = true;
      }
    }

    overlay.style.width = `${innerWidth}px`;
    overlay.style.height = `${innerHeight}px`;

    return stageDpr;
  };

  const shrink2dLayers = () => {
    if (stage) {
      stage.dirtyRect = null;
      stage.needsFullClear = true;
    }

    if (overlay.width || overlay.height) {
      overlay.width = 0;
      overlay.height = 0;
      overlay.style.width = "0px";
      overlay.style.height = "0px";
    }

    if (goo.width || goo.height) {
      goo.width = 0;
      goo.height = 0;
    }

    if (flap.width || flap.height) {
      flap.width = 0;
      flap.height = 0;
    }
  };

  const resize = () => {
    if (overlay.width > 0 || overlay.height > 0) {
      ensureOverlaySized();
    }

    gl?.resize();
    gpu?.resize();
  };

  const handleVisibilityChange = (event?: Event) => {
    const dashboardVisible = readDashboardPageVisibilityDetail(event);
    const isHidden = dashboardVisible !== null ? !dashboardVisible : document.hidden;

    if (isHidden) {
      if (hiddenAt !== null) return;

      if (bursts.size === 0) {
        disposeEngine();

        return;
      }

      // Freeze active choreography while backgrounded instead of letting a throttled
      // animation loop wake the WebView. The timeline is shifted on resume, so no frames
      // or visual steps are skipped when the user returns.
      hiddenAt = performance.now();

      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }

      running = false;
      overlay.style.visibility = "hidden";

      if (gl) gl.canvas.style.visibility = "hidden";
      gpu?.suspend();
      stage?.shrink2dLayers();
      gl?.clear();

      return;
    }

    if (hiddenAt === null) return;

    const pausedDuration = performance.now() - hiddenAt;
    hiddenAt = null;

    for (const burst of bursts) {
      if (burst.start !== null) {
        burst.start += pausedDuration;
      }
    }

    overlay.style.visibility = "visible";

    if (gl) gl.canvas.style.visibility = "visible";

    if (bursts.size > 0 && !running) {
      running = true;
      frameId = requestAnimationFrame(frame);
    }
  };

  addEventListener("resize", resize, { passive: true });
  window.visualViewport?.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  document.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, handleVisibilityChange);
  const unsubscribeDpr = subscribeDisplayDpr(resize);

  // Goo recipe: grains drawn offscreen, composited through blur + an alpha threshold
  // (alpha * 18 - 7), the same as the Skia gooey layer.
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  svg.innerHTML =
    '<filter id="dissolve-goo" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"/></filter>';
  document.body.appendChild(svg);

  const goo = document.createElement("canvas");
  goo.width = goo.height = 0;
  const flap = document.createElement("canvas");
  flap.width = flap.height = 0;
  stage = {
    overlay,
    ctx: canvas2d(overlay, { alpha: true, desynchronized: true }),
    gpu,
    gl,
    goo,
    gctx: canvas2d(goo),
    flap,
    fctx: canvas2d(flap),
    dirtyRect: null,
    needsFullClear: true,
    ensureOverlaySized,
    shrink2dLayers,
    cleanup: () => {
      cancelIdleStageDispose();
      removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, handleVisibilityChange);
      unsubscribeDpr();
      svg.remove();
      shrink2dLayers();
      overlay.remove();
      gpu?.dispose();
      gl?.dispose();
    },
  };

  if (isPageHidden()) {
    hiddenAt = performance.now();
    overlay.style.visibility = "hidden";

    if (gl) gl.canvas.style.visibility = "hidden";
  }

  return stage;
}

/* ---------- variants ---------- */

function cloudScale(P: Params) {
  const s = Math.sqrt(P.w * P.h) / 160;

  return s < 0.6 ? 0.6 : s > 1.8 ? 1.8 : s;
}

/** Shared by snap and charge: outward push plus tangential swirl from (ox, oy). */
function burstOut(
  d: Float32Array,
  P: Params,
  strength: number,
  extraIdx: number,
  randomDir: boolean,
) {
  return (k: number) => {
    const dx = d[k]! - P.ox,
      dy = d[k + 1]! - P.oy;

    const dist = Math.sqrt(dx * dx + dy * dy);
    let ux: number;
    let uy: number;

    if (dist < 1) {
      const an = (randomDir ? Math.random() : d[k + 5]!) * Math.PI * 2;
      ux = Math.cos(an);
      uy = Math.sin(an);
    } else {
      ux = dx / dist;
      uy = dy / dist;
    }

    const push = (30 + d[k + 3]! * 110) * strength;
    const swirl = (d[k + 4]! - 0.5) * 30;
    d[k + extraIdx] = ux * push - uy * swirl;
    d[k + extraIdx + 1] = uy * push + ux * swirl;
  };
}

function flingAxis(P: Params) {
  let vx = P.vx,
    vy = P.vy,
    sp = Math.hypot(vx, vy);

  if (sp < 1) {
    vx = 1000;
    vy = 0;
    sp = 1000;
  }

  const ux = vx / sp,
    uy = vy / sp;

  return { ux, uy, nx: -uy, ny: ux, sp, k: Math.min(2, Math.max(0.4, sp / 1500)) };
}

function maxTargetDist(P: Params) {
  let m = 0;

  for (let i = 0; i < 4; i++) {
    const dd = Math.hypot(P.x + (i & 1 ? P.w : 0) - P.tx, P.y + (i & 2 ? P.h : 0) - P.ty);

    if (dd > m) m = dd;
  }

  return m || 1;
}

const dust: GrainVariant = {
  grain: 3,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "dust",
  spread: 0.62,
  jitter: 0.1,
  timing: (g, P) => ({
    delay: (g.lx / P.w) * 0.62 + (1 - g.ly / P.h) * 0.04 + g.r1 * 0.1,
    life: 0.42,
  }),
  step(o, t, d, k) {
    const e = t * t;
    o.cx += (50 + d[k + 3]! * 150) * e;
    o.cy += -(15 + d[k + 4]! * 110) * e + lookupSin(t * 7 + d[k + 5]! * 6.28) * 5 * t;
    o.s = 1 - t * 0.55;
    o.rot = (d[k + 5]! - 0.5) * 6 * e;
  },
};

const sand: GrainVariant = {
  grain: 2.5,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "sand",
  spread: 0.5,
  jitter: 0.15,
  timing: (g, P) => ({ delay: (g.lx / P.w) * 0.5 + g.r1 * 0.15, life: 0.5 }),
  step(o, t, d, k) {
    const e = t * t;
    o.cx += (d[k + 3]! - 0.3) * 30 * e;
    o.cy += (60 + d[k + 4]! * 220) * e;
    o.s = 1 - t * 0.3;
  },
};

const ember: GrainVariant = {
  grain: 3,
  webgpuStep: "ember",
  spread: 0.6,
  jitter: 0.12,
  tint: "dominant",
  timing: (g, P) => ({
    delay: (g.lx / P.w) * 0.52 + ((P.h - g.ly) / P.h) * 0.12 + g.r1 * 0.12,
    life: 0.4,
  }),
  step(o, t, d, k) {
    const e = t * t;
    o.cx += (d[k + 3]! - 0.5) * 40 * e + lookupSin(t * 5 + d[k + 5]! * 6.28) * 8 * t;
    o.cy += -(40 + d[k + 4]! * 140) * e;
    o.rot = (d[k + 5]! - 0.5) * 3 * e;
    const heat = t < 0.12 ? t / 0.12 : t < 0.35 ? 1 - ((t - 0.12) / 0.23) * 0.6 : 0.4;
    o.k = heat * 0.8;
    o.a = 1; // tint mode: opacity kept, fade by shrinking
    const f = t < 0.2 ? 0 : (t - 0.2) / 0.8;
    o.s = 1 - f * f * (3 - 2 * f);
  },
};

const pixel: GrainVariant = {
  grain: 7,
  webgpuStep: "pixel",
  spread: 0.65,
  jitter: 0.1,
  timing: (g) => ({ delay: g.r1 * 0.75, life: 0.32 }),
  step(o, t, d, k) {
    const q = Math.floor(t * 5) / 5;
    o.cx += (d[k + 3]! - 0.5) * 24 * q;
    o.cy += (d[k + 4]! - 0.5) * 24 * q;
    o.s = 1 - q;
    o.a = 1 - q * q;
  },
};

const vortex: GrainVariant = {
  grain: 3,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "vortex",
  timing: (g, P) => {
    const dx = g.lx - P.w / 2,
      dy = g.ly - P.h / 2;

    return { delay: (1 - Math.sqrt(dx * dx + dy * dy) / P.maxR) * 0.55 + g.r1 * 0.1, life: 0.55 };
  },
  step(o, t, d, k, P) {
    const dx = d[k]! - P.w / 2,
      dy = d[k + 1]! - P.h / 2;

    const e = t * t,
      r0 = Math.sqrt(dx * dx + dy * dy),
      an0 = Math.atan2(dy, dx);

    const an = an0 + e * (2.5 + d[k + 3]! * 1.5),
      rr = r0 * (1 - e);

    o.cx = P.x + P.w / 2 + lookupCos(an) * rr;
    o.cy = P.y + P.h / 2 + lookupSin(an) * rr;
    o.s = 1 - t * 0.6;
    o.rot = an - an0;
  },
};

const snap: GrainVariant = {
  grain: 3,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "snap",
  ownsOrigin: true,
  extra: 2,
  timing: (g, P) => ({
    delay: (Math.hypot(g.lx - P.ox, g.ly - P.oy) / (P.maxD || 1)) * 0.55 + g.r1 * 0.08,
    life: 0.45,
  }),
  prepare(d, stride, count, P) {
    const f = burstOut(d, P, P.n0 > 0 ? P.n0 : 1, 8, true);

    for (let i = 0; i < count; i++) f(i * stride);
  },
  step(o, t, d, k) {
    const u = 1 - t,
      e = 1 - u * u * u;

    o.cx += d[k + 8]! * e;
    o.cy += d[k + 9]! * e - 20 * t * t;
    o.s = 1 - 0.6 * t;
    o.rot = (d[k + 5]! - 0.5) * 4 * e;
  },
};

const fling: GrainVariant = {
  grain: 3,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "fling",
  extra: 5,
  spread: 0.5,
  jitter: 0.08,
  duration: (P) => {
    const sp = Math.hypot(P.vx, P.vy) || 1000;

    return Math.min(1500, Math.max(700, 1800 - sp * 0.4));
  },
  timing: (g, P) => {
    const { ux, uy, k } = flingAxis(P);
    const pn = ((g.lx - P.w / 2) * ux + (g.ly - P.h / 2) * uy) / (P.maxR || 1);

    return {
      delay: (1 - (pn + 1) / 2) * 0.45 + g.r1 * 0.1,
      life: Math.min(0.42 / Math.sqrt(k), 0.6),
    };
  },
  prepare(d, stride, count, P) {
    const { ux, uy, nx, ny, sp, k } = flingAxis(P);
    const msp = Math.min(sp, 5000);

    for (let i = 0; i < count; i++) {
      const o = i * stride;

      const travel = (80 + d[o + 3]! * 160) * k,
        side = (d[o + 4]! - 0.5) * 40 * k;

      d[o + 8] = ux * travel + nx * side;
      d[o + 9] = uy * travel + ny * side;
      const mom = (msp * ((d[o + 7]! * P.sec) / DEFAULT_END)) / 3;
      d[o + 10] = ux * mom;
      d[o + 11] = uy * mom;
      d[o + 12] = (d[o + 5]! - 0.5) * 5 * k;
    }
  },
  step(o, t, d, k) {
    const e = t * t,
      u = 1 - t,
      m = 1 - u * u * u;

    o.cx += d[k + 8]! * e + d[k + 10]! * m;
    o.cy += d[k + 9]! * e + d[k + 11]! * m;
    o.s = 1 - 0.5 * t;
    o.rot = d[k + 12]! * e;
  },
};

const stream: GrainVariant = {
  grain: 3.5,
  webgpuStep: "stream",
  natural: "both",
  extra: 4,
  timing: (g, P) => ({
    delay:
      (Math.hypot(P.x + g.lx - P.tx, P.y + g.ly - P.ty) / maxTargetDist(P)) * 0.45 + g.r1 * 0.15,
    life: 0.5,
  }),
  prepare(d, stride, count, P) {
    const jx = P.tw > 0 ? Math.min(P.tw * 0.5, 14) : 6,
      jy = P.th > 0 ? Math.min(P.th * 0.5, 14) : 6;

    for (let i = 0; i < count; i++) {
      const k = i * stride;

      const p0x = P.x + d[k]!,
        p0y = P.y + d[k + 1]!,
        r2 = d[k + 3]!,
        r3 = d[k + 4]!,
        r4 = d[k + 5]!;

      const ex = P.tx + (r2 - 0.5) * jx,
        ey = P.ty + (r3 - 0.5) * jy;

      const dx = p0x - ex,
        dy = p0y - ey,
        D = Math.sqrt(dx * dx + dy * dy) || 1;

      const near = Math.min(1, 0.35 + D / 450);
      let c1x: number;
      let c1y: number;

      if (P.dir === 0) {
        c1x = (p0x + ex) / 2 + (r4 - 0.5) * 120 * near;
        c1y = Math.min(p0y, ey) - (80 + r2 * 120) * near;
      } else {
        const side = (r4 - 0.5) * Math.min(D, 320) * 0.7;
        c1x = (p0x + ex) / 2 + (-dy / D) * side;
        c1y = (p0y + ey) / 2 + (dx / D) * side - (20 + r2 * 60) * near;
      }

      d[k + 8] = c1x;
      d[k + 9] = c1y;
      d[k + 10] = ex;
      d[k + 11] = ey;
    }
  },
  step(o, t, d, k, P) {
    const rx = P.x + d[k]!,
      ry = P.y + d[k + 1]!,
      c1x = d[k + 8]!,
      c1y = d[k + 9]!,
      ex = d[k + 10]!,
      ey = d[k + 11]!,
      r4 = d[k + 5]!;

    if (P.dir === 0) {
      const u = ss(t),
        v = 1 - u;

      o.cx = v * v * rx + 2 * v * u * c1x + u * u * ex;
      o.cy = v * v * ry + 2 * v * u * c1y + u * u * ey;
      o.s = 1 - 0.7 * u;
      o.rot = (r4 - 0.5) * 8 * u;
      o.a = t < 0.9 ? 1 : (1 - t) * 10;

      return;
    }

    if (t >= 1) {
      o.a = 1;

      return;
    }

    const u = eo(t),
      v = 1 - u;

    o.cx = v * v * ex + 2 * v * u * c1x + u * u * rx;
    o.cy = v * v * ey + 2 * v * u * c1y + u * u * ry;
    o.s = 0.3 + 0.7 * u;
    o.rot = (r4 - 0.5) * 8 * v;
    o.a = ss(Math.min(1, t * 4));
  },
};

const gather: GrainVariant = {
  grain: 3,
  webgpuStep: "gather",
  natural: "in",
  extra: 2,
  timing: (g, P) => ({ delay: (g.ly / P.h) * 0.4 + (g.lx / P.w) * 0.1 + g.r1 * 0.15, life: 0.5 }),
  prepare(d, stride, count, P) {
    const sc = cloudScale(P);

    for (let i = 0; i < count; i++) {
      const k = i * stride,
        ang = d[k + 3]! * Math.PI * 2,
        dist = (40 + d[k + 4]! * 120) * sc;

      d[k + 8] = Math.cos(ang) * dist;
      d[k + 9] = Math.sin(ang) * dist;
    }
  },
  step(o, t, d, k) {
    if (t >= 1) {
      o.a = 1;

      return;
    }

    const v = 1 - backOut(t);
    o.cx += d[k + 8]! * v;
    o.cy += d[k + 9]! * v;
    o.s = 1 - 0.6 * (1 - Math.min(1, t * 1.5));
    o.rot = (d[k + 5]! - 0.5) * 4 * v;
    o.a = ss(Math.min(1, t * 2.5));
  },
};

const rain: GrainVariant = {
  grain: 3,
  webgpuStep: "rain",
  natural: "in",
  extra: 2,
  timing: (g, P) => ({ delay: (1 - g.ly / P.h) * 0.45 + g.r1 * 0.2, life: 0.5 }),
  prepare(d, stride, count, P) {
    const sc = cloudScale(P);

    for (let i = 0; i < count; i++) {
      const k = i * stride;
      d[k + 8] = (d[k + 3]! - 0.5) * 20;
      d[k + 9] = (120 + d[k + 4]! * 200) * sc;
    }
  },
  step(o, t, d, k) {
    if (t >= 1) {
      o.a = 1;

      return;
    }

    const LAND = 0.82;

    if (t < LAND) {
      const q = t / LAND;
      o.cx += d[k + 8]! * (1 - q);
      o.cy -= d[k + 9]! * (1 - q * q);
    } else {
      const q = (t - LAND) / (1 - LAND);
      o.cy -= lookupSinPi(q) * (1.5 + d[k + 5]! * 2.5) * (1 - q);
    }

    o.a = ss(Math.min(1, t * 4));
  },
};

const print: GrainVariant = {
  grain: 3,
  webgpuStep: "print",
  natural: "in",
  tint: [0.08, 0.08, 0.09], // fresh ink is black
  timing: (g, P) => ({ delay: (g.row / Math.max(1, P.rows - 1)) * 0.8 + g.r1 * 0.03, life: 0.3 }),
  step(o, t) {
    if (t >= 1) {
      o.a = 1;

      return;
    }

    const v = 1 - eo(t);
    o.cy -= 8 * v;
    o.s = 1 + 0.45 * v;
    o.k = 1 - ss(t); // fresh black ink, fades to the real colors
    o.a = ss(Math.min(1, t * 2.5));
  },
};

const charge: GrainVariant = {
  grain: 3,
  skipInvisibleBaseAlpha: true,
  webgpuStep: "charge",
  end: 1,
  ownsOrigin: true,
  extra: 5,
  tint: "dominant", // heats toward the element's own color
  timing: (g, P) => ({
    delay: (Math.hypot(g.lx - P.ox, g.ly - P.oy) / (P.maxD || 1)) * 0.4 + g.r1 * 0.06,
    life: 0.5,
  }),
  prepare(d, stride, count, P) {
    const f = burstOut(d, P, (P.n0 > 0 ? P.n0 : 1) * 1.4, 8, false);

    for (let i = 0; i < count; i++) {
      const k = i * stride,
        lx = d[k]!,
        ly = d[k + 1]!;

      f(k);

      let edge = lx,
        nx = -1,
        ny = 0;

      if (P.w - lx < edge!) {
        edge = P.w - lx;
        nx = 1;
        ny = 0;
      }

      if (ly < edge!) {
        edge = ly;
        nx = 0;
        ny = -1;
      }

      if (P.h - ly < edge!) {
        edge = P.h - ly;
        nx = 0;
        ny = 1;
      }

      d[k + 10] = nx;
      d[k + 11] = ny;
      d[k + 12] = Math.max(0, edge!);
    }
  },
  step(o, t, d, k, _P, a0, a1) {
    const c = a0 < 0 ? 0 : a0 > 1 ? 1 : a0;

    if (c > 0) {
      const c2 = c * c,
        keep = 1 - t,
        r2 = d[k + 3]!,
        r4 = d[k + 5]!;

      const A = c2 * 2.5 * keep;
      o.cx += Math.sin(a1 * 0.05 + r4 * 6.28) * A;
      o.cy += Math.cos(a1 * 0.047 + r2 * 6.28) * A;

      const band = c * 12,
        edge = d[k + 12]!;

      if (edge < band) {
        const f = 1 - edge / band;
        const push = f * c * 6 * d[k + 4]! * keep * (0.6 + 0.4 * Math.sin(a1 * 0.013 + r2 * 6.28));
        o.cx += d[k + 10]! * push;
        o.cy += d[k + 11]! * push;
        o.a *= 1 - 0.3 * f * c;
      }

      o.k = c2 * 0.85; // heat toward the element's dominant color
    }

    if (t > 0) {
      const u = 1 - t,
        e = 1 - u * u * u;

      o.cx += d[k + 8]! * e;
      o.cy += d[k + 9]! * e - 20 * t * t;
      o.s = 1 - 0.6 * t;
      o.rot = (d[k + 5]! - 0.5) * 4 * e;
    }
  },
};

/* ---------- peel and melt (src/dissolve/variants/peel.ts, melt.ts) ---------- */

/** Peel geometry at time t: anchor A, pulled point F (local coords), lift amount. */
function peelGeom(P: Params, t: number, a0: number, a1: number) {
  const L = Math.sqrt(P.w * P.w + P.h * P.h);

  if (P.n0 === 1) return { ax: P.n1, ay: P.n2, fx: a0, fy: a1, L, hand: true };

  const q = t < 0.72 ? t / 0.72 : 1,
    f = ss(q) * L * 1.04;

  return {
    ax: P.w,
    ay: P.h,
    fx: P.w - (P.w / L) * 2 * f,
    fy: P.h - (P.h / L) * 2 * f,
    L,
    hand: false,
  };
}

const peel: GrainVariant = {
  grain: 3,
  end: 1.2,
  ownsOrigin: true,
  tint: "paper", // back of the sticker
  duration: () => 1900,
  timing: () => ({ delay: 0, life: 1.2 }),
  step(o, t, d, k, P, a0, a1) {
    // Anchor A pulled to F; the fold is the bisector of AF (see src/dissolve/variants/peel.ts).
    const { ax, ay, fx, fy, L, hand } = peelGeom(P, t, a0, a1);
    o.a = 1;

    let nx = fx - ax,
      ny = fy - ay;

    const len = Math.sqrt(nx * nx + ny * ny);

    if (len > 0.5) {
      nx /= len;
      ny /= len;

      const lx = d[k]!,
        ly = d[k + 1]!;

      const sd = (lx - (ax + fx) / 2) * nx + (ly - (ay + fy) / 2) * ny;

      if (sd < 0) {
        // The flap is drawn in one piece by post() below (smooth paper, exact shape).
        o.cx -= 2 * sd * nx;
        o.cy -= 2 * sd * ny;
        o.s = 0;
      } else {
        const mx = lx - 2 * sd * nx,
          my = ly - 2 * sd * ny;

        if (mx >= 0 && mx <= P.w && my >= 0 && my <= P.h)
          o.s = 0; // under the flap
        else if (sd < 26) {
          const q = 1 - sd / 26;
          o.dark = 0.32 * q * q;
        } // shadow cast by the flap
      }
    }

    if (hand) {
      if (t > 0.6) o.s *= 1 - ss((t - 0.6) / 0.4);

      return;
    }

    if (t > 0.62) {
      const v = (t - 0.62) / 0.38,
        e = v * v;

      o.cx -= (P.w / L) * 160 * e;
      o.cy -= (P.h / L) * 160 * e + 40 * e;
      o.rot = -0.6 * e;
      o.s *= 1 - ss(v);
    }
  },
  /**
   * Draws the peeled flap in one piece: the view mirrored across the fold, clipped to the
   * peeled half plane, then covered with a paper gradient (crease, curl highlight, matte).
   * The view's own alpha shapes it, so rounded corners stay rounded.
   */
  post(b, p, offX, offY) {
    const { overlay, ctx, flap, fctx } = ensureStage();
    const { P } = b;
    const t = Math.min(1, Math.max(0, p / 1.2));
    const G = peelGeom(P, t, b.aux.a0, b.aux.a1);

    let nx = G.fx - G.ax,
      ny = G.fy - G.ay;

    const len = Math.sqrt(nx * nx + ny * ny);

    if (len < 0.5) return;
    nx /= len;
    ny /= len;

    const mx = (G.ax + G.fx) / 2,
      my = (G.ay + G.fy) / 2;

    const c0 = mx * nx + my * ny; // fold line: x . n = c0

    // Lift (auto mode) or final shrink (hand mode), around the flap centre.
    let tx = 0,
      ty = 0,
      rot = 0,
      sc = 1;

    if (G.hand) {
      if (t > 0.6) sc = 1 - ss((t - 0.6) / 0.4);
    } else if (t > 0.62) {
      const v = (t - 0.62) / 0.38,
        e = v * v;

      tx = -(P.w / G.L) * 160 * e;
      ty = -(P.h / G.L) * 160 * e - 40 * e;
      rot = -0.6 * e;
      sc = 1 - ss(v);
    }

    if (sc <= 0.01) return;

    if (flap.width !== overlay.width || flap.height !== overlay.height) {
      flap.width = overlay.width;
      flap.height = overlay.height;
    }

    const stageDpr = getStageDpr();
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, flap.width, flap.height);
    // world = stageDpr * T(P.x + off) * [lift about the reflected fold midpoint] * Reflect
    fctx.translate((P.x + offX) * stageDpr, (P.y + offY) * stageDpr);
    fctx.scale(stageDpr, stageDpr);
    fctx.translate(mx + tx, my + ty);
    fctx.rotate(rot);
    fctx.scale(sc, sc);
    fctx.translate(-mx, -my);
    fctx.transform(
      1 - 2 * nx * nx,
      -2 * nx * ny,
      -2 * nx * ny,
      1 - 2 * ny * ny,
      2 * c0 * nx,
      2 * c0 * ny,
    );
    // Peeled half plane of the view, in local (pre reflection) coords.
    const big = 4 * G.L + P.w + P.h;

    const ux = -ny,
      uy = nx; // along the fold

    fctx.beginPath();
    fctx.moveTo(mx + ux * big, my + uy * big);
    fctx.lineTo(mx - ux * big, my - uy * big);
    fctx.lineTo(mx - ux * big - nx * big, my - uy * big - ny * big);
    fctx.lineTo(mx + ux * big - nx * big, my + uy * big - ny * big);
    fctx.closePath();
    // Mirror the view, then keep only the flap side with an exact mask (a clip leaked hairlines).
    fctx.drawImage(b.source, 0, 0, P.w, P.h);
    fctx.globalCompositeOperation = "destination-in";
    fctx.fillStyle = "#000";
    fctx.fill();
    // Paper over the view's shape: gradient from the fold into the flap.
    fctx.globalCompositeOperation = "source-atop";
    const gr = fctx.createLinearGradient(mx, my, mx - nx * G.L, my - ny * G.L);

    const stop = (px: number, shade: number) => {
      const v = Math.round(shade * 246);
      gr.addColorStop(Math.min(1, px / G.L), `rgb(${v - 5}, ${v - 3}, ${v})`);
    };

    stop(0, 0.8);
    stop(6, 0.97);
    stop(40, 0.88);
    stop(G.L, 0.86);
    fctx.fillStyle = gr;
    fctx.fillRect(-big, -big, big * 2 + P.w, big * 2 + P.h);
    fctx.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(flap, 0, 0);
    ctx.restore();
  },
};

const melt: GrainVariant = {
  // Warm wax: sag + drips on one global clock (see src/dissolve/variants/melt.tsx).
  grain: 3,
  extra: 3,
  end: 1.2,
  ownsOrigin: true,
  goo: 2.6,
  duration: () => 1800,
  timing: () => ({ delay: 0, life: 1.2 }),
  prepare(d, stride, count, P) {
    const ph = Math.random() * Math.PI * 2;

    const drips = 3 + Math.floor(Math.random() * 4),
      dx: number[] = [],
      da: number[] = [],
      dw: number[] = [];

    for (let j = 0; j < drips; j++) {
      dx.push(((j + 0.25 + Math.random() * 0.5) / drips) * P.w);
      da.push(0.55 + Math.random() * 0.45);
      dw.push(5 + Math.random() * 7);
    }

    for (let i = 0; i < count; i++) {
      const k = i * stride,
        x = d[k]!;

      d[k + 8] = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((x / P.w) * 5.2 + ph));

      let best = 0,
        off = 0;

      for (let j = 0; j < drips; j++) {
        const g = da[j]! * Math.exp(-((x - dx[j]!) ** 2) / (2 * dw[j]! * dw[j]!));

        if (g > best) {
          best = g;
          off = dx[j]! - x;
        }
      }

      d[k + 9] = best;
      d[k + 10] = off;
    }
  },
  step(o, t, d, k, P) {
    const v = d[k + 1]! / P.h,
      e = t * t * (1.6 - 0.6 * t),
      sag = d[k + 8]!,
      drip = d[k + 9]!;

    const v15 = v * Math.sqrt(v),
      v4 = v * v * v * v;

    const A = P.h * 0.55 * sag,
      B = (P.h * 1.6 + 160) * drip;

    o.cy += e * (A * v15 + B * v4) + 14 * e * sag;
    o.cx += d[k + 10]! * 0.45 * e * drip * v4;
    o.a = 1;
    // Grow each grain with the local stretch (d dy / d ly) so the flow stays continuous.
    const stretch = 1 + (e * (A * 1.5 * Math.sqrt(v) + B * 4 * v * v * v)) / P.h;
    o.s = Math.min(3.2, stretch) * (t < 0.72 ? 1 : 1 - ss((t - 0.72) / 0.28));
  },
};

/* ---------- morph (src/dissolve/variants/morph.tsx) ---------- */

const MORPH_END = 1.1,
  MORPH_LIFE = 0.6,
  MS = 10;

function cellLuminance(src: HTMLCanvasElement, cols: number, rows: number) {
  const c = document.createElement("canvas");
  c.width = cols;
  c.height = rows;
  const x = canvas2d(c, { willReadFrequently: true });
  x.drawImage(src, 0, 0, cols, rows);
  const px = x.getImageData(0, 0, cols, rows).data;
  const out = new Float32Array(cols * rows);

  for (let i = 0; i < cols * rows; i++) {
    const j = i * 4;
    out[i] = ((0.2126 * px[j]! + 0.7152 * px[j + 1]! + 0.0722 * px[j + 2]!) / 255) * (px[j + 3]! / 255);
  }

  return out;
}

const sortedCells = (lum: Float32Array) => Array.from(lum.keys()).sort((a, b) => lum[a]! - lum[b]!);

export type MorphOptions = { grain?: number; duration?: number; reverse?: boolean };

export interface MorphResult {
  done: Promise<void>;
  aux: Aux;
}

/**
 * Morphs view A into view B: grains are paired by brightness rank and fly along a curve,
 * A fading out while B fades in. reverse plays B back into A.
 */
export function morph(
  a: Snapshot,
  b: Snapshot,
  { grain = 4, duration = 1100, reverse = false }: MorphOptions = {},
): MorphResult {
  const { promise: done, resolve: resolveDone } = Promise.withResolvers<void>();
  const aux = { a0: 0, a1: 0 };

  if (reducedMotion() || !(a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0)) {
    resolveDone();

    return { done, aux };
  }

  const { ctx } = ensureStage();
  const g = grain;

  const colsA = Math.ceil(a.w / g),
    rowsA = Math.ceil(a.h / g),
    colsB = Math.ceil(b.w / g),
    rowsB = Math.ceil(b.h / g);

  const nA = colsA * rowsA,
    nB = colsB * rowsB,
    N = Math.max(nA, nB);

  const ordA = sortedCells(cellLuminance(a.source, colsA, rowsA));
  const ordB = sortedCells(cellLuminance(b.source, colsB, rowsB));
  const d = new Float32Array(N * MS);

  const ia_ = new Int32Array(N),
    ib_ = new Int32Array(N);

  let lastA = -1,
    lastB = -1;

  for (let k = 0; k < N; k++) {
    const ra = Math.floor((k * nA) / N),
      rb = Math.floor((k * nB) / N);

    const ia = ordA[ra]!,
      ib = ordB[rb]!;

    ia_[k] = ia;
    ib_[k] = ib;

    const ax = a.x + ((ia % colsA) + 0.5) * g,
      ay = a.y + (Math.floor(ia / colsA) + 0.5) * g;

    const bx = b.x + ((ib % colsB) + 0.5) * g,
      by = b.y + (Math.floor(ib / colsB) + 0.5) * g;

    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy);

    let px: number;
    let py: number;

    if (len > 1e-3) {
      px = -dy / len;
      py = dx / len;
    } else {
      const an = Math.random() * Math.PI * 2;
      px = Math.cos(an);
      py = Math.sin(an);
    }

    const off = (Math.random() - 0.5) * Math.min(48, 10 + len * 0.3); // gentle arcs
    const j = k * MS;
    d[j] = ax;
    d[j + 1] = ay;
    d[j + 2] = bx;
    d[j + 3] = by;
    d[j + 4] = (ax + bx) / 2 + px * off;
    d[j + 5] = (ay + by) / 2 + py * off;
    d[j + 6] = ((ia % colsA) / Math.max(1, colsA - 1)) * 0.3 + Math.random() * 0.08;
    d[j + 7] = MORPH_LIFE; // left to right sweep
    d[j + 8] = ra !== lastA ? 1 : 0;
    d[j + 9] = rb !== lastB ? 1 : 0;
    lastA = ra;
    lastB = rb;
  }

  const sg = g * DPR;

  const burst: DrawBurst = {
    end: MORPH_END,
    rev: reverse,
    duration,
    start: performance.now(),
    sx0: scrollX,
    sy0: scrollY,
    aux,
    manual: null,
    finish: resolveDone,
    draw(p, offX, offY) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

      for (let k = 0; k < N; k++) {
        const j = k * MS;
        let t = (p - d[j + 6]!) / d[j + 7]!;
        t = t < 0 ? 0 : t > 1 ? 1 : t;

        const u = ss(t),
          v = 1 - u;

        const cx = v * v * d[j]! + 2 * v * u * d[j + 4]! + u * u * d[j + 2]! + offX;
        const cy = v * v * d[j + 1]! + 2 * v * u * d[j + 5]! + u * u * d[j + 3]! + offY;
        const s = t === 0 || t === 1 ? 1 : 1 + 0.18 * Math.sin(Math.PI * t);
        const cross = ss(Math.min(1, Math.max(0, (t - 0.3) / 0.4)));
        const hw = (g * s) / 2;

        const alA = d[j + 8]! * (1 - cross),
          alB = d[j + 9]! * cross;

        if (alA > 0.01) {
          ctx.globalAlpha = alA;
          const ia = ia_[k]!;
          ctx.drawImage(
            a.source,
            (ia % colsA) * sg,
            Math.floor(ia / colsA) * sg,
            sg,
            sg,
            cx - hw,
            cy - hw,
            g * s,
            g * s,
          );
        }

        if (alB > 0.01) {
          ctx.globalAlpha = alB;
          const ib = ib_[k]!;
          ctx.drawImage(
            b.source,
            (ib % colsB) * sg,
            Math.floor(ib / colsB) * sg,
            sg,
            sg,
            cx - hw,
            cy - hw,
            g * s,
            g * s,
          );
        }
      }
    },
  };

  const handle = { done, aux, set() {}, release() {}, cancel() {} };
  launch(burst, handle);

  return handle;
}

/* ---------- shatter (src/dissolve/variants/shatter.tsx) ---------- */

// Native draws the shards with Skia <Vertices>. Here every shard is one polygon filled with a
// pattern of the snapshot, moved by the same per shard math (crack gap, launch, gravity,
// spin, pseudo 3D flip with light and glint), plus the white impact flash for exits.
const SHARDS = 220,
  GRAVITY_HALF = 450,
  PI3 = Math.PI * 3;

/** Sutherland-Hodgman clip of a convex polygon against [0, w] x [0, h]. */
function clipRect(poly: Point[], w: number, h: number) {
  const planes = [
    (p: Point) => p.x,
    (p: Point) => w - p.x,
    (p: Point) => p.y,
    (p: Point) => h - p.y,
  ];

  let out = poly;

  for (const f of planes) {
    if (!out.length) break;
    const inp = out;
    out = [];

    for (let i = 0; i < inp.length; i++) {
      const a = inp[i]!,
        b = inp[(i + 1) % inp.length]!,
        fa = f(a),
        fb = f(b);

      if (fa >= 0) out.push(a);

      if (fa >= 0 !== fb >= 0) {
        const u = fa / (fa - fb);
        out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
      }
    }
  }

  return out;
}

function centroid(poly: Point[]) {
  let A = 0,
    cx = 0,
    cy = 0;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!,
      b = poly[(i + 1) % poly.length]!,
      c = a.x * b.y - b.x * a.y;

    A += c;
    cx += (a.x + b.x) * c;
    cy += (a.y + b.y) * c;
  }

  A /= 2;

  if (Math.abs(A) < 1e-9) return { A: 0, x: poly[0]!.x, y: poly[0]!.y };

  return { A, x: cx / (6 * A), y: cy / (6 * A) };
}

/** Polar grid of jittered rays and geometric rings around (ox, oy), clipped to the rect. */
function polarShards(
  w: number,
  h: number,
  ox: number,
  oy: number,
  maxD: number,
  q: number,
  S: number,
) {
  const base = Math.random() * Math.PI * 2,
    sector = (Math.PI * 2) / S;

  const rMin = Math.min(14, Math.max(8, maxD * 0.04)),
    rEnd = (maxD / Math.cos(sector / 2)) * 1.05;

  const radii = [0];

  for (let r = rMin; ; r *= q) {
    radii.push(r);

    if (r >= rEnd) break;
  }

  const rings = radii.length,
    grid: Point[][] = [];

  for (let k = 0; k < rings; k++) {
    const row: Point[] = [],
      last = k === rings - 1;

    for (let j = 0; j < S; j++) {
      if (k === 0) {
        row.push({ x: ox, y: oy });
        continue;
      }

      const th = base + j * sector + (last ? 0 : (Math.random() - 0.5) * 0.3 * sector);
      const r = last ? radii[k] : radii[k]! * (1 + (Math.random() - 0.5) * 0.12);
      row.push({ x: ox + Math.cos(th) * r!, y: oy + Math.sin(th) * r! });
    }

    grid.push(row);
  }

  const out: Point[][] = [];

  const keep = (tri: Point[]) => {
    const c = clipRect(tri, w, h);

    if (c.length >= 3 && Math.abs(centroid(c).A) > 1e-4) out.push(c);
  };

  const cross = (p: Point, q2: Point, r: Point) =>
    (q2.x - p.x) * (r.y - p.y) - (q2.y - p.y) * (r.x - p.x);

  for (let k = 0; k < rings - 1; k++)
    for (let j = 0; j < S; j++) {
      const j2 = (j + 1) % S,
        A = grid[k]![j]!,
        B = grid[k]![j2]!,
        C = grid[k + 1]![j2]!,
        D = grid[k + 1]![j]!;

      const acOk = cross(A, B, C) * cross(A, C, D) > 0,
        bdOk = cross(A, B, D) * cross(B, C, D) > 0;

      if (k === 0) keep([A, C, D]);
      else if (acOk && (!bdOk || Math.random() < 0.5)) {
        keep([A, B, C]);
        keep([A, C, D]);
      } else {
        keep([A, B, D]);
        keep([B, C, D]);
      }
    }

  return out;
}

function shatterMesh(
  w: number,
  h: number,
  ox: number,
  oy: number,
  target: number,
  fvx: number,
  fvy: number,
) {
  const cx = Math.min(w, Math.max(0, ox)),
    cy = Math.min(h, Math.max(0, oy));

  const maxD = Math.max(
    Math.hypot(cx, cy),
    Math.hypot(w - cx, cy),
    Math.hypot(cx, h - cy),
    Math.hypot(w - cx, h - cy),
    1,
  );

  let S = 10 + Math.floor(Math.random() * 5),
    q = 1.8;

  let polys = polarShards(w, h, cx, cy, maxD, q, S);

  for (let guard = 0; polys.length < target && guard < 80; guard++) {
    if (q > 1.42) q -= 0.06;
    else if (S < 64) S += 2;
    else break;
    polys = polarShards(w, h, cx, cy, maxD, q, S);
  }

  const shards = polys.map((poly) => {
    const g = centroid(poly);

    let ux = g.x - cx,
      uy = g.y - cy;

    const len = Math.hypot(ux, uy);

    if (len < 1e-3) {
      const a = Math.random() * Math.PI * 2;
      ux = Math.cos(a);
      uy = Math.sin(a);
    } else {
      ux /= len;
      uy /= len;
    }

    const dn = Math.min(1, len / maxD),
      speed = (120 + Math.random() * 200) * (1 - 0.6 * dn);

    // Vertices relative to the centroid, pushed out by half a pixel so neighbours overlap
    // and no hairline crack shows while the glass is still whole.
    const pts = new Float32Array(poly.length * 2);
    poly.forEach((p, i) => {
      const dx = p.x - g.x,
        dy = p.y - g.y,
        l = Math.hypot(dx, dy) || 1;

      pts[i * 2] = dx + (dx / l) * 0.5;
      pts[i * 2 + 1] = dy + (dy / l) * 0.5;
    });

    return {
      gx: g.x,
      gy: g.y,
      vx: ux * speed + fvx * 0.3,
      vy: uy * speed + fvy * 0.3,
      ux,
      uy,
      spin: Math.random() - 0.5,
      flip: Math.random(),
      delay: dn * 0.15 + Math.random() * 0.05,
      life: 0.8,
      pts,
    };
  });

  return { shards, ox: cx, oy: cy, flashR: Math.min(170, Math.max(60, maxD * 0.55)) };
}

const shatter: CustomVariant = {
  grain: 3,
  end: 1,
  custom: true,
  start(opts, finish, aux) {
    const { ctx } = ensureStage();
    const { w, h, source } = opts;
    const o = originPoint(opts.origin, w, h);
    const n0 = opts.n?.[0] ?? 0;
    const target = Math.round(Math.min(400, Math.max(60, n0 > 0 ? n0 : SHARDS)));
    const M = shatterMesh(w, h, o.x, o.y, target, opts.velocity?.x ?? 0, opts.velocity?.y ?? 0);

    const duration = opts.duration ?? 1500,
      sec = duration / 1000,
      rev = opts.direction === "in";

    const pattern = ctx.createPattern(source, "no-repeat")!;
    let patternSrcDpr = Number.NaN;
    let patternTransforms: DOMMatrix[] = [];

    const path = (pts: Float32Array) => {
      ctx.beginPath();
      ctx.moveTo(pts[0]!, pts[1]!);

      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
      ctx.closePath();
    };

    return {
      end: 1,
      rev,
      duration,
      start: opts.hold ? null : performance.now(),
      sx0: scrollX,
      sy0: scrollY,
      aux,
      manual: null,
      finish,
      draw(tn, offX, offY) {
        const X = opts.x + offX,
          Y = opts.y + offY,
          stageDpr = getStageDpr();

        const srcDpr = source.width > 0 ? source.width / Math.max(1, w) : stageDpr;

        if (srcDpr !== patternSrcDpr) {
          patternSrcDpr = srcDpr;
          patternTransforms = M.shards.map(
            (shard) => new DOMMatrix([1 / srcDpr, 0, 0, 1 / srcDpr, -shard.gx, -shard.gy]),
          );
        }

        for (let shardIndex = 0; shardIndex < M.shards.length; shardIndex += 1) {
          const s = M.shards[shardIndex]!;
          let t = (tn - s.delay) / s.life;
          t = t < 0 ? 0 : t > 1 ? 1 : t;

          let px = X + s.gx,
            py = Y + s.gy,
            ang = 0,
            fy = 1,
            a = 1,
            light = 1,
            gl = 0;

          if (t > 0) {
            const gap = t < 0.08 ? (1.5 * t) / 0.08 : 1.5,
              T = t * sec * s.life;

            px += s.ux * gap + s.vx * T;
            py += s.uy * gap + s.vy * T + GRAVITY_HALF * T * T;
            ang = s.spin * 6 * t;
            const phi = s.flip * PI3 * t;
            fy = Math.cos(phi);
            const f = t <= 0.6 ? 0 : (t - 0.6) / 0.4;
            a = t >= 1 ? 0 : 1 - f * f * (3 - 2 * f);
            light = 0.6 + 0.4 * Math.abs(fy);

            const sp = Math.sin(phi),
              s2 = sp * sp;

            gl = sp > 0 ? 0.55 * s2 * s2 * s2 * a : 0;
          }

          if (a <= 0.01 || Math.abs(fy) < 0.02) continue;

          const ca = Math.cos(ang),
            sa = Math.sin(ang);

          // shard space: translate to the centroid, rotate, squash y by the flip
          ctx.setTransform(
            ca * stageDpr,
            sa * stageDpr,
            -sa * fy * stageDpr,
            ca * fy * stageDpr,
            px * stageDpr,
            py * stageDpr,
          );
          pattern.setTransform(patternTransforms[shardIndex]);
          path(s.pts);
          ctx.globalAlpha = a;
          ctx.fillStyle = pattern;
          ctx.fill();

          if (light < 0.99) {
            ctx.globalAlpha = (1 - light) * a;
            ctx.fillStyle = "#000";
            ctx.fill();
          }

          if (gl > 0.01) {
            ctx.globalAlpha = gl;
            ctx.fillStyle = "rgb(240, 247, 255)";
            ctx.fill();
          }
        }

        if (!rev && tn > 0) {
          const g = Math.min(1, tn / 0.22),
            u = 1 - g,
            r = Math.max(0.5, M.flashR * (1 - u * u * u));

          const fc = Math.min(1, tn / 0.3),
            op = 0.85 * (1 - fc * fc * (3 - 2 * fc)) * Math.min(1, tn / 0.015);

          if (op > 0.01) {
            const cx = X + M.ox,
              cy = Y + M.oy;

            ctx.setTransform(stageDpr, 0, 0, stageDpr, 0, 0);
            const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            grad.addColorStop(0, "rgba(255,255,255,0.95)");
            grad.addColorStop(1, "rgba(255,255,255,0)");
            ctx.globalAlpha = op;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.globalAlpha = 1;
      },
    };
  },
};

export const VARIANTS = {
  dust,
  sand,
  ember,
  pixel,
  vortex,
  snap,
  fling,
  stream,
  gather,
  rain,
  print,
  charge,
  peel,
  melt,
  morph: { grain: 4, custom: true },
  shatter,
} satisfies Record<string, Variant>;

/* ---------- params (core.ts buildParams) ---------- */

function originPoint(o: Origin | undefined, w: number, h: number): Point {
  if (o === "left") return { x: 0, y: h / 2 };

  if (o === "right") return { x: w, y: h / 2 };

  if (o === "top") return { x: w / 2, y: 0 };

  if (o === "bottom") return { x: w / 2, y: h };

  if (o === "center" || !o) return { x: w / 2, y: h / 2 };

  return o;
}

function originField(o: Origin, lx: number, ly: number, P: Params) {
  if (o === "left") return lx / P.w;

  if (o === "right") return 1 - lx / P.w;

  if (o === "top") return ly / P.h;

  if (o === "bottom") return 1 - ly / P.h;

  return Math.hypot(lx - P.ox, ly - P.oy) / (P.maxD || 1);
}

function buildParams(b: PlayOptions, grain: number, duration: number): Params {
  const { w, h } = b;
  const o = originPoint(b.origin, w, h);

  const maxD = Math.max(
    Math.hypot(o.x, o.y),
    Math.hypot(w - o.x, o.y),
    Math.hypot(o.x, h - o.y),
    Math.hypot(w - o.x, h - o.y),
  );

  const t = b.target,
    n = b.n ?? [];

  return {
    x: b.x,
    y: b.y,
    w,
    h,
    grain,
    cols: Math.ceil(w / grain),
    rows: Math.ceil(h / grain),
    maxR: Math.hypot(w / 2, h / 2),
    dir: b.direction === "in" ? 1 : 0,
    sec: duration / 1000,
    hasOrigin: b.origin ? 1 : 0,
    ox: o.x,
    oy: o.y,
    maxD,
    vx: b.velocity?.x ?? 0,
    vy: b.velocity?.y ?? 0,
    tx: t ? t.x + t.width / 2 : innerWidth / 2,
    ty: t ? t.y + t.height / 2 : innerHeight - 64,
    tw: t?.width ?? 24,
    th: t?.height ?? 24,
    n0: n[0] ?? 0,
    n1: n[1] ?? 0,
    n2: n[2] ?? 0,
    n3: n[3] ?? 0,
  };
}

/* ---------- tint layers ---------- */

function dominant(canvas: HTMLCanvasElement) {
  const w = 48,
    h = Math.max(1, Math.round((48 * canvas.height) / canvas.width));

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = canvas2d(c, { willReadFrequently: true });
  x.drawImage(canvas, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data;

  const count = new Float32Array(512),
    sum = new Float32Array(1536);

  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3]! < 128) continue;

    const r = px[i]!,
      g = px[i + 1]!,
      b = px[i + 2]!;

    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);

    const wt = 0.15 + (mx ? (mx - mn) / mx : 0);
    const q = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    count[q]! += wt;
    sum[q * 3]! += r * wt;
    sum[q * 3 + 1]! += g * wt;
    sum[q * 3 + 2]! += b * wt;
  }

  let best = 0;

  for (let q = 1; q < 512; q++) if (count[q]! > count[best]!) best = q;
  const n = count[best] || 1;

  return [sum[best * 3]! / n, sum[best * 3 + 1]! / n, sum[best * 3 + 2]! / n];
}

function tintLayer(source: HTMLCanvasElement, tint: Tint) {
  const c = document.createElement("canvas");
  c.width = source.width;
  c.height = source.height;
  const t = canvas2d(c);
  t.drawImage(source, 0, 0);

  if (tint === "paper") {
    t.globalCompositeOperation = "source-atop";
    t.fillStyle = "rgb(236, 238, 243)";
    t.fillRect(0, 0, c.width, c.height);

    return c;
  }

  if (tint === "dominant") {
    const lift = (v: number) => Math.round(v + (255 - v) * 0.3);
    const [r, g, b] = dominant(source);
    t.globalCompositeOperation = "source-atop";
    t.fillStyle = `rgb(${lift(r!)}, ${lift(g!)}, ${lift(b!)})`;
  } else {
    // modulate: source x color, alpha restored afterwards
    t.globalCompositeOperation = "multiply";
    t.fillStyle = `rgb(${tint.map((v) => Math.round(v * 255)).join(",")})`;
    t.fillRect(0, 0, c.width, c.height);
    t.globalCompositeOperation = "destination-in";
    t.drawImage(source, 0, 0);

    return c;
  }

  t.fillRect(0, 0, c.width, c.height);

  return c;
}

/* ---------- play + loop ---------- */

/**
 * Scans a snapshot canvas once to find all grain cells containing at least one non-transparent
 * pixel (alpha > 0). Cells that are 100% transparent (rounded corners, transparent margins) are
 * excluded from the Canvas 2D loop so neither physics nor drawImage runs for invisible grains.
 * Returns null if every cell is visible or pixel readback is unavailable.
 */
function collectOpaqueGrainIndices(
  source: HTMLCanvasElement,
  cols: number,
  rows: number,
  sg: number,
): Uint32Array | null {
  const srcW = source.width;
  const srcH = source.height;

  if (srcW <= 0 || srcH <= 0 || cols <= 0 || rows <= 0 || sg <= 0) {
    return null;
  }

  let data: Uint8ClampedArray;

  try {
    const ctx = source.getContext("2d", { willReadFrequently: true }) ?? source.getContext("2d");

    if (!ctx) return null;
    data = ctx.getImageData(0, 0, srcW, srcH).data;
  } catch {
    return null;
  }

  const total = cols * rows;
  const opaque = new Uint32Array(total);
  let visibleCount = 0;

  for (let r = 0; r < rows; r++) {
    const y0 = Math.max(0, Math.floor(r * sg));
    const y1 = Math.min(srcH, Math.ceil((r + 1) * sg));

    if (y0 >= y1) continue;

    for (let c = 0; c < cols; c++) {
      const x0 = Math.max(0, Math.floor(c * sg));
      const x1 = Math.min(srcW, Math.ceil((c + 1) * sg));

      if (x0 >= x1) continue;

      let visible = false;

      for (let py = y0; py < y1 && !visible; py++) {
        const rowOffset = py * srcW;

        for (let px = x0; px < x1; px++) {
          if (data[(rowOffset + px) * 4 + 3] !== 0) {
            visible = true;
            break;
          }
        }
      }

      if (visible) {
        opaque[visibleCount++] = r * cols + c;
      }
    }
  }

  if (visibleCount === total) return null;

  return opaque.subarray(0, visibleCount);
}

function isVariantPreset(preset: string): preset is keyof typeof VARIANTS {
  return Object.hasOwn(VARIANTS, preset);
}

const bursts = new Set<Burst>();
let running = false;
let frameId = 0;

/**
 * Starts a burst from a snapshot on screen. Returns a handle: done resolves when the grains are
 * gone, aux feeds gesture driven variants (charge, peel), set(p) scrubs, release() plays on.
 */
export function play(opts: PlayOptions): BurstHandle {
  const preset = opts.preset ?? "dust";
  const v: Variant | undefined = isVariantPreset(preset) ? VARIANTS[preset] : undefined;
  const { promise: done, resolve: resolveDone } = Promise.withResolvers<void>();
  const handle: BurstHandle = { done, aux: { a0: 0, a1: 0 }, set() {}, release() {}, cancel() {} };

  // Detached or collapsed elements measure 0 x 0: nothing to draw.
  if (!v || reducedMotion() || !(opts.w > 0 && opts.h > 0)) {
    resolveDone();

    return handle;
  }

  if (v.custom) {
    if (!v.start) {
      resolveDone();

      return handle;
    }

    launch(v.start(opts, resolveDone, handle.aux), handle);

    return handle;
  }

  let grain = opts.grain ?? v.grain;
  const min = Math.sqrt((opts.w * opts.h) / MAX_GRAINS);

  if (grain < min) grain = Math.ceil(min * 2) / 2;
  const P0 = buildParams(opts, grain, 1000);
  const duration = opts.duration ?? (v.duration ? v.duration(P0) : 1500);
  const P = buildParams(opts, grain, duration);
  const end = v.end ?? DEFAULT_END;
  const natural = v.natural ?? "out";
  const dirName = opts.direction ?? (natural === "in" ? "in" : "out");
  const rev = natural !== "both" && natural !== dirName;
  const stride = BASE + (v.extra ?? 0);
  const count = P.cols * P.rows;
  const d = new Float32Array(count * stride);
  const origin = !v.ownsOrigin ? opts.origin : undefined;
  const cascade = opts.field === "cascade" ? cascadeField(P, opts.rows, end) : null;

  const spread = v.spread ?? 0.55,
    jitter = v.jitter ?? 0.08;

  for (let r = 0; r < P.rows; r++)
    for (let c = 0; c < P.cols; c++) {
      const i = r * P.cols + c,
        k = i * stride;

      const g = {
        i,
        col: c,
        row: r,
        lx: (c + 0.5) * grain,
        ly: (r + 0.5) * grain,
        r1: Math.random(),
        r2: Math.random(),
        r3: Math.random(),
        r4: Math.random(),
      };

      const tm = v.timing(g, P);
      d[k] = g.lx;
      d[k + 1] = g.ly;
      d[k + 2] = g.r1;
      d[k + 3] = g.r2;
      d[k + 4] = g.r3;
      d[k + 5] = g.r4;
      d[k + 6] = cascade
        ? cascade(g, tm.life)
        : origin
          ? originField(origin, g.lx, g.ly, P) * spread + g.r1 * jitter
          : tm.delay;
      d[k + 7] = tm.life;
    }

  v.prepare?.(d, stride, count, P);

  const liveDpr = getDisplayDpr();

  const srcDpr =
    opts.source.width > 0 && Math.abs(opts.source.width - P.w * liveDpr) > 2
      ? opts.source.width / Math.max(1, P.w)
      : liveDpr;

  const tintedCanvas = v.tint ? tintLayer(opts.source, v.tint) : null;
  const st = ensureStage();
  const canUseGpu = !v.goo && !v.post;
  const hasAcceleratedRenderer = canUseGpu && Boolean(st.gpu?.isReady() || st.gl?.isReady());

  const activeIndices =
    !hasAcceleratedRenderer && v !== rain
      ? collectOpaqueGrainIndices(opts.source, P.cols, P.rows, grain * srcDpr)
      : null;

  const burst: GrainBurst = {
    v,
    P,
    d,
    stride,
    count,
    activeIndices,
    end,
    rev,
    duration,
    source: opts.source,
    tinted: tintedCanvas,
    sourceBitmap: null,
    tintedBitmap: null,
    disposed: false,
    srcDpr,
    gpuTextures: null,
    webglUploadAttempted: false,
    webgpuResources: null,
    sx0: opts.fixed ? null : scrollX,
    sy0: opts.fixed ? null : scrollY,
    start: opts.hold ? null : performance.now(),
    aux: handle.aux,
    finish: resolveDone,
    manual: null,
  };

  if (!hasAcceleratedRenderer && supportsImageBitmapDecoding()) {
    void createImageBitmap(opts.source)
      .then((bitmap) => {
        if (burst.disposed) {
          bitmap.close();
        } else {
          burst.sourceBitmap = bitmap;
        }
      })
      .catch(() => {});

    if (tintedCanvas) {
      void createImageBitmap(tintedCanvas)
        .then((bitmap) => {
          if (burst.disposed) {
            bitmap.close();
          } else {
            burst.tintedBitmap = bitmap;
          }
        })
        .catch(() => {});
    }
  }

  launch(burst, handle);

  return handle;
}

function disposeBurstResources(b: Burst) {
  if ("disposed" in b) {
    b.disposed = true;
  }

  if ("sourceBitmap" in b && b.sourceBitmap) {
    b.sourceBitmap.close();
    b.sourceBitmap = null;
  }

  if ("tintedBitmap" in b && b.tintedBitmap) {
    b.tintedBitmap.close();
    b.tintedBitmap = null;
  }

  if ("webgpuResources" in b && b.webgpuResources) {
    stage?.gpu?.releaseBurstResources(b.webgpuResources);
    b.webgpuResources = null;
  }

  if ("gpuTextures" in b && b.gpuTextures) {
    stage?.gl?.releaseBurstTextures(b.gpuTextures);
    b.gpuTextures = null;
  }

  if ("tinted" in b && b.tinted) {
    b.tinted.width = 0;
    b.tinted.height = 0;
    b.tinted = null;
  }
}

/** Adds a burst to the loop and wires the handle (scrub, hold, cancel). */
function launch(b: Burst, handle: BurstHandle) {
  ensureStage();
  handle.set = (p) => {
    b.manual = Math.max(0, Math.min(b.end, p));
  };

  handle.release = () => {
    if (b.start) return;
    b.start = performance.now() - ((b.manual ?? 0) / b.end) * b.duration;
    b.manual = null;
  };

  handle.end = b.end;
  handle.cancel = () => {
    bursts.delete(b);
    disposeBurstResources(b);
    b.finish();

    if (bursts.size === 0) {
      stage?.shrink2dLayers();
      stage?.gpu?.suspend();
      scheduleIdleStageDispose();
    }
  };

  bursts.add(b);

  if (!running && !isPageHidden()) {
    running = true;
    frameId = requestAnimationFrame(frame);
  }
}

/** Drops every running burst at once (page change, re-render). Their promises resolve. */
export function cancelAll() {
  if (frameId) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  running = false;

  for (const b of bursts) {
    disposeBurstResources(b);
    b.finish();
  }

  bursts.clear();
  stage?.shrink2dLayers();
  stage?.gpu?.suspend();
  stage?.gl?.clear();
  scheduleIdleStageDispose();
}

/** Cancels active work and releases the DOM, observers, Canvas2D, WebGPU and WebGL stage resources. */
export function disposeEngine() {
  cancelIdleStageDispose();
  cancelAll();
  cancelIdleStageDispose();
  hiddenAt = null;
  const current = stage;

  if (!current) return;
  stage = null;
  current.cleanup();
}

/* ---------- cascade delay field (src/dissolve/variants/cascade.ts) ---------- */

function cascadeField(P: Params, rows: number[] | undefined, end: number) {
  const bounds = (rows ?? []).filter(Number.isFinite).sort((a, b) => a - b);

  const indexOf = (y: number) => {
    let lo = 0,
      hi = bounds.length;

    while (lo < hi) {
      const m = (lo + hi) >> 1;

      if (bounds[m]! <= y) lo = m + 1;
      else hi = m;
    }

    return lo;
  };

  const first = indexOf(0),
    span = Math.max(0, indexOf(Math.max(0, P.h - 0.5)) - first);

  return (g: Grain, life: number) => {
    const B = Math.max(0, end - life - 0.005);
    const fx = Math.min(1, Math.max(0, g.lx / P.w));

    if (bounds.length) {
      const total = span * 0.06 + 0.3 + 0.08,
        k = total > B ? B / total : 1;

      const idx = Math.min(span, Math.max(0, indexOf(g.ly) - first));

      return (idx * 0.06 + fx * 0.3 + g.r1 * 0.08) * k;
    }

    const total = 0.78,
      k = total > B ? B / total : 1;

    return ((g.ly / P.h) * 0.45 + fx * 0.25 + g.r1 * 0.08) * k;
  };
}

const o: Out = { cx: 0, cy: 0, s: 1, rot: 0, a: 1, k: 0, shade: 1, dark: 0, paper: 0 };

const gpuFrameParams: WebGPUFrameParams = {
  progress: 0,
  a0: 0,
  a1: 0,
  srcDpr: 1,
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  ox: 0,
  oy: 0,
  maxR: 0,
  maxD: 0,
  vx: 0,
  vy: 0,
  tw: 0,
  th: 0,
  dir: 0,
  offX: 0,
  offY: 0,
};

function packGrainInstances(
  b: GrainBurst,
  p: number,
  offX: number,
  offY: number,
  buffer: Float32Array,
): number {
  const { P, d, stride, v } = b;
  const g = P.grain;
  const srcDpr = b.srcDpr;
  const a0 = b.aux.a0;
  const a1 = b.aux.a1;
  const halfSg = g * srcDpr * 0.5;
  const invSrcW = 1 / b.source.width;
  const invSrcH = 1 / b.source.height;
  let visible = 0;

  for (let i = 0; i < b.count; i++) {
    const k = i * stride;
    let t = (p - d[k + 6]!) / d[k + 7]!;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    o.a = 1 - t * t * (3 - 2 * t);

    if (v.skipInvisibleBaseAlpha && o.a <= 0.01) continue;

    o.cx = P.x + d[k]!;
    o.cy = P.y + d[k + 1]!;
    o.s = 1;
    o.rot = 0;
    o.k = 0;
    o.shade = 1;
    o.dark = 0;
    o.paper = 0;
    v.step(o, t, d, k, P, a0, a1);

    if (o.a <= 0.01 || o.s <= 0) continue;

    const outIdx = visible * INSTANCE_FLOATS;
    buffer[outIdx] = o.cx + offX;
    buffer[outIdx + 1] = o.cy + offY;
    buffer[outIdx + 2] = o.s;
    buffer[outIdx + 3] = o.rot === 0 ? 1 : lookupCos(o.rot);
    buffer[outIdx + 4] = o.rot === 0 ? 0 : lookupSin(o.rot);
    buffer[outIdx + 5] = (d[k]! * srcDpr - halfSg) * invSrcW;
    buffer[outIdx + 6] = (d[k + 1]! * srcDpr - halfSg) * invSrcH;
    buffer[outIdx + 7] = o.a > 1 ? 1 : o.a;
    buffer[outIdx + 8] = o.k > 1 ? 1 : o.k;
    buffer[outIdx + 9] = o.dark;
    buffer[outIdx + 10] = o.shade;
    buffer[outIdx + 11] = o.paper;
    visible++;
  }

  return visible;
}

function frame(now: number) {
  frameId = 0;
  const st = ensureStage();
  const { overlay, ctx, gpu, gl, goo, gctx } = st;
  let stageDpr = getStageDpr();
  let used2d = false;
  let gpuBegan = false;
  let glBegan = false;
  let dirtyMinX = Infinity;
  let dirtyMinY = Infinity;
  let dirtyMaxX = -Infinity;
  let dirtyMaxY = -Infinity;
  let dirtyFullFrame = false;

  const begin2dFrame = () => {
    if (used2d) return;
    used2d = true;
    stageDpr = st.ensureOverlaySized();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (st.needsFullClear || st.dirtyRect === null) {
      ctx.clearRect(0, 0, overlay.width, overlay.height);
    } else if (st.dirtyRect.w > 0 && st.dirtyRect.h > 0) {
      ctx.clearRect(st.dirtyRect.x, st.dirtyRect.y, st.dirtyRect.w, st.dirtyRect.h);
    }

    st.needsFullClear = false;
  };

  if (gpu?.isReady()) {
    try {
      let hasGpuBurst = false;

      for (const burst of bursts) {
        if ("draw" in burst || burst.v.goo || burst.v.post) continue;

        const raw =
          burst.manual != null
            ? burst.manual
            : burst.start
              ? ((now - burst.start) / burst.duration) * burst.end
              : 0;

        if (raw >= burst.end) continue;

        if (!burst.webgpuResources) {
          burst.webgpuResources = gpu.createBurstResources(
            burst.source,
            burst.tinted,
            burst.d,
            burst.stride,
            burst.count,
            burst.P.grain,
            burst.v.webgpuStep ?? null,
          );
        }

        if (burst.webgpuResources) hasGpuBurst = true;
      }

      if (hasGpuBurst) {
        gpu.beginFrame();
        gpuBegan = true;
      }
    } catch {
      gpu.invalidate();
    }
  }

  for (const b of bursts) {
    const raw = b.manual != null ? b.manual : b.start ? ((now - b.start) / b.duration) * b.end : 0;

    if (raw >= b.end) {
      bursts.delete(b);
      disposeBurstResources(b);
      b.finish();
      continue;
    }

    const p = b.rev ? b.end - raw : raw;

    const offX = b.sx0 == null ? 0 : b.sx0 - scrollX,
      offY = b.sy0 == null ? 0 : b.sy0 - scrollY;

    if ("draw" in b) {
      begin2dFrame();
      dirtyFullFrame = true;
      b.draw(p, offX, offY);
      continue;
    }

    const { P, d, stride, v, srcDpr } = b;

    const g = P.grain,
      sg = g * srcDpr,
      a0 = b.aux.a0,
      a1 = b.aux.a1,
      skipInvisibleBaseAlpha = v.skipInvisibleBaseAlpha === true;

    // Prefer WebGPU compute + instanced rendering; unsupported bursts use the fallback below.
    if (gpu && gpuBegan && b.webgpuResources && !v.goo && !v.post) {
      try {
        gpuFrameParams.progress = p;
        gpuFrameParams.a0 = a0;
        gpuFrameParams.a1 = a1;
        gpuFrameParams.srcDpr = srcDpr;
        gpuFrameParams.x = P.x;
        gpuFrameParams.y = P.y;
        gpuFrameParams.w = P.w;
        gpuFrameParams.h = P.h;
        gpuFrameParams.ox = P.ox;
        gpuFrameParams.oy = P.oy;
        gpuFrameParams.maxR = P.maxR;
        gpuFrameParams.maxD = P.maxD;
        gpuFrameParams.vx = P.vx;
        gpuFrameParams.vy = P.vy;
        gpuFrameParams.tw = P.tw;
        gpuFrameParams.th = P.th;
        gpuFrameParams.dir = P.dir;
        gpuFrameParams.offX = offX;
        gpuFrameParams.offY = offY;

        if (v.webgpuStep) {
          gpu.drawComputedBurst(b.webgpuResources, gpuFrameParams);
        } else {
          const hostInstances = b.webgpuResources.hostInstances;

          if (!hostInstances) throw new Error("WebGPU CPU-render buffer is unavailable");

          const visible = packGrainInstances(b, p, offX, offY, hostInstances);
          gpu.drawCpuBurst(b.webgpuResources, gpuFrameParams, visible);
        }

        continue;
      } catch {
        gpu.abortFrame();
        gpuBegan = false;
        gpu.invalidate();
      }
    }

    // Compatibility GPU path: upload to WebGL only when WebGPU did not draw this burst.
    if (gl?.isReady() && !v.goo && !v.post) {
      if (!b.webglUploadAttempted) {
        b.webglUploadAttempted = true;

        try {
          b.gpuTextures = gl.uploadBurstTextures(b.source, b.tinted);
        } catch {
          b.gpuTextures = null;
        }
      }

      const tex = b.gpuTextures;

      if (tex) {
        if (!glBegan) {
          glBegan = true;
          gl.beginFrame();
        }

        const visible = packGrainInstances(b, p, offX, offY, gl.instanceData);

        if (visible > 0) {
          gl.drawBurst(tex, g, sg / tex.srcWidth, sg / tex.srcHeight, visible);
        }

        continue;
      }
    }

    // Canvas 2D path for goo/post custom variants or non-WebGL2 environments
    begin2dFrame();

    const x = v.goo ? gctx : ctx;
    const trackDirty = !v.goo && !v.post && !dirtyFullFrame;

    if (v.goo || v.post) {
      dirtyFullFrame = true;
    }

    if (v.goo) {
      if (goo.width !== overlay.width) goo.width = overlay.width;

      if (goo.height !== overlay.height) goo.height = overlay.height;
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.clearRect(0, 0, goo.width, goo.height);
    }

    const dx = (P.x + offX) * stageDpr,
      dy = (P.y + offY) * stageDpr;

    const batchResting =
      v === rain &&
      srcDpr === stageDpr &&
      Number.isInteger(sg) &&
      Number.isInteger(dx) &&
      Number.isInteger(dy);

    const srcDrawable = b.sourceBitmap ?? b.source;
    const tintedDrawable = b.tintedBitmap ?? b.tinted;
    const active = !batchResting ? b.activeIndices : null;
    const loopCount = active ? active.length : b.count;
    const halfG = g * 0.5;
    const halfSg = sg * 0.5;
    const unscaledHalfPx = halfG * stageDpr + 2;
    let identityTransformActive = false;

    for (let idx = 0; idx < loopCount; idx++) {
      let i = active ? active[idx]! : idx;
      const k = i * stride;
      let t = (p - d[k + 6]!) / d[k + 7]!;

      if (batchResting && t >= 1) {
        const col = i % P.cols,
          row = Math.floor(i / P.cols);

        const rowEnd = i + P.cols - col;
        const first = i;

        while (i + 1 < rowEnd) {
          const next = (i + 1) * stride;

          if (p - d[next + 6]! < d[next + 7]!) break;
          i++;
        }

        idx = i;

        const sx = col * sg,
          sy = row * sg,
          width = (i - first + 1) * sg;

        identityTransformActive = false;
        x.setTransform(1, 0, 0, 1, dx, dy);
        x.globalAlpha = 1;
        x.drawImage(srcDrawable, sx, sy, width, sg, sx, sy, width, sg);

        if (trackDirty) {
          const bx0 = dx + sx - 2;
          const by0 = dy + sy - 2;
          const bx1 = dx + sx + width + 2;
          const by1 = dy + sy + sg + 2;

          if (bx0 < dirtyMinX) dirtyMinX = bx0;

          if (by0 < dirtyMinY) dirtyMinY = by0;

          if (bx1 > dirtyMaxX) dirtyMaxX = bx1;

          if (by1 > dirtyMaxY) dirtyMaxY = by1;
        }

        continue;
      }

      t = t < 0 ? 0 : t > 1 ? 1 : t;
      o.a = 1 - t * t * (3 - 2 * t);

      if (skipInvisibleBaseAlpha && o.a <= 0.01) continue;

      o.cx = P.x + d[k]!;
      o.cy = P.y + d[k + 1]!;
      o.s = 1;
      o.rot = 0;
      o.k = 0;
      o.shade = 1;
      o.dark = 0;
      o.paper = 0;
      v.step(o, t, d, k, P, a0, a1);

      if (o.a <= 0.01 || o.s <= 0) continue;

      const alpha = o.a > 1 ? 1 : o.a;
      const sx = d[k]! * srcDpr - halfSg;
      const sy = d[k + 1]! * srcDpr - halfSg;
      const worldX = o.cx + offX;
      const worldY = o.cy + offY;
      const isSimple = o.rot === 0 && o.s === 1;

      if (trackDirty) {
        const centerPxX = worldX * stageDpr;
        const centerPxY = worldY * stageDpr;
        const halfPx = isSimple ? unscaledHalfPx : g * o.s * stageDpr * 0.72 + 2;
        const bx0 = centerPxX - halfPx;
        const by0 = centerPxY - halfPx;
        const bx1 = centerPxX + halfPx;
        const by1 = centerPxY + halfPx;

        if (bx0 < dirtyMinX) dirtyMinX = bx0;

        if (by0 < dirtyMinY) dirtyMinY = by0;

        if (bx1 > dirtyMaxX) dirtyMaxX = bx1;

        if (by1 > dirtyMaxY) dirtyMaxY = by1;
      }

      let drawX: number;
      let drawY: number;

      if (isSimple) {
        if (!identityTransformActive) {
          x.setTransform(stageDpr, 0, 0, stageDpr, 0, 0);
          identityTransformActive = true;
        }

        drawX = worldX - halfG;
        drawY = worldY - halfG;
      } else {
        identityTransformActive = false;
        const cs = (o.rot === 0 ? 1 : lookupCos(o.rot)) * o.s * stageDpr;
        const sn = (o.rot === 0 ? 0 : lookupSin(o.rot)) * o.s * stageDpr;
        x.setTransform(cs, sn, -sn, cs, worldX * stageDpr, worldY * stageDpr);
        drawX = -halfG;
        drawY = -halfG;
      }

      x.globalAlpha = alpha;

      if (o.paper > 0) {
        const pv = Math.round(o.paper * 246);
        x.fillStyle = `rgb(${pv - 5}, ${pv - 3}, ${pv})`;
        x.fillRect(drawX, drawY, g, g);
        continue;
      }

      x.drawImage(srcDrawable, sx, sy, sg, sg, drawX, drawY, g, g);

      if (o.dark > 0.005) {
        x.globalAlpha = o.dark;
        x.fillStyle = "#000";
        x.fillRect(drawX, drawY, g, g);
      }

      if (o.k > 0.01 && tintedDrawable) {
        x.globalAlpha = alpha * (o.k > 1 ? 1 : o.k);
        x.drawImage(tintedDrawable, sx, sy, sg, sg, drawX, drawY, g, g);

        if (o.shade < 1) {
          x.globalAlpha = (1 - o.shade) * 0.9;
          x.fillStyle = "#1a1d24";
          x.fillRect(drawX, drawY, g, g);
        }
      }
    }

    v.post?.(b, p, offX, offY);

    if (v.goo) {
      // Blur grows from 0 so the first frame is the exact view; it starts once the wax flows.
      const r = Math.min(1, Math.max(0, (raw - 0.2) / 0.5)) * v.goo * stageDpr;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.filter = r > 0.2 ? `blur(${r.toFixed(2)}px) url(#dissolve-goo)` : "none";
      ctx.drawImage(goo, 0, 0);
      ctx.restore();
    }
  }

  if (used2d) {
    if (dirtyFullFrame) {
      st.dirtyRect = null;
      st.needsFullClear = true;
    } else if (dirtyMinX < dirtyMaxX && dirtyMinY < dirtyMaxY) {
      const rx = Math.max(0, Math.floor(dirtyMinX));
      const ry = Math.max(0, Math.floor(dirtyMinY));
      const rw = Math.min(overlay.width, Math.ceil(dirtyMaxX)) - rx;
      const rh = Math.min(overlay.height, Math.ceil(dirtyMaxY)) - ry;
      st.dirtyRect = rw > 0 && rh > 0 ? { x: rx, y: ry, w: rw, h: rh } : { x: 0, y: 0, w: 0, h: 0 };
    } else {
      st.dirtyRect = { x: 0, y: 0, w: 0, h: 0 };
    }
  } else if (overlay.width > 0) {
    st.shrink2dLayers();
  }

  if (gpuBegan) gpu?.endFrame();
  else gpu?.suspend();

  if (glBegan && gl) gl.canvas.style.visibility = "visible";
  else if (gpuBegan && gl) gl.canvas.style.visibility = "hidden";

  if (!glBegan && gl) {
    gl.clear();
  }

  ctx.globalAlpha = 1;

  if (bursts.size && !isPageHidden()) frameId = requestAnimationFrame(frame);
  else if (bursts.size === 0) {
    st.shrink2dLayers();
    gl?.clear();
    running = false;
    scheduleIdleStageDispose();
  }
}
