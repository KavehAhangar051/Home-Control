"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  applyDashboardFontToDocument,
  type DashboardFontId,
  DEFAULT_DASHBOARD_FONT,
  getStoredDashboardFont,
} from "@/lib/fonts";
import { ensureDashboardPixelFont } from "@/lib/pixelFont";
import {
  computeThemeCssVariables,
  getBaseStyles,
  getStaticThemeRules,
  getUtilityStyles,
} from "./styles";

interface DashboardStylesProps {
  accent3: string;
  accent4: string;
  accent4Secondary: string;
  accent4CycleEnabled: boolean;
  isDark: boolean;
  animationsEnabled: boolean;
  darkBlackness?: number;
  lightWhiteness?: number;
  selectedFont?: DashboardFontId;
}

const DASHBOARD_PAGE_VISIBILITY_EVENT = "dashboard:pagevisibilitychange";

function suppressTransitionsTemporarily() {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  root.classList.add("theme-switching");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  });
}

function applyChangedCssVars(
  rootStyle: CSSStyleDeclaration,
  nextVars: Record<string, string>,
  appliedCache: Record<string, string>,
): void {
  for (const key in nextVars) {
    if (Object.hasOwn(nextVars, key)) {
      const value = nextVars[key];

      if (appliedCache[key] !== value) {
        rootStyle.setProperty(key, value);
        appliedCache[key] = value;
      }
    }
  }
}

function DashboardStyles({
  accent3,
  accent4,
  accent4Secondary,
  accent4CycleEnabled,
  isDark,
  animationsEnabled,
  darkBlackness,
  lightWhiteness,
  selectedFont = DEFAULT_DASHBOARD_FONT,
}: DashboardStylesProps) {
  const prevIsDarkRef = useRef(isDark);
  const appliedVarsRef = useRef<Record<string, string>>({});
  const pendingRafRef = useRef<number | null>(null);
  const hasHydratedVarsRef = useRef(false);
  const metaThemeColorRef = useRef<Element | null>(null);
  const themePreset = usePreferencesStore((state) => state.themePreset);
  const themeOverrides = usePreferencesStore((state) => state.themeOverrides);
  const dashboardTheme = usePreferencesStore((state) => state.dashboardTheme);

  // Structural theme mode: applied on the root element so every dashboard
  // element inherits the theme's shape, type, canvas-texture and shadows.
  useEffect(() => {
    document.documentElement.dataset.theme = dashboardTheme;

    if (dashboardTheme === "pixel") {
      void ensureDashboardPixelFont();
    }
  }, [dashboardTheme]);

  useEffect(() => {
    const storedFont = getStoredDashboardFont();

    if (storedFont !== DEFAULT_DASHBOARD_FONT) {
      useIoTStore.getState().setSelectedFont(storedFont);
    } else {
      applyDashboardFontToDocument(DEFAULT_DASHBOARD_FONT);
    }
  }, []);

  useEffect(() => {
    applyDashboardFontToDocument(selectedFont);
  }, [selectedFont]);

  useEffect(() => {
    const root = document.documentElement;

    const syncPageVisibility = () => {
      const isVisible = !document.hidden;
      root.dataset.pageHidden = String(!isVisible);
      document.dispatchEvent(
        new CustomEvent(DASHBOARD_PAGE_VISIBILITY_EVENT, { detail: isVisible }),
      );
    };

    syncPageVisibility();
    document.addEventListener("visibilitychange", syncPageVisibility);

    return () => {
      document.removeEventListener("visibilitychange", syncPageVisibility);
      delete root.dataset.pageHidden;
    };
  }, []);

  useEffect(() => {
    if (typeof CSS === "undefined" || !("registerProperty" in CSS)) return;

    const root = document.documentElement;
    root.dataset.accent4CycleSupported = "true";

    return () => {
      delete root.dataset.accent4CycleSupported;
    };
  }, []);

  useEffect(() => {
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => suppressTransitionsTemporarily();
    mql.addEventListener("change", handleChange);

    return () => mql.removeEventListener("change", handleChange);
  }, []);

  const themeVars = useMemo(
    () =>
      computeThemeCssVariables({
        accent3,
        accent4,
        accent4Secondary,
        isDark,
        darkBlackness,
        lightWhiteness,
        selectedFont,
        themePreset,
        themeOverrides,
        themeMode: dashboardTheme,
      }),
    [
      accent3,
      accent4,
      accent4Secondary,
      isDark,
      darkBlackness,
      lightWhiteness,
      selectedFont,
      themePreset,
      themeOverrides,
      dashboardTheme,
    ],
  );

  useLayoutEffect(() => {
    if (typeof document === "undefined") return;

    const polarityChanged = prevIsDarkRef.current !== isDark;

    if (polarityChanged) {
      prevIsDarkRef.current = isDark;
      suppressTransitionsTemporarily();
    }

    // Apply synchronously on first paint and dark/light switches (zero visual flash);
    // coalesce rapid slider/color-picker drags to a single animation frame.
    if (!hasHydratedVarsRef.current || polarityChanged) {
      hasHydratedVarsRef.current = true;
      const root = document.documentElement;
      root.classList.toggle("dark", isDark);
      root.classList.toggle("light", !isDark);
      root.style.colorScheme = isDark ? "dark" : "light";

      if (!metaThemeColorRef.current?.isConnected) {
        metaThemeColorRef.current = document.querySelector('meta[name="theme-color"]');
      }

      if (metaThemeColorRef.current) {
        metaThemeColorRef.current.setAttribute(
          "content",
          themeVars["--bg-main"] || (isDark ? "#141415" : "#fafafa"),
        );
      }

      if (pendingRafRef.current !== null) {
        cancelAnimationFrame(pendingRafRef.current);
        pendingRafRef.current = null;
      }

      applyChangedCssVars(root.style, themeVars, appliedVarsRef.current);

      return;
    }

    if (pendingRafRef.current !== null) {
      cancelAnimationFrame(pendingRafRef.current);
    }

    pendingRafRef.current = requestAnimationFrame(() => {
      pendingRafRef.current = null;

      if (!metaThemeColorRef.current?.isConnected) {
        metaThemeColorRef.current = document.querySelector('meta[name="theme-color"]');
      }

      if (metaThemeColorRef.current && themeVars["--bg-main"]) {
        metaThemeColorRef.current.setAttribute("content", themeVars["--bg-main"]);
      }

      applyChangedCssVars(document.documentElement.style, themeVars, appliedVarsRef.current);
    });

    return () => {
      if (pendingRafRef.current !== null) {
        cancelAnimationFrame(pendingRafRef.current);
        pendingRafRef.current = null;
      }
    };
  }, [isDark, themeVars]);

  // Structural CSS only depends on dark/light polarity and animationsEnabled —
  // dragging darkness/whiteness/accent sliders never triggers <style> re-parsing.
  const staticCss = useMemo(
    () =>
      `${getBaseStyles(isDark)}${getStaticThemeRules(isDark, dashboardTheme)}${getUtilityStyles({
        isDark,
        animationsEnabled,
        accent4CycleEnabled:
          themePreset === "custom" &&
          !themeOverrides.secondaryAccent &&
          accent4CycleEnabled &&
          accent4 !== accent4Secondary,
      })}`,
    [isDark, dashboardTheme, animationsEnabled, accent4CycleEnabled, accent4, accent4Secondary],
  );

  return <style>{staticCss}</style>;
}

export default memo(DashboardStyles);
