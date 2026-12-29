"use client";
// beui.dev/components/motion/color-picker

import { Pipette } from "@/components/ui/dashboard-direct-icons";
import {
  AnimatePresence,
  arc,
  domMax,
  LayoutGroup,
  LazyMotion,
  type MotionValue,
  m,
  type Transition,
  useAnimate,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import {
  Children,
  type ComponentPropsWithRef,
  createContext,
  isValidElement,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  EASE_OUT,
  EXIT_DURATION,
  getStaggerDelay,
  SPRING_GLIDE,
  SPRING_LAYOUT,
  SPRING_PRESS,
} from "@/lib/ease";
import { byteToHex, lookupHsvToRgb } from "@/lib/gpuLut";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { useMessages } from "@/lib/i18n";
import { PresenceGate } from "@/lib/presence-gate";
import { capturePointer, releasePointer, TOUCH_GESTURE_CLASS } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

// ---------------------------------------------------------------------------
// Color math
// ---------------------------------------------------------------------------

/** Hue 0-360, saturation and value 0-100, alpha 0-1. */
export type Hsva = { h: number; s: number; v: number; a: number };

/** Channels 0-255, alpha 0-1. */
export type Rgba = { r: number; g: number; b: number; a: number };

const clamp = (n: number, lo: number, hi: number) => (n < lo ? lo : n > hi ? hi : n);

const round2 = (n: number) => Math.round(n * 100) / 100;

function hsvaToRgba({ h, s, v, a }: Hsva): Rgba {
  const { r, g, b } = lookupHsvToRgb(h, s, v);

  return { r, g, b, a };
}

/** `previous` keeps hue for greys and saturation for black, which RGB cannot carry. */
function rgbaToHsva({ r, g, b, a }: Rgba, previous?: Hsva): Hsva {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const d = max - Math.min(rn, gn, bn);
  let h = previous?.h ?? 0;

  if (d) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = (h * 60 + 360) % 360;
  }

  const v = max * 100;
  const s = max ? (d / max) * 100 : (previous?.s ?? 0);

  return { h, s, v, a };
}

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;

  if (code >= 65 && code <= 70) return code - 55;

  if (code >= 97 && code <= 102) return code - 87;

  return -1;
}

/** Parses #rgb, #rgba, #rrggbb and #rrggbbaa without regex or string allocations. */
function parseHex(input: string): Rgba | null {
  const trimmed = input.trim();
  const start = trimmed.charCodeAt(0) === 35 ? 1 : 0;
  const len = trimmed.length - start;

  if (len === 3 || len === 4) {
    const r = hexNibble(trimmed.charCodeAt(start));
    const g = hexNibble(trimmed.charCodeAt(start + 1));
    const b = hexNibble(trimmed.charCodeAt(start + 2));

    if (r < 0 || g < 0 || b < 0) return null;

    if (len === 3) {
      return { r: (r << 4) | r, g: (g << 4) | g, b: (b << 4) | b, a: 1 };
    }

    const a = hexNibble(trimmed.charCodeAt(start + 3));

    if (a < 0) return null;

    return {
      r: (r << 4) | r,
      g: (g << 4) | g,
      b: (b << 4) | b,
      a: round2(((a << 4) | a) / 255),
    };
  }

  if (len === 6 || len === 8) {
    const rHi = hexNibble(trimmed.charCodeAt(start));
    const rLo = hexNibble(trimmed.charCodeAt(start + 1));
    const gHi = hexNibble(trimmed.charCodeAt(start + 2));
    const gLo = hexNibble(trimmed.charCodeAt(start + 3));
    const bHi = hexNibble(trimmed.charCodeAt(start + 4));
    const bLo = hexNibble(trimmed.charCodeAt(start + 5));

    if (rHi < 0 || rLo < 0 || gHi < 0 || gLo < 0 || bHi < 0 || bLo < 0) return null;

    if (len === 6) {
      return { r: (rHi << 4) | rLo, g: (gHi << 4) | gLo, b: (bHi << 4) | bLo, a: 1 };
    }

    const aHi = hexNibble(trimmed.charCodeAt(start + 6));
    const aLo = hexNibble(trimmed.charCodeAt(start + 7));

    if (aHi < 0 || aLo < 0) return null;

    return {
      r: (rHi << 4) | rLo,
      g: (gHi << 4) | gLo,
      b: (bHi << 4) | bLo,
      a: round2(((aHi << 4) | aLo) / 255),
    };
  }

  return null;
}

/** Lowercase #rrggbb, or #rrggbbaa when the color is translucent. */
function formatHex({ r, g, b, a }: Rgba): string {
  return `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}${a < 1 ? byteToHex(a * 255) : ""}`;
}

const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

/** English defaults. Override per instance with the `labels` prop. */
const colorPickerMessages = {
  dialog: "Color picker",
  area: "Saturation and brightness",
  areaRole: "2D slider",
  areaValue: "Saturation {saturation}%, brightness {brightness}%",
  hue: "Hue",
  hueValue: "{value} degrees",
  opacity: "Opacity",
  opacityValue: "{value}%",
  hex: "Hex color",
  saturation: "Saturation",
  lightness: "Lightness",
  red: "Red",
  green: "Green",
  blue: "Blue",
  opacityPercent: "Opacity percent",
  eyeDropper: "Pick a color from the screen",
};

export type ColorPickerMessages = typeof colorPickerMessages;

type ColorPickerContextValue = {
  id: string;
  t: ReturnType<typeof useMessages<ColorPickerMessages>>;
  hsva: Hsva;
  rgba: Rgba;
  hex: string;
  alpha: boolean;
  disabled: boolean;
  update: (next: Hsva) => void;
  commit: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
};

const ColorPickerContext = createContext<ColorPickerContextValue | null>(null);

