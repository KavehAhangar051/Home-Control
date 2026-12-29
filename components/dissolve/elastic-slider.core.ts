/**
 * ElasticSlider core engine for the web, adapted from official dissolve-ui
 * (`elastic-slider.core.ts`) for full dashboard theme integration.
 *
 * A thick, rounded slider in the spirit of the iOS Control Center: the fill
 * grows from the left, a label + optional icon sit on the left and the value on
 * the right, both inverting color exactly where the fill passes under them.
 * Drag anywhere to move by the pointer's distance, or tap to jump. Pull past
 * either end and the track stretches like a rubber band toward the pointer,
 * thinning slightly, then snaps back with a bounce on release. The value rolls
 * digit by digit, with haptic ticks at ends and on every step when <= 20 steps.
 */

import {
  el,
  injectStyle,
  onThemeChange,
  propsOf,
  reducedMotion as dashboardMotionReduced,
  resolveTokenColor,
  rgbOf,
  scope,
  value,
  vibrate,
} from "./kit";
import { capturePointer, resolveSliderGestureDirection } from "@/lib/touch";

export const ELASTIC_SLIDER_SIZES = {
  sm: { height: 32, font: 13, pad: 12 },
  md: { height: 44, font: 14, pad: 16 },
  lg: { height: 56, font: 16, pad: 20 },
} as const;

export type ElasticSliderSize = keyof typeof ELASTIC_SLIDER_SIZES;

export type ElasticSliderProps = {
  /** Current value (controlled). */
  value?: number;
  /** Initial value when uncontrolled. Default: min. */
  defaultValue?: number;
  /** Called with the stepped value while sliding, every time it changes. */
  onValueChange?: (value: number) => void;
  /** Called with the final value when the pointer lifts or keyboard adjusts. */
  onSlidingComplete?: (value: number) => void;
  /** Alias for onSlidingComplete used by DashboardSlider. */
  onValueCommit?: (value: number) => void;
  /** Range and step. Default 0 to 100 by 1. */
  min?: number;
  max?: number;
  step?: number;
  /** Text on the left of the track. */
  label?: string;
  /** Explicit accessible label when visual label is omitted. */
  ariaLabel?: string;
  /** Shows the value on the right of the track. Default true. */
  showValue?: boolean;
  /** Turns the value into the shown text. Default: the number. */
  formatValue?: (value: number) => string;
  /** Optional screen-reader aria-valuetext formatter. */
  formatValueText?: (value: number) => string;
  /** Track height and type size: 32, 44 or 56 px. Default 'md'. */
  size?: ElasticSliderSize;
  /** A short vibration at the ends, and on every step when there are 20 steps or fewer. Default true. */
  haptics?: boolean;
  /** Forces reduced-motion mode when dashboard animations are disabled. */
  reducedMotion?: boolean;
  /** No sliding, the track shows at half opacity. Default false. */
  disabled?: boolean;
  /** Fill color. Default: dashboard primary accent token (--dissolve-primary). */
  fillColor?: string;
  /** Empty track color. Default: foreground token at a translucent alpha. */
  trackColor?: string;
  /** Text/icon color over the filled portion. Default: --dissolve-primary-foreground. */
  inkedColor?: string;
};

export type ElasticSliderInstance = {
  /**
   * The icon box before the label, in the plain (inked false) or the fill's inverted (inked true)
   * copy, hidden while empty. Draw the icon in currentColor: each copy sets its own color.
   */
  icon: (inked: boolean) => HTMLElement;
  update: (props: Partial<ElasticSliderProps>) => void;
  destroy: () => void;
};

const DEFAULTS = {
  min: 0,
  max: 100,
  step: 1,
  showValue: true,
  size: "md" as const satisfies ElasticSliderSize,
  haptics: true,
  reducedMotion: false,
  disabled: false,
};

/** How far the track can stretch past an end, in px. */
const REACH = 46;

/** Thinning at full stretch, as a share of the height. */
const THIN = 0.16;

