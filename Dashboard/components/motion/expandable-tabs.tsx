"use client";

/**
 * @file components/motion/expandable-tabs.tsx
 * @description Compositor-driven floating Dock bar with a gliding active pill and a
 * spring-animated contextual panel anchored above the bar. Avoids multi-node FLIP layout
 * recalculation and per-frame backdrop-blur stalls on mobile WebViews.
 */

import { AnimatePresence, m, type PanInfo, type Variants } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import { SPRING_LAYOUT } from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

export type ExpandableTabsItem = {
  id: string;
  /** String label — shown inside the active panel header and used as the accessible name. */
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
const DOCK_SHUTTER_CLOSED = "inset(100% 0% 0% 0% round 26px 26px 0px 0px)";
const DOCK_SHUTTER_OPEN = "inset(0% 0% 0% 0% round 26px 26px 0px 0px)";
const PANEL_ENTER_TRANSITION = { duration: 0.42, ease: [0.2, 0, 0.2, 1] } as const;
const PANEL_EXIT_TRANSITION = { duration: 0.32, ease: [0.4, 0, 1, 1] } as const;

const PANEL_VARIANTS: Variants = {
  enter: { opacity: 1, clipPath: DOCK_SHUTTER_CLOSED },
  center: {
    opacity: 1,
    clipPath: DOCK_SHUTTER_OPEN,
    transition: PANEL_ENTER_TRANSITION,
  },
  exit: {
    opacity: 1,
    clipPath: DOCK_SHUTTER_CLOSED,
    transition: PANEL_EXIT_TRANSITION,
  },
};

const REDUCED_PANEL_VARIANTS: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: 0 } },
  exit: { opacity: 0, transition: { duration: 0 } },
};

