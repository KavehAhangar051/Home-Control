"use client";

/**
 * @file components/motion/theme-toggle.tsx
 * @description Theme toggle component repainting the page through the View Transition API.
 * Supports rectangle, circle, circle-blur, and blinds animation variants.
 */

import { type ComponentPropsWithoutRef, useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { ActionSwapIcon } from "@/components/motion/action-swap";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Moon, Sun } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { cn } from "@/lib/utils";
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

/**
 * Custom hook to toggle theme using the View Transition API with configurable variants.
 *
 * @param {object} options - Options including variant and origin direction.
 * @returns {object} Controller object containing theme state and toggle function.
 */
export function useThemeToggle({
  variant = "rectangle",
  start = "bottom-up",
}: {
  variant?: ThemeVariant;
  start?: RectStart;
} = {}) {
  const storeIsDark = useIoTStore((s) => s.isDark);
  const setIsDark = useIoTStore((s) => s.setIsDark);
  const reduce = useDashboardReducedMotion();
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";

  const isAndroidChrome =
    /Android/i.test(userAgent) &&
    /Chrome\/[\d.]+/i.test(userAgent) &&
    !/(EdgA|OPR|SamsungBrowser|MiuiBrowser)/i.test(userAgent);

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

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');

    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", storeIsDark ? "#141415" : "#fafafa");
    }
  }, [storeIsDark]);

  const isDark = mounted ? storeIsDark : true;

  const applyThemeSynchronously = (next: "light" | "dark") => {
    const nextIsDark = next === "dark";

    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.classList.toggle("dark", nextIsDark);
      root.classList.toggle("light", !nextIsDark);
      root.style.colorScheme = next;

      const metaThemeColor = document.querySelector('meta[name="theme-color"]');

      if (metaThemeColor) {
        metaThemeColor.setAttribute("content", nextIsDark ? "#141415" : "#fafafa");
      }
    }

    flushSync(() => {
      setIsDark(nextIsDark);
    });
  };

  const toggle = (originOverride?: string) => {
    const next = isDark ? "light" : "dark";

    // Android Chrome uses the direct theme update to avoid full-viewport native snapshots.
    if (
      isAndroidChrome ||
      reduce ||
      typeof document === "undefined" ||
      !("startViewTransition" in document)
    ) {
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        root.classList.add("theme-switching");
        applyThemeSynchronously(next);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => root.classList.remove("theme-switching"));
        });
      } else {
        setIsDark(next === "dark");
      }

      return;
    }

    const root = document.documentElement;

    if (variant === "rectangle") {
      root.style.setProperty("--beui-vt-from", RECT_FROM[start]);
      root.dataset.beuiVt = "rect";
    } else if (variant === "blinds") {
      root.dataset.beuiVt = "blinds";
    } else {
      const origin = originOverride || CIRCLE_ORIGIN[start];
      root.style.setProperty("--beui-vt-origin", origin);
      root.dataset.beuiVt = variant;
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
      root.classList.remove("theme-switching");
    });
  };

  return { isDark, mounted, toggle };
}

