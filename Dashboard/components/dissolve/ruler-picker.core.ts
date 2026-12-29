/**
 * RulerPicker for the web, framework free, from dissolve (dissolve-ui). This file is yours.
 * The React component (ruler-picker.tsx) wraps it; it also runs on its own:
 *
 *   createRulerPicker(el, { value: 72.4, min: 30, max: 200, step: 0.1, unit: 'kg', onChange: save });
 *
 * A horizontal ruler you drag under a center needle: 1:1 pan, momentum, then a calm snap on the
 * nearest step. Graduations near the needle stretch with speed (the wake), and the value rolls
 * above it. Wheel, trackpad and arrow keys move it too (shift for a major step). The ruler is
 * drawn on a canvas in the theme tokens: foreground for the majors, muted for the rest, primary
 * for the needle. The value is a NumberTicker (number-ticker.core.ts, installed with it).
 */
import { getDisplayDpr } from "@/lib/gpuDisplay";
import { resolveSliderGestureDirection } from "@/lib/touch";
import { lookupRulerVelocityDecay, lookupRulerWake } from "@/lib/gpuLut";
import {
  CALM,
  clamp,
  el,
  fontOf,
  injectStyle,
  onDisplayChange,
  onThemeChange,
  propsOf,
  reducedMotion as dashboardMotionReduced,
  resolveTokenColor,
  rr,
  scope,
  vibrate,
} from "./kit";
import { createNumberTicker, type NumberTickerInstance } from "./number-ticker.core";

export type RulerPickerProps = {
  value: number;
  /** Called when a new value is committed: immediately for keys, at rest for gestures. */
  onChange?: (value: number) => void;
  /** Called on every step crossed while dragging or gliding. */
  onChanging?: (value: number) => void;
  min: number;
  max: number;
  /** Value between two graduations. Default 1. */
  step?: number;
  /** A labelled major graduation every N steps. Default 10. */
  majorEvery?: number;
  /** Unit next to the value, e.g. 'kg'. */
  unit?: string;
  /** Formats the major graduation labels (and aria-valuetext when formatValueText is omitted). */
  format?: (value: number) => string;
  /** Optional accessible value text formatter for assistive technology. */
  formatValueText?: (value: number) => string;
  /** Accessible slider label. */
  ariaLabel?: string;
  /** Distance between two graduations, px. Default 10. */
  tickSpacing?: number;
  /** Ruler height. Default 76. */
  height?: number;
  /** Shows the rolling value above the ruler. Default true. */
  showValue?: boolean;
  /** Value size. Default 56. */
  fontSize?: number;
  /** A short vibration per step, firmer at the bounds, where the browser has it. Default true. */
  haptics?: boolean;
  /** Disables drag, wheel, and keyboard interaction. Default false. */
  disabled?: boolean;
  /** Disables momentum, wake stretch, and digit rolling when dashboard animations are disabled. */
  reducedMotion?: boolean;
  /** Value classes (weight, color...). */
  valueClassName?: string;
};

export type RulerPickerInstance = {
  update: (props: Partial<RulerPickerProps>) => void;
  destroy: () => void;
};

const DEFAULTS = {
  step: 1,
  majorEvery: 10,
  tickSpacing: 10,
  height: 76,
  showValue: true,
  fontSize: 56,
  haptics: true,
  disabled: false,
  reducedMotion: false,
};

/** How far past a bound the ruler follows the pointer. */
const RUBBER = 0.3;

/** Graduation lengths, the wake stretch near the needle, the top margin. */
const MINOR = 12,
  HALF = 18,
  MAJOR = 26,
  WAKE = 4,
  TOP = 10;

/** Min ms between two step vibrations. */
const TICK_GAP = 25;

const CSS = `
:where([data-dissolve="ruler-picker"]) { display: flex; flex-direction: column; align-items: stretch; direction: ltr; }
:where([data-dissolve="ruler-picker"][data-disabled]) { opacity: 0.5; pointer-events: none; }
:where(.dissolve-ruler-head) { display: flex; align-items: flex-end; justify-content: center; gap: 6px; direction: ltr; }
:where(.dissolve-ruler-value) { font-weight: 700; letter-spacing: -1px; }
:where(.dissolve-ruler-unit) { font-weight: 600; color: var(--dissolve-muted, rgb(142 142 147)); line-height: 1; }
:where(.dissolve-ruler-canvas) { display: block; cursor: grab; touch-action: pan-y; outline: none; border-radius: 8px; }
:where(.dissolve-ruler-canvas[data-dragging]) { cursor: grabbing; will-change: transform; backface-visibility: hidden; }
:where(.dissolve-ruler-canvas:focus-visible) { outline: 2px solid var(--dissolve-accent, var(--accent3, rgb(10 132 255))); outline-offset: 2px; }
`;

