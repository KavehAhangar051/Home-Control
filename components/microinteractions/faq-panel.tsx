"use client";
// Source: https://microinteractions.dev/faq-panel/

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "faq-panel": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type FaqItem = {
  value: string;
  question: React.ReactNode;
  answer: React.ReactNode;
};

export type FaqPanelProps = {
  items: readonly FaqItem[];
  /** Pass `null` to start with every question closed. */
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  className?: string;
};

/**
 * Sliding single-panel FAQ disclosure implementing https://microinteractions.dev/faq-panel/
 * (140–250ms dashboard ease-in-out panel glide, directional text travel, hidden="until-found" find-in-page support).
 */
export function FaqPanel({ items, defaultValue, onValueChange, className }: FaqPanelProps) {
  const root = React.useRef<HTMLElement>(null);
  const change = React.useRef(onValueChange);
  change.current = onValueChange;

  const initial = React.useRef(
    defaultValue === undefined ? (items[0]?.value ?? null) : defaultValue,
  ).current;

  const opened = React.useRef<string | null | undefined>(undefined);
  const key = JSON.stringify(items.map((item) => item.value));

  const open = React.useMemo(() => {
    const values: string[] = JSON.parse(key);

    if (
      opened.current !== undefined &&
      (opened.current === null || values.includes(opened.current))
    ) {
      return opened.current;
    }

    return initial !== null && values.includes(initial) ? initial : null;
  }, [key, initial]);

  React.useEffect(() => {
    void import("./faq-panel-element");
    const element = root.current;

    if (!element) return;
    const values: string[] = JSON.parse(key);

    const report = () => {
      const index = [...element.querySelectorAll("[data-trigger]")].findIndex(
        (trigger) => trigger.getAttribute("aria-expanded") === "true",
      );

      const nextVal = values[index] ?? null;

      if (nextVal === opened.current) return;
      const changed = opened.current !== undefined;
      opened.current = nextVal;

      if (changed) change.current?.(nextVal);
    };

    report();
    element.addEventListener("click", report);
    element.addEventListener("beforematch", report);

    return () => {
      element.removeEventListener("click", report);
      element.removeEventListener("beforematch", report);
    };
  }, [key]);

  if (items.length === 0) return null;

  return (
    <faq-panel
      key={key}
      ref={root}
      dir="rtl"
      className={cn(
        "group/fqp relative block w-full rounded-2xl border border-border-color bg-card-bg p-1.5 text-start",
        className,
      )}
    >
      <span
        className="pointer-events-none absolute inset-x-1.5 top-0 h-0 rounded-xl bg-card-hover-bg/90 group-not-data-ready/fqp:invisible"
        aria-hidden="true"
        data-panel
      />
      {items.map((item) => (
        <div
          key={item.value}
          className="relative rounded-xl group-not-data-ready/fqp:has-aria-expanded:bg-card-hover-bg/90"
          data-item
        >
          <h3 className="heading-item">
            <button
              className="group/q flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] p-3 text-start leading-[1.5] font-semibold text-text-primary [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent3 aria-[expanded=false]:pointer-fine:hover:bg-card-hover-bg/50"
              type="button"
              aria-expanded={item.value === open}
              data-trigger
            >
              <span className="min-w-0 wrap-anywhere">{item.question}</span>
              <svg
                className="size-4 flex-none fill-none stroke-text-secondary stroke-[1.75] [stroke-linecap:round] [stroke-linejoin:round] group-aria-expanded/q:rotate-180 motion-safe:group-data-ready/fqp:transition-[rotate] motion-safe:group-data-ready/fqp:duration-(--fqp-move) motion-safe:group-data-ready/fqp:ease-(--fqp-ease)"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path d="M4 6l4 4 4-4" />
              </svg>
            </button>
          </h3>
          <section className="overflow-hidden" hidden={item.value !== open} data-answer>
            <div className="px-3 pb-3 text-[13px] leading-6 text-pretty text-text-primary/85">
              {item.answer}
            </div>
          </section>
        </div>
      ))}
    </faq-panel>
  );
}
