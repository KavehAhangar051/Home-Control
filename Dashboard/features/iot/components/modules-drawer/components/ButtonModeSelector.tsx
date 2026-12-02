import { Check, Power } from "@/components/ui/hugeicons-groups/controls";
import { Zap } from "@/components/ui/hugeicons-groups/shell";
import { cn } from "@/lib/utils";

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

export default function ButtonModeSelector({
  buttonMode,
  setButtonMode,
  animationsEnabled = true,
}: ButtonModeSelectorProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold text-text-primary">رفتار کلید کنترل</legend>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        {BUTTON_MODES.map((option) => {
          const isSelected = buttonMode === option.value;
          const Icon = option.icon;
          const hintId = `button-mode-${option.value}-hint`;

          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-start focus-within:outline-none focus-within:ring-2 focus-within:ring-accent3 sm:p-4",
                animationsEnabled ? "transition-colors" : "transition-none",
                "motion-reduce:transition-none",
                isSelected
                  ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                  : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
              )}
            >
              <input
                type="radio"
                name="segment-button-mode"
                value={option.value}
                checked={isSelected}
                onChange={() => setButtonMode(option.value)}
                aria-label={option.title}
                aria-describedby={hintId}
                className="sr-only"
              />
              <span
                className={cn(
                  "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                  animationsEnabled ? "transition-colors" : "transition-none",
                  "motion-reduce:transition-none",
                  isSelected
                    ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                    : "border-border-color bg-card-bg-solid text-text-secondary",
                )}
              >
                <Icon className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
              </span>

              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold leading-5 text-text-primary sm:text-[15px]">
                    {option.title}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border",
                      animationsEnabled ? "transition-colors" : "transition-none",
                      "motion-reduce:transition-none",
                      isSelected
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color bg-transparent text-transparent",
                    )}
                  >
                    <Check className="size-3" strokeWidth={2.5} />
                  </span>
                </span>
                <span id={hintId} className="block text-xs leading-5 text-text-secondary">
                  {option.description}
                </span>
                <span className="block text-[11px] text-text-muted">{option.examples}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
