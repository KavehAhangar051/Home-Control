"use client";
// Source: https://microinteractions.dev/text-swap/

import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Width-locked stacked label swap content (`grid-area: 1/1`).
 * Must sit inside a parent carrying the `group/swap` state classes (`TEXT_SWAP_HOST_CLASSES`).
 */
export const TEXT_SWAP_HOST_CLASSES =
  "group/swap [--swap-state:0] pointer-fine:hover:[--swap-state:1] focus-visible:[--swap-state:1] transition-transform duration-160 ease-[cubic-bezier(0.19,1,0.22,1)] motion-safe:active:scale-[0.97]";

export function TextSwapLabel({
  label,
  nextLabel,
  className,
}: {
  label: string;
  nextLabel: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid *:col-start-1 *:row-start-1 *:text-center *:text-balance *:transition-[opacity,transform,filter] *:duration-[calc(160ms+var(--swap-state)*60ms)] *:ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-visible/swap:*:duration-0 motion-reduce:*:transform-none motion-reduce:*:filter-none motion-reduce:*:transition-opacity motion-reduce:*:duration-150",
        className,
      )}
    >
      <span className="opacity-[calc(1-var(--swap-state))] blur-[calc(var(--swap-state)*5px)] transform-[translateY(calc(var(--swap-state)*120%))]">
        {label}
      </span>
      <span className="opacity-(--swap-state) blur-[calc((1-var(--swap-state))*5px)] transform-[translateY(calc((var(--swap-state)-1)*120%))]">
        {nextLabel}
      </span>
    </span>
  );
}

export type TextSwapButtonProps = Omit<React.ComponentProps<"button">, "ref" | "children"> & {
  label: string;
  nextLabel: string;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
};

/**
 * Width-locked text swap button implementing https://microinteractions.dev/text-swap/
 * (220ms ease-out-quint in, 160ms out, 5px blur handoff, zero layout jump).
 */
export function TextSwapButton({
  label,
  nextLabel,
  leadingIcon,
  trailingIcon,
  className,
  "aria-label": ariaLabel = label,
  ...props
}: TextSwapButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={cn(
        TEXT_SWAP_HOST_CLASSES,
        "inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center gap-2 overflow-hidden rounded-xl border border-transparent bg-accent3 px-5 py-2.5 text-sm/[1.2] font-semibold text-accent3-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {leadingIcon}
      <TextSwapLabel label={label} nextLabel={nextLabel} />
      {trailingIcon}
    </button>
  );
}