function usePickerContext(component: string) {
  const context = useContext(ColorPickerContext);

  if (!context) throw new Error(`${component} must be used within ColorPicker`);

  return context;
}

export interface ColorPickerProps
  extends Omit<ComponentPropsWithRef<"fieldset">, "onChange" | "defaultValue"> {
  /** Controlled hex color (#rgb, #rrggbb or #rrggbbaa). */
  value?: string;
  defaultValue?: string;
  /** Fires on every change while dragging or typing, with a lowercase hex. */
  onValueChange?: (value: string) => void;
  /** Fires once an interaction settles: pointer release, key, preset or field commit. */
  onValueCommit?: (value: string) => void;
  /** Allow transparency. When false the value is always opaque. Default true. */
  alpha?: boolean;
  /** Submits the hex value with a form under this name. */
  name?: string;
  /** Controlled open state for ColorPickerTrigger + ColorPickerContent. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Override any built-in string. */
  labels?: Partial<ColorPickerMessages>;
}

/** Give it an aria-label, or a legend through children. */
export function ColorPicker({
  value,
  defaultValue = "#3478f6",
  onValueChange,
  onValueCommit,
  alpha = true,
  disabled = false,
  name,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  form,
  labels,
  className,
  children,
  ...props
}: ColorPickerProps) {
  const t = useMessages("colorPicker", colorPickerMessages, labels);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [openInternal, setOpenInternal] = useState(defaultOpen);
  const open = openProp ?? openInternal;

  const setOpen = useCallback(
    (next: boolean) => {
      if (next === open) return;

      if (openProp === undefined) setOpenInternal(next);
      onOpenChange?.(next);
    },
    [open, openProp, onOpenChange],
  );

  const controlled = value !== undefined;
  const incoming = controlled ? value : defaultValue;

  const [state, setState] = useState(() => ({
    source: incoming,
    hsva: rgbaToHsva(parseHex(incoming) ?? BLACK),
  }));

  // A controlled value the picker did not emit itself is re-read here, during
  // render, so the thumbs never paint a stale color for a frame.
  let hsva = state.hsva;

  if (controlled && value !== state.source) {
    const parsed = parseHex(value);
    hsva = parsed ? rgbaToHsva(parsed, state.hsva) : state.hsva;
    setState({ source: value, hsva });
  }

  if (!alpha && hsva.a !== 1) hsva = { ...hsva, a: 1 };

  const rgba = useMemo(() => hsvaToRgba(hsva), [hsva]);
  const hex = useMemo(() => formatHex(rgba), [rgba]);

  // Event handlers read the latest emitted hex, which may be ahead of render.
  const hexRef = useRef(hex);
  useLayoutEffect(() => {
    hexRef.current = hex;
  }, [hex]);

  const onValueChangeRef = useRef(onValueChange);
  const onValueCommitRef = useRef(onValueCommit);
  onValueChangeRef.current = onValueChange;
  onValueCommitRef.current = onValueCommit;

  const update = useCallback(
    (next: Hsva) => {
      const clean: Hsva = {
        h: clamp(next.h, 0, 360),
        s: clamp(next.s, 0, 100),
        v: clamp(next.v, 0, 100),
        a: alpha ? clamp(next.a, 0, 1) : 1,
      };

      const nextHex = formatHex(hsvaToRgba(clean));
      const changed = nextHex !== hexRef.current;
      hexRef.current = nextHex;
      setState({ source: nextHex, hsva: clean });

      if (changed) onValueChangeRef.current?.(nextHex);
    },
    [alpha],
  );

  const commit = useCallback(() => {
    onValueCommitRef.current?.(hexRef.current);
  }, []);

  const contextValue = useMemo<ColorPickerContextValue>(
    () => ({
      id,
      t,
      hsva,
      rgba,
      hex,
      alpha,
      disabled,
      update,
      commit,
      open,
      setOpen,
      triggerRef,
    }),
    [id, t, hsva, rgba, hex, alpha, disabled, update, commit, open, setOpen],
  );

  return (
    <ColorPickerContext.Provider value={contextValue}>
      <LazyMotion features={domMax}>
        <fieldset
          {...props}
          disabled={disabled}
          form={form}
          className={cn(
            "relative flex w-full min-w-0 max-w-72 flex-col gap-3 border-0 p-0",
            // Holding a trigger, the root is just the trigger's box, so the panel
            // anchors under it even inside a stretching flex or grid parent.
            "has-[>[data-color-picker-trigger]]:w-fit has-[>[data-color-picker-trigger]]:self-start",
            disabled && "opacity-50",
            className,
          )}
        >
          {children}
          {name && <input type="hidden" name={name} value={hex} form={form} />}
        </fieldset>
      </LazyMotion>
    </ColorPickerContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Pointer + spring plumbing shared by the area and the sliders
// ---------------------------------------------------------------------------

const PERCENT_INPUT = [0, 100];
const PERCENT_OUTPUT = ["0%", "100%"];

function useGlide(target: number) {
  const reduce = useDashboardReducedMotion();
  const spring = useSpring(target, SPRING_GLIDE);
  useEffect(() => {
    if (reduce) spring.jump(target);
    else spring.set(target);
  }, [reduce, spring, target]);

  return { spring, offset: useTransform(spring, PERCENT_INPUT, PERCENT_OUTPUT) };
}

function useDrag(onPoint: (x: number, y: number) => void, onEnd: () => void, disabled: boolean) {
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);

  const dragRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );

  const onPointRef = useRef(onPoint);
  const onEndRef = useRef(onEnd);
  onPointRef.current = onPoint;
  onEndRef.current = onEnd;

  const hasPendingRef = useRef(false);
  const pendingXRef = useRef(0);
  const pendingYRef = useRef(0);
  const hasLastRef = useRef(false);
  const lastXRef = useRef(0);
  const lastYRef = useRef(0);
  const pointFrameRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const cancelPendingPoint = useCallback(() => {
    if (pointFrameRef.current !== null) {
      cancelAnimationFrame(pointFrameRef.current);
      pointFrameRef.current = null;
    }

    hasPendingRef.current = false;
  }, []);

  const applyPoint = useCallback((clientX: number, clientY: number) => {
    const rect = dragRectRef.current ?? railRef.current?.getBoundingClientRect();

    if (!rect || rect.width === 0 || rect.height === 0) return;

    const x = clamp((clientX - rect.left) / rect.width, 0, 1);
    const y = clamp((clientY - rect.top) / rect.height, 0, 1);

    if (hasLastRef.current && lastXRef.current === x && lastYRef.current === y) return;

    hasLastRef.current = true;
    lastXRef.current = x;
    lastYRef.current = y;
    onPointRef.current(x, y);
  }, []);

  const flushPoint = useCallback(
    (clientX: number, clientY: number) => {
      cancelPendingPoint();
      applyPoint(clientX, clientY);
    },
    [cancelPendingPoint, applyPoint],
  );

  const queuePoint = useCallback(
    (clientX: number, clientY: number) => {
      pendingXRef.current = clientX;
      pendingYRef.current = clientY;
      hasPendingRef.current = true;

      if (pointFrameRef.current !== null) return;

      pointFrameRef.current = requestAnimationFrame(() => {
        pointFrameRef.current = null;

        if (!hasPendingRef.current) return;

        hasPendingRef.current = false;
        applyPoint(pendingXRef.current, pendingYRef.current);
      });
    },
    [applyPoint],
  );

  const end = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current || activePointerIdRef.current !== event.pointerId) return;

      cancelPendingPoint();
      activePointerIdRef.current = null;
      draggingRef.current = false;
      dragRectRef.current = null;
      releasePointer(event.currentTarget, event.pointerId);
      setDragging(false);
      onEndRef.current();
    },
    [cancelPendingPoint],
  );

  useEffect(() => {
    if (!dragging) return;

    const handleWindowBlur = () => {
      if (!draggingRef.current) return;

      cancelPendingPoint();
      const pointerId = activePointerIdRef.current;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      dragRectRef.current = null;

      if (railRef.current && pointerId !== null) {
        releasePointer(railRef.current, pointerId);
      }

      setDragging(false);
      onEndRef.current();
    };

    window.addEventListener("blur", handleWindowBlur);

    return () => window.removeEventListener("blur", handleWindowBlur);
  }, [dragging, cancelPendingPoint]);

  useEffect(
    () => () => {
      cancelPendingPoint();
    },
    [cancelPendingPoint],
  );

  const handlers = useMemo(
    () => ({
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (disabled || event.button !== 0 || draggingRef.current) return;

        draggingRef.current = true;
        activePointerIdRef.current = event.pointerId;
        hasLastRef.current = false;
        const measured = railRef.current?.getBoundingClientRect();
        dragRectRef.current =
          measured && measured.width > 0 && measured.height > 0
            ? {
                left: measured.left,
                top: measured.top,
                width: measured.width,
                height: measured.height,
              }
            : null;
        setDragging(true);
        capturePointer(event.currentTarget, event.pointerId);
        thumbRef.current?.focus({ preventScroll: true });
        flushPoint(event.clientX, event.clientY);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (draggingRef.current && activePointerIdRef.current === event.pointerId) {
          queuePoint(event.clientX, event.clientY);
        }
      },
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
        if (draggingRef.current && activePointerIdRef.current === event.pointerId) {
          flushPoint(event.clientX, event.clientY);
        }

        end(event);
      },
      onPointerCancel: end,
      onLostPointerCapture: end,
    }),
    [disabled, flushPoint, queuePoint, end],
  );

  return {
    railRef,
    thumbRef,
    dragging,
    handlers,
  };
}

