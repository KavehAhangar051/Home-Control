"use client";
// Source: https://microinteractions.dev/gooey-radio-group/

import { GooeyRadioGroup } from "@/components/microinteractions";
import { Power } from "@/components/ui/hugeicons-groups/controls";
import { Zap } from "@/components/ui/hugeicons-groups/shell";

interface ButtonModeSelectorProps {
  buttonMode: "switch" | "push";
  setButtonMode: (mode: "switch" | "push") => void;
  animationsEnabled?: boolean;
}

const BUTTON_MODES = [
  {
    value: "switch" as const,
    title: "کلید دوحالته",
    description: "با هر لمس روشن یا خاموش می‌ماند",
    examples: "چراغ، رله، کولر، پمپ",
    icon: Power,
  },
  {
    value: "push" as const,
    title: "شستی لحظه‌ای",
    description: "فقط هنگام نگه‌داشتن وصل است",
    examples: "زنگ در، درب پارکینگ، قفل برقی",
    icon: Zap,
  },
] as const;

export default function ButtonModeSelector({ buttonMode, setButtonMode }: ButtonModeSelectorProps) {
  const activeOption =
    BUTTON_MODES.find((option) => option.value === buttonMode) ?? BUTTON_MODES[0];

  return (
    <div className="space-y-2 text-right">
      <GooeyRadioGroup
        name="segment-button-mode"
        legend="رفتار کلید کنترل"
        value={buttonMode}
        onValueChange={(nextValue) => {
          if (nextValue === "switch" || nextValue === "push") {
            setButtonMode(nextValue);
          }
        }}
        options={BUTTON_MODES.map((option) => {
          const Icon = option.icon;
          const isSelected = buttonMode === option.value;

          return {
            value: option.value,
            label: option.title,
            description: option.description,
            badge: (
              <span
                className={
                  isSelected
                    ? "inline-flex size-7 items-center justify-center rounded-lg bg-accent3/15 text-accent3"
                    : "inline-flex size-7 items-center justify-center rounded-lg text-text-muted"
                }
                aria-hidden="true"
              >
                <Icon className="size-4" strokeWidth={1.8} />
              </span>
            ),
          };
        })}
      />
      <p className="text-xs leading-5 text-text-secondary">
        <span className="sm:hidden">{activeOption.description} — </span>
        <span className="text-text-muted">کاربردها: {activeOption.examples}</span>
      </p>
    </div>
  );
}
