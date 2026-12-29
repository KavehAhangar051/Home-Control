"use client";

import { scheduleIdleWork } from "@/lib/capabilityProbe";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { getDisplayDpr } from "@/lib/gpuDisplay";
import type { Box, BurstHandle, DissolvePreset, Origin, Point } from "./engine";

function isDashboardMotionReduced(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.dataset["dashboardMotion"] === "reduced"
  );
}

type DissolveEngine = typeof import("./engine");

type DissolveKit = typeof import("./kit");

let enginePromise: Promise<DissolveEngine> | null = null;
let kitPromise: Promise<DissolveKit> | null = null;

function loadDissolveEngine(): Promise<DissolveEngine> {
  if (!enginePromise) {
    enginePromise = import("./engine").catch((cause: unknown) => {
      enginePromise = null;
      throw cause;
    });
  }

  return enginePromise;
}

function loadDissolveKit(): Promise<DissolveKit> {
  if (!kitPromise) {
    kitPromise = import("./kit").catch((cause: unknown) => {
      kitPromise = null;
      throw cause;
    });
  }

  return kitPromise;
}

/**
 * Warms up the dissolve kit and grain engine modules ahead of user deletion so confirming
 * delete incurs zero dynamic-import latency. Safe to call repeatedly.
 */
export function preloadDissolve(options?: { immediate?: boolean }): void {
  if (
    typeof window === "undefined" ||
    isDashboardMotionReduced() ||
    !useIoTStore.getState().animationsEnabled
  ) {
    return;
  }

  if (kitPromise && enginePromise) return;

  const warm = () => {
    void loadDissolveKit().catch(() => {});
    void loadDissolveEngine().catch(() => {});
  };

  if (options?.immediate) {
    warm();

    return;
  }

  scheduleIdleWork(warm, { idleTimeoutMs: 1500, fallbackDelayMs: 150 });
}

/** Releases the shared rendering stage when its root provider leaves the application tree. */
function disposeEngine(): void {
  if (enginePromise) {
    void enginePromise.then((engine) => engine.disposeEngine()).catch(() => {});
  }
}

export interface DissolveOptions {
  /** Grain effect preset. Defaults to `"dust"` (drifts away on the wind, left edge first). */
  preset?: DissolvePreset;
  /** Grain size in CSS px. Auto-coarsened by the engine to stay within MAX_GRAINS (6000). Default: 3. */
  grain?: number;
  /** Effect duration in ms. Default: 1500. */
  duration?: number;
  /** Direction of playback. Default: `"out"`. */
  direction?: "in" | "out";
  /** Optional origin override for wave timing. */
  origin?: Origin;
  /** Optional initial velocity for fling/shatter variants. */
  velocity?: Point;
  /** Optional target box for stream variant. */
  target?: Box;
  /** Set true for `position: fixed` elements so grains ignore page scroll. */
  fixed?: boolean;
  /** Optional cascade delay field. */
  field?: "cascade";
  /** Row bounds in local px for cascade field. */
  rows?: number[];
  /** Variant numeric uniforms. */
  n?: number[];
  /**
   * Keep `dissolving` true after an exit burst finishes so the original DOM view does not flash
   * back before caller state removes it. Defaults to `true` for exit bursts and `false` for `"in"`.
   */
  keepHidden?: boolean;
}

export const DEFAULT_DUST_OPTIONS = {
  preset: "dust" as const,
  grain: 3,
  duration: 1500,
};

interface DissolveContextValue {
  /** False when dashboard animations are disabled or OS reduced-motion is active. */
  enabled: boolean;
  /** Captures a DOM node and plays a dissolve burst on the shared viewport overlay canvas. */
  playNode: (
    node: HTMLElement,
    options?: DissolveOptions,
    onCaptured?: () => void,
  ) => Promise<BurstHandle | null>;
}

const DEFAULT_CONTEXT: DissolveContextValue = {
  enabled: false,
  playNode: async () => null,
};

const DissolveContext = createContext<DissolveContextValue>(DEFAULT_CONTEXT);

function useDissolveContext(): DissolveContextValue {
  return useContext(DissolveContext);
}

/**
 * Imperatively captures any DOM element into grains and runs the official `dissolve-ui` engine
 * (`dust` by default: `grain: 3`, `duration: 1500`, capped at 6000 grains per burst).
 * Resolves immediately when reduced motion is requested or the element has zero size.
 */
