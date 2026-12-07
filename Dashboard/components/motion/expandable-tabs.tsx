"use client";

/**
 * @file components/motion/expandable-tabs.tsx
 * @description Icon dock/tab bar where the active tab expands into a labelled pill and an upward
 * spring-morphing panel reveals contextual actions. Adapted from beui.dev Expandable Tabs + Dock
 * for RTL, LazyMotion (`m.*`), lite-tier performance stepping, and viewport clamping.
 */

import { AnimatePresence, m, type PanInfo, type Variants } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { EASE_OUT, EXIT_DURATION, SPRING_LAYOUT } from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import {
  type BoxSize,
  computeActiveTabWidth,
  computeClosedShellSize,
  computeMaxActiveTabWidth,
  computeTargetShellSize,
  EXPANDABLE_TABS_METRICS,
} from "./expandable-tabs-layout";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

export type ExpandableTabsItem = {
  id: string;
  /** String label — shown inside the active tab pill and used as the accessible name. */
  label: string;
  icon: ReactNode;
  /** Panel shown above the dock bar when this tab is open. */
  content: ReactNode;
  /** Disables interaction and dims the tab button (e.g., locked Lighting tab with zero lighting devices). */
  disabled?: boolean;
  /** Accessible description override (e.g. explaining why a disabled tab is locked). */
  ariaLabel?: string;
};

export type ExpandableTabsClassNames = {
  root?: string;
  panel?: string;
  bar?: string;
  tab?: string;
  activeTab?: string;
  icon?: string;
  label?: string;
  pill?: string;
};

export interface ExpandableTabsProps {
  items: ExpandableTabsItem[];
  /** Currently open panel tab id, or null for the closed (bar-only) Dock state. */
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (id: string | null) => void;
  /**
   * Optional custom click interceptor for tabs (e.g., direct navigation when tapping Home
   * from another section before opening its quick panel).
   */
  onTabClick?: (id: string) => void;
  /** Optional intent hooks for warming a tab's deferred content before it opens. */
  onTabPointerDown?: (id: string) => void;
  onTabFocus?: (id: string) => void;
  /**
   * Currently active route/section id highlighted with a gliding Dock pill when all panels are closed.
   */
  activeNavId?: string | null;
  /** Optional trailing Dock controls (e.g. DockSeparator + Voice Command button) inside the bar. */
  trailing?: ReactNode;
  dir?: "rtl" | "ltr";
  className?: string;
  classNames?: ExpandableTabsClassNames;
}

const SHELL_SPRING = { type: "spring", duration: 0.45, bounce: 0 } as const;
const TAB_CHANGE_SPRING = { type: "spring", duration: 0.38, bounce: 0 } as const;
const LABEL_OPEN = { type: "spring", duration: 0.32, bounce: 0 } as const;
const LABEL_CLOSE = { duration: EXIT_DURATION.quick, ease: EASE_OUT } as const;
const CONTENT_SPRING = { type: "spring", duration: 0.38, bounce: 0 } as const;

const CONTENT_VARIANTS: Variants = {
  enter: { y: -8, scale: 0.98, opacity: 0 },
  center: { y: 0, scale: 1, opacity: 1 },
  exit: {
    y: -6,
    scale: 0.98,
    opacity: 0,
    transition: { duration: EXIT_DURATION.standard, ease: EASE_OUT },
  },
};

const REDUCED_CONTENT_VARIANTS: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  exit: {
    opacity: 0,
    transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
  },
};

function sameSize(a: BoxSize | null | undefined, b: BoxSize | null | undefined): boolean {
  return a?.width === b?.width && a?.height === b?.height;
}

function sameWidths(a: Record<string, number>, b: Record<string, number>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);

  if (aKeys.length !== bKeys.length) return false;

  return aKeys.every((key) => a[key] === b[key]);
}

function useElementSize(activeKey: string | null) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<BoxSize | null>(null);

  const measure = useCallback((entries?: ResizeObserverEntry[]) => {
    const el = ref.current;

    if (!el) return;

    const entry = entries?.[0];
    const borderBox = entry?.target === el ? entry.borderBoxSize?.[0] : undefined;

    const next = borderBox
      ? { width: Math.ceil(borderBox.inlineSize), height: Math.ceil(borderBox.blockSize) }
      : { width: Math.ceil(el.offsetWidth), height: Math.ceil(el.offsetHeight) };

    setSize((current) => (sameSize(current, next) ? current : next));
  }, []);

  useLayoutEffect(() => {
    if (!activeKey) {
      setSize(null);

      return;
    }

    const el = ref.current;

    if (!el) return;

    if (typeof ResizeObserver === "undefined") {
      measure();

      return;
    }

    const observer = new ResizeObserver(measure);
    observer.observe(el);

    return () => observer.disconnect();
  }, [activeKey, measure]);

  return [ref, size] as const;
}

function useElementWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  const measure = useCallback(() => {
    const el = ref.current;
    const next = el ? Math.ceil(el.offsetWidth) : 0;
    setWidth((current) => (current === next ? current : next));
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const el = ref.current;

    if (!el || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);
    observer.observe(el);

    return () => observer.disconnect();
  }, [measure]);

  return [ref, width] as const;
}

function useLabelWidths(items: ExpandableTabsItem[]) {
  const refs = useRef<Record<string, HTMLSpanElement | null>>({});
  const refCallbacks = useRef(new Map<string, (node: HTMLSpanElement | null) => void>());
  const itemsRef = useRef(items);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const labelsKey = items.map((item) => `${item.id}\u0000${item.label}`).join("\u0001");

  itemsRef.current = items;

  const setLabelMeasureRef = useCallback((id: string) => {
    const existing = refCallbacks.current.get(id);

    if (existing) return existing;

    const callback = (node: HTMLSpanElement | null) => {
      refs.current[id] = node;
    };

    refCallbacks.current.set(id, callback);

    return callback;
  }, []);

  const measure = useCallback(() => {
    const next: Record<string, number> = {};

    for (const item of itemsRef.current) {
      const node = refs.current[item.id];

      if (node) {
        next[item.id] = Math.ceil(node.offsetWidth);
      }
    }

    setWidths((current) => (sameWidths(current, next) ? current : next));
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [labelsKey, measure]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(measure);

    for (const item of itemsRef.current) {
      const node = refs.current[item.id];

      if (node) {
        observer.observe(node);
      }
    }

    return () => observer.disconnect();
  }, [labelsKey, measure]);

  return { setLabelMeasureRef, widths };
}

function useViewportWidth(): number | null {
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId: number | null = null;

    const commitWidth = () => {
      const next = window.innerWidth;
      setWidth((prev) => (prev === next ? prev : next));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;

      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        commitWidth();
      });
    };

    commitWidth();
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      window.removeEventListener("resize", scheduleUpdate);

      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return width;
}

/**
 * Floating Dock + Expandable Tabs navigation surface.
 */