/**
 * Floating Dock + Expandable Tabs navigation surface.
 * Keeps the bottom bar geometry stable while the floating panel rises from the dock
 * as one surface, animating only compositor-friendly transform and opacity properties.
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
  const barRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState<number | null>(null);

  useEffect(() => {
    const bar = barRef.current;

    if (!bar) return;

    const updateBarWidth = () => {
      const nextWidth = bar.getBoundingClientRect().width;
      setBarWidth((currentWidth) => (currentWidth === nextWidth ? currentWidth : nextWidth));
    };

    updateBarWidth();
    const observer = new ResizeObserver(updateBarWidth);
    observer.observe(bar);

    return () => observer.disconnect();
  }, []);

  const controlled = value !== undefined;
  const [internal, setInternal] = useState<string | null>(defaultValue);
  const activeId = controlled ? value : internal;
  const active = items.find((item) => item.id === activeId && item.content !== null) ?? null;
  const visualOpenId = active?.id ?? null;
  const [panelJoined, setPanelJoined] = useState(Boolean(visualOpenId));

  useEffect(() => {
    if (visualOpenId) setPanelJoined(true);
  }, [visualOpenId]);

  const handlePanelExitComplete = useCallback(() => {
    if (!visualOpenId) setPanelJoined(false);
  }, [visualOpenId]);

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

    document.addEventListener("pointerdown", onPointer, { passive: true });
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [visualOpenId]);

  const panelRef = useRef<HTMLElement>(null);

  const setPanelWillChange = useCallback((activeHint: boolean) => {
    const el = panelRef.current;

    if (el) {
      el.style.willChange = activeHint ? "transform, opacity" : "auto";
    }
  }, []);

  const setPanelRef = useCallback(
    (element: HTMLElement | null) => {
      panelRef.current = element;
      if (element && !reduce) setPanelWillChange(true);
    },
    [reduce, setPanelWillChange],
  );

  const handlePanelDragStart = useCallback(() => {
    setPanelWillChange(true);
  }, [setPanelWillChange]);

  const handlePanelDragEnd = useCallback(
    (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.y > 40 || info.velocity.y > 260) {
        triggerHaptic("tap");
        setActive(null);
      }
    },
    [setActive],
  );

  const panelVariants = reduce ? REDUCED_PANEL_VARIANTS : PANEL_VARIANTS;

  return (
    <m.div
      ref={rootRef}
      dir={dir}
      layout={!reduce}
      layoutDependency={visualOpenId}
      transition={reduce ? { duration: 0 } : { layout: SHELL_SPRING }}
      style={{
        transformOrigin: "bottom center",
        backfaceVisibility: "hidden",
        contain: "layout style",
      }}
      className={cn(
        "relative flex flex-col items-center overflow-hidden rounded-[26px] border border-border-color bg-card-bg-solid shadow-lg",
        panelJoined ? "gap-0" : "gap-3",
        className,
        classNames?.root,
      )}
    >
      {/* Context panel and bar share one spring-morphing shell, as in the original dock motion. */}
      <AnimatePresence mode="popLayout" initial={false} onExitComplete={handlePanelExitComplete}>
        {active ? (
          <m.section
            ref={setPanelRef}
            key={active.id}
            id={`${panelId}-panel`}
            aria-labelledby={`${panelId}-panel-heading`}
            drag={reduce ? false : "y"}
            dragDirectionLock
            dragConstraints={{ top: 0, bottom: 110 }}
            dragElastic={{ top: 0.05, bottom: 0.25 }}
            dragSnapToOrigin
            onDragStart={handlePanelDragStart}
            onDragEnd={handlePanelDragEnd}
            onAnimationStart={() => setPanelWillChange(true)}
            onAnimationComplete={() => setPanelWillChange(false)}
            variants={panelVariants}
            initial="enter"
            animate="center"
            exit="exit"
            style={{
              transformOrigin: "bottom center",
              backfaceVisibility: "hidden",
              contain: "layout style",
              width: barWidth ?? "calc(100vw - 1rem)",
              maxHeight: "min(62dvh, 34rem)",
            }}
            className={cn(
              "box-border min-h-48 max-h-full max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain bg-transparent px-3 pt-3 pb-3 touch-pan-x",
              classNames?.panel,
            )}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
              <h2 id={`${panelId}-panel-heading`} className="heading-panel min-w-0 truncate">
                {active.label}
              </h2>
              <div
                aria-hidden="true"
                className="h-1 w-8 shrink-0 cursor-grab rounded-full bg-border-color/85 active:cursor-grabbing"
              />
              <span className="w-8 shrink-0" aria-hidden="true" />
            </div>
            {active.content}
          </m.section>
        ) : null}
      </AnimatePresence>

      {/* Bottom Dock Tab Bar — fixed-width buttons prevent horizontal thumb target drift */}
      <div
        ref={barRef}
        className={cn(
          "relative isolate flex h-13 min-[360px]:h-14 max-w-[calc(100vw-1rem)] min-[360px]:max-w-[calc(100vw-1.5rem)] items-center justify-between gap-0.5 min-[360px]:gap-1 px-1 min-[360px]:px-1.5 py-1.5",
          classNames?.bar,
        )}
      >
        <div className="flex min-w-0 flex-1 items-center justify-between gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((item) => {
            const isOpenTab = item.id === visualOpenId;
            const isCurrentRoute = !visualOpenId && item.id === activeNavId;
            const showPill = isOpenTab || isCurrentRoute;

            return (
              <button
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
                className={cn(
                  "relative isolate flex h-10 w-9 min-[360px]:size-11 shrink-0 touch-manipulation items-center justify-center rounded-[16px] min-[360px]:rounded-[18px] text-xs font-medium outline-none transition-[transform,color] duration-100 ease-out [-webkit-tap-highlight-color:transparent] active:scale-[0.92]",
                  "focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-1 focus-visible:ring-offset-card-bg-solid",
                  item.disabled
                    ? "cursor-not-allowed opacity-35 text-text-muted active:scale-100"
                    : "cursor-pointer",
                  !item.disabled &&
                    (showPill ? "text-text-primary" : "text-text-muted hover:text-text-primary"),
                  classNames?.tab,
                  showPill && classNames?.activeTab,
                )}
              >
                {showPill ? (
                  <m.span
                    layoutId={pillLayoutId}
                    transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                    style={{ backfaceVisibility: "hidden", willChange: "transform" }}
                    className={cn(
                      "absolute inset-0 -z-10 rounded-[16px] min-[360px]:rounded-[18px] border border-sidebar-border/80 bg-sidebar-hover dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
                      classNames?.pill,
                    )}
                  />
                ) : null}

                <span
                  className={cn(
                    "grid shrink-0 place-items-center transition-colors duration-100",
                    item.id === activeNavId || isOpenTab ? "text-accent3" : "text-current",
                    classNames?.icon,
                  )}
                >
                  {item.icon}
                </span>
              </button>
            );
          })}
        </div>

        {trailing ? <div className="flex shrink-0 items-center gap-0.5">{trailing}</div> : null}
      </div>
    </m.div>
  );
}
