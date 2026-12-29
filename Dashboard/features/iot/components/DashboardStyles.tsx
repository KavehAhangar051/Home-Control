"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { dispatchDashboardPageVisibility } from "@/lib/contracts/dashboardEvents";
import {
  applyDashboardFontToDocument,
  type DashboardFontId,
  DEFAULT_DASHBOARD_FONT,
} from "@/lib/fonts";
import { ensureDashboardPixelFont } from "@/lib/pixelFont";
import { computeThemeCssVariables, getStaticThemeRules } from "./styles/themeStyles";
import { getBaseStyles } from "./styles/baseStyles";
import { getUtilityStyles } from "./styles/utilityStyles";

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

function suppressTransitionsTemporarily() {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  root.classList.add("theme-switching");

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  });
}

function applyChangedCssVars(
  style: CSSStyleDeclaration,
  nextVars: Record<string, string>,
  appliedVars: Record<string, string>,
) {
  for (const [key, value] of Object.entries(nextVars)) {
    if (appliedVars[key] !== value) {
      style.setProperty(key, value);
      appliedVars[key] = value;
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
  darkBlackness = 70,
  lightWhiteness = 70,
  selectedFont = DEFAULT_DASHBOARD_FONT,
}: DashboardStylesProps) {
  const appliedVarsRef = useRef<Record<string, string>>({});
  const pendingRafRef = useRef<number | null>(null);
  const hasHydratedVarsRef = useRef(false);
  const metaThemeColorRef = useRef<Element | null>(null);
  const themePreset = usePreferencesStore((state) => state.themePreset);
  const themeOverrides = usePreferencesStore((state) => state.themeOverrides);
  const dashboardTheme = usePreferencesStore((state) => state.dashboardTheme);
  const headingScale = usePreferencesStore((state) => state.headingScale);
  const bodyScale = usePreferencesStore((state) => state.bodyScale);

  // Structural theme mode: applied on the root element so every dashboard
  // element inherits the theme's shape, type, canvas-texture and shadows.
  useEffect(() => {
    document.documentElement.dataset["theme"] = dashboardTheme;

    if (dashboardTheme === "pixel") {
      void ensureDashboardPixelFont();
    }
  }, [dashboardTheme]);

  // `selectedFont` is the single source of truth (hydrated from the persisted
  // preferences store and kept in sync across tabs). Never re-read storage here:
  // the legacy KV write is asynchronous/idle-scheduled, so reading it right after
  // a selection returned the previous font and immediately reverted the change.
  useEffect(() => {
    applyDashboardFontToDocument(selectedFont);
  }, [selectedFont]);

  useEffect(() => {
    const root = document.documentElement;

    const syncPageVisibility = () => {
      const isVisible = !document.hidden;
      root.dataset["pageHidden"] = String(!isVisible);
      dispatchDashboardPageVisibility(isVisible);
    };

    syncPageVisibility();
    document.addEventListener("visibilitychange", syncPageVisibility);

    return () => {
      document.removeEventListener("visibilitychange", syncPageVisibility);
      delete root.dataset["pageHidden"];
    };
  }, []);

  useEffect(() => {
    if (typeof CSS === "undefined" || !("registerProperty" in CSS)) return;

    const root = document.documentElement;
    root.dataset["accent4CycleSupported"] = "true";

    return () => {
      delete root.dataset["accent4CycleSupported"];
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
        headingScale,
        bodyScale,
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
      headingScale,
      bodyScale,
      themePreset,
      themeOverrides,
      dashboardTheme,
    ],
  );

  useLayoutEffect(() => {
    const root = document.documentElement;

    if (!hasHydratedVarsRef.current) {
      hasHydratedVarsRef.current = true;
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

      applyChangedCssVars(root.style, themeVars, appliedVarsRef.current);
    }
  }, [isDark, themeVars]);

  useEffect(() => {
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
  }, [themeVars]);

  // Only structural polarity rules are placed inside <style> so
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
    [
      isDark,
      dashboardTheme,
      animationsEnabled,
      accent4CycleEnabled,
      accent4,
      accent4Secondary,
      themePreset,
      themeOverrides.secondaryAccent,
    ],
  );

  return <style>{staticCss}</style>;
}

export default memo(DashboardStyles);
