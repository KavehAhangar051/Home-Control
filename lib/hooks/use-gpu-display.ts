"use client";

/**
 * @file lib/hooks/use-gpu-display.ts
 * @description Synchronizes live display `devicePixelRatio` (`--display-dpr` and DPR subscribers)
 * across monitor/zoom changes without allocating an eager WebGL2 probe context on startup.
 */

import { useEffect } from "react";
import { getDisplayDpr, notifyDisplayDprChange } from "@/lib/gpuDisplay";

function applyDisplayDprToRoot(dpr: number): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const dprStr = String(dpr);

  if (root.dataset["displayDpr"] !== dprStr) {
    root.dataset["displayDpr"] = dprStr;
  }

  root.style.setProperty("--display-dpr", dprStr);
}

/**
 * Observes native display DPR switches (e.g. moving window between 1080p & 4K monitors or zoom)
 * and updates `--display-dpr` + subscribed canvas surfaces with zero boot WebGL2 allocation.
 */
export function useGpuDisplayObserver(): void {
  useEffect(() => {
    if (typeof window === "undefined") return;

    let dprMediaQuery: MediaQueryList | null = null;
    let lastDpr = getDisplayDpr();

    const syncDpr = (broadcast: boolean) => {
      const nextDpr = broadcast ? notifyDisplayDprChange() : getDisplayDpr();
      lastDpr = nextDpr;
      applyDisplayDprToRoot(nextDpr);
    };

    const bindDprListener = () => {
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener("change", handleDprChange);
      }

      const dpr = window.devicePixelRatio || 1;
      dprMediaQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
      dprMediaQuery.addEventListener("change", handleDprChange);
    };

    const handleDprChange = () => {
      syncDpr(true);
      bindDprListener();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) return;
      const nextDpr = getDisplayDpr();

      if (nextDpr !== lastDpr) {
        syncDpr(true);
        bindDprListener();
      }
    };

    syncDpr(false);
    bindDprListener();

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      dprMediaQuery?.removeEventListener("change", handleDprChange);
    };
  }, []);
}