/** Arrow, Page and Home/End stepping. Returns the delta, or null when unhandled. */
function keyStep(
  event: KeyboardEvent,
  big: number,
): { axis: "x" | "y"; delta: number } | "min" | "max" | null {
  const step = event.shiftKey ? big : 1;

  switch (event.key) {
    case "ArrowRight":
      return { axis: "x", delta: step };
    case "ArrowLeft":
      return { axis: "x", delta: -step };
    case "ArrowUp":
      return { axis: "y", delta: step };
    case "ArrowDown":
      return { axis: "y", delta: -step };
    case "PageUp":
      return { axis: "y", delta: big };
    case "PageDown":
      return { axis: "y", delta: -big };
    case "Home":
      return "min";
    case "End":
      return "max";
    default:
      return null;
  }
}

const CHECKERBOARD = "repeating-conic-gradient(#d4d4d8 0% 25%, #fafafa 0% 50%) 0 0 / 8px 8px";
const CHECKERBOARD_STYLE = { background: CHECKERBOARD } as const;

const HUE_GRADIENT =
  "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)";

// The loupe lifts with a visible overshoot so it reads as picked up, unlike
// the critically damped glide the thumb itself rides on.
const LOUPE_LIFT: Transition = { type: "spring", stiffness: 520, damping: 24, mass: 0.6 };
const LOUPE_DROP: Transition = { duration: 0.1, ease: EASE_OUT };
const LOUPE_INITIAL = { opacity: 0, scale: 0.92, y: 16 } as const;
const LOUPE_ANIMATE = { opacity: 1, scale: 1, y: 0, transition: LOUPE_LIFT } as const;
const LOUPE_EXIT = { opacity: 0, scale: 0.92, y: 16, transition: LOUPE_DROP } as const;
const THUMB_SCALE_LIFTED = { scale: 0.78 } as const;
const THUMB_SCALE_IDLE = { scale: 1 } as const;