export function ExpandableTabs({
  items,
  value,
  defaultValue = null,
  onValueChange,
  onTabClick,
  onTabPointerDown,
  onTabFocus,
  activeNavId = null,
  trailing,
  dir = "rtl",
  className,
  classNames,
}: ExpandableTabsProps) {
  const reduce = useDashboardReducedMotion();
  const pillLayoutId = useId();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportWidth = useViewportWidth();
  const [trailingRef, trailingWidth] = useElementWidth();
  const { setLabelMeasureRef, widths: labelWidths } = useLabelWidths(items);

  const controlled = value !== undefined;
  const [internal, setInternal] = useState<string | null>(defaultValue);
  const activeId = controlled ? value : internal;
  const active = items.find((item) => item.id === activeId) ?? null;
  const visualOpenId = active?.id ?? null;

  const [sizerRef, openContentSize] = useElementSize(visualOpenId);

  const setActive = useCallback(
    (next: string | null) => {
      if (!controlled) setInternal(next);
      onValueChange?.(next);
    },
    [controlled, onValueChange],
  );

  const onDismissPanel = useEffectEvent(() => {
    setActive(null);
  });

  // Outside pointer tap or Escape closes the open panel back down to the Dock bar.
  useEffect(() => {
    if (!visualOpenId) return;

    const onPointer = (event: PointerEvent) => {
      const target = event.target;

      if (!rootRef.current || !(target instanceof Node) || !rootRef.current.contains(target)) {
        onDismissPanel();
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onDismissPanel();
      }
    };

    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [visualOpenId]);

  const handlePanelDragEnd = useCallback(
    (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.y > 40 || info.velocity.y > 260) {
        triggerHaptic("tap");
        setActive(null);
      }
    },
    [setActive],
  );

  const { barHeight, tabWidth, panelDockGap, activePaddingStart, iconWidth, activePaddingEnd } =
    EXPANDABLE_TABS_METRICS;

  const effectiveTrailingWidth = trailing ? trailingWidth : 0;
  const closedSize = computeClosedShellSize(items.length, effectiveTrailingWidth);
  const openLabelWidth = visualOpenId ? (labelWidths[visualOpenId] ?? 0) : 0;
  const openDesiredTabWidth = visualOpenId ? computeActiveTabWidth(openLabelWidth) : tabWidth;

  const targetSize = computeTargetShellSize({
    isOpen: Boolean(active),
    contentSize: openContentSize,
    closedSize,
    activeTabWidth: openDesiredTabWidth,
    maxViewportWidth: viewportWidth,
  });

  const maxActiveTabWidth = computeMaxActiveTabWidth({
    shellWidth: targetSize.width,
    itemCount: items.length,
    trailingWidth: effectiveTrailingWidth,
  });

  const shellLayoutDependency = `${targetSize.width}:${targetSize.height}`;
  const tabLayoutDependency = `${visualOpenId ?? ""}:${maxActiveTabWidth}:${openDesiredTabWidth}`;

  const contentVariants = reduce ? REDUCED_CONTENT_VARIANTS : CONTENT_VARIANTS;

  return (
    <>
      <m.div
        ref={rootRef}
        dir={dir}
        layout={!reduce}
        layoutDependency={shellLayoutDependency}
        initial={false}
        transition={reduce ? { duration: 0 } : SHELL_SPRING}
        style={{
          width: targetSize.width,
          height: targetSize.height,
          contain: "layout style",
          borderRadius: 26,
        }}
        className={cn(
          "relative isolate max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-[26px] border border-border-color bg-card-bg-solid/95 px-1.5 shadow-2xl backdrop-blur-xl",
          className,
          classNames?.root,
        )}
      >
        {/* Animated content viewport clipped cleanly above the bottom dock bar */}
        <m.section
          id={`${panelId}-panel`}
          aria-labelledby={active ? `${panelId}-${active.id}-trigger` : undefined}
          inert={!active}
          layout={!reduce}
          layoutDependency={shellLayoutDependency}
          transition={reduce ? { duration: 0 } : SHELL_SPRING}
          className={cn("absolute inset-x-0 top-0 z-10 overflow-hidden", classNames?.panel)}
          style={{ bottom: barHeight + panelDockGap }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {active ? (
              <m.div
                key={active.id}
                layout={!reduce}
                layoutDependency={shellLayoutDependency}
                drag={reduce ? false : "y"}
                dragDirectionLock
                dragConstraints={{ top: 0, bottom: 110 }}
                dragElastic={{ top: 0.05, bottom: 0.25 }}
                dragSnapToOrigin
                onDragEnd={handlePanelDragEnd}
                variants={contentVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={reduce ? { duration: 0.14, ease: EASE_OUT } : CONTENT_SPRING}
                ref={sizerRef}
                className="w-max max-w-[calc(100vw-1.5rem-2px)] px-2.5 pt-2 touch-pan-x"
                style={{
                  transformOrigin: "top center",
                  backfaceVisibility: "hidden",
                  paddingBottom: barHeight + panelDockGap,
                }}
              >
                <div
                  aria-hidden="true"
                  className="mx-auto mb-2 h-1 w-9 cursor-grab rounded-full bg-border-color/80 active:cursor-grabbing"
                />
                {active.content}
              </m.div>
            ) : null}
          </AnimatePresence>
        </m.section>

        {/* Bottom Dock Tab Bar */}
        <m.div
          layout={!reduce}
          layoutDependency={shellLayoutDependency}
          transition={reduce ? { duration: 0 } : SHELL_SPRING}
          className={cn(
            "absolute inset-x-0 bottom-0 z-20 flex w-full items-center justify-between gap-0.5 px-1.5 py-1.5 transition-colors duration-150",
            active && "border-t border-border-color/60",
            classNames?.bar,
          )}
          style={{ height: barHeight }}
        >
          <div className="flex min-w-0 flex-1 items-center justify-between gap-0.5">
            {items.map((item) => {
              const isOpenTab = item.id === visualOpenId;
              const isCurrentRoute = !visualOpenId && item.id === activeNavId;
              const showPill = isOpenTab || isCurrentRoute;
              const labelWidth = labelWidths[item.id] ?? 0;
              const activeTabWidth = Math.min(computeActiveTabWidth(labelWidth), maxActiveTabWidth);

              const fittedLabelWidth = Math.max(
                0,
                Math.min(
                  labelWidth,
                  activeTabWidth - activePaddingStart - iconWidth - activePaddingEnd,
                ),
              );

              return (
                <m.button
                  key={item.id}
                  type="button"
                  id={`${panelId}-${item.id}-trigger`}
                  disabled={item.disabled}
                  aria-disabled={item.disabled || undefined}
                  aria-expanded={item.disabled || !item.content ? undefined : isOpenTab}
                  aria-controls={item.disabled || !item.content ? undefined : `${panelId}-panel`}
                  aria-current={item.id === activeNavId ? "page" : undefined}
                  aria-label={item.ariaLabel ?? item.label}
                  onClick={() => {
                    if (item.disabled) return;

                    if (onTabClick) {
                      onTabClick(item.id);

                      return;
                    }

                    setActive(isOpenTab ? null : item.id);
                  }}
                  onPointerDown={() => onTabPointerDown?.(item.id)}
                  onFocus={() => onTabFocus?.(item.id)}
                  layout={!reduce}
                  layoutDependency={tabLayoutDependency}
                  style={{ width: isOpenTab ? activeTabWidth : tabWidth }}
                  transition={reduce ? { duration: 0 } : TAB_CHANGE_SPRING}
                  className={cn(
                    "relative isolate flex h-11 min-w-11 shrink-0 items-center justify-center overflow-hidden rounded-[18px] px-2 text-xs font-medium outline-none select-none",
                    "focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-1 focus-visible:ring-offset-card-bg-solid",
                    item.disabled
                      ? "cursor-not-allowed opacity-35 text-text-muted"
                      : "cursor-pointer",
                    isOpenTab && "min-w-0 justify-start ps-3 pe-3.5",
                    !item.disabled &&
                      (showPill ? "text-text-primary" : "text-text-muted hover:text-text-primary"),
                    classNames?.tab,
                    showPill && classNames?.activeTab,
                  )}
                >
                  {showPill ? (
                    <m.span
                      layout={!reduce}
                      layoutId={pillLayoutId}
                      transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                      style={{ backfaceVisibility: "hidden" }}
                      className={cn(
                        "absolute inset-0 -z-10 rounded-[18px] border border-sidebar-border/80 bg-sidebar-hover dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
                        classNames?.pill,
                      )}
                    />
                  ) : null}

                  <m.span
                    layout={!reduce}
                    layoutDependency={tabLayoutDependency}
                    transition={reduce ? { duration: 0 } : TAB_CHANGE_SPRING}
                    className={cn(
                      "grid shrink-0 place-items-center transition-colors duration-150",
                      item.id === activeNavId ? "text-accent3" : "text-current",
                      classNames?.icon,
                    )}
                  >
                    {item.icon}
                  </m.span>

                  <m.span
                    layout={!reduce}
                    layoutDependency={isOpenTab ? fittedLabelWidth : 0}
                    aria-hidden="true"
                    initial={false}
                    animate={{ opacity: isOpenTab ? 1 : 0 }}
                    transition={reduce ? { duration: 0 } : isOpenTab ? LABEL_OPEN : LABEL_CLOSE}
                    style={{ width: isOpenTab ? fittedLabelWidth : 0 }}
                    className={cn(
                      "inline-block overflow-hidden whitespace-nowrap text-start",
                      classNames?.label,
                    )}
                  >
                    <m.span
                      layout={!reduce}
                      layoutDependency={isOpenTab ? fittedLabelWidth : 0}
                      transition={reduce ? { duration: 0 } : isOpenTab ? LABEL_OPEN : LABEL_CLOSE}
                      className="inline-block max-w-full truncate ps-1.5"
                    >
                      {item.label}
                    </m.span>
                  </m.span>
                </m.button>
              );
            })}
          </div>

          {trailing ? (
            <div ref={trailingRef} className="flex shrink-0 items-center gap-0.5">
              {trailing}
            </div>
          ) : null}
        </m.div>
      </m.div>

      {/* Off-screen measurement spans for exact Persian label pixel widths */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed start-0 top-0 -z-10 flex opacity-0"
      >
        {items.map((item) => (
          <span
            key={item.id}
            ref={setLabelMeasureRef(item.id)}
            className={cn(
              "inline-block whitespace-nowrap ps-1.5 text-xs font-medium leading-none",
              classNames?.label,
            )}
          >
            {item.label}
          </span>
        ))}
      </div>
    </>
  );
}
