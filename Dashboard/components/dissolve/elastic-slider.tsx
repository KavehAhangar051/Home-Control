"use client";

/**
 * ElasticSlider for React on the web, powered by the official Dissolve core
 * (`elastic-slider.core.ts`).
 *
 * A thick, rounded iOS Control Center style slider: the fill grows from the left
 * with the label, icon, and rolling digits inverting their color exactly where
 * the fill passes under them. Pull past either end to stretch like a rubber band,
 * thinning slightly, then snap back with a bounce on release.
 */

import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  createElasticSlider,
  ELASTIC_SLIDER_SIZES,
  type ElasticSliderProps as CoreProps,
  type ElasticSliderSize,
} from "./elastic-slider.core";
import { useDissolveCore } from "./react";

export { ELASTIC_SLIDER_SIZES };

export type { ElasticSliderSize };

export type ElasticSliderProps = CoreProps & {
  /**
   * Icon before the label: a node, or a render function receiving `{ color, size }`.
   * `color` is `"currentColor"`, which automatically follows the fill's color inversion.
   */
  icon?: ReactNode | ((p: { color: string; size: number }) => ReactNode);
  /** Outer classes (width, margins...). Stretches to parent width by default. */
  className?: string;
  style?: CSSProperties;
  /** Standard ARIA label alias mapped into the core. */
  "aria-label"?: string;
};

function isIconRenderer(
  icon: ElasticSliderProps["icon"],
): icon is (props: { color: string; size: number }) => ReactNode {
  return typeof icon === "function";
}

export function ElasticSlider({
  icon,
  className,
  style,
  size = "md",
  "aria-label": ariaLabelProp,
  ariaLabel,
  ...props
}: ElasticSliderProps) {
  const preset = ELASTIC_SLIDER_SIZES[size] ?? ELASTIC_SLIDER_SIZES.md;

  const { host, instance } = useDissolveCore(
    createElasticSlider,
    {
      ...props,
      size,
      ariaLabel: ariaLabel ?? ariaLabelProp,
    },
    { portal: icon != null },
  );

  const iconSize = Math.round(preset.font * 1.2);

  const glyph = () =>
    isIconRenderer(icon) ? icon({ color: "currentColor", size: iconSize }) : icon;

  return (
    <div ref={host} className={className} style={{ height: preset.height, ...style }}>
      {instance && icon != null
        ? [false, true].map((on) => createPortal(glyph(), instance.icon(on), String(on)))
        : null}
    </div>
  );
}