// Glide velocity in %/s mapped to a pendulum swing, so the loupe trails the drag.
const LOUPE_TILT_INPUT = [-400, 400];
const LOUPE_TILT_DEGREES = [16, -16];

function Thumb({
  thumbRef,
  dragging,
  color,
  glide,
  x,
  y,
  className,
  ...props
}: ComponentPropsWithRef<"div"> & {
  thumbRef: RefObject<HTMLDivElement | null>;
  dragging: boolean;
  color: string;
  /** Horizontal glide spring, read for the loupe's tilt. */
  glide: MotionValue<number>;
  x: MotionValue<string>;
  y?: MotionValue<string>;
}) {
  const reduce = useDashboardReducedMotion();
  const velocity = useVelocity(glide);

  const tilt = useSpring(
    useTransform(velocity, LOUPE_TILT_INPUT, LOUPE_TILT_DEGREES, { clamp: true }),
    SPRING_PRESS,
  );

  const lifted = dragging && !reduce;

  return (
    <m.div
      className="pointer-events-none absolute inset-0"
      style={{
        x,
        ...(y !== undefined ? { y } : {}),
        ...(dragging ? { willChange: "transform" as const } : {}),
      }}
    >
      <div
        {...props}
        ref={thumbRef}
        className={cn(
          "absolute left-0 size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full outline-none",
          y ? "top-0" : "top-1/2",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
          className,
        )}
      >
        <m.span
          aria-hidden="true"
          animate={lifted ? THUMB_SCALE_LIFTED : THUMB_SCALE_IDLE}
          transition={SPRING_PRESS}
          className="block size-full rounded-full border-[3px] border-white shadow-[0_0_0_1px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.25)]"
          style={{ backgroundColor: color }}
        />
        <AnimatePresence>
          {lifted && (
            <m.span
              key="color-picker-loupe"
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[calc(100%+12px)] left-1/2 z-10 -ml-5 block size-10"
              style={{
                rotate: tilt,
                originX: 0.5,
                originY: 1.3,
              }}
              initial={LOUPE_INITIAL}
              animate={LOUPE_ANIMATE}
              exit={LOUPE_EXIT}
            >
              {/* A square with one sharp corner, turned so the point aims at the thumb. */}
              <span
                className="absolute inset-0 -rotate-45 overflow-hidden rounded-[50%_50%_50%_0] border-[3px] border-white shadow-[0_0_0_1px_rgb(0_0_0/0.1),0_6px_16px_rgb(0_0_0/0.28)]"
                style={CHECKERBOARD_STYLE}
              >
                <span className="absolute inset-0" style={{ background: color }} />
              </span>
            </m.span>
          )}
        </AnimatePresence>
      </div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Saturation / brightness area
// ---------------------------------------------------------------------------

export interface ColorPickerAreaProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** Accessible name for the 2D thumb. Default "Saturation and brightness". */
  label?: string;
}

// One surface: the trigger chip grows into the area and shrinks back into it.
const MORPH: Transition = { type: "spring", duration: 0.28, bounce: 0.14 };
const AREA_DISSOLVE_TRANSITION: Transition = { duration: 0.25, ease: EASE_OUT };
const AREA_THUMB_TRANSITION: Transition = { duration: 0.15, ease: EASE_OUT, delay: 0.1 };
const AREA_RADIUS = 12;
const CHIP_RADIUS = 6;
const REDUCED_ZERO_TRANSITION: Transition = { duration: 0 };
const TAP_SCALE_92 = { scale: 0.92 } as const;
const TAP_SCALE_88 = { scale: 0.88 } as const;

/** True inside ColorPickerContent, where the area morphs out of the trigger chip. */
const MorphContext = createContext(false);

export function ColorPickerArea({ label, className, style, ...props }: ColorPickerAreaProps) {
  const { id, t, hsva, rgba, hex, disabled, update, commit, open } =
    usePickerContext("ColorPickerArea");

  const morph = useContext(MorphContext);
  const reduce = useDashboardReducedMotion();

  const { railRef, thumbRef, dragging, handlers } = useDrag(
    (x, y) => update({ ...hsva, s: x * 100, v: (1 - y) * 100 }),
    commit,
    disabled,
  );

  const x = useGlide(hsva.s);
  const y = useGlide(100 - hsva.v);
  const s = Math.round(hsva.s);
  const v = Math.round(hsva.v);
  const morphing = morph && !reduce;
  const rgb = `rgb(${rgba.r} ${rgba.g} ${rgba.b})`;

  const {
    onDrag: _onDrag,
    onDragStart: _onDragStart,
    onDragEnd: _onDragEnd,
    onAnimationStart: _onAnimationStart,
    ...motionProps
  } = props;

  return (
    <m.div
      {...motionProps}
      {...handlers}
      ref={railRef}
      {...(morphing ? { layoutId: `${id}-chip` } : {})}
      // Measure only when open flips: every drag frame would otherwise force a
      // layout read, and the close render must snapshot so the chip can morph
      // back from here and the exit can finish.
      layoutDependency={open}
      transition={MORPH}
      className={cn(
        "relative h-40 w-full touch-none",
        TOUCH_GESTURE_CLASS,
        disabled ? "cursor-not-allowed" : "cursor-crosshair",
        className,
      )}
      style={
        {
          ...style,
          borderRadius: AREA_RADIUS,
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsva.h} 100% 50%))`,
        } as NonNullable<React.ComponentProps<typeof m.div>["style"]>
      }
    >
      {/* Arriving from the chip, the solid color dissolves to reveal the spectrum behind it. */}
      {morphing && (
        <m.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{ backgroundColor: hex }}
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={AREA_DISSOLVE_TRANSITION}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-black/10 ring-inset"
      />
      <m.div
        className="absolute inset-0"
        initial={morphing ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={AREA_THUMB_TRANSITION}
      >
        <Thumb
          thumbRef={thumbRef}
          dragging={dragging}
          color={rgb}
          glide={x.spring}
          x={x.offset}
          y={y.offset}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label ?? t("area")}
          aria-roledescription={t("areaRole")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={s}
          aria-valuetext={t("areaValue", { saturation: s, brightness: v })}
          aria-disabled={disabled || undefined}
          onKeyDown={(event) => {
            if (disabled) return;
            const step = keyStep(event, 10);

            if (!step) return;
            event.preventDefault();

            if (step === "min") update({ ...hsva, s: 0 });
            else if (step === "max") update({ ...hsva, s: 100 });
            else if (step.axis === "x") update({ ...hsva, s: hsva.s + step.delta });
            else update({ ...hsva, v: hsva.v + step.delta });
            commit();
          }}
        />
      </m.div>
    </m.div>
  );
}

// ---------------------------------------------------------------------------
// Hue and alpha sliders
// ---------------------------------------------------------------------------

function ChannelSlider({
  value,
  max,
  onValue,
  label,
  valueText,
  background,
  thumbColor,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"div">, "children"> & {
  value: number;
  max: number;
  onValue: (next: number) => void;
  label: string;
  valueText: string;
  background: string;
  thumbColor: string;
}) {
  const { disabled, commit } = usePickerContext("ColorPicker slider");

  const { railRef, thumbRef, dragging, handlers } = useDrag(
    (x) => onValue(x * max),
    commit,
    disabled,
  );

  const x = useGlide((value / max) * 100);

  return (
    <div
      {...props}
      {...handlers}
      className={cn(
        "relative h-4 w-full touch-none rounded-full",
        TOUCH_GESTURE_CLASS,
        disabled ? "cursor-not-allowed" : "cursor-pointer",
        className,
      )}
      style={{ background }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-black/10 ring-inset"
      />
      {/* The rail is inset by half a thumb so the thumb never leaves the rounded track. */}
      <div ref={railRef} className="absolute inset-y-0 right-[9px] left-[9px]">
        <Thumb
          thumbRef={thumbRef}
          dragging={dragging}
          color={thumbColor}
          glide={x.spring}
          x={x.offset}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={Math.round(value)}
          aria-valuetext={valueText}
          aria-disabled={disabled || undefined}
          onKeyDown={(event) => {
            if (disabled) return;
            const step = keyStep(event, 10);

            if (!step) return;
            event.preventDefault();

            if (step === "min") onValue(0);
            else if (step === "max") onValue(max);
            else onValue(Math.round(value) + step.delta);
            commit();
          }}
        />
      </div>
    </div>
  );
}

export interface ColorPickerHueProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  label?: string;
}

export function ColorPickerHue({ label, ...props }: ColorPickerHueProps) {
  const { t, hsva, update } = usePickerContext("ColorPickerHue");
  const h = Math.round(hsva.h);

  return (
    <ChannelSlider
      {...props}
      value={hsva.h}
      max={360}
      onValue={(next) => update({ ...hsva, h: next })}
      label={label ?? t("hue")}
      valueText={t("hueValue", { value: h })}
      background={HUE_GRADIENT}
      thumbColor={`hsl(${hsva.h} 100% 50%)`}
    />
  );
}

export interface ColorPickerAlphaProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  label?: string;
}

/** Renders nothing when the picker has `alpha={false}`. */
export function ColorPickerAlpha({ label, ...props }: ColorPickerAlphaProps) {
  const { t, hsva, rgba, alpha, update } = usePickerContext("ColorPickerAlpha");

  if (!alpha) return null;

  const rgb = `${rgba.r} ${rgba.g} ${rgba.b}`;
  const percent = Math.round(hsva.a * 100);

  return (
    <ChannelSlider
      {...props}
      value={hsva.a * 100}
      max={100}
      onValue={(next) => update({ ...hsva, a: Math.round(next) / 100 })}
      label={label ?? t("opacity")}
      valueText={t("opacityValue", { value: percent })}
      background={`linear-gradient(to right, rgb(${rgb} / 0), rgb(${rgb})), ${CHECKERBOARD}`}
      thumbColor={`rgb(${rgb} / ${hsva.a})`}
    />
  );
}

// ---------------------------------------------------------------------------
// Text fields
// ---------------------------------------------------------------------------

const FIELD_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-border bg-background text-sm text-foreground tabular-nums outline-none transition-colors focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed";

/** A horizontal shake for rejected input; dropped under reduced m. */
function useRejectShake() {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useDashboardReducedMotion();

  return {
    scope,
    shake: () => {
      if (reduce || !scope.current) return;
      animate(scope.current, { x: [0, -5, 5, -3, 3, 0] }, { duration: 0.25 });
    },
  };
}

export interface ColorPickerHexInputProps
  extends Omit<ComponentPropsWithRef<"input">, "value" | "defaultValue" | "type"> {}

/** Hex field. Updates live once six or eight digits are typed, reverts invalid input on blur. */
export function ColorPickerHexInput({
  className,
  onChange,
  onBlur,
  onKeyDown,
  "aria-label": ariaLabel,
  ...props
}: ColorPickerHexInputProps) {
  const { t, hsva, hex, update, commit, disabled } = usePickerContext("ColorPickerHexInput");
  const [draft, setDraft] = useState<string | null>(null);
  const { scope, shake } = useRejectShake();

  const settle = () => {
    if (draft === null) return;
    const parsed = parseHex(draft);

    if (parsed) {
      update(rgbaToHsva(parsed, hsva));
      commit();
    } else shake();
    setDraft(null);
  };

  return (
    <div ref={scope} className={cn("relative min-w-0 flex-1", className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
      >
        #
      </span>
      <input
        {...props}
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={9}
        disabled={disabled}
        aria-label={ariaLabel ?? t("hex")}
        value={draft ?? hex.slice(1).toUpperCase()}
        onChange={(event) => {
          onChange?.(event);
          const raw = event.target.value;
          const next = raw.charCodeAt(0) === 35 ? raw.slice(1) : raw;
          setDraft(next);

          // Live preview only for full-length entries, so "abc" mid-way to
          // "abcdef" does not flash a short-form color.
          if (next.length === 6 || next.length === 8) {
            const parsed = parseHex(next);

            if (parsed) update(rgbaToHsva(parsed, hsva));
          }
        }}
        onBlur={(event) => {
          onBlur?.(event);
          settle();
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);

          if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            settle();
          }

          if (event.key === "Escape" && draft !== null) {
            event.preventDefault();
            setDraft(null);
          }
        }}
        className={cn(FIELD_CLASS, "pr-3 pl-6 font-mono uppercase")}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Eye dropper
// ---------------------------------------------------------------------------

type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

export interface ColorPickerEyeDropperProps extends Omit<ComponentPropsWithRef<"button">, "type"> {
  children?: ReactNode;
}

/** Samples a color from the screen. Renders nothing where the EyeDropper API is missing. */
const subscribeEyeDropper = () => () => {};

const getEyeDropperCtor = () =>
  // SAFETY: EyeDropper constructor is an experimental browser window feature
  (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper ?? null;

const getServerEyeDropperCtor = () => null;

export function ColorPickerEyeDropper({
  className,
  children,
  onClick,
  "aria-label": ariaLabel,
  ...props
}: ColorPickerEyeDropperProps) {
  const { t, hsva, update, commit, disabled } = usePickerContext("ColorPickerEyeDropper");
  const reduce = useDashboardReducedMotion();

  const EyeDropper = useSyncExternalStore(
    subscribeEyeDropper,
    getEyeDropperCtor,
    getServerEyeDropperCtor,
  );

  if (!EyeDropper) return null;

  const {
    onDrag: _onDrag,
    onDragStart: _onDragStart,
    onDragEnd: _onDragEnd,
    onAnimationStart: _onAnimationStart,
    style: eyeDropperStyle,
    ...motionProps
  } = props;

  return (
    <m.button
      {...motionProps}
      {...(eyeDropperStyle !== undefined
        ? { style: eyeDropperStyle as NonNullable<React.ComponentProps<typeof m.button>["style"]> }
        : {})}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ?? t("eyeDropper")}
      {...(!(reduce || disabled) ? { whileTap: TAP_SCALE_92 } : {})}
      transition={SPRING_PRESS}
      onClick={async (event) => {
        onClick?.(event);

        if (event.defaultPrevented) return;

        try {
          const { sRGBHex } = await new EyeDropper().open();
          const parsed = parseHex(sRGBHex);

          if (!parsed) return;
          update(rgbaToHsva({ ...parsed, a: hsva.a }, hsva));
          commit();
        } catch {
          // Dismissed with Escape.
        }
      }}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground outline-none pointer-fine:hover:border-foreground/30 pointer-fine:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
        className,
      )}
    >
      {children ?? <Pipette aria-hidden="true" className="size-4" />}
    </m.button>
  );
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

// The selection ring hops between swatches over a low arc instead of sliding.
const PRESET_HOP: Transition = {
  ...SPRING_LAYOUT,
  layout: { ...SPRING_LAYOUT, path: arc({ strength: -0.3 }) },
};

export type ColorPickerPresetsProps = ComponentPropsWithRef<"div">;

export function ColorPickerPresets({ className, children, ...props }: ColorPickerPresetsProps) {
  const { id } = usePickerContext("ColorPickerPresets");

  return (
    <div {...props} className={cn("flex flex-wrap gap-2", className)}>
      <LayoutGroup id={`${id}-presets`}>{children}</LayoutGroup>
    </div>
  );
}

export interface ColorPickerPresetProps
  extends Omit<ComponentPropsWithRef<"button">, "value" | "children" | "type"> {
  /** Hex color this preset applies. */
  value: string;
  /** Accessible color name. Defaults to the hex. */
  label?: string;
}

export function ColorPickerPreset({
  value,
  label,
  className,
  onClick,
  ...props
}: ColorPickerPresetProps) {
  const { id, hsva, hex, update, commit, disabled } = usePickerContext("ColorPickerPreset");
  const reduce = useDashboardReducedMotion();

  const { parsed, normalized } = useMemo(() => {
    const nextParsed = parseHex(value);

    return {
      parsed: nextParsed,
      normalized: nextParsed ? formatHex(nextParsed) : value,
    };
  }, [value]);

  const selected = normalized === hex;

  const {
    onDrag: _onDrag,
    onDragStart: _onDragStart,
    onDragEnd: _onDragEnd,
    onAnimationStart: _onAnimationStart,
    style: swatchStyle,
    ...motionProps
  } = props;

  return (
    <m.button
      {...motionProps}
      {...(swatchStyle !== undefined
        ? { style: swatchStyle as NonNullable<React.ComponentProps<typeof m.button>["style"]> }
        : {})}
      type="button"
      disabled={disabled}
      aria-label={label ?? normalized}
      aria-pressed={selected}
      {...(!(reduce || disabled) ? { whileTap: TAP_SCALE_88 } : {})}
      transition={SPRING_PRESS}
      onClick={(event) => {
        onClick?.(event);

        if (event.defaultPrevented || !parsed) return;
        update(rgbaToHsva(parsed, hsva));
        commit();
      }}
      className={cn(
        "relative size-7 sm:size-6 shrink-0 cursor-pointer rounded-full outline-none transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none motion-safe:can-hover:hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-foreground disabled:cursor-not-allowed",
        className,
      )}
    >
      {selected && (
        <m.span
          aria-hidden="true"
          {...(!reduce ? { layoutId: `${id}-preset` } : {})}
          initial={false}
          transition={PRESET_HOP}
          className="pointer-events-none absolute -inset-[3px] rounded-full border-2 border-foreground/70"
        />
      )}
      <span
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden rounded-full"
        style={CHECKERBOARD_STYLE}
      >
        <span
          className="absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]"
          style={{ backgroundColor: normalized }}
        />
      </span>
    </m.button>
  );
}

// ---------------------------------------------------------------------------
// Popover: trigger chip morphs into the area
// ---------------------------------------------------------------------------

export interface ColorPickerTriggerProps extends Omit<ComponentPropsWithRef<"button">, "type"> {
  /** Replaces the hex label beside the chip. */
  children?: ReactNode;
}

const TRIGGER_CHIP_STYLE = { borderRadius: CHIP_RADIUS, background: CHECKERBOARD } as const;

function TriggerLabel({ hex }: { hex: string }) {
  const reduce = useDashboardReducedMotion();
  const alpha = hex.slice(7);

  return (
    <m.span
      layout={!reduce}
      // Only alpha presence changes this label's width; color drag frames keep it stable.
      layoutDependency={Boolean(alpha)}
      transition={reduce ? REDUCED_ZERO_TRANSITION : SPRING_LAYOUT}
      className="relative inline-flex overflow-hidden"
    >
      <span
        dir="ltr"
        className="relative inline-flex shrink-0 whitespace-nowrap font-mono uppercase tabular-nums"
      >
        {hex.slice(0, 7)}
        <AnimatePresence mode="popLayout" initial={false}>
          {alpha && (
            <m.span
              key="alpha"
              className="text-muted-foreground"
              initial={{ opacity: 0, x: reduce ? 0 : -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{
                opacity: 0,
                x: reduce ? 0 : -4,
                transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
              }}
              transition={SPRING_LAYOUT}
            >
              {alpha}
            </m.span>
          )}
        </AnimatePresence>
      </span>
    </m.span>
  );
}

/** Opens ColorPickerContent. Its color chip is the surface that grows into the area. */
export function ColorPickerTrigger({
  className,
  children,
  onClick,
  ...props
}: ColorPickerTriggerProps) {
  const { id, hex, open, setOpen, triggerRef, disabled } = usePickerContext("ColorPickerTrigger");
  const reduce = useDashboardReducedMotion();

  return (
    <button
      {...props}
      ref={triggerRef}
      type="button"
      data-color-picker-trigger=""
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? `${id}-content` : undefined}
      onClick={(event) => {
        onClick?.(event);

        if (!event.defaultPrevented) setOpen(!open);
      }}
      className={cn(
        "inline-flex h-10 w-fit cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background pr-3.5 pl-2.5 text-sm text-foreground outline-none transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none pointer-fine:hover:border-foreground/25 [-webkit-tap-highlight-color:transparent] motion-safe:active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
        className,
      )}
    >
      <span aria-hidden="true" className="relative size-6 shrink-0">
        {/* The chip's empty socket while it is out being the area. */}
        <span className="absolute inset-0 rounded-md border border-dashed border-foreground/20" />
        {!open && (
          <m.span
            {...(!reduce ? { layoutId: `${id}-chip` } : {})}
            transition={MORPH}
            className="absolute inset-0 overflow-hidden"
            style={TRIGGER_CHIP_STYLE}
          >
            <span
              className="absolute inset-0 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]"
              style={{ backgroundColor: hex, borderRadius: CHIP_RADIUS }}
            />
          </m.span>
        )}
      </span>
      {children ?? <TriggerLabel hex={hex} />}
    </button>
  );
}

export interface ColorPickerContentProps extends Omit<ComponentPropsWithRef<"div">, "role"> {
  /** Edge of the trigger the panel lines up with. Default "center". */
  align?: "start" | "end" | "center";
}

/** Minimum gap between the panel and the viewport edge, in px. */
const VIEWPORT_GUTTER = 8;

const PANEL_DELAY = 0.08;
const PANEL_STAGGER = 0.03;

const PANEL_ITEM = {
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
} as const;

const PANEL_ITEM_REDUCED = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
} as const;

const PANEL_ITEM_EXIT = {
  opacity: 0,
  y: -4,
  transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
} as const;

const PANEL_ITEM_EXIT_REDUCED = {
  opacity: 0,
  transition: REDUCED_ZERO_TRANSITION,
} as const;

const SURFACE_INITIAL = { opacity: 0 } as const;
const SURFACE_ANIMATE = { opacity: 1 } as const;
const SURFACE_EXIT = { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } } as const;
const SURFACE_TRANSITION: Transition = { duration: 0.16, ease: EASE_OUT, delay: PANEL_DELAY };

/**
 * Panel opened by ColorPickerTrigger, laid out under it. A ColorPickerArea
 * placed directly inside grows out of the trigger chip; the other children
 * stagger in behind it. Closes on outside press and Escape.
 */
export function ColorPickerContent({
  align = "center",
  className,
  children,
  ...props
}: ColorPickerContentProps) {
  const { id, t, open, setOpen, triggerRef } = usePickerContext("ColorPickerContent");
  const reduce = useDashboardReducedMotion() ?? false;
  const panelRef = useRef<HTMLDivElement>(null);
  const [shiftX, setShiftX] = useState(0);
  const [openUpward, setOpenUpward] = useState(false);

  // Keep the panel on screen horizontally and flip vertically if bottom space is clipped.
  useLayoutEffect(() => {
    const panel = panelRef.current;

    if (!open || !panel) return;

    const scrollParent = panel.closest<HTMLElement>("#dashboard-workspace-scroll");
    const scrollRect = scrollParent?.getBoundingClientRect();

    const boundsLeft = scrollRect
      ? Math.max(VIEWPORT_GUTTER, scrollRect.left + VIEWPORT_GUTTER)
      : VIEWPORT_GUTTER;

    const boundsRight = scrollRect
      ? Math.min(
          document.documentElement.clientWidth - VIEWPORT_GUTTER,
          scrollRect.right - VIEWPORT_GUTTER,
        )
      : document.documentElement.clientWidth - VIEWPORT_GUTTER;

    const triggerRect = triggerRef.current?.getBoundingClientRect();

    if (triggerRect) {
      const panelHeight = panel.offsetHeight || 340;
      const boundsTop = scrollRect ? Math.max(VIEWPORT_GUTTER, scrollRect.top) : VIEWPORT_GUTTER;

      const boundsBottom = scrollRect
        ? Math.min(window.innerHeight - VIEWPORT_GUTTER, scrollRect.bottom)
        : window.innerHeight - VIEWPORT_GUTTER;

      const spaceBelow = boundsBottom - triggerRect.bottom;
      const spaceAbove = triggerRect.top - boundsTop;

      setOpenUpward(spaceBelow < panelHeight + 12 && spaceAbove > spaceBelow);
    }

    const rect = panel.getBoundingClientRect();
    const unshiftedLeft = rect.left - shiftX;
    const unshiftedRight = rect.right - shiftX;
    let nextShift = 0;

    if (unshiftedRight > boundsRight) nextShift = boundsRight - unshiftedRight;

    if (unshiftedLeft + nextShift < boundsLeft) nextShift = boundsLeft - unshiftedLeft;

    setShiftX((prev) => (Math.abs(prev - nextShift) < 1 ? prev : Math.round(nextShift)));
  }, [open, shiftX, triggerRef]);

  // Stable callbacks: the panel re-renders on every drag frame, and useDismiss
  // re-binds its listeners whenever either identity changes.
  const setOpenRef = useRef(setOpen);
  useLayoutEffect(() => {
    setOpenRef.current = setOpen;
  });
  const dismiss = useCallback(() => setOpenRef.current(false), []);

  const ignoreTrigger = useCallback(
    (target: Element) => Boolean(triggerRef.current?.contains(target)),
    [triggerRef],
  );

  useDismiss(open, dismiss, panelRef, { ignore: ignoreTrigger });

  // Hand focus in on open, and back to the trigger when it closes from inside.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;

    if (open) {
      panelRef.current
        ?.querySelector<HTMLElement>(
          '[role="slider"]:not([aria-disabled]), input:not(:disabled), button:not(:disabled)',
        )
        ?.focus({ preventScroll: true });

      return;
    }

    const active = document.activeElement;

    if (!active || active === document.body || panelRef.current?.contains(active)) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [open, triggerRef]);

  const {
    onDrag: _onDrag,
    onDragStart: _onDragStart,
    onDragEnd: _onDragEnd,
    onAnimationStart: _onAnimationStart,
    style: _style,
    ...motionProps
  } = props;

  return (
    <AnimatePresence>
      {open && (
        <PresenceGate key="color-picker-panel">
          {({ gate }) => {
            // Counted per render, for stagger delays only; keys come from Children.map.
            let row = 0;

            return (
              <div
                ref={panelRef}
                dir="ltr"
                inert={gate.inert}
                style={{
                  ...gate.style,
                  marginLeft: shiftX !== 0 ? `${shiftX}px` : undefined,
                }}
                className={cn(
                  "absolute z-50 max-w-[calc(100vw-2rem)]",
                  openUpward ? "bottom-full mb-2" : "top-full mt-2",
                  align === "end"
                    ? "right-0"
                    : align === "start"
                      ? "left-0"
                      : "left-1/2 -translate-x-1/2",
                )}
              >
                <m.div
                  {...motionProps}
                  {...(props.style !== undefined
                    ? { style: props.style as NonNullable<React.ComponentProps<typeof m.div>["style"]> }
                    : {})}
                  id={`${id}-content`}
                  role="dialog"
                  aria-label={props["aria-label"] ?? t("dialog")}
                  className={cn(
                    "relative flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3 text-left",
                    className,
                  )}
                >
                  {/* The surface fades on its own layer so the morphing area is never faded with it. */}
                  <m.div
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-2xl border border-border bg-background shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]"
                    initial={reduce ? false : SURFACE_INITIAL}
                    animate={SURFACE_ANIMATE}
                    exit={reduce ? PANEL_ITEM_EXIT_REDUCED : SURFACE_EXIT}
                    transition={reduce ? REDUCED_ZERO_TRANSITION : SURFACE_TRANSITION}
                  />
                  <MorphContext.Provider value>
                    {/* Children.map keys each wrapper from its child, stable across the exit render. */}
                    {Children.map(children, (child) => {
                      if (isValidElement(child) && child.type === ColorPickerArea) return child;
                      row += 1;

                      const item = reduce ? PANEL_ITEM_REDUCED : PANEL_ITEM;

                      return (
                        <m.div
                          initial={reduce ? false : item.initial}
                          animate={item.animate}
                          exit={reduce ? PANEL_ITEM_EXIT_REDUCED : PANEL_ITEM_EXIT}
                          transition={
                            reduce
                              ? REDUCED_ZERO_TRANSITION
                              : {
                                  ...SPRING_LAYOUT,
                                  delay: PANEL_DELAY + getStaggerDelay(row, PANEL_STAGGER, 0.16),
                                }
                          }
                        >
                          {child}
                        </m.div>
                      );
                    })}
                  </MorphContext.Provider>
                </m.div>
              </div>
            );
          }}
        </PresenceGate>
      )}
    </AnimatePresence>
  );
}
