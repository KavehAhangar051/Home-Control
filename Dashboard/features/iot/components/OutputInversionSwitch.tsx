"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Toggle } from "@/components/ui/toggle";

interface OutputInversionSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export default function OutputInversionSwitch({
  checked,
  onCheckedChange,
}: OutputInversionSwitchProps) {
  const reduceMotion = useDashboardReducedMotion();

  return (
    <Toggle
      type="button"
      variant="outline"
      pressed={checked}
      onPressedChange={onCheckedChange}
      className={`switch-toggle flex min-h-12 w-full justify-between gap-3 rounded-xl border px-3 text-start ${checked ? "border-accent3 bg-card-hover-bg text-accent3" : "border-border-color bg-card-bg text-text-primary hover:bg-card-hover-bg"}`}
    >
      <span className="text-sm font-semibold">وارونگی خروجی</span>
      <GrainToggleEffect
        value={checked}
        size="sm"
        onColor="var(--accent3)"
        offColor="var(--input)"
        reducedMotion={reduceMotion}
      />
    </Toggle>
  );
}
