"use client";

import { usePathname } from "next/navigation";
import type * as React from "react";
import { DURATION } from "@/lib/ease";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { cn } from "@/lib/utils";
import {
  PAGE_TRANSITION_EFFECTS,
  buildPageTransitionEntranceKeyframes,
  getPageTransitionEntranceEasing,
  mapViewportOriginToContainer,
  type PageTransitionEffectPreset,
} from "./page-transition-keyframes";

/**
 * Full set of Animate UI `PageTransition` effects supported over the native View Transitions API.
 */
export type ConcretePageTransitionEffect = PageTransitionEffectPreset;

export type PageTransitionEffect = ConcretePageTransitionEffect | "random";

export type PageTransitionDirection = "forward" | "back" | "auto";

export type PageTransitionMode = "auto" | "view-transition" | "compositor";

interface ViewTransitionHandle {
  finished: Promise<void>;
  ready?: Promise<void>;
  skipTransition?: () => void;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionHandle;
};

function hasViewTransition(doc: Document): doc is DocumentWithViewTransition {
  return "startViewTransition" in doc && Boolean(doc.startViewTransition);
}

// Full, unmistakable GPU-composited timings across the Animate UI effect catalog.
const EFFECT_DEFAULT_DURATION_MS: Record<ConcretePageTransitionEffect, number> = {
  fade: 260,
  flow: 320,
  slide: 360,
  push: 360,
  zoom: 320,
  iris: 440,
  wipe: 360,
  bands: 420,
  stack: 360,
  chop: 380,
};

// Track pointer click origin lazily (only attached when `iris` or `random` effect is used).
let pointerTrackerAttached = false;
let hasPointerOrigin = false;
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
      hasPointerOrigin = true;
    },
    { passive: true, capture: true },
  );
}

