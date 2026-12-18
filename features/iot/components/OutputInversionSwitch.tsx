"use client";

interface OutputInversionSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export default function OutputInversionSwitch({
  checked,
  onCheckedChange,
}: OutputInversionSwitchProps) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-color bg-secondary px-3">
      <span className="text-sm font-semibold text-text-primary">وارونگی خروجی</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onCheckedChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full border border-border-color bg-bg-main after:absolute after:start-0.5 after:top-0.5 after:size-[18px] after:rounded-full after:bg-text-muted peer-checked:border-accent3 peer-checked:bg-accent3 peer-checked:after:start-5 peer-checked:after:bg-accent3-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring motion-safe:transition-colors"
      />
    </label>
  );
}
