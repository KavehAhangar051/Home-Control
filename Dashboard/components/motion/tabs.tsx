"use client";
// Adapted from https://beui.dev/components/motion/tabs (LazyMotion, RTL & dashboard semantic tokens)

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  cancelFrame,
  type Easing,
  frame,
  MotionConfig,
  type MotionValue,
  m,
  type Transition,
  useSpring,
} from "motion/react";
import {
  type ComponentProps,
  createContext,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { type TabMotionStyle, usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const DEFAULT_LABELS = {
  scrollLeft: "اسکرول تب‌ها به چپ",
  scrollRight: "اسکرول تب‌ها به راست",
} as const;

interface TabsLabels {
  scrollLeft: string;
  scrollRight: string;
}

type Variant = "pill" | "underline" | "segment";

type IconDisplay = "always" | "selected";

type Track = Record<"x" | "y" | "width" | "height", MotionValue<number>>;

interface CachedLabelSpan {
  el: HTMLElement;
  offsetLeft: number;
  width: number;
}

interface TabsContextValue {
  value: string;
  setValue: (nextValue: string) => void;
  layoutId: string;
  variant: Variant;
  icons: IconDisplay;
  tabMotionStyle: TabMotionStyle;
  reduceMotion: boolean;
  direction: "rtl" | "ltr";
  track: Track;
  placed: boolean;
  setPlaced: (placed: boolean) => void;
  tabStop: string | null;
  tabsKey: string;
  registerTab: (value: string, disabled: boolean) => void;
  unregisterTab: (value: string) => void;
  tabId: (value: string) => string;
  scrollLeftLabel: string;
  scrollRightLabel: string;
}

const TabsCtx = createContext<TabsContextValue | null>(null);

function useTabs(): TabsContextValue {
  const ctx = useContext(TabsCtx);

  if (!ctx) {
    throw new Error("Tabs.* must be used inside <Tabs>");
  }

  return ctx;
}

// Critically damped glide tuned for <= 200ms perceived settle without overshoot.
const TABS_TRANSITION: Transition = {
  type: "spring",
  stiffness: 340,
  damping: 34,
  mass: 0.9,
};

const REDUCED_TRANSITION: Transition = { duration: 0 };

/**
 * Motion types `ease` as a named curve or a cubic-bezier tuple, so the stepped
 * timing used by the block-fill indicator is declared once and reused.
 */
const BLOCK_FILL_EASE = "steps(6, end)" as unknown as Easing;
const INDICATOR_RADIUS_STYLE = { borderRadius: 9999 } as const;
const ICON_GAP = 6;
const TAB_ID_UNSAFE_RE = /[^\w-]/g;

export function Tabs<T extends string = string>({
  defaultValue,
  value,
  onValueChange,
  variant = "pill",
  icons = "always",
  labels,
  sound = false,
  children,
  className,
  dir = "rtl",
}: {
  defaultValue?: T;
  value?: T;
  onValueChange?: (value: T) => void;
  variant?: Variant;
  icons?: IconDisplay;
  labels?: Partial<TabsLabels>;
  sound?: boolean;
  children: ReactNode;
  className?: string;
  dir?: "rtl" | "ltr";
}) {
  const [internal, setInternal] = useState<string>(defaultValue ?? "");
  const layoutId = useId();
  const baseId = useId();
  const reduce = useDashboardReducedMotion();
  const tabMotionStyle = usePreferencesStore((state) => state.tabMotionStyle);
  const controlled = value !== undefined;
  const current = controlled ? value : internal;

  const setValue = useCallback(
    (nextValue: string) => {
      if (nextValue !== current && sound) {
        triggerHaptic("tap");
      }

      if (!controlled) {
        setInternal(nextValue);
      }

      // SAFETY: Triggers inside <Tabs> only supply values from the T union.
      onValueChange?.(nextValue as T);
    },
    [controlled, current, onValueChange, sound],
  );

  const x = useSpring(0, TABS_TRANSITION);
  const y = useSpring(0, TABS_TRANSITION);
  const width = useSpring(0, TABS_TRANSITION);
  const height = useSpring(0, TABS_TRANSITION);
  const track = useMemo(() => ({ x, y, width, height }), [x, y, width, height]);
  const [placed, setPlaced] = useState(false);
  const [tabs, setTabs] = useState<Map<string, boolean>>(() => new Map());

  const registerTab = useCallback((tab: string, disabled: boolean) => {
    setTabs((map) => (map.get(tab) === disabled ? map : new Map(map).set(tab, disabled)));
  }, []);

  const unregisterTab = useCallback((tab: string) => {
    setTabs((map) => {
      if (!map.has(tab)) return map;

      const next = new Map(map);
      next.delete(tab);

      return next;
    });
  }, []);

  const { tabStop, tabsKey } = useMemo<{ tabStop: string | null; tabsKey: string }>(() => {
    if (tabs.size === 0) {
      return { tabStop: null, tabsKey: "" };
    }

    let firstEnabled: string | null = null;
    let currentEnabled = false;
    const keyParts: string[] = [];

    for (const [tab, disabled] of tabs) {
      keyParts.push(`${tab}:${disabled ? "1" : "0"}`);

      if (!disabled) {
        if (firstEnabled === null) firstEnabled = tab;

        if (tab === current) currentEnabled = true;
      }
    }

    return {
      tabStop: currentEnabled ? current : (firstEnabled ?? ""),
      tabsKey: keyParts.join("|"),
    };
  }, [tabs, current]);

  const tabId = useCallback(
    (tab: string) => `${baseId}-tab-${tab.replace(TAB_ID_UNSAFE_RE, "_")}`,
    [baseId],
  );

  const scrollLeftLabel = labels?.scrollLeft ?? DEFAULT_LABELS.scrollLeft;
  const scrollRightLabel = labels?.scrollRight ?? DEFAULT_LABELS.scrollRight;

  const contextValue = useMemo<TabsContextValue>(
    () => ({
      value: current,
      setValue,
      layoutId,
      variant,
      icons,
      tabMotionStyle,
      reduceMotion: reduce,
      direction: dir,
      track,
      placed,
      setPlaced,
      tabStop,
      tabsKey,
      registerTab,
      unregisterTab,
      tabId,
      scrollLeftLabel,
      scrollRightLabel,
    }),
    [
      current,
      icons,
      layoutId,
      placed,
      registerTab,
      scrollLeftLabel,
      scrollRightLabel,
      setValue,
      tabMotionStyle,
      dir,
      reduce,
      tabId,
      tabStop,
      tabsKey,
      track,
      unregisterTab,
      variant,
    ],
  );

  return (
    <MotionConfig transition={reduce ? REDUCED_TRANSITION : TABS_TRANSITION}>
      <TabsCtx.Provider value={contextValue}>
        <m.div layoutRoot dir={dir} className={className}>
          {children}
        </m.div>
      </TabsCtx.Provider>
    </MotionConfig>
  );
}

const LIST_CLASSES: Record<Variant, string> = {
  pill: "inline-flex items-center gap-1 rounded-full border border-border-color bg-card-bg p-1",
  underline: "inline-flex items-center gap-1 border-b border-border-color",
  segment:
    "inline-flex items-center gap-0 rounded-full border border-border-color bg-card-bg p-0.5",
};

const CONTROL_BUTTON_CLASS =
  "absolute inset-y-0 z-20 inline-flex w-9 cursor-pointer items-center justify-center text-text-primary transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent3 disabled:pointer-events-none disabled:opacity-0";

export function TabsList({
  children,
  className,
  wrapperClassName,
  onKeyDown,
  ...props
}: {
  wrapperClassName?: string;
} & HTMLAttributes<HTMLDivElement>) {
  const {
    variant,
    value,
    icons,
    track,
    placed,
    setPlaced,
    tabsKey: tabsStructureKey,
    scrollLeftLabel,
    scrollRightLabel,
  } = useTabs();

  const reduce = useDashboardReducedMotion();
  const tracked = icons === "selected" && variant !== "underline";
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isRtlRef = useRef(false);
  const scrollMeasureRafRef = useRef<number | null>(null);
  const viewportId = useId();
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false });

  const syncDirection = useCallback(() => {
    const viewport = viewportRef.current;

    if (viewport) {
      isRtlRef.current = getComputedStyle(viewport).direction === "rtl";
    }
  }, []);

  const measure = useCallback(() => {
    const root = rootRef.current;
    const viewport = viewportRef.current;

    if (!root || !viewport) return;

    const overflow = viewport.scrollWidth > root.clientWidth + 1;
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const rtl = isRtlRef.current;

    const fromLeft = Math.max(
      0,
      Math.min(max, rtl ? max + viewport.scrollLeft : viewport.scrollLeft),
    );

    const nextLeft = fromLeft > 1;
    const nextRight = fromLeft < max - 1;

    setEdges((previous) =>
      previous.overflow === overflow && previous.left === nextLeft && previous.right === nextRight
        ? previous
        : { overflow, left: nextLeft, right: nextRight },
    );
  }, []);

  const reveal = useCallback(
    (tab: HTMLElement | null) => {
      const viewport = viewportRef.current;

      if (!viewport || !tab) return;

      const frameRect = viewport.getBoundingClientRect();
      const itemRect = tab.getBoundingClientRect();
      const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const rtl = isRtlRef.current;

      const fromLeft = Math.max(
        0,
        Math.min(max, rtl ? max + viewport.scrollLeft : viewport.scrollLeft),
      );

      const left = frameRect.left + (fromLeft > 1 ? 36 : 0);
      const right = frameRect.right - (fromLeft < max - 1 ? 36 : 0);

      const delta =
        itemRect.left < left
          ? itemRect.left - left
          : itemRect.right > right
            ? itemRect.right - right
            : 0;

      if (delta) {
        viewport.scrollBy({ left: delta, behavior: reduce ? "instant" : "smooth" });
      }
    },
    [reduce],
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    const viewport = viewportRef.current;
    const list = listRef.current;

    if (!root || !viewport || !list) return;

    const update = () => {
      syncDirection();
      measure();
      reveal(list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]'));
    };

    const scheduleMeasureOnScroll = () => {
      if (scrollMeasureRafRef.current !== null) return;

      scrollMeasureRafRef.current = window.requestAnimationFrame(() => {
        scrollMeasureRafRef.current = null;
        measure();
      });
    };

    const observer = new ResizeObserver(update);
    observer.observe(root);
    observer.observe(viewport);
    observer.observe(list);
    viewport.addEventListener("scroll", scheduleMeasureOnScroll, { passive: true });
    update();

    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", scheduleMeasureOnScroll);

      if (scrollMeasureRafRef.current !== null) {
        window.cancelAnimationFrame(scrollMeasureRafRef.current);
        scrollMeasureRafRef.current = null;
      }
    };
  }, [measure, reveal, syncDirection]);

  useLayoutEffect(() => {
    void tabsStructureKey;
    void value;
    void edges.overflow;
    syncDirection();
    measure();
    reveal(
      listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? null,
    );
  }, [tabsStructureKey, value, edges.overflow, measure, reveal, syncDirection]);

  useLayoutEffect(() => {
    if (!tracked) return;

    const list = listRef.current;

    if (!list) return;

    void tabsStructureKey;

    const place = () => {
      const tabs = list.querySelectorAll<HTMLElement>('[role="tab"]');
      let target: HTMLElement | null = null;

      for (let i = 0; i < tabs.length; i += 1) {
        const tab = tabs[i];

        if (tab.dataset.tabsValue === value) {
          target = tab.parentElement;
          break;
        }
      }

      if (!target) return;

      // Measure settled tab widths (selected icon open, others folded) before paint.
      const iconSlots = list.querySelectorAll<HTMLElement>('[role="tab"] > [data-tabs-icon]');
      const savedWidth: string[] = [];
      const savedMargin: string[] = [];

      for (let i = 0; i < iconSlots.length; i += 1) {
        const icon = iconSlots[i];
        savedWidth.push(icon.style.width);
        savedMargin.push(icon.style.marginInlineEnd);
        const open = icon.parentElement?.parentElement === target;
        icon.style.width = open ? "auto" : "0px";
        icon.style.marginInlineEnd = open ? `${ICON_GAP}px` : "0px";
      }

      const boxX = target.offsetLeft;
      const boxY = target.offsetTop;
      const boxWidth = target.getBoundingClientRect().width;
      const boxHeight = target.offsetHeight;

      for (let i = 0; i < iconSlots.length; i += 1) {
        const icon = iconSlots[i];
        icon.style.width = savedWidth[i] ?? "";
        icon.style.marginInlineEnd = savedMargin[i] ?? "";
      }

      const instant = reduce || track.width.get() === 0;

      if (instant) {
        track.x.jump(boxX);
        track.y.jump(boxY);
        track.width.jump(boxWidth);
        track.height.jump(boxHeight);
      } else {
        track.x.set(boxX);
        track.y.set(boxY);
        track.width.set(boxWidth);
        track.height.set(boxHeight);
      }

      if (boxWidth > 0) {
        setPlaced(true);
      }
    };

    place();

    const observer = new ResizeObserver(place);

    for (const tab of list.querySelectorAll('[role="tab"]')) {
      if (tab.parentElement) observer.observe(tab.parentElement);
    }

    return () => observer.disconnect();
  }, [tracked, value, tabsStructureKey, reduce, track, setPlaced]);

  useLayoutEffect(() => {
    if (variant === "underline") return;

    const list = listRef.current;

    if (!list) return;

    void tabsStructureKey;
    void placed;

    const labelNodes = list.querySelectorAll<HTMLElement>("[data-tabs-label]");
    const indicator = list.querySelector<HTMLElement>("[data-tabs-indicator]");
    const target = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');

    if (!indicator || !target || target.dataset.tabsValue !== value) {
      for (let i = 0; i < labelNodes.length; i += 1) {
        labelNodes[i].style.clipPath = "inset(0 100% 0 0)";
      }

      return;
    }

    // Cache label spans relative to the list container to avoid N getBoundingClientRect() calls per frame.
    const cachedSpans: CachedLabelSpan[] = [];
    const clips: string[] = [];

    const captureSpans = () => {
      cachedSpans.length = 0;
      const listLeft = list.getBoundingClientRect().left;

      for (let i = 0; i < labelNodes.length; i += 1) {
        const el = labelNodes[i];
        const rect = el.getBoundingClientRect();
        cachedSpans.push({
          el,
          offsetLeft: rect.left - listLeft,
          width: rect.width,
        });
      }
    };

    captureSpans();

    let frames = 0;
    let stillFrames = 0;
    let hasPrevious = false;
    let prevLeft = 0;
    let prevRight = 0;

    const syncClips = () => {
      if (document.hidden) {
        cancelFrame(syncClips);

        return;
      }

      const listLeft = list.getBoundingClientRect().left;
      const pill = (reduce ? target : indicator).getBoundingClientRect();
      const pillRelLeft = pill.left - listLeft;
      const pillRelRight = pill.right - listLeft;

      if (tracked) {
        // When icons expand/collapse, re-capture span geometry in a single read pass.
        for (let i = 0; i < cachedSpans.length; i += 1) {
          const rect = cachedSpans[i].el.getBoundingClientRect();
          cachedSpans[i].offsetLeft = rect.left - listLeft;
          cachedSpans[i].width = rect.width;
        }
      }

      for (let i = 0; i < cachedSpans.length; i += 1) {
        const span = cachedSpans[i];
        const left = Math.max(0, Math.min(span.width, pillRelLeft - span.offsetLeft));

        const right = Math.max(
          0,
          Math.min(span.width, span.offsetLeft + span.width - pillRelRight),
        );

        clips[i] =
          left + right >= span.width ? "inset(0 100% 0 0)" : `inset(0 ${right}px 0 ${left}px)`;
      }

      for (let i = 0; i < cachedSpans.length; i += 1) {
        const el = cachedSpans[i].el;
        const nextClip = clips[i];

        if (nextClip && el.style.clipPath !== nextClip) {
          el.style.clipPath = nextClip;
        }
      }

      frames += 1;

      stillFrames =
        hasPrevious &&
        Math.abs(pillRelLeft - prevLeft) < 0.05 &&
        Math.abs(pillRelRight - prevRight) < 0.05
          ? stillFrames + 1
          : 0;

      hasPrevious = true;
      prevLeft = pillRelLeft;
      prevRight = pillRelRight;

      if (reduce || (frames > 3 && stillFrames >= 3)) {
        cancelFrame(syncClips);
      }
    };

    frame.postRender(syncClips, true);

    const resync = () => {
      captureSpans();
      frames = 0;
      stillFrames = 0;
      hasPrevious = false;
      cancelFrame(syncClips);
      frame.postRender(syncClips, true);
    };

    const observer = new ResizeObserver(resync);
    observer.observe(list);

    return () => {
      observer.disconnect();
      cancelFrame(syncClips);
    };
  }, [value, tabsStructureKey, variant, reduce, placed, tracked]);

  const onListKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event);

      if (event.defaultPrevented) return;

      const list = listRef.current;

      if (!list || !(event.target instanceof HTMLButtonElement)) return;

      const allTabs = list.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      const tabs: HTMLButtonElement[] = [];

      for (let i = 0; i < allTabs.length; i += 1) {
        const tab = allTabs[i];

        if (!tab.disabled && tab.closest('[role="tablist"]') === list) {
          tabs.push(tab);
        }
      }

      const at = tabs.indexOf(event.target);

      if (at < 0) return;

      const rtl = isRtlRef.current;
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      const back = rtl ? "ArrowRight" : "ArrowLeft";

      const next =
        event.key === forward
          ? tabs[(at + 1) % tabs.length]
          : event.key === back
            ? tabs[(at - 1 + tabs.length) % tabs.length]
            : event.key === "Home"
              ? tabs[0]
              : event.key === "End"
                ? tabs[tabs.length - 1]
                : null;

      if (!next) return;

      event.preventDefault();
      next.focus();
      next.click();
    },
    [onKeyDown],
  );

  const scroll = useCallback(
    (direction: number) => {
      const viewport = viewportRef.current;

      if (viewport) {
        viewport.scrollBy({
          left: direction * viewport.clientWidth * 0.8,
          behavior: reduce ? "instant" : "smooth",
        });
      }
    },
    [reduce],
  );

  const viewportMaskStyle = useMemo(
    () =>
      edges.overflow
        ? {
            maskImage: `linear-gradient(to right, ${edges.left ? "transparent, black 36px" : "black, black 0px"}, ${edges.right ? "black calc(100% - 36px), transparent" : "black 100%"})`,
          }
        : undefined,
    [edges.overflow, edges.left, edges.right],
  );

  const surfaceClass = variant === "pill" || variant === "segment" ? "rounded-full bg-card-bg" : "";

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative isolate flex w-full max-w-full min-w-0 items-center",
        edges.overflow && surfaceClass,
        wrapperClassName,
      )}
    >
      {edges.overflow && (
        <button
          type="button"
          aria-label={scrollLeftLabel}
          aria-controls={viewportId}
          disabled={!edges.left}
          onClick={() => scroll(-1)}
          className={cn(CONTROL_BUTTON_CLASS, "left-0 rounded-l-full")}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
      )}
      <m.div
        ref={viewportRef}
        id={viewportId}
        layoutScroll
        className={cn(
          "w-full min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          edges.overflow && "[border-radius:inherit]",
        )}
        style={viewportMaskStyle}
        onFocusCapture={(event) => {
          if (event.target instanceof HTMLElement && event.target.getAttribute("role") === "tab") {
            reveal(event.target);
          }
        }}
      >
        <div
          {...props}
          ref={listRef}
          role="tablist"
          onKeyDown={onListKeyDown}
          className={cn(LIST_CLASSES[variant], "w-max", tracked && "relative", className)}
        >
          {children}
        </div>
      </m.div>
      {edges.overflow && edges.left && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-9 rounded-l-[inherit] bg-gradient-to-r from-card-bg-solid/80 to-transparent"
        />
      )}
      {edges.overflow && edges.right && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-9 rounded-r-[inherit] bg-gradient-to-l from-card-bg-solid/80 to-transparent"
        />
      )}
      {edges.overflow && (
        <button
          type="button"
          aria-label={scrollRightLabel}
          aria-controls={viewportId}
          disabled={!edges.right}
          onClick={() => scroll(1)}
          className={cn(CONTROL_BUTTON_CLASS, "right-0 rounded-r-full")}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const ICON_OPEN_ANIMATE = {
  width: "auto",
  marginInlineEnd: ICON_GAP,
  opacity: 1,
  scale: 1,
} as const;

const ICON_CLOSED_ANIMATE = {
  width: 0,
  marginInlineEnd: 0,
  opacity: 0,
  scale: 0.6,
} as const;

function TriggerIcon({ icon, active }: { icon: ReactNode; active: boolean }) {
  const { icons } = useTabs();
  const reduce = useDashboardReducedMotion();

  if (icons === "always") {
    return (
      <span aria-hidden="true" className="me-1.5 inline-flex shrink-0 items-center">
        {icon}
      </span>
    );
  }

  return (
    <m.span
      aria-hidden="true"
      data-tabs-icon=""
      initial={false}
      animate={active ? ICON_OPEN_ANIMATE : ICON_CLOSED_ANIMATE}
      transition={reduce ? REDUCED_TRANSITION : TABS_TRANSITION}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden"
    >
      {icon}
    </m.span>
  );
}

export function TabsTrigger({
  value,
  icon,
  children,
  className,
  indicatorClassName,
  onClick,
  ...props
}: {
  value: string;
  icon?: ReactNode;
  indicatorClassName?: string;
} & Omit<ComponentProps<"button">, "value">) {
  const {
    value: current,
    setValue,
    layoutId,
    variant,
    icons,
    tabMotionStyle,
    reduceMotion,
    direction,
    track,
    placed,
    tabStop,
    registerTab,
    unregisterTab,
    tabId,
  } = useTabs();

  const active = current === value;
  const disabled = Boolean(props.disabled);

  useLayoutEffect(() => {
    registerTab(value, disabled);
  }, [registerTab, value, disabled]);

  useLayoutEffect(() => () => unregisterTab(value), [unregisterTab, value]);

  const trackedStyle = useMemo(() => ({ ...track, borderRadius: 9999 }), [track]);

  const a11y = {
    id: tabId(value),
    tabIndex: !disabled && (tabStop === null || tabStop === value) ? 0 : -1,
  };

  const content = icon ? (
    <>
      <TriggerIcon icon={icon} active={active} />
      {children}
    </>
  ) : (
    children
  );

  const [initialClip] = useState(() => (active ? "inset(0)" : "inset(0 100% 0 0)"));

  if (variant === "underline") {
    return (
      <button
        {...a11y}
        {...props}
        type="button"
        role="tab"
        aria-selected={active}
        onClick={(event) => {
          onClick?.(event);

          if (!event.defaultPrevented) setValue(value);
        }}
        className={cn(
          "relative isolate -mb-px inline-flex min-h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-3 pt-1 pb-2.5 text-sm font-medium outline-none transition-colors hover:bg-card-bg-solid/40 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent3",
          active ? "text-text-primary" : "text-text-secondary hover:text-text-primary",
          className,
        )}
      >
        {content}
        {active ? (
          <m.span
            layoutId={layoutId}
            layout
            layoutDependency={active}
            className={cn(
              "pointer-events-none absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-accent3",
              indicatorClassName,
            )}
          />
        ) : null}
      </button>
    );
  }

  const tracked = icons === "selected" && placed;
  const motionStyle = reduceMotion ? "static" : tabMotionStyle;
  const showMovingIndicator = active && motionStyle === "glide";
  const revealFrom = direction === "rtl" ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";

  return (
    <div className={cn("shrink-0", (!tracked || motionStyle !== "glide") && "relative")}>
      {showMovingIndicator && tracked ? (
        <m.span
          key="tracked"
          data-tabs-indicator=""
          style={trackedStyle}
          className={cn(
            "pointer-events-none absolute top-0 left-0 rounded-full bg-accent3 shadow-xs",
            indicatorClassName,
          )}
        />
      ) : showMovingIndicator ? (
        <m.span
          key="layout"
          data-tabs-indicator=""
          layoutId={layoutId}
          layout
          layoutDependency={active}
          style={INDICATOR_RADIUS_STYLE}
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full bg-accent3 shadow-xs",
            indicatorClassName,
          )}
        />
      ) : null}
      {motionStyle === "block-fill" ? (
        <m.span
          aria-hidden="true"
          initial={false}
          animate={{ clipPath: active ? "inset(0)" : revealFrom }}
          transition={{ duration: reduceMotion ? 0 : 0.24, ease: BLOCK_FILL_EASE }}
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full bg-accent3 shadow-xs",
            indicatorClassName,
          )}
        />
      ) : null}
      {active && motionStyle === "static" ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 rounded-full bg-accent3 shadow-xs",
            indicatorClassName,
          )}
        />
      ) : null}
      <button
        {...a11y}
        {...props}
        type="button"
        role="tab"
        aria-selected={active}
        data-tabs-value={value}
        onClick={(event) => {
          onClick?.(event);

          if (!event.defaultPrevented) setValue(value);
        }}
        className={cn(
          "relative z-10 inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-transparent px-3.5 py-1.5 text-sm font-medium outline-none transition-[color,scale] duration-150 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent3",
          !reduceMotion && "active:not-disabled:scale-[0.96]",
          active && motionStyle !== "glide" ? "text-accent3-foreground" : "text-text-secondary",
          className,
        )}
      >
        {content}
        {motionStyle === "glide" ? (
          <span
            data-tabs-label=""
            aria-hidden="true"
            inert
            className="pointer-events-none absolute inset-0 inline-flex items-center justify-center text-accent3-foreground [gap:inherit] [padding:inherit]"
            style={{ clipPath: active ? "inset(0)" : initialClip }}
          >
            {content}
          </span>
        ) : null}
      </button>
    </div>
  );
}
