import { cn, isFullWidthClassName } from "@/lib/utils";

export type ToggleVariant = "default" | "outline";

export type ToggleSize = "default" | "sm" | "lg";

const toggleVariantMap: Record<ToggleVariant, string> = {
  default: "bg-transparent",
  outline: "border border-input bg-transparent hover:bg-muted",
};

const toggleSizeMap: Record<ToggleSize, string> = {
  default:
    "min-h-8 min-w-8 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
  sm: "min-h-7 min-w-7 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
  lg: "min-h-9 min-w-9 px-2.5 has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
};

export interface ToggleVariantsProps {
  variant?: ToggleVariant;
  size?: ToggleSize;
  className?: string;
}

export function toggleVariants({
  variant = "default",
  size = "default",
  className,
}: ToggleVariantsProps = {}) {
  const isFullWidth = isFullWidthClassName(className);

  return cn(
    "group/toggle inline-flex max-w-full touch-manipulation items-center justify-center gap-1 rounded-lg text-sm font-medium whitespace-nowrap max-[374px]:min-w-0 max-[374px]:whitespace-normal [-webkit-tap-highlight-color:transparent] transition-[color,background-color,border-color,scale,opacity] duration-120 active:duration-0 ease-[var(--ease-out)] motion-safe:active:not-disabled:scale-[0.96] motion-reduce:transition-opacity outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted data-[state=on]:bg-muted dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    toggleVariantMap[variant],
    toggleSizeMap[size],
    isFullWidth && "h-auto min-w-0 whitespace-normal",
    className,
  );
}