function decimalsOf(step: number) {
  const s = String(step);

  if (s.includes("e-")) return Number(s.split("e-")[1]);
  const dot = s.indexOf(".");

  return dot < 0 ? 0 : s.length - dot - 1;
}

type Sample = [number, number];

function sample(list: Sample[], x: number) {
  const now = performance.now();
  list.push([now, x]);

  while (list.length > 2 && now - list[0]![0] > 80) list.shift();
}

function velocity(list: Sample[]) {
  if (list.length < 2) return 0;

  const a = list[0]!,
    b = list[list.length - 1]!,
    dt = (b[0] - a[0]) / 1000;

  return dt > 0 ? (b[1] - a[1]) / dt : 0;
}

/** The ruler, filling the width of el, the rolling value above it. */
export function createRulerPicker(
  host: HTMLElement,
  initial: RulerPickerProps,
): RulerPickerInstance {
  const props = propsOf(DEFAULTS, initial);
  const p = () => props.current;
  const sc = scope();
  const isReduced = () => p().reducedMotion || dashboardMotionReduced();

  host.dataset["dissolve"] = "ruler-picker";
  const head = el("div", "dissolve-ruler-head");
  const unitEl = el("span", "dissolve-ruler-unit");
  unitEl.dir = "auto";
  head.append(unitEl);
  const cv = el("canvas", "dissolve-ruler-canvas");
  cv.tabIndex = 0;
  cv.setAttribute("role", "slider");
  host.append(head, cv);
  const ctx = cv.getContext("2d")!;
  let tk: NumberTickerInstance | null = null;
  let tkHost: HTMLElement | null = null;

  // Geometry, from the props.
  let decimals = 0,
    count = 1,
    sp = 10,
    maxOff = 10,
    W = 0,
    H = 0,
    dpr = 1;

  const toValue = (i: number) => Number((p().min + i * p().step).toFixed(decimals));
  const toIndex = (v: number) => clamp(Math.round((v - p().min) / p().step), 0, count);
  const label = (v: number) => (p().format ? p().format!(v) : v.toFixed(decimals));

  let C = { ink: "", muted: "", needle: "" };
  let fontFamily = "system-ui, sans-serif";

  const readColors = () => {
    C = {
      ink: resolveTokenColor(host, "foreground", "rgb(28 28 30)"),
      muted: resolveTokenColor(host, "muted", "rgb(142 142 147)"),
      needle: resolveTokenColor(host, "primary", "rgb(28 28 30)"),
    };
    fontFamily = fontOf(host);
  };

  let emitted = p().value;

  let off = 0,
    vel = 0,
    wake = 0,
    lastOff = 0,
    last = 0,
    raf = 0;

  let mode: "idle" | "drag" | "decay" | "anim" = "idle";
  /** A user gesture moves the ruler: steps crossed report and buzz. */
  let live = false;
  // A live update still needs a final commit even if the gesture returns to its start.
  let hasLiveUpdate = false;
  let anim: { from: number; to: number; ms: number; t0: number; done?: () => void } | null = null;

  let shown = 0,
    tkAt = 0,
    crossed = 0,
    edge = 0,
    lastTick = 0;

  function syncDisabled() {
    const dis = p().disabled;
    host.toggleAttribute("data-disabled", dis);
    cv.tabIndex = dis ? -1 : 0;
    cv.setAttribute("aria-disabled", String(dis));
  }

  function geometry() {
    const o = p();
    decimals = decimalsOf(o.step);
    count = Math.max(1, Math.round((o.max - o.min) / o.step));
    sp = o.tickSpacing;
    maxOff = count * sp;
    off = lastOff = toIndex(emitted) * sp;
    shown = crossed = toIndex(emitted);
    cv.setAttribute("aria-label", o.ariaLabel ?? (o.unit ? `Value in ${o.unit}` : "Value"));
    cv.setAttribute("aria-valuemin", String(o.min));
    cv.setAttribute("aria-valuemax", String(o.max));
    aria();
  }

  function size() {
    const o = p();
    W = host.clientWidth;
    H = o.height;
    dpr = getDisplayDpr();
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;
    cv.style.marginTop = o.showValue ? "10px" : "0";
  }

  function readoutEl() {
    const o = p();
    head.hidden = !o.showValue;
    unitEl.textContent = o.unit ?? "";
    unitEl.hidden = !o.unit;
    unitEl.style.fontSize = Math.round(o.fontSize * 0.36) + "px";
    unitEl.style.marginBottom = Math.round(o.fontSize * 0.2) + "px";
    tk?.destroy();
    tkHost?.remove();
    tkHost = el("span");
    head.prepend(tkHost);
    tk = createNumberTicker(tkHost, {
      value: toValue(shown),
      decimals,
      fontSize: o.fontSize,
      duration: isReduced() ? 0 : 420,
      stagger: 18,
      separator: "",
      reducedMotion: isReduced(),
      textClassName: valueClass(),
    });
    // After the ticker's own stylesheet, so the value weight wins over the ticker default.
    injectStyle("dissolve-ruler-picker", CSS);
  }

  const valueClass = () =>
    "dissolve-ruler-value" + (p().valueClassName ? " " + p().valueClassName : "");

  function aria() {
    const o = p();
    const v = toValue(shown);
    cv.setAttribute("aria-valuenow", String(v));
    cv.setAttribute(
      "aria-valuetext",
      o.formatValueText ? o.formatValueText(v) : `${label(v)}${o.unit ? ` ${o.unit}` : ""}`,
    );
  }

  function draw() {
    if (!W) return;
    const { majorEvery } = p();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const compact = H < 64;
    const top = compact ? 6 : TOP;
    const majorH = compact ? Math.min(20, Math.max(12, Math.round(H * 0.36))) : MAJOR;
    const halfH = compact ? Math.round(majorH * 0.7) : HALF;
    const minorH = compact ? Math.round(majorH * 0.48) : MINOR;
    const wakeAmp = compact ? 3 : WAKE;
    const showLabels = !compact || H >= 52;
    const labelY = compact ? H - 4 : top + majorH + wakeAmp + 18;
    const cx = W / 2;
    const first = Math.max(0, Math.floor((off - cx) / sp) - 1);
    const lastI = Math.min(count, Math.ceil((off + cx) / sp) + 1);
    const halfEvery = majorEvery % 2 === 0 ? majorEvery / 2 : 0;
    ctx.font = `500 ${compact ? 11 : 12}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    for (let i = first; i <= lastI; i++) {
      const x = cx + i * sp - off,
        d = x - cx;

      const e = Math.min(1, Math.abs(d) / cx);
      const fade = 1 - e * e * e;

      if (fade <= 0.01) continue;

      const major = i % majorEvery === 0,
        half = !major && halfEvery > 0 && i % halfEvery === 0;

      const len = (major ? majorH : half ? halfH : minorH) + wakeAmp * wake * lookupRulerWake(d);
      const tw = major ? 2 : 1.5;
      // Pixel aligned, so graduations stay sharp while they move.
      const px = Math.round((x - tw / 2) * dpr) / dpr;
      ctx.globalAlpha = fade * (major ? 1 : 0.8);
      ctx.fillStyle = major ? C.ink : C.muted;
      rr(ctx, px, top, tw, len, tw / 2);
      ctx.fill();

      if (major && showLabels) {
        ctx.globalAlpha = fade;
        ctx.fillStyle = C.muted;
        ctx.fillText(label(toValue(i)), Math.round(x * dpr) / dpr, labelY);
      }
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = C.needle;
    rr(ctx, Math.round((cx - 2) * dpr) / dpr, 0, 4, top + majorH + wakeAmp + (compact ? 3 : 4), 2);
    ctx.fill();
  }

  function buzz(kind: "step" | "major" | "bound") {
    if (!p().haptics) return;
    const now = performance.now();

    if (kind !== "bound" && now - lastTick < TICK_GAP) return;
    lastTick = now;
    vibrate(kind === "bound" ? 12 : kind === "major" ? 8 : 4);
  }

  /** Steps crossed and bounds hit while the user moves the ruler. */
  function track() {
    const i = clamp(Math.round(off / sp), 0, count);

    if (i !== crossed) {
      crossed = i;

      if (live) {
        const onChanging = p().onChanging;

        if (onChanging) {
          hasLiveUpdate = true;
          onChanging(toValue(i));
        }

        buzz(i % p().majorEvery === 0 ? "major" : "step");
      }
    }

    const e = off <= 0.01 ? -1 : off >= maxOff - 0.01 ? 1 : 0;

    if (e !== edge) {
      edge = e;

      if (e && live) buzz("bound");
    }
  }

  /** The rolling value, coalesced on fast flings; the last value always lands. */
  function readout(force: boolean) {
    const i = clamp(Math.round(off / sp), 0, count);

    if (i === shown && !force) return;
    const now = performance.now();

    if (!force && now - tkAt < 60) return;
    shown = i;
    tkAt = now;
    tk?.update({ value: toValue(i) });
    aria();
  }

  function commitIndex(i: number) {
    live = false;
    const v = toValue(i);

    if (v !== emitted || hasLiveUpdate) {
      emitted = v;
      hasLiveUpdate = false;
      p().onChange?.(v);
    }
  }

  function commit() {
    commitIndex(clamp(Math.round(off / sp), 0, count));
  }

  function tick(now: number) {
    raf = 0;

    if (!sc.alive) return;
    const dt = Math.max(1, Math.min(64, now - last));
    last = now;

    if (mode === "decay") {
      vel *= lookupRulerVelocityDecay(dt);
      off += (vel * dt) / 1000;

      if (off <= 0 || off >= maxOff) {
        off = clamp(off, 0, maxOff);
        vel = 0;
      }

      if (Math.abs(vel) < 18) settle();
    } else if (mode === "anim" && anim) {
      const k = anim.ms > 0 ? clamp((now - anim.t0) / anim.ms) : 1;
      off = anim.from + (anim.to - anim.from) * CALM(k);

      if (k >= 1) {
        const a = anim;
        anim = null;
        mode = "idle";
        a.done?.();
      }
    }

    const speed = (Math.abs(off - lastOff) / dt) * 1000;
    lastOff = off;
    const target = isReduced() ? 0 : Math.min(speed / 1500, 1);
    wake = target > wake ? target : Math.max(target, wake - dt / 300);
    track();
    draw();
    readout(mode === "idle");

    if (mode !== "idle" || wake > 0 || shown !== clamp(Math.round(off / sp), 0, count)) kick();
  }

  function kick() {
    if (!raf && sc.alive) {
      last = last || performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  sc.onDispose(() => cancelAnimationFrame(raf));

  function animTo(to: number, ms: number, done?: () => void) {
    mode = "anim";
    anim = {
      from: off,
      to,
      ms,
      t0: performance.now(),
      ...(done !== undefined ? { done } : {}),
    };
    last = performance.now();
    kick();
  }

  function settle() {
    const i = clamp(Math.round(off / sp), 0, count);
    animTo(i * sp, isReduced() ? 0 : 300, commit);
  }

  function release(v: number) {
    // Released past a bound: glide back, the bound is a step so no extra snap.
    if (off < 0 || off > maxOff) return animTo(off < 0 ? 0 : maxOff, isReduced() ? 0 : 420, commit);

    if (isReduced()) return settle();
    mode = "decay";
    vel = v;
    last = performance.now();
    kick();
  }

  const rubber = (x: number) =>
    x < 0 ? x * RUBBER : x > maxOff ? maxOff + (x - maxOff) * RUBBER : x;

  const unrubber = (o: number) =>
    o < 0 ? o / RUBBER : o > maxOff ? maxOff + (o - maxOff) / RUBBER : o;

  // Pan: 1:1, rubber band past the bounds, momentum on release, then a calm snap.
  let g: {
    x0: number;
    y0: number;
    px: number;
    raw: number;
    on: boolean;
    pointerType: string;
    samples: Sample[];
  } | null = null;

  let wheelT: ReturnType<typeof setTimeout> | undefined;

  const cancelWheelSettle = () => {
    clearTimeout(wheelT);
    wheelT = undefined;
  };

  const onDown = (e: PointerEvent) => {
    if (p().disabled || e.button > 0) return;
    cancelWheelSettle();
    mode = "drag";
    anim = null;
    vel = 0;
    live = true;
    g = {
      x0: e.clientX,
      y0: e.clientY,
      px: e.clientX,
      raw: unrubber(off),
      on: false,
      pointerType: e.pointerType,
      samples: [],
    };
    sample(g.samples, e.clientX);
  };

  const onMove = (e: PointerEvent) => {
    if (!g) return;

    const dx = e.clientX - g.x0,
      dy = e.clientY - g.y0;

    if (!g.on) {
      // Direction lock: a touch holds back until it is clearly horizontal,
      // so a scroll starting on the ruler (touch-action: pan-y) never pans
      // the value on sideways drift before the browser takes over the pan.
      // settle() only snaps back to the untouched offset on a scroll abort.
      const direction = resolveSliderGestureDirection(g.pointerType, dx, dy);

      if (direction === "scroll") {
        g = null;
        settle();

        return;
      }

      if (direction === "undecided") return;
      // Keep g.px at the press point: the first engaged move pans by the
      // full travel since the press, so the ruler tracks the finger 1:1
      // instead of lagging by the direction-lock slop.
      g.on = true;

      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointers cannot be captured */
      }

      cv.toggleAttribute("data-dragging", true);
    }

    sample(g.samples, e.clientX);
    g.raw -= e.clientX - g.px;
    g.px = e.clientX;
    off = rubber(g.raw);
    kick();
  };

  const onUp = (e: PointerEvent) => {
    if (!g) return;
    const st = g;
    g = null;
    cv.removeAttribute("data-dragging");

    if (!st.on || e.type === "pointercancel") return settle();
    sample(st.samples, e.clientX);
    release(clamp(-velocity(st.samples), -6000, 6000));
  };

  // Wheel and trackpad: the dominant axis scrolls the ruler, a snap follows once it rests.
  const onWheel = (e: WheelEvent) => {
    if (p().disabled) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;

    if (!d) return;
    e.preventDefault();
    mode = "drag";
    anim = null;
    live = true;
    off = clamp(off + d * (e.deltaMode === 1 ? 16 : 1), 0, maxOff);
    kick();
    cancelWheelSettle();
    wheelT = setTimeout(() => {
      wheelT = undefined;

      if (sc.alive) settle();
    }, 140);
  };

  sc.onDispose(cancelWheelSettle);

  const onKey = (e: KeyboardEvent) => {
    if (p().disabled) return;

    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      cancelWheelSettle();
      live = false;
      const target = e.key === "Home" ? 0 : count;
      animTo(target * sp, isReduced() ? 0 : 260);
      commitIndex(target);

      return;
    }

    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      cancelWheelSettle();
      live = false;
      const dir = e.key === "PageUp" ? 1 : -1;
      const i = clamp(Math.round((anim ? anim.to : off) / sp) + dir * p().majorEvery, 0, count);
      animTo(i * sp, isReduced() ? 0 : 260);
      commitIndex(i);

      return;
    }

    const k =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -1
          : 0;

    if (!k) return;
    e.preventDefault();
    cancelWheelSettle();
    live = false;

    const i = clamp(
      Math.round((anim ? anim.to : off) / sp) + k * (e.shiftKey ? p().majorEvery : 1),
      0,
      count,
    );

    // The animation is decorative; keyboard activation must not wait for it.
    animTo(i * sp, isReduced() ? 0 : 260);
    commitIndex(i);
  };

  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onUp);
  cv.addEventListener("wheel", onWheel, { passive: false });
  cv.addEventListener("keydown", onKey);

  onThemeChange(sc, () => {
    readColors();
    draw();
  });
  onDisplayChange(sc, () => {
    size();
    draw();
  });

  const ro = new ResizeObserver(() => {
    if (host.clientWidth === W) return;
    size();
    draw();
  });

  ro.observe(host);
  sc.onDispose(() => ro.disconnect());

  syncDisabled();
  geometry();
  readColors();
  readoutEl();
  size();
  draw();

  return {
    update(next) {
      const changed = props.update(next);

      if (!changed.size) return;
      const has = (...keys: (keyof RulerPickerProps)[]) => keys.some((k) => changed.has(k));

      if (changed.has("disabled")) syncDisabled();

      if (has("min", "max", "step", "tickSpacing")) {
        mode = "idle";
        anim = null;
        emitted = p().value;
        geometry();
      } else if (changed.has("value") && p().value !== emitted) {
        // Ignore controlled value echoes emitted by onChanging while an active drag/decay is running.
        if (!live && mode !== "drag" && mode !== "decay") {
          emitted = p().value;
          animTo(toIndex(emitted) * sp, isReduced() ? 0 : 420);
        }
      }

      if (has("fontSize", "showValue", "unit", "min", "max", "step")) readoutEl();
      else {
        if (changed.has("valueClassName")) tk?.update({ textClassName: valueClass() });

        if (changed.has("reducedMotion"))
          tk?.update({ reducedMotion: isReduced(), duration: isReduced() ? 0 : 420 });
      }

      if (has("ariaLabel", "unit")) {
        const o = p();
        cv.setAttribute("aria-label", o.ariaLabel ?? (o.unit ? `Value in ${o.unit}` : "Value"));
      }

      if (has("format", "formatValueText", "unit")) aria();

      if (has("height", "showValue")) size();
      draw();
    },
    destroy() {
      sc.dispose();
      g = null;
      tk?.destroy();
      cv.width = 0;
      cv.height = 0;
      head.remove();
      cv.remove();
      host.removeAttribute("data-disabled");
      delete host.dataset["dissolve"];
    },
  };
}