/** The springs: snap-back bounces, press and fill settle calmly. */
const BOUNCE = { stiffness: 240, damping: 9, mass: 0.7 };
const SETTLE = { stiffness: 260, damping: 22 };

/** Press: the track grows this much in height. */
const PRESS = 0.08;

/** A pointer that moves less than this is a tap-to-jump. */
const TAP = 6;

const CSS = `
:where([data-dissolve="elastic-slider"]) { position: relative; display: block; direction: ltr; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
:where([data-dissolve="elastic-slider"]:focus-visible) { outline: 2px solid var(--dissolve-accent, var(--accent3, rgb(10 132 255))); outline-offset: 3px; border-radius: 14px; }
:where(.dissolve-es-track) { position: absolute; inset: 0; overflow: hidden; }
:where(.dissolve-es-fill) { position: absolute; inset: 0; }
:where(.dissolve-es-text) { position: absolute; inset: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; letter-spacing: -0.012em; white-space: nowrap; pointer-events: none; }
:where(.dissolve-es-clip) { position: absolute; top: 0; bottom: 0; overflow: hidden; pointer-events: none; }
:where(.dissolve-es-clip) > .dissolve-es-text { inset: 0 auto 0 auto; }
:where([data-dissolve="elastic-slider"][data-active]) :where(.dissolve-es-track, .dissolve-es-fill, .dissolve-es-clip, .dissolve-es-clip > .dissolve-es-text, .dissolve-es-text > *) { will-change: transform; backface-visibility: hidden; }
:where(.dissolve-es-left) { display: inline-flex; align-items: center; min-width: 0; }
:where(.dissolve-es-left) > span { overflow: hidden; text-overflow: ellipsis; }
:where(.dissolve-es-icon) { display: inline-flex; align-items: center; justify-content: center; flex: none; }
:where(.dissolve-es-icon:empty) { display: none; }
:where(.dissolve-es-icon) svg { display: block; width: 100%; height: 100%; }
:where(.dissolve-es-value) { display: inline-flex; align-items: flex-start; flex: none; overflow: hidden; font-variant-numeric: tabular-nums; }
:where(.dissolve-es-value) > span { display: block; }
:where(.dissolve-es-value[hidden]) { display: none; }
:where(.dissolve-es-digit) { display: inline-block; overflow: hidden; }
:where(.dissolve-es-digit) > span { display: flex; flex-direction: column; transition: transform var(--duration-fast) var(--motion-ease); backface-visibility: hidden; }
`;

const ASCII_DIGITS = Array.from({ length: 10 }, (_, i) => `<span>${i}</span>`).join("");

const PERSIAN_DIGITS = Array.from({ length: 10 }, (_, i) => `<span>${"0123456789"[i]}</span>`).join(
  "",
);

function digitIndex(ch: string): { kind: "d" | "f"; index: number } | null {
  const code = ch.charCodeAt(0);

  if (code >= 48 && code <= 57) return { kind: "d", index: code - 48 };

  if (code >= 0x06f0 && code <= 0x06f9) return { kind: "f", index: code - 0x06f0 };

  return null;
}

/**
 * Mounts the official Dissolve ElasticSlider DOM/spring engine onto `host`.
 */
