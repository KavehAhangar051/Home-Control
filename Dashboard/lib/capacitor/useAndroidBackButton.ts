"use client";

import { useEffect, useRef } from "react";
import {
  type AndroidBackHandler,
  type AndroidBackPriority,
  dispatchAndroidBackPress,
  registerAndroidBackHandler,
} from "./androidBackNavigation";
import { isAndroidNativePlatform } from "./runtime";

/**
 * Registers a layered handler for the Android hardware Back button / system back gesture.
 * Completely inactive when `active` is false; cleans up idempotently on close or unmount.
 */
export function useAndroidBackHandler(
  priority: AndroidBackPriority,
  active: boolean,
  handler: AndroidBackHandler,
): void {
  const handlerRef = useRef<AndroidBackHandler>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return;

    return registerAndroidBackHandler(priority, () => handlerRef.current());
  }, [active, priority]);
}

function isRootDashboardPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "");

  return normalized === "" || normalized === "/Home-Control-Dashboard";
}

/**
 * Bridges Capacitor's native `@capacitor/app` `backButton` event into the layered back stack.
 * Safe no-op on desktop/mobile web browsers; cleans up its native listener on unmount even if
 * unmount races ahead of the dynamic `@capacitor/app` import.
 */
export function useAndroidBackButtonBridge(): void {
  useEffect(() => {
    if (!isAndroidNativePlatform()) return;

    let isDisposed = false;
    let activeListener: { remove: () => Promise<void> } | null = null;

    void import("@capacitor/app")
      .then(async ({ App }) => {
        if (isDisposed) return;

        const listener = await App.addListener("backButton", ({ canGoBack }) => {
          const canNavigateRouteBack =
            typeof window !== "undefined" &&
            canGoBack &&
            window.history.length > 1 &&
            !isRootDashboardPath(window.location.pathname);

          void dispatchAndroidBackPress({
            canGoBack: canNavigateRouteBack,
            historyBack: () => {
              if (typeof window !== "undefined") {
                window.history.back();
              }
            },
            minimizeApp: () => App.minimizeApp(),
            exitApp: () => App.exitApp(),
          });
        });

        if (isDisposed) {
          void listener.remove();

          return;
        }

        activeListener = listener;
      })
      .catch(() => {
        // Capacitor App plugin unavailable outside the native Android shell.
      });

    return () => {
      isDisposed = true;

      if (activeListener) {
        const listenerToRemove = activeListener;
        activeListener = null;
        void listenerToRemove.remove();
      }
    };
  }, []);
}
