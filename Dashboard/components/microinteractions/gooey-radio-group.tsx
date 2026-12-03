"use client";
// Source: https://microinteractions.dev/gooey-radio-group/

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "gooey-radio-group": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type GooeyRadioOption = {
  value: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
};

export type GooeyRadioGroupProps = {
  legend: string;
  headerRight?: React.ReactNode;
  options: readonly GooeyRadioOption[];
  name?: string;
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  onValueChange?: (value: string) => void;
  className?: string;
  legendClassName?: string;
};

/**
 * Gooey pouring radio group implementing https://microinteractions.dev/gooey-radio-group/
 * (340ms ease-in-out-cubic 8-blob SVG metaball transfer, instant keyboard focus/selection, RTL-ready).
 */
export function GooeyRadioGroup({
  legend,
  headerRight,
  options,
  name,
  value,
  defaultValue,
  disabled = false,
  onValueChange,
  className,
  legendClassName,
}: GooeyRadioGroupProps) {
  const id = React.useId();
  const filterId = `goo-${id.replace(/:/g, "")}`;
  const isControlled = value !== undefined;
  const initial = React.useRef(defaultValue).current;
  const selection = React.useRef<string | undefined>(undefined);
  const key = JSON.stringify(options.map((option) => option.value));

  const checked = React.useMemo(() => {
    if (isControlled) return value;
    const values: string[] = JSON.parse(key);
    if (selection.current !== undefined && values.includes(selection.current)) {
      return selection.current;
    }
    return initial !== undefined && values.includes(initial) ? initial : values[0];
  }, [isControlled, value, key, initial]);

  const checkedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === checked),
  );
  const [index, setIndex] = React.useState(checkedIndex);

  React.useEffect(() => {
    if (checkedIndex !== index) setIndex(checkedIndex);
  }, [checkedIndex, index]);

  React.useEffect(() => {
    void import("./gooey-radio-group-element");
  }, []);

  if (options.length === 0) return null;

  return (
    <fieldset
      dir="rtl"
      disabled={disabled}
      className={cn("m-0 flex w-full min-w-0 flex-col gap-2 border-0 p-0 text-right", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <legend className={cn("text-sm font-bold text-text-primary", legendClassName)}>
          {legend}
        </legend>
        {headerRight}
      </div>

      <gooey-radio-group
        key={key}
        className="group/goo relative flex w-full flex-col rounded-xl border border-border-color bg-bg-main p-1.5"
        style={{ "--goo-index": index } as React.CSSProperties}
      >
        <svg className="sr-only" aria-hidden="true">
          <filter id={filterId} colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -7"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </svg>

        <span
          className="pointer-events-none absolute top-1.5 inset-s-1.5 z-1 h-[calc(100%-12px)] w-11 not-group-has-checked/goo:opacity-0 group-has-[:checked:disabled]/goo:opacity-50 *:absolute *:top-4.25 *:inset-s-4.25 *:size-2.5 *:transform-[translateY(calc(var(--goo-index)*44px))] *:rounded-full *:bg-accent3"
          style={{ filter: `url(#${filterId})` }}
          aria-hidden="true"
        >
          {Array.from({ length: 8 }, (_, blob) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed 8-blob gooey metaball array
            <span key={blob} data-goo-blob />
          ))}
        </span>

        {options.map((option, optionIndex) => {
          const isSelected = option.value === checked;

          return (
            <label
              key={option.value}
              className={cn(
                "group/option relative flex h-11 cursor-pointer items-center justify-between gap-3 rounded-[10px] ps-11 pe-3.5 text-sm text-text-secondary transition-[color,background-color] delay-100 duration-140 ease-[ease] [-webkit-tap-highlight-color:transparent] has-checked:bg-accent3/10 has-checked:text-text-primary has-checked:delay-(--goo-arrive,225ms) in-data-keyboard:transition-none has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent3 in-data-keyboard:has-focus:outline-2 in-data-keyboard:has-focus:outline-offset-2 in-data-keyboard:has-focus:outline-accent3 has-disabled:cursor-not-allowed has-disabled:opacity-50 motion-reduce:delay-0 motion-reduce:has-checked:delay-0",
              )}
            >
              <input
                className="absolute inset-0 m-0 cursor-[inherit] appearance-none rounded-[inherit] opacity-0"
                type="radio"
                name={name ?? id}
                value={option.value}
                checked={isControlled ? isSelected : undefined}
                defaultChecked={isControlled ? undefined : isSelected}
                onChange={() => {
                  selection.current = option.value;
                  setIndex(optionIndex);
                  onValueChange?.(option.value);
                }}
              />
              <span
                className="absolute top-3 inset-s-3 size-5 rounded-full border-2 border-text-muted/70 transition-[border-color] delay-100 duration-140 ease-[ease] group-has-checked/option:border-accent3 group-has-checked/option:delay-(--goo-arrive,225ms) in-data-keyboard:transition-none motion-reduce:delay-0 motion-reduce:group-has-checked/option:delay-0 after:absolute after:-inset-0.5 after:rounded-[inherit] after:border-2 after:border-text-muted after:opacity-0 after:transition-opacity after:duration-150 after:ease-out pointer-fine:group-hover/option:not-group-has-checked/option:not-group-has-disabled/option:after:opacity-100 group-has-checked/option:after:delay-(--goo-arrive,225ms) in-data-keyboard:after:transition-none motion-reduce:group-has-checked/option:after:delay-0"
                aria-hidden="true"
              />
              <span className="flex min-w-0 items-center gap-2 truncate font-medium">
                <span className="truncate">{option.label}</span>
                {option.description && (
                  <span className="hidden truncate text-xs font-normal text-text-muted sm:inline">
                    — {option.description}
                  </span>
                )}
              </span>
              {option.badge && <span className="shrink-0">{option.badge}</span>}
            </label>
          );
        })}
      </gooey-radio-group>
    </fieldset>
  );
}
