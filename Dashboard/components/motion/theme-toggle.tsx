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
 * Android Chrome avoids document-wide View Transition snapshots because of the
 * affected WebView compositor path. A lightweight DOM overlay keeps theme changes
 * animated without capturing or cloning the dashboard surface.
 */
let activeAndroidThemeReveal: { element: HTMLDivElement; animation: Animation } | null = null;

function runAndroidThemeReveal(origin: string, oldThemeColor: string, blur: boolean): void {
  activeAndroidThemeReveal?.animation.cancel();
  activeAndroidThemeReveal?.element.remove();

  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    pointerEvents: "none",
    backgroundColor: oldThemeColor,
    clipPath: `circle(0% at ${origin})`,
    contain: "strict",
    willChange: "clip-path, filter, opacity",
  });
  document.body.appendChild(overlay);

  const blurRadius = blur ? (document.documentElement.dataset.perfTier === "lite" ? 4 : 8) : 0;
  const animation = overlay.animate(
    [
      {
        clipPath: `circle(0% at ${origin})`,
        filter: `blur(${blurRadius}px)`,
        opacity: blur ? 0.2 : 0.14,
      },
      { clipPath: `circle(150% at ${origin})`, filter: "blur(0px)", opacity: 0 },
    ],
    { duration: 700, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
  );
  activeAndroidThemeReveal = { element: overlay, animation };

  const cleanup = () => {
    overlay.remove();
    if (activeAndroidThemeReveal?.element === overlay) activeAndroidThemeReveal = null;
  };
  animation.onfinish = cleanup;
  animation.oncancel = cleanup;
}

export interface ThemeToggleProps
  extends Omit<
    ComponentPropsWithoutRef<typeof Toggle>,
    "children" | "onClick" | "onToggle" | "pressed" | "variant"
  > {
  /** Animation variant for the reveal. Default: "rectangle". */
  variant?: ThemeVariant;
  /** Origin direction for the reveal. Default: "bottom-up". */
  start?: RectStart;
  /** Custom CSS classes for the toggle icon. */
  iconClassName?: string;
  /** Optional click callback after toggle execution. */
  onToggle?: (newTheme: "light" | "dark") => void;
}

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

    // Android Chrome avoids document-wide snapshots but keeps a snapshot-free circular reveal.
    if (
      isAndroidChrome ||
      reduce ||
      typeof document === "undefined" ||
      !("startViewTransition" in document)
    ) {
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        const shouldAnimateAndroidCircle =
          isAndroidChrome && !reduce && (variant === "circle" || variant === "circle-blur");
        const bodyBackground = getComputedStyle(document.body).backgroundColor;
        const oldThemeColor =
          bodyBackground === "rgba(0, 0, 0, 0)"
            ? storeIsDark
              ? "#141415"
              : "#fafafa"
            : bodyBackground;
        const revealOrigin = originOverride || CIRCLE_ORIGIN[start];

        root.classList.add("theme-switching");
        applyThemeSynchronously(next);

        if (shouldAnimateAndroidCircle) {
          runAndroidThemeReveal(revealOrigin, oldThemeColor, variant === "circle-blur");
        }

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

/**
 * ThemeToggle button component rendering an interactive icon with View Transition reveals.
 */
function ThemeToggle({
  variant = "rectangle",
  start = "bottom-up",
  className,
  iconClassName,
  onToggle,
  ...rest
}: ThemeToggleProps) {
  const { isDark, mounted, toggle } = useThemeToggle({ variant, start });

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    let origin: string | undefined;

    if (variant === "circle" || variant === "circle-blur") {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.round(((rect.left + rect.width / 2) / window.innerWidth) * 100);
      const y = Math.round(((rect.top + rect.height / 2) / window.innerHeight) * 100);
      origin = `${x}% ${y}%`;
    }

    toggle(origin);
    onToggle?.(isDark ? "light" : "dark");
  };

  return (
    <Toggle
      pressed={isDark}
      aria-label={mounted && isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={handleClick}
      className={cn("flex items-center justify-center cursor-pointer select-none", className)}
      {...rest}
    >
      {mounted ? (
        <ActionSwapIcon
          value={isDark ? "dark" : "light"}
          animation="blur"
          className={iconClassName}
        >
          {isDark ? <Sun className={iconClassName} /> : <Moon className={iconClassName} />}
        </ActionSwapIcon>
      ) : (
        <span className={iconClassName} aria-hidden="true" />
      )}
    </Toggle>
  );
}
