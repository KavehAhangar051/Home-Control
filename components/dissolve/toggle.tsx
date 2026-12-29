"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { useDissolveCore } from "./react";
import { createToggle, TOGGLE_SIZES, type ToggleProps } from "./toggle.core";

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
 * Non-interactive Dissolve visual toggle indicator for parent buttons/rows that
 * own their own accessibility, click handlers, and haptics (e.g., Smart Home
 * segment cards, settings rows, automation & workflow switches).
 */
export function GrainToggleEffect({
  value,
  effect,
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
    ...(effect !== undefined ? { effect } : {}),
    size,
    onColor,
    offColor,
    ...(thumbColor !== undefined ? { thumbColor } : {}),
    ...(offThumbColor !== undefined ? { offThumbColor } : {}),
    reducedMotion,
    interactive: false,
    haptics: false,
  });

  return (
    <span
      ref={host}
      aria-hidden="true"
      className={cn("shrink-0 pointer-events-none", className)}
      style={{ width: preset.width, height: preset.height, ...style }}
    />
  );
}