export function createElasticSlider(
  host: HTMLElement,
  initial: ElasticSliderProps = {},
): ElasticSliderInstance {
  injectStyle("dissolve-elastic-slider", CSS);
  const props = propsOf(DEFAULTS, initial);
  const p = () => props.current;
  const sc = scope();
  const isReduced = () => Boolean(p().reducedMotion) || dashboardMotionReduced();

  host.dataset["dissolve"] = "elastic-slider";
  host.setAttribute("role", "slider");
  host.tabIndex = p().disabled ? -1 : 0;
  Object.assign(host.style, { touchAction: "pan-y", cursor: "pointer", direction: "ltr" });

  const track = el("div", "dissolve-es-track");
  const fill = el("div", "dissolve-es-fill");
  track.append(fill);

  const mkText = () => {
    const t = el("div", "dissolve-es-text");
    const left = el("span", "dissolve-es-left");
    const icon = el("i", "dissolve-es-icon");
    const label = el("span");
    label.dir = "auto";
    const val = el("span", "dissolve-es-value");
    icon.setAttribute("aria-hidden", "true");
    left.append(icon, label);
    t.append(left, val);

    return { t, left, icon, label, val };
  };

  const base = mkText();
  const clip = el("div", "dissolve-es-clip");
  const inked = mkText();
  clip.append(inked.t);
  host.append(track, base.t, clip);

  const snap = (v: number) => {
    const { min, max, step } = p();
    const safeStep = step > 0 ? step : 1;
    const precision = Math.max(0, (String(safeStep).split(".")[1] || "").length);
    const snapped = Number((min + Math.round((v - min) / safeStep) * safeStep).toFixed(precision));

    return Math.min(max, Math.max(min, snapped));
  };

  const span = () => Math.max(1e-9, p().max - p().min);
  const effectiveReach = () => Math.min(REACH, Math.max(18, W * 0.14));

  const rubber = (x: number) => {
    const reach = effectiveReach();

    return Math.sign(x) * reach * (1 - 1 / (Math.abs(x) / reach + 1));
  };

  let inner = snap(p().defaultValue ?? p().min);
  const shown = () => (p().value !== undefined ? snap(p().value!) : inner);
  let last = shown();
  let W = 0;
  let lastRenderedText = "";
  let lastRenderedLine = 0;
  let lastRenderedShow: boolean | null = null;

  const syncClipGeometry = () => {
    const reach = effectiveReach();
    clip.style.left = `${-reach}px`;
    clip.style.width = `${W + reach * 2}px`;
    inked.t.style.left = `${reach}px`;
    inked.t.style.width = `${W}px`;
  };

  const render = () => {
    const o = over.v;
    const q = fillP.v;
    const pr = press.v;
    const reach = effectiveReach();
    // Only the end being pulled moves (the right one when full, the left one when empty);
    // the other end stays anchored through the bounce too.
    const side = q > 0.5 ? 1 : -1;
    const e = side * o;
    const k = Math.max(-0.5, Math.min(1, e / Math.max(1, reach)));

    track.style.transform = `translate3d(${o / 2}px, 0, 0) scale(${1 + e / Math.max(1, W) + 0.012 * pr}, ${(1 - THIN * k) * (1 + PRESS * pr)})`;
    fill.style.transform = `translate3d(${-(1 - q) * W}px, 0, 0)`;

    // Texts ride with the end that moves without stretching their glyphs.
    for (const x of [base, inked]) {
      x.left.style.transform = `translate3d(${side < 0 ? o : 0}px, 0, 0)`;
      x.val.style.transform = `translate3d(${side > 0 ? o : 0}px, 0, 0)`;
    }

    // Clip the inked copy precisely at the moving fill boundary (GPU transforms only).
    const shift = q * W + o - W - reach;
    clip.style.transform = `translate3d(${shift}px, 0, 0)`;
    inked.t.style.transform = `translate3d(${-shift}px, 0, 0)`;
  };

  let activeReleaseTimer: ReturnType<typeof setTimeout> | null = null;

  const setActiveLayer = (active: boolean) => {
    if (activeReleaseTimer !== null) {
      clearTimeout(activeReleaseTimer);
      activeReleaseTimer = null;
    }

    host.toggleAttribute("data-active", active);
  };

  const releaseActiveLayerSoon = () => {
    if (activeReleaseTimer !== null) clearTimeout(activeReleaseTimer);
    activeReleaseTimer = setTimeout(() => {
      activeReleaseTimer = null;

      if (!ptr) {
        host.removeAttribute("data-active");
      }
    }, 450);
  };

  sc.onDispose(() => {
    if (activeReleaseTimer !== null) {
      clearTimeout(activeReleaseTimer);
      activeReleaseTimer = null;
    }
  });

  const fillP = value(sc, (last - p().min) / span(), render);
  const over = value(sc, 0, render);
  const press = value(sc, 0, render);

  /** Updates the rolling digit-by-digit odometer value text. */
  function writeValue(force = false) {
    const o = p();
    const v = shown();
    const text = o.formatValue ? o.formatValue(v) : String(v);
    const valueText = o.formatValueText ? o.formatValueText(v) : text;
    const s = ELASTIC_SLIDER_SIZES[o.size] ?? ELASTIC_SLIDER_SIZES.md;
    const line = Math.round(s.font * 1.25);

    host.setAttribute("aria-valuenow", String(v));
    host.setAttribute("aria-valuetext", valueText);

    if (
      !force &&
      text === lastRenderedText &&
      line === lastRenderedLine &&
      o.showValue === lastRenderedShow
    ) {
      return;
    }

    const lineChanged = line !== lastRenderedLine;
    lastRenderedText = text;
    lastRenderedLine = line;
    lastRenderedShow = o.showValue;

    const reduced = isReduced();
    const chars = Array.from(text);

    const glyphSignature = chars
      .map((c) => {
        const d = digitIndex(c);

        return d ? d.kind : c;
      })
      .join("");

    for (const x of [base, inked]) {
      x.val.hidden = !o.showValue;
      x.val.style.height = `${line}px`;
      x.val.style.lineHeight = `${line}px`;

      // SAFETY: this value container is exclusively populated with span elements by this core.
      const nodes = Array.from(x.val.children) as HTMLElement[];

      if (
        x.val.dataset["shape"] !== glyphSignature ||
        nodes.length !== chars.length ||
        force ||
        lineChanged
      ) {
        x.val.dataset["shape"] = glyphSignature;
        x.val.replaceChildren(
          ...chars.map((c) => {
            const parsed = digitIndex(c);

            if (!parsed) {
              const lit = el("span");
              lit.textContent = c;
              lit.style.height = lit.style.lineHeight = `${line}px`;

              return lit;
            }

            const d = el("span", "dissolve-es-digit");
            d.style.height = `${line}px`;
            d.innerHTML = `<span>${parsed.kind === "f" ? PERSIAN_DIGITS : ASCII_DIGITS}</span>`;
            // SAFETY: d.innerHTML above creates one span as the digit column's first child.
            const col = d.firstElementChild as HTMLElement;

            for (let j = 0; j < col.children.length; j++) {
              // SAFETY: the digit column is populated only with span cells from the digit constants.
              const cell = col.children[j] as HTMLElement;
              cell.style.height = cell.style.lineHeight = `${line}px`;
            }

            col.style.transition = "none";
            col.style.transform = `translate3d(0, ${-parsed.index * line}px, 0)`;

            if (!reduced) {
              requestAnimationFrame(() => {
                col.style.transition = "";
              });
            }

            return d;
          }),
        );
      } else {
        for (let i = 0; i < chars.length; i++) {
          const n = nodes[i]!;
          const parsed = digitIndex(chars[i]!);

          if (parsed) {
            // SAFETY: n is a digit element created above with a single span column child.
            const col = n.firstElementChild as HTMLElement;
            col.style.transition = reduced ? "none" : "";
            col.style.transform = `translate3d(0, ${-parsed.index * line}px, 0)`;
          } else {
            n.textContent = chars[i] ?? "";
          }
        }
      }
    }
  }

  function paint() {
    const o = p();
    const bg = resolveTokenColor(host, "background", "rgb(255 255 255)");
    const fg = resolveTokenColor(host, "foreground", "rgb(28 28 30)");
    const b = rgbOf(bg);
    const f = rgbOf(fg);
    const dark = (0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2]) / 255 < 0.5;

    track.style.background =
      o.trackColor ?? `rgba(${f[0]}, ${f[1]}, ${f[2]}, ${dark ? 0.14 : 0.08})`;
    track.style.boxShadow = `inset 0 0 0 1px rgba(${f[0]}, ${f[1]}, ${f[2]}, ${dark ? 0.1 : 0.08})`;
    fill.style.background =
      o.fillColor ?? "var(--dissolve-primary, var(--dissolve-foreground, var(--accent3)))";
    base.t.style.color = "var(--dissolve-foreground, var(--text-primary))";
    inked.t.style.color =
      o.inkedColor ??
      "var(--dissolve-primary-foreground, var(--dissolve-background, var(--accent3-foreground)))";
  }

  function layout() {
    const o = p();
    const s = ELASTIC_SLIDER_SIZES[o.size] ?? ELASTIC_SLIDER_SIZES.md;
    host.style.height = `${s.height}px`;
    track.style.borderRadius = `${Math.round(s.height * 0.42)}px`;

    for (const x of [base, inked]) {
      x.t.style.padding = `0 ${s.pad}px`;
      x.t.style.fontSize = `${s.font}px`;
      x.label.textContent = o.label ?? "";
      x.left.style.gap = `${Math.round(s.font * 0.55)}px`;
      x.icon.style.width = x.icon.style.height = `${Math.round(s.font * 1.2)}px`;
    }

    host.setAttribute("aria-valuemin", String(o.min));
    host.setAttribute("aria-valuemax", String(o.max));
    const accessibleLabel = o.ariaLabel ?? o.label;

    if (accessibleLabel) host.setAttribute("aria-label", accessibleLabel);
    else host.removeAttribute("aria-label");

    W = host.clientWidth;
    syncClipGeometry();
    writeValue(true);
    render();
  }

  const steps = () => span() / Math.max(1e-9, p().step);

  function emit(v: number) {
    if (v === last) return;
    last = v;
    const o = p();

    if (o.haptics && (v === o.min || v === o.max || steps() <= 20)) vibrate(4);

    if (o.value === undefined) inner = v;
    o.onValueChange?.(v);
    writeValue();
  }

  const settle = () => {
    const to = (last - p().min) / span();

    if (isReduced()) fillP.set(to);
    else fillP.spring(to, SETTLE);
  };

  // Pointer: drag moves by pointer distance, past ends track stretches; tap jumps.
  let ptr: {
    id: number;
    pointerType: string;
    x: number;
    y: number;
    q0: number;
    drag: boolean;
  } | null = null;

  const onDown = (e: PointerEvent) => {
    if (e.button > 0 || p().disabled) return;
    W = host.clientWidth;
    setActiveLayer(true);
    ptr = {
      id: e.pointerId,
      pointerType: e.pointerType,
      x: e.clientX,
      y: e.clientY,
      q0: fillP.v,
      drag: false,
    };

    if (isReduced()) press.set(1);
    else press.spring(1, SETTLE);
  };

  const onMove = (e: PointerEvent) => {
    if (!ptr || ptr.id !== e.pointerId || W <= 0) return;
    const dx = e.clientX - ptr.x;
    const dy = e.clientY - ptr.y;

    if (!ptr.drag) {
      // Direction lock: a touch holds back until it is clearly horizontal,
      // so a scroll starting on the track (touch-action: pan-y) never moves
      // the value on sideways drift before the browser takes over the pan.
      const direction = resolveSliderGestureDirection(ptr.pointerType, dx, dy);

      if (direction === "scroll") return end(e, false);

      if (direction === "undecided") return;
      ptr.drag = true;

      capturePointer(host, e.pointerId);

      host.style.cursor = "grabbing";
    }

    const raw = ptr.q0 + dx / W;
    const q = Math.min(1, Math.max(0, raw));
    fillP.set(q);
    over.set(isReduced() ? 0 : rubber((raw - q) * W));
    emit(snap(p().min + q * span()));
  };

  function end(e: PointerEvent, commit = true) {
    if (!ptr || ptr.id !== e.pointerId) return;

    const wasTap =
      !ptr.drag && Math.abs(e.clientX - ptr.x) < TAP && Math.abs(e.clientY - ptr.y) < TAP;

    if (commit && wasTap && e.type === "pointerup") {
      const r = host.getBoundingClientRect();

      if (r.width > 0) {
        emit(snap(p().min + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * span()));
      }
    }

    ptr = null;
    host.style.cursor = "pointer";
    settle();

    if (isReduced()) {
      over.set(0);
      press.set(0);
      setActiveLayer(false);
    } else {
      over.spring(0, BOUNCE);
      press.spring(0, SETTLE);
      releaseActiveLayerSoon();
    }

    if (commit) {
      p().onSlidingComplete?.(last);
      p().onValueCommit?.(last);
    }
  }

  const onEnd = (e: PointerEvent) => end(e, e.type === "pointerup");

  const onKey = (e: KeyboardEvent) => {
    if (p().disabled) return;
    const o = p();
    const big = Math.max(o.step, (o.max - o.min) / 10);

    const delta = {
      ArrowRight: o.step,
      ArrowUp: o.step,
      ArrowLeft: -o.step,
      ArrowDown: -o.step,
      PageUp: big,
      PageDown: -big,
    } satisfies Record<string, number>;

    const isDeltaKey = (key: string): key is keyof typeof delta => Object.hasOwn(delta, key);
    let v: number | null = null;

    if (isDeltaKey(e.key)) v = snap(last + delta[e.key]);
    else if (e.key === "Home") v = o.min;
    else if (e.key === "End") v = o.max;

    if (v === null) return;
    e.preventDefault();
    emit(v);
    settle();
    o.onSlidingComplete?.(v);
    o.onValueCommit?.(v);
  };

  host.addEventListener("pointerdown", onDown);
  host.addEventListener("pointermove", onMove);
  host.addEventListener("pointerup", onEnd);
  host.addEventListener("pointercancel", onEnd);
  host.addEventListener("keydown", onKey);

  const ro = new ResizeObserver(() => {
    if (host.clientWidth !== W) {
      W = host.clientWidth;
      syncClipGeometry();
      render();
    }
  });

  ro.observe(host);
  onThemeChange(sc, paint);

  const disable = () => {
    host.style.opacity = p().disabled ? "0.5" : "";
    host.setAttribute("aria-disabled", String(p().disabled));
    host.tabIndex = p().disabled ? -1 : 0;
  };

  paint();
  disable();
  layout();

  return {
    icon: (on) => (on ? inked : base).icon,
    update(next) {
      const changed = props.update(next);

      if (
        (["size", "label", "ariaLabel", "min", "max", "step", "showValue"] as const).some((k) =>
          changed.has(k),
        )
      ) {
        layout();
      } else if (changed.has("formatValue") || changed.has("formatValueText")) {
        writeValue();
      }

      if (changed.has("value") && p().value !== undefined && !ptr) {
        const v = shown();

        if (v !== last) {
          last = v;
          writeValue();
          settle();
        }
      }

      if (changed.has("fillColor") || changed.has("trackColor") || changed.has("inkedColor")) {
        paint();
      }

      if (changed.has("disabled")) disable();
    },
    destroy() {
      sc.dispose();
      ro.disconnect();
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerup", onEnd);
      host.removeEventListener("pointercancel", onEnd);
      host.removeEventListener("keydown", onKey);
      track.remove();
      base.t.remove();
      clip.remove();

      for (const k of ["touch-action", "cursor", "direction", "height", "opacity"]) {
        host.style.removeProperty(k);
      }

      for (const a of [
        "role",
        "tabindex",
        "aria-valuemin",
        "aria-valuemax",
        "aria-valuenow",
        "aria-valuetext",
        "aria-label",
        "aria-disabled",
        "data-dissolve",
        "data-active",
      ]) {
        host.removeAttribute(a);
      }
    },
  };
}
