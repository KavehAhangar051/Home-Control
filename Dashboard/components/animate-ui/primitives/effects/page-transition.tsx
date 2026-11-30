"use client";

import { m, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

/**
 * Full set of Animate UI `PageTransition` effects supported over the native View Transitions API.
 */
export const PAGE_TRANSITION_EFFECTS = [
  "fade",
  "slide",
  "push",
  "zoom",
  "iris",
  "wipe",
  "bands",
  "stack",
  "flow",
  "chop",
] as const;

export type ConcretePageTransitionEffect = (typeof PAGE_TRANSITION_EFFECTS)[number];
export type PageTransitionEffect = ConcretePageTransitionEffect | "random";
export type PageTransitionDirection = "forward" | "back" | "auto";

interface ViewTransitionHandle {
  finished: Promise<void>;
  ready?: Promise<void>;
  skipTransition?: () => void;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionHandle;
};

const EFFECT_DEFAULT_DURATION_MS: Record<ConcretePageTransitionEffect, number> = {
  fade: 260,
  slide: 340,
  push: 360,
  zoom: 340,
  iris: 440,
  wipe: 380,
  bands: 440,
  stack: 380,
  flow: 320,
  chop: 400,
};

// Track the last pointer interaction coordinates globally so the `iris` effect expands from the tap/click origin.
let pointerTrackerAttached = false;
let lastPointerOrigin = { x: 50, y: 50 };

function ensurePointerTracker() {
  if (pointerTrackerAttached || typeof window === "undefined") return;
  pointerTrackerAttached = true;

  window.addEventListener(
    "pointerdown",
    (event: PointerEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      lastPointerOrigin = {
        x: Math.max(0, Math.min(100, Math.round((event.clientX / vw) * 100))),
        y: Math.max(0, Math.min(100, Math.round((event.clientY / vh) * 100))),
      };
    },
    { passive: true, capture: true },
  );
}

function pickRandomEffect(
  previous: ConcretePageTransitionEffect | null,
): ConcretePageTransitionEffect {
  const pool = previous
    ? PAGE_TRANSITION_EFFECTS.filter((item) => item !== previous)
    : PAGE_TRANSITION_EFFECTS;
  const index = Math.floor(Math.random() * pool.length);
  return pool[index] ?? "fade";
}

function resolveDirection(
  direction: PageTransitionDirection,
  prevKey: React.Key,
  nextKey: React.Key,
  pageOrder?: ReadonlyArray<React.Key>,
): "forward" | "back" {
  if (direction === "forward" || direction === "back") {
    return direction;
  }

  if (pageOrder && pageOrder.length > 0) {
    const prevIndex = pageOrder.indexOf(prevKey);
    const nextIndex = pageOrder.indexOf(nextKey);
    if (prevIndex !== -1 && nextIndex !== -1 && prevIndex !== nextIndex) {
      return nextIndex > prevIndex ? "forward" : "back";
    }
  }

  return "forward";
}

export interface PageTransitionProps
  extends Omit<React.ComponentPropsWithoutRef<"div">, "children"> {
  /** Visual transition preset from Animate UI's `PageTransition` catalog. Default: `"fade"`. */
  effect?: PageTransitionEffect;
  /** Explicit view key; defaults to the active Next.js pathname for route transitions. */
  pageKey?: React.Key;
  /** Optional ordered list of keys to automatically infer `"forward"` vs `"back"` direction. */
  pageOrder?: ReadonlyArray<React.Key>;
  /** Override directional vector (`"forward"`, `"back"`, or `"auto"`). Default: `"auto"`. */
  direction?: PageTransitionDirection;
  /** Optional duration override in milliseconds. */
  duration?: number;
  /** Active view-transition-name applied only while a transition is in flight. Default: `"page-transition"`. */
  name?: string;
  children: React.ReactNode;
}

/**
 * Animate UI `PageTransition` primitive backed by the browser's native View Transitions API
 * (`document.startViewTransition`) with GPU-composited VRAM snapshots, RTL-aware directionality,
 * graceful Motion crossfade fallback, and `animationsEnabled` + OS `prefers-reduced-motion` gating.
 *
 * Isolates itself from `ThemeToggle`'s root View Transition by dynamically attaching
 * `view-transition-name` only while a page swap is in flight and skipping View Transitions
 * whenever a theme flip (`data-beui-vt`) is running.
 */
function PageTransition({
  effect = "fade",
  pageKey,
  pageOrder,
  direction = "auto",
  duration,
  name = "page-transition",
  className,
  children,
  ...props
}: PageTransitionProps) {
  const pathname = usePathname() || "/";
  const resolvedKey: React.Key = pageKey ?? pathname;

  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  const [committedKey, setCommittedKey] = useState<React.Key>(resolvedKey);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedNodeRef = useRef<React.ReactNode>(children);
  const activeTransitionRef = useRef<ViewTransitionHandle | null>(null);
  const lastRandomEffectRef = useRef<ConcretePageTransitionEffect | null>(null);

  const supportsViewTransition =
    typeof document !== "undefined" &&
    typeof (document as DocumentWithViewTransition).startViewTransition === "function";

  // Keep pointer coordinates fresh for the `iris` reveal origin.
  useEffect(() => {
    ensurePointerTracker();
  }, []);

  // Keep the latest committed tree available for outgoing snapshot capture.
  useEffect(() => {
    if (resolvedKey === committedKey) {
      lastCommittedNodeRef.current = children;
    }
  });

  useEffect(() => {
    if (resolvedKey === committedKey) return;

    const doc = typeof document !== "undefined" ? (document as DocumentWithViewTransition) : null;
    const root = doc?.documentElement ?? null;
    const container = containerRef.current;

    // Abort any superseded transition cleanly.
    if (activeTransitionRef.current) {
      activeTransitionRef.current.skipTransition?.();
      activeTransitionRef.current = null;
    }

    const themeTransitionInFlight = Boolean(root?.dataset.beuiVt);
    const canRunNativeTransition =
      !reduceMotion &&
      !themeTransitionInFlight &&
      Boolean(doc?.startViewTransition) &&
      Boolean(root) &&
      Boolean(container);

    if (!canRunNativeTransition || !doc?.startViewTransition || !root || !container) {
      setCommittedKey(resolvedKey);
      return;
    }

    const concreteEffect: ConcretePageTransitionEffect =
      effect === "random" ? pickRandomEffect(lastRandomEffectRef.current) : effect;
    if (effect === "random") {
      lastRandomEffectRef.current = concreteEffect;
    }

    const resolvedDir = resolveDirection(direction, committedKey, resolvedKey, pageOrder);
    const durationMs = duration ?? EFFECT_DEFAULT_DURATION_MS[concreteEffect];

    const cleanup = () => {
      if (containerRef.current) {
        containerRef.current.style.viewTransitionName = "";
      }
      if (root.dataset.pageTransition === concreteEffect) {
        root.removeAttribute("data-page-transition");
        root.removeAttribute("data-page-transition-dir");
        root.style.removeProperty("--page-transition-duration");
        root.style.removeProperty("--page-transition-x");
        root.style.removeProperty("--page-transition-y");
      }
    };

    container.style.viewTransitionName = name;
    root.dataset.pageTransition = concreteEffect;
    root.dataset.pageTransitionDir = resolvedDir;
    root.style.setProperty("--page-transition-duration", `${durationMs}ms`);
    root.style.setProperty("--page-transition-x", `${lastPointerOrigin.x}%`);
    root.style.setProperty("--page-transition-y", `${lastPointerOrigin.y}%`);

    let transition: ViewTransitionHandle;
    try {
      transition = doc.startViewTransition(() => {
        flushSync(() => {
          setCommittedKey(resolvedKey);
        });
      });
    } catch {
      cleanup();
      setCommittedKey(resolvedKey);
      return;
    }

    activeTransitionRef.current = transition;
    transition.ready?.catch(() => {});
    transition.finished
      .catch(() => {})
      .finally(() => {
        if (activeTransitionRef.current === transition) {
          activeTransitionRef.current = null;
        }
        cleanup();
      });
  }, [committedKey, direction, duration, effect, name, pageOrder, reduceMotion, resolvedKey]);

  // Ensure CSS state is cleaned up if the component unmounts mid-transition.
  useEffect(() => {
    return () => {
      if (activeTransitionRef.current) {
        activeTransitionRef.current.skipTransition?.();
        activeTransitionRef.current = null;
      }
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        root.removeAttribute("data-page-transition");
        root.removeAttribute("data-page-transition-dir");
        root.style.removeProperty("--page-transition-duration");
        root.style.removeProperty("--page-transition-x");
        root.style.removeProperty("--page-transition-y");
      }
    };
  }, []);

  const holdOutgoingForSnapshot =
    !reduceMotion && supportsViewTransition && resolvedKey !== committedKey;
  const renderedContent = holdOutgoingForSnapshot ? lastCommittedNodeRef.current : children;

  // Fallback for browsers without View Transitions API: subtle GPU-composited Motion crossfade.
  if (!supportsViewTransition && !reduceMotion) {
    return (
      <div
        ref={containerRef}
        data-slot="page-transition"
        className={cn("transform-gpu [backface-visibility:hidden]", className)}
        {...props}
      >
        <m.div
          key={String(resolvedKey)}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: (duration ?? 240) / 1000, ease: EASE_OUT }}
          className="flex min-h-0 w-full flex-1 flex-col transform-gpu [backface-visibility:hidden]"
        >
          {children}
        </m.div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-slot="page-transition"
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    >
      {renderedContent}
    </div>
  );
}

export interface PageTransitionSharedProps extends React.ComponentPropsWithoutRef<"div"> {
  /** Unique View Transition shared-element identifier linking outgoing and incoming views. */
  name: string;
}

/**
 * Marks a persistent UI element to morph continuously across `PageTransition` swaps
 * via the browser's shared-element View Transition layer.
 */
function PageTransitionShared({
  name,
  style,
  className,
  children,
  ...props
}: PageTransitionSharedProps) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

  return (
    <div
      data-slot="page-transition-shared"
      style={reduceMotion ? style : { ...style, viewTransitionName: name }}
      className={cn("transform-gpu [backface-visibility:hidden]", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export { PageTransition, PageTransitionShared };