async function dissolveElement(
  node: HTMLElement,
  options: DissolveOptions = {},
  onCaptured?: () => void,
): Promise<BurstHandle | null> {
  if (typeof window === "undefined" || isDashboardMotionReduced()) {
    return null;
  }

  try {
    const [{ capture, reducedMotion }, { play }] = await Promise.all([
      loadDissolveKit(),
      loadDissolveEngine(),
    ]);

    if (reducedMotion()) {
      return null;
    }

    // Match the render stage DPR cap (max 2x) to avoid 9x snapshot work on 3x screens
    // while keeping identical visual sharpness on the 2x overlay canvas.
    const snap = await capture(node, Math.min(2, getDisplayDpr()));

    if (!(snap.w > 0 && snap.h > 0)) return null;

    const handle = play({
      ...snap,
      preset: options.preset ?? DEFAULT_DUST_OPTIONS.preset,
      grain: options.grain ?? DEFAULT_DUST_OPTIONS.grain,
      duration: options.duration ?? DEFAULT_DUST_OPTIONS.duration,
      ...(options.direction !== undefined ? { direction: options.direction } : {}),
      ...(options.origin !== undefined ? { origin: options.origin } : {}),
      ...(options.velocity !== undefined ? { velocity: options.velocity } : {}),
      ...(options.target !== undefined ? { target: options.target } : {}),
      ...(options.fixed !== undefined ? { fixed: options.fixed } : {}),
      ...(options.field !== undefined ? { field: options.field } : {}),
      ...(options.rows !== undefined ? { rows: options.rows } : {}),
      ...(options.n !== undefined ? { n: options.n } : {}),
    });

    onCaptured?.();

    return handle;
  } catch {
    return null;
  }
}

/**
 * Root provider for the `dissolve-ui` web grain engine.
 * Mount once in the root layout (`app/layout.tsx`). Automatically skips bursts when either
 * the explicit dashboard `animationsEnabled` setting is off.
 */
export function DissolveProvider({ children }: { children: ReactNode }) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  useEffect(() => {
    return () => {
      disposeEngine();
    };
  }, []);

  const playNode = useCallback(
    async (
      node: HTMLElement,
      options: DissolveOptions = {},
      onCaptured?: () => void,
    ): Promise<BurstHandle | null> => {
      if (!useIoTStore.getState().animationsEnabled || isDashboardMotionReduced()) {
        return null;
      }

      return dissolveElement(node, options, onCaptured);
    },
    [],
  );

  const value = useMemo<DissolveContextValue>(
    () => ({
      enabled: animationsEnabled,
      playNode,
    }),
    [animationsEnabled, playNode],
  );

  return <DissolveContext.Provider value={value}>{children}</DissolveContext.Provider>;
}

export interface UseDissolveReturn<T extends HTMLElement = HTMLDivElement> {
  /** Attach to the DOM element you want to snapshot and dissolve. */
  ref: RefObject<T | null>;
  /** True while the view is hidden during (and after, for exits) a dissolve burst. */
  dissolving: boolean;
  /** Snapshots the element, hides it, plays the dissolve effect, and resolves when grains finish. */
  dissolve: (options?: DissolveOptions) => Promise<void>;
  /** Cancels any active burst on this element. */
  cancel: () => void;
  /** Restores `dissolving` to `false` if the element remains mounted after an exit burst. */
  reset: () => void;
}

/**
 * Snapshots any React web element into grains that drift away on the wind (left edge first)
 * using the official `dissolve-ui` Dust engine.
 *
 * ```tsx
 * const { ref, dissolving, dissolve } = useDissolve();
 *
 * <div ref={ref} style={{ opacity: dissolving ? 0 : 1 }}>
 *   <Card />
 * </div>
 *
 * await dissolve({ preset: "dust", grain: 3, duration: 1500 });
 * ```
 */
export function useDissolve<T extends HTMLElement = HTMLDivElement>(): UseDissolveReturn<T> {
  const { playNode } = useDissolveContext();
  const ref = useRef<T | null>(null);
  const [dissolving, setDissolving] = useState(false);
  const activeHandleRef = useRef<BurstHandle | null>(null);
  const activePromiseRef = useRef<Promise<void> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      activeHandleRef.current?.cancel();
      activeHandleRef.current = null;
      activePromiseRef.current = null;
    };
  }, []);

  const cancel = useCallback(() => {
    activeHandleRef.current?.cancel();
    activeHandleRef.current = null;
    activePromiseRef.current = null;

    if (mountedRef.current) {
      setDissolving(false);
    }
  }, []);

  const reset = useCallback(() => {
    if (mountedRef.current) {
      setDissolving(false);
    }
  }, []);

  const dissolve = useCallback(
    async (options: DissolveOptions = {}): Promise<void> => {
      if (activePromiseRef.current) {
        return activePromiseRef.current;
      }

      const node = ref.current;

      if (!node) return;

      const isEnter = options.direction === "in";
      const keepHidden = options.keepHidden ?? !isEnter;

      const run = (async () => {
        const handle = await playNode(node, options, () => {
          if (mountedRef.current) {
            setDissolving(true);
          }
        });

        if (!handle) {
          if (mountedRef.current && !keepHidden) {
            setDissolving(false);
          }

          return;
        }

        activeHandleRef.current = handle;
        await handle.done;

        if (activeHandleRef.current === handle) {
          activeHandleRef.current = null;
        }

        if (mountedRef.current && !keepHidden) {
          setDissolving(false);
        }
      })().finally(() => {
        activePromiseRef.current = null;
      });

      activePromiseRef.current = run;

      return run;
    },
    [playNode],
  );

  return { ref, dissolving, dissolve, cancel, reset };
}
