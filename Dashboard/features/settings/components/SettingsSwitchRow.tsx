"use client";

import { useId } from "react";
import { GrainToggleEffect, type GrainToggleEffectProps } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Toggle } from "@/components/ui/toggle";

interface SettingsSwitchRowProps {
  label: string;
  description: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  icon?: HugeIconComponent;
  effect?: GrainToggleEffectProps["effect"];
  /** Locked rows stay visible (with their on state) but cannot be toggled. */
  disabled?: boolean;
}

/** One accessible hit target; the grain indicator is visual only. */
export default function SettingsSwitchRow({
  label,
  description,
  pressed,
  onPressedChange,
  icon: Icon,
  effect,
  disabled = false,
}: SettingsSwitchRowProps) {
  const detailId = useId();
  const reduceMotion = useDashboardReducedMotion();

  const surfaceClass = pressed
    ? "border-accent3 bg-card-hover-bg"
    : `border-border-color bg-card-bg${disabled ? "" : " hover:bg-card-hover-bg"}`;

  return (
    <Toggle
      variant="outline"
      pressed={pressed}
      onPressedChange={onPressedChange}
      aria-label={label}
      aria-describedby={detailId}
      disabled={disabled}
      className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 items-center justify-between gap-3 whitespace-normal rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main sm:p-4 disabled:cursor-default ${surfaceClass}`}
    >
      <span className="min-w-0 flex-1 space-y-1">
        <span
          className={`flex min-w-0 items-center gap-1.5 break-words text-sm font-semibold ${pressed ? "text-accent3" : "text-text-primary"}`}
        >
          {Icon && (
            <Icon aria-hidden="true" animateOnHover={!reduceMotion} className="size-4 shrink-0" />
          )}
          {label}
        </span>
        <span id={detailId} className="block text-xs font-normal leading-5 text-text-secondary">
          {description}
        </span>
      </span>
      <GrainToggleEffect
        value={pressed}
        {...(effect !== undefined ? { effect } : {})}
        size="sm"
        onColor="var(--accent3)"
        offColor="var(--bg-main)"
        reducedMotion={reduceMotion}
      />
    </Toggle>
  );
}
