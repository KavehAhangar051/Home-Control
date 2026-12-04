"use client";
// Source: https://microinteractions.dev/tab-indicator/

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "tab-indicator": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type TabIndicatorItem = {
  value: string;
  label: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  content?: React.ReactNode;
};

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

export type TabIndicatorProps = {
  tabs: readonly TabIndicatorItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  "aria-label": string;
  /** When true, renders only the sliding tablist bar so external view/Activity panels remain controlled by the caller. */
  tabsOnly?: boolean;
  /** Stretch tabs evenly across available width when there are few tabs. */
  stretch?: boolean;
  className?: string;
  listClassName?: string;
  tabClassName?: string;
  panelClassName?: string;
};

/**
 * Sliding tab underline indicator implementing https://microinteractions.dev/tab-indicator/
 * (250ms ease-out-quint, zero label layout shift via hidden bold reservation, RTL-aware).
 */
export function TabIndicator({
  tabs,
  value,
  defaultValue,
  onValueChange,
  "aria-label": ariaLabel,
  tabsOnly = false,
  stretch = false,
  className,
  listClassName,
  tabClassName,
  panelClassName,
}: TabIndicatorProps) {
  const root = React.useRef<HTMLElement & { selectedIndex: number }>(null);
  const change = React.useRef(onValueChange);
  change.current = onValueChange;
  const controlled = React.useRef(false);
  const [, rerender] = React.useReducer((count: number) => count + 1, 0);
  const initial = React.useRef(defaultValue).current;
  const selection = React.useRef<string | undefined>(undefined);
  const key = JSON.stringify(tabs.map((tab) => tab.value));

  const selected = React.useMemo(() => {
    const values: string[] = JSON.parse(key);

    if (selection.current !== undefined && values.includes(selection.current)) {
      return selection.current;
    }

    return initial !== undefined && values.includes(initial) ? initial : values[0];
  }, [key, initial]);

  React.useEffect(() => {
    void import("./tab-indicator-element");
    const element = root.current;

    if (!element) return;
    const values: string[] = JSON.parse(key);

    const report = () => {
      const index = [...element.querySelectorAll("[data-tab]")].findIndex(
        (tab) => tab.getAttribute("aria-selected") === "true",
      );

      const nextValue = values[index];

      if (nextValue === undefined || nextValue === selection.current) return;
      const changed = selection.current !== undefined;
      selection.current = nextValue;

      if (!changed) return;

      if (controlled.current) rerender();
      change.current?.(nextValue);
    };

    report();
    element.addEventListener("click", report);
    element.addEventListener("keydown", report);

    return () => {
      element.removeEventListener("click", report);
      element.removeEventListener("keydown", report);
    };
  }, [key]);

  const values: string[] = JSON.parse(key);
  const shown = value === undefined ? selected : values.includes(value) ? value : values[0];

  useIsomorphicLayoutEffect(() => {
    controlled.current = value !== undefined;

    if (value === undefined || shown === undefined) return;
    selection.current = shown;
    const element = root.current;

    if (element && customElements.get("tab-indicator")) {
      element.selectedIndex = values.indexOf(shown);
    }
  });

  if (tabs.length === 0) return null;

  return (
    <tab-indicator
      key={key}
      ref={root}
      dir="rtl"
      className={cn(
        "group/tbi block w-full overflow-hidden rounded-xl border border-border-color bg-card-bg-solid [--tbi-ease:cubic-bezier(0.23,1,0.32,1)] [--tbi-fade-end:0px] [--tbi-fade-start:0px] [--tbi-pad:6px] data-more-end:[--tbi-fade-end:28px] data-more-start:[--tbi-fade-start:28px]",
        className,
      )}
    >
      <div
        className={cn(
          "relative flex gap-0.5 overflow-x-auto p-(--tbi-pad) mask-[linear-gradient(to_right,transparent,#000_var(--tbi-fade-start),#000_calc(100%-var(--tbi-fade-end)),transparent)] [&::-webkit-scrollbar]:hidden [scrollbar-width:none]",
          listClassName,
        )}
        role="tablist"
        aria-label={ariaLabel}
        data-list
      >
        {tabs.map((tab) => (
          <button
            key={tab.value}
            className={cn(
              "group/tab relative inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap text-text-secondary [-webkit-tap-highlight-color:transparent] before:absolute before:-inset-x-px before:-inset-y-1 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 aria-selected:text-text-primary group-not-data-ready/tbi:aria-selected:after:absolute group-not-data-ready/tbi:aria-selected:after:inset-x-0 group-not-data-ready/tbi:aria-selected:after:-bottom-(--tbi-pad) group-not-data-ready/tbi:aria-selected:after:h-0.5 group-not-data-ready/tbi:aria-selected:after:bg-accent3 group-not-data-ready/tbi:aria-selected:after:content-[''] pointer-coarse:before:-inset-y-1.5 group-not-data-scrolling/tbi:pointer-fine:hover:bg-card-hover-bg group-not-data-scrolling/tbi:pointer-fine:hover:text-text-primary",
              stretch ? "flex-1" : "flex-none",
              tabClassName,
            )}
            type="button"
            role="tab"
            aria-selected={tab.value === shown}
            tabIndex={tab.value === shown ? undefined : -1}
            data-tab
          >
            {tab.icon}
            <span
              className="inline-grid after:invisible after:col-start-1 after:row-start-1 after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-text)] after:select-none"
              data-text={tab.label}
            >
              <span className="col-start-1 row-start-1 group-aria-selected/tab:font-semibold">
                {tab.label}
              </span>
            </span>
            {tab.badge !== undefined && (
              <span className="rounded-full bg-secondary px-1.5 py-px font-mono text-[11px] text-text-muted">
                {tab.badge}
              </span>
            )}
          </button>
        ))}
        <span
          className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-px origin-top-left bg-accent3 group-not-data-ready/tbi:invisible motion-safe:group-data-ready/tbi:transition-transform motion-safe:group-data-ready/tbi:duration-250 motion-safe:group-data-ready/tbi:ease-(--tbi-ease)"
          aria-hidden="true"
          data-line
        />
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.value}
          className={cn(
            tabsOnly
              ? "sr-only"
              : "border-t border-border-color bg-bg-main/50 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent3",
            panelClassName,
          )}
          role="tabpanel"
          tabIndex={tabsOnly ? -1 : 0}
          hidden={tabsOnly || tab.value !== shown}
          data-panel
        >
          {tabsOnly ? null : tab.content}
        </div>
      ))}
    </tab-indicator>
  );
}
