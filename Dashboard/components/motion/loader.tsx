"use client";

/**
 * @file components/motion/loader.tsx
 * @description Motion-powered modular loader supporting terminal ASCII spinners (including ascii-line), geometric morphs, and pulse effects.
 */

import { m } from "motion/react";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";
import type React from "react";
import { useEffect, useState } from "react";
import { EASE_IN_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import {
  Comet,
  Dither,
  DotMatrix,
  Helix,
  Metaballs,
  Morph,
  Newton,
  Percent,
  Scramble,
} from "./loader-shapes";
import {
  ASCII_SETS,
  isAsciiVariant,
  type LoaderProps,
  type LoaderVariant,
  type PartProps,
} from "./loader-types";

export type { LoaderProps, LoaderVariant };

export { ASCII_SETS };

const REDUCED = {
  animate: { opacity: [1, 0.4, 1] },
  transition: { duration: 1.4, ease: EASE_IN_OUT, repeat: Number.POSITIVE_INFINITY },
};

/**
 * Smooth SVG circular spinner with partial stroke arc.
 */
function Spinner({ size, speed, reduce }: PartProps): React.JSX.Element {
  const stroke = Math.max(2, size * 0.09);
  const r = (size - stroke) / 2;

  return (
    <m.svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className={reduce ? undefined : "will-change-transform [backface-visibility:hidden]"}
      animate={reduce ? REDUCED.animate : { rotate: 360 }}
      transition={
        reduce
          ? REDUCED.transition
          : { duration: speed, ease: "linear", repeat: Number.POSITIVE_INFINITY }
      }
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.2}
        strokeWidth={stroke}
      />
      <path
        d={`M ${size / 2} ${size / 2 - r} A ${r} ${r} 0 0 1 ${size / 2 + r} ${size / 2}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
      />
    </m.svg>
  );
}

/**
 * Three bouncing dots with phased delay.
 */
function Dots({ size, speed, reduce }: PartProps): React.JSX.Element {
  const dot = size * 0.24;

  return (
    <span className="flex items-center" style={{ gap: size * 0.14 }}>
      {[0, 1, 2].map((i) => (
        <m.span
          key={i}
          className={`rounded-full bg-current [backface-visibility:hidden] ${reduce ? "" : "will-change-transform"}`}
          style={{ width: dot, height: dot }}
          animate={
            reduce ? { opacity: [0.4, 1, 0.4] } : { y: [0, -size * 0.3, 0], opacity: [0.5, 1, 0.5] }
          }
          transition={{
            duration: speed,
            ease: EASE_IN_OUT,
            repeat: Number.POSITIVE_INFINITY,
            delay: i * speed * 0.16,
          }}
        />
      ))}
    </span>
  );
}

/**
 * Equalizer bars with vertical scale keyframes.
 */
function Bars({ size, speed, reduce }: PartProps): React.JSX.Element {
  const bar = size * 0.16;

  return (
    <span className="flex items-center" style={{ gap: size * 0.1, height: size }}>
      {[0, 1, 2, 3].map((i) => (
        <m.span
          key={i}
          className={`rounded-full bg-current [backface-visibility:hidden] ${reduce ? "" : "will-change-transform"}`}
          style={{ width: bar, height: size, originY: 1 }}
          animate={reduce ? { opacity: [0.4, 1, 0.4] } : { scaleY: [0.3, 1, 0.3] }}
          transition={{
            duration: speed,
            ease: EASE_IN_OUT,
            repeat: Number.POSITIVE_INFINITY,
            delay: i * speed * 0.12,
          }}
        />
      ))}
    </span>
  );
}

/**
 * Monospace ASCII character cycle renderer (powers ASCII Line, Braille, Blocks, etc.).
 */
export function Ascii({
  frames,
  size,
  speed,
  reduce,
}: PartProps & { frames: readonly string[] }): React.JSX.Element {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const step = ((reduce ? speed * 2.5 : speed) / frames.length) * 1000;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const start = () => {
      if (!document.hidden && intervalId === undefined) {
        intervalId = setInterval(() => setFrame((f) => (f + 1) % frames.length), step);
      }
    };

    const stop = () => {
      if (intervalId !== undefined) clearInterval(intervalId);
      intervalId = undefined;
    };

    const handleVisibilityChange = () => (document.hidden ? stop() : start());

    start();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [frames.length, speed, reduce]);

  return (
    <span
      className="font-mono leading-none tabular-nums inline-block select-none"
      style={{ fontSize: size, lineHeight: 1 }}
    >
      {frames[frame % frames.length]}
    </span>
  );
}

const VARIANT_COMPONENTS: Record<
  Exclude<LoaderVariant, keyof typeof ASCII_SETS>,
  React.ComponentType<PartProps>
> = {
  spinner: Spinner,
  dots: Dots,
  bars: Bars,
  "dot-matrix": DotMatrix,
  dither: Dither,
  morph: Morph,
  comet: Comet,
  scramble: Scramble,
  metaballs: Metaballs,
  newton: Newton,
  helix: Helix,
  percent: Percent,
};

/**
 * Universal Loader component rendering any chosen motion variant.
 * Supports standard ASCII line spinner: `variant="ascii-line"`.
 *
 * @param {LoaderProps} props - Component properties.
 * @returns {React.JSX.Element} The rendered loader.
 */
export function Loader({
  variant = "spinner",
  size = 32,
  speed,
  label = "Loading",
  className,
}: LoaderProps): React.JSX.Element {
  const reduce = useDashboardReducedMotion() ?? false;
  // ASCII line has 4 frames. 0.8s cycle gives 200ms/frame (50ms faster than standard 250ms/frame).
  const effectiveSpeed = speed ?? (variant === "ascii-line" ? 0.8 : 1);
  const VariantComponent = isAsciiVariant(variant) ? null : VARIANT_COMPONENTS[variant];

  return (
    <output
      aria-label={label}
      className={cn("inline-flex items-center justify-center text-foreground", className)}
    >
      {isAsciiVariant(variant) ? (
        <Ascii frames={ASCII_SETS[variant]} size={size} speed={effectiveSpeed} reduce={reduce} />
      ) : (
        VariantComponent && <VariantComponent size={size} speed={effectiveSpeed} reduce={reduce} />
      )}
      <span className="sr-only">{label}</span>
    </output>
  );
}

/**
 * Preconfigured ASCII Line Loader cycling through ["|", "/", "-", "\\"].
 *
 * @param {Omit<LoaderProps, 'variant'>} props - Component properties without variant.
 * @returns {React.JSX.Element} Dedicated ASCII Line loader.
 */
export function AsciiLineLoader({
  size = 16,
  speed = 0.8,
  label = "Processing",
  className,
}: Omit<LoaderProps, "variant">): React.JSX.Element {
  return (
    <Loader variant="ascii-line" size={size} speed={speed} label={label} className={className} />
  );
}
