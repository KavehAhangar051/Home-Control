"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { cn } from "@/lib/utils";

export interface CheckboxProps
  extends Omit<CheckboxPrimitive.Root.Props, "className" | "onCheckedChange"> {
  className?: string;
  size?: "sm" | "md";
  onCheckedChange?: (checked: boolean) => void;
}

/**
 * Dashboard-themed checkbox built on `@base-ui/react/checkbox`.
 * Replaces native browser checkboxes with crisp semantic surfaces and `--accent3` fill.
 */
export function Checkbox({
  className,
  size = "md",
  checked,
  defaultChecked,
  disabled,
  onCheckedChange,
  ...props
}: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      checked={checked}
      defaultChecked={defaultChecked}
      disabled={disabled}
      onCheckedChange={(nextChecked) => onCheckedChange?.(Boolean(nextChecked))}
      className={cn(
        "peer inline-flex shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-[6px] border border-border-color bg-bg-main text-accent3-foreground [-webkit-tap-highlight-color:transparent] transition-[background-color,border-color,scale] duration-120 active:duration-0 ease-[var(--ease-out)] hover:border-accent3/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3/35 focus-visible:ring-offset-1 focus-visible:ring-offset-card-bg-solid motion-safe:active:not-disabled:scale-[0.95] data-checked:border-accent3 data-checked:bg-accent3 data-disabled:cursor-not-allowed data-disabled:opacity-50 motion-reduce:transition-none",
        size === "sm" ? "size-4" : "size-[18px]",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        keepMounted
        className="pointer-events-none inline-flex items-center justify-center text-current transition-[opacity,scale] duration-[var(--motion-swap)] ease-[var(--motion-ease)] data-checked:[transition-delay:40ms] data-unchecked:scale-[var(--scale-small)] data-unchecked:opacity-0 motion-reduce:transition-none"
      >
        <Check
          className={size === "sm" ? "size-3" : "size-3.5"}
          strokeWidth={2.5}
          aria-hidden="true"
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
