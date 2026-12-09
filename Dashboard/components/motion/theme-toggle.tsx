"use client";

/**
 * @file components/motion/theme-toggle.tsx
 * @description Theme toggle component repainting the page through the View Transition API.
 * Supports rectangle, circle, and circle-blur animation variants.
 */

import { useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  CIRCLE_ORIGIN,
  RECT_FROM,
  type RectStart,
  type ThemeVariant,
  VT_CSS,
  VT_STYLE_ID,
} from "./theme-toggle-config";

export type { RectStart, ThemeVariant };

const emptySubscribe = () => () => {};

function syncMetaThemeColor(isDark: boolean) {
  const root = document.documentElement;
  const background = root.style.getPropertyValue("--bg-main").trim();
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');

  if (metaThemeColor) {
    metaThemeColor.setAttribute("content", background || (isDark ? "#141415" : "#f4f4f6"));
  }
}

/**
 * Custom hook to toggle theme using the View Transition API with configurable variants.
 *
 * @param {object} options - Options including variant and origin direction.
 * @returns {object} Controller object containing theme state and toggle function.
 */
export function useThemeToggle({
  variant,
  start = "bottom-up",
}: {
  variant?: ThemeVariant;
  start?: RectStart;
} = {}) {
  const preferredVariant = usePreferencesStore((state) => state.themeTransitionVariant);
  const activeVariant = variant ?? preferredVariant;
  const storeIsDark = useIoTStore((s) => s.isDark);
  const setIsDark = useIoTStore((s) => s.setIsDark);
  const reduce = useDashboardReducedMotion();

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (typeof document === "undefined") return;

    if (document.getElementById(VT_STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = VT_STYLE_ID;
    el.textContent = VT_CSS;
    document.head.appendChild(el);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.classList.toggle("dark", storeIsDark);
    root.classList.toggle("light", !storeIsDark);
    root.style.colorScheme = storeIsDark ? "dark" : "light";

    syncMetaThemeColor(storeIsDark);
  }, [storeIsDark]);

  const isDark = mounted ? storeIsDark : true;

  const applyThemeSynchronously = (next: "light" | "dark") => {
    const nextIsDark = next === "dark";

    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.classList.toggle("dark", nextIsDark);
      root.classList.toggle("light", !nextIsDark);
      root.style.colorScheme = next;

    }

    flushSync(() => {
      setIsDark(nextIsDark);
    });

    if (typeof document !== "undefined") {
      syncMetaThemeColor(nextIsDark);
    }
  };

  const toggle = () => {
    const next = isDark ? "light" : "dark";

    if (reduce || typeof document === "undefined" || !("startViewTransition" in document)) {
      setIsDark(next === "dark");

      return;
    }

    const root = document.documentElement;

    if (activeVariant === "rectangle") {
      root.style.setProperty("--beui-vt-from", RECT_FROM[start]);
      root.dataset.beuiVt = "rect";
    } else {
      const origin = CIRCLE_ORIGIN[start];
      root.style.setProperty("--beui-vt-origin", origin);
      root.dataset.beuiVt = activeVariant;
    }

    // SAFETY: startViewTransition existence was verified above in this method
    const docWithVT = document as Document & {
      startViewTransition(cb: () => void | Promise<void>): { finished: Promise<void> };
    };

    const vt = docWithVT.startViewTransition(() => {
      root.classList.add("theme-switching");
      applyThemeSynchronously(next);
    });

    vt.finished.finally(() => {
      root.removeAttribute("data-beui-vt");
      root.style.removeProperty("--beui-vt-from");
      root.style.removeProperty("--beui-vt-origin");
      root.classList.remove("theme-switching");
    });
  };

  return { isDark, mounted, toggle };
}