function isRtlDocument(): boolean {
  return typeof document !== "undefined" && document.documentElement.dir === "rtl";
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

function runCompositorEntrance(
  container: HTMLElement,
  dir: "forward" | "back",
  effect: ConcretePageTransitionEffect,
  durationMs: number,
  activeWaapiRef: React.MutableRefObject<Animation | null>,
) {
  if (activeWaapiRef.current) {
    activeWaapiRef.current.cancel();
    activeWaapiRef.current = null;
  }

  if (!container.animate) return;

  const isRtl = isRtlDocument();

  const keyframes =
    effect === "iris" && hasPointerOrigin && typeof window !== "undefined"
      ? buildPageTransitionEntranceKeyframes(
          effect,
          dir,
          isRtl,
          mapViewportOriginToContainer(
            lastPointerOrigin,
            { width: window.innerWidth, height: window.innerHeight },
            container.getBoundingClientRect(),
          ),
        )
      : buildPageTransitionEntranceKeyframes(effect, dir, isRtl);

  const usesClipPath =
    effect === "iris" || effect === "wipe" || effect === "bands" || effect === "chop";

  container.style.willChange = usesClipPath
    ? "clip-path, opacity"
    : effect === "fade"
      ? "opacity"
      : "transform, opacity";
  container.style.backfaceVisibility = "hidden";

  const anim = container.animate(keyframes, {
    duration: durationMs,
    easing: getPageTransitionEntranceEasing(effect),
    fill: "none",
  });

  activeWaapiRef.current = anim;

  const cleanup = () => {
    if (activeWaapiRef.current === anim) {
      activeWaapiRef.current = null;
    }

    container.style.willChange = "";
    container.style.backfaceVisibility = "";
  };

  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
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
  /** Active view-transition-name applied only while a native snapshot transition is in flight. */
  name?: string;
  /**
   * Execution strategy:
   * - `"auto"` / `"view-transition"` (default): runs full dual-layer native `document.startViewTransition`
   *   whenever supported and not colliding with `ThemeToggle`'s `data-beui-vt`, falling back cleanly
   *   to full-motion GPU WAAPI `Element.animate()` on unsupported browsers.
   * - `"compositor"`: runs off-main-thread GPU WAAPI `transform + opacity` directly without snapshots.
   */
  mode?: PageTransitionMode;
  children: React.ReactNode;
}

/**
 * High-FPS, full-fidelity Animate UI `PageTransition` primitive.
 *
 * - Runs the full dual-layer native View Transition (`old` + `new` GPU VRAM snapshots) by default
 *   across all workspace views so every transition feels rich, unmistakable, and buttery smooth.
 * - Keeps idle containers free of forced `transform-gpu` stacking contexts (zero idle VRAM bloat
 *   and zero `position: fixed` disruption on modals, dock, or toasts).
 * - Never mutates React tree shape on transition settle (zero child remounts or flash frames).
 * - Isolates itself cleanly from `ThemeToggle`'s root View Transition (`data-beui-vt`).
 */
function PageTransition({
  effect = "fade",
  pageKey,
  pageOrder,
  direction = "auto",
  duration,
  name = "page-transition",
  mode = "auto",
  className,
  children,
  ...props
}: PageTransitionProps) {
  const pathname = usePathname() || "/";
  const resolvedKey: React.Key = pageKey ?? pathname;

  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";

  const isAndroidChrome =
    /Android/i.test(userAgent) &&
    /Chrome\/[\d.]+/i.test(userAgent) &&
    !/(EdgA|OPR|SamsungBrowser|MiuiBrowser)/i.test(userAgent);

  const reduceMotion = useDashboardReducedMotion();

  const [committedKey, setCommittedKey] = useState<React.Key>(resolvedKey);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedNodeRef = useRef<React.ReactNode>(children);
  const activeTransitionRef = useRef<ViewTransitionHandle | null>(null);
  const activeWaapiRef = useRef<Animation | null>(null);

  const pendingWaapiRef = useRef<{
    key: React.Key;
    dir: "forward" | "back";
    effect: ConcretePageTransitionEffect;
    durationMs: number;
  } | null>(null);

  const lastRandomEffectRef = useRef<ConcretePageTransitionEffect | null>(null);

  // Stop custom WAAPI and native View Transition motion immediately when the dashboard preference turns off.
  useLayoutEffect(() => {
    if (!reduceMotion) return;

    pendingWaapiRef.current = null;

    if (activeTransitionRef.current) {
      activeTransitionRef.current.skipTransition?.();
      activeTransitionRef.current = null;
    }

    if (activeWaapiRef.current) {
      activeWaapiRef.current.cancel();
      activeWaapiRef.current = null;
    }
  }, [reduceMotion]);

  const supportsViewTransition = typeof document !== "undefined" && hasViewTransition(document);

  // Android Chrome uses the DOM-based WAAPI fallback; native full-screen snapshots remain disabled.
  const canUseNativeViewTransition = supportsViewTransition && !isAndroidChrome;

  // Attach pointer listener lazily only if `iris` or `random` is configured.
  useEffect(() => {
    if (effect === "iris" || effect === "random") {
      ensurePointerTracker();
    }
  }, [effect]);

  // Hold outgoing DOM only while a native dual-layer View Transition is about to snapshot it.
  const holdOutgoingForSnapshot =
    mode !== "compositor" &&
    !reduceMotion &&
    canUseNativeViewTransition &&
    resolvedKey !== committedKey;

  // Keep latest committed children synced and fire any queued post-commit WAAPI animation before paint.
  useLayoutEffect(() => {
    if (resolvedKey !== committedKey) return;

    lastCommittedNodeRef.current = children;

    const pending = pendingWaapiRef.current;

    if (pending && pending.key === resolvedKey) {
      pendingWaapiRef.current = null;
      const container = containerRef.current;

      if (container && !reduceMotion) {
        runCompositorEntrance(
          container,
          pending.dir,
          pending.effect,
          pending.durationMs,
          activeWaapiRef,
        );
      }
    }
  }, [children, committedKey, duration, effect, reduceMotion, resolvedKey]);

  // Execute view swap synchronously before paint for zero flicker and smooth 60–120+ Hz GPU frames.
  useLayoutEffect(() => {
    if (resolvedKey === committedKey) return;

    const doc = typeof document !== "undefined" && hasViewTransition(document) ? document : null;
    const root = doc?.documentElement ?? null;
    const container = containerRef.current;

    if (activeTransitionRef.current) {
      activeTransitionRef.current.skipTransition?.();
      activeTransitionRef.current = null;
    }

    if (activeWaapiRef.current) {
      activeWaapiRef.current.cancel();
      activeWaapiRef.current = null;
    }

    const resolvedDir = resolveDirection(direction, committedKey, resolvedKey, pageOrder);

    if (reduceMotion || !doc || !root || !container) {
      pendingWaapiRef.current = null;
      setCommittedKey(resolvedKey);

      return;
    }

    const concreteEffect: ConcretePageTransitionEffect =
      effect === "random" ? pickRandomEffect(lastRandomEffectRef.current) : effect;

    if (effect === "random") {
      lastRandomEffectRef.current = concreteEffect;
    }

    const durationMs = duration ?? EFFECT_DEFAULT_DURATION_MS[concreteEffect];
    const themeTransitionInFlight = Boolean(root.dataset.beuiVt);

    const preferNative =
      mode !== "compositor" &&
      !themeTransitionInFlight &&
      canUseNativeViewTransition &&
      Boolean(doc.startViewTransition);

    if (!preferNative || !doc.startViewTransition) {
      if (holdOutgoingForSnapshot) {
        pendingWaapiRef.current = {
          key: resolvedKey,
          dir: resolvedDir,
          effect: concreteEffect,
          durationMs,
        };
        setCommittedKey(resolvedKey);
      } else {
        pendingWaapiRef.current = null;
        runCompositorEntrance(container, resolvedDir, concreteEffect, durationMs, activeWaapiRef);
        setCommittedKey(resolvedKey);
      }

      return;
    }

    const cleanup = () => {
      if (containerRef.current) {
        containerRef.current.style.viewTransitionName = "";
        containerRef.current.style.contain = "";
      }

      if (root.dataset.pageTransition === concreteEffect) {
        root.removeAttribute("data-page-transition");
        root.removeAttribute("data-page-transition-dir");
        root.style.removeProperty("--page-transition-duration");
        root.style.removeProperty("--page-transition-exit-duration");

        if (concreteEffect === "iris") {
          root.style.removeProperty("--page-transition-x");
          root.style.removeProperty("--page-transition-y");
        }
      }
    };

    pendingWaapiRef.current = null;
    container.style.viewTransitionName = name;
    container.style.contain = "layout style";
    root.dataset.pageTransition = concreteEffect;
    root.dataset.pageTransitionDir = resolvedDir;
    root.style.setProperty("--page-transition-duration", `${durationMs}ms`);
    root.style.setProperty(
      "--page-transition-exit-duration",
      `${Math.round(durationMs * DURATION.exitRatio)}ms`,
    );

    if (concreteEffect === "iris") {
      root.style.setProperty("--page-transition-x", `${lastPointerOrigin.x}%`);
      root.style.setProperty("--page-transition-y", `${lastPointerOrigin.y}%`);
    }

    let transition: ViewTransitionHandle;

    try {
      transition = doc.startViewTransition(() => {
        flushSync(() => {
          setCommittedKey(resolvedKey);
        });
      });
    } catch {
      cleanup();
      pendingWaapiRef.current = {
        key: resolvedKey,
        dir: resolvedDir,
        effect: concreteEffect,
        durationMs,
      };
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
  }, [
    committedKey,
    direction,
    duration,
    effect,
    holdOutgoingForSnapshot,
    mode,
    name,
    pageOrder,
    canUseNativeViewTransition,
    reduceMotion,
    resolvedKey,
  ]);

  useEffect(() => {
    return () => {
      if (activeTransitionRef.current) {
        activeTransitionRef.current.skipTransition?.();
        activeTransitionRef.current = null;
      }

      if (activeWaapiRef.current) {
        activeWaapiRef.current.cancel();
        activeWaapiRef.current = null;
      }

      if (typeof document !== "undefined") {
        const root = document.documentElement;
        root.removeAttribute("data-page-transition");
        root.removeAttribute("data-page-transition-dir");
        root.style.removeProperty("--page-transition-duration");
        root.style.removeProperty("--page-transition-exit-duration");
        root.style.removeProperty("--page-transition-x");
        root.style.removeProperty("--page-transition-y");
      }
    };
  }, []);

  const renderedContent = holdOutgoingForSnapshot ? lastCommittedNodeRef.current : children;

  return (
    <div ref={containerRef} data-slot="page-transition" className={cn(className)} {...props}>
      {renderedContent}
    </div>
  );
}

export { PageTransition };
