"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useDissolveCore } from "./react";
import {
  createToggle,
  TOGGLE_SIZES,
  type ToggleInstance,
  type ToggleProps,
  type ToggleSize,
} from "./toggle.core";

export { TOGGLE_SIZES };

export type { ToggleInstance, ToggleProps, ToggleSize };

export type GrainToggleSize = ToggleSize;

export interface GrainToggleEffectProps
  extends Omit<
    ToggleProps,
    "defaultValue" | "onValueChange" | "haptics" | "disabled" | "interactive" | "accessibilityLabel"
  > {
  value: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Standalone interactive Dissolve Toggle preserving the dashboard's rounded-square
 * switch geometry with grain break/arc/reassembly physics, tap, horizontal swipe,
 * keyboard support, and reduced-motion slide fallback.
 */
export function Toggle({
  className,
  style,
  size = "md",
  ...props
}: ToggleProps & { className?: string; style?: CSSProperties }) {
  const preset = TOGGLE_SIZES[size] ?? TOGGLE_SIZES.md;
  const { host } = useDissolveCore(createToggle, { ...props, size, interactive: true });

  return (
    <button
      type="button"
      ref={host}
      className={className}
      style={{ width: preset.width, height: preset.height, ...style }}
    />
  );
}

/**
 * Non-interactive Dissolve visual toggle indicator for parent buttons/rows that
 * own their own accessibility, click handlers, and haptics (e.g., Smart Home
 * segment cards, settings rows, automation & workflow switches).
 */
export function GrainToggleEffect({
  value,
  size = "sm",
  onColor = "var(--dissolve-primary, var(--accent3))",
  offColor = "var(--dissolve-surface, var(--input))",
  thumbColor,
  offThumbColor,
  reducedMotion = false,
  className,
  style,
}: GrainToggleEffectProps) {
  const preset = TOGGLE_SIZES[size] ?? TOGGLE_SIZES.sm;

  const { host } = useDissolveCore(createToggle, {
    value,
    size,
    onColor,
    offColor,
    thumbColor,
    offThumbColor,
    reducedMotion,
    interactive: false,
    haptics: false,
  });

  return (
    <span
      ref={host}
      aria-hidden="true"
      className={cn("shrink-0 pointer-events-none select-none", className)}
      style={{ width: preset.width, height: preset.height, ...style }}
    />
  );
}
