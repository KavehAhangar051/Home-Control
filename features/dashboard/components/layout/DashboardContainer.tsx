"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import AudioInitializer from "@/components/AudioInitializer";
import DashboardBootSkeleton from "@/components/DashboardBootSkeleton";
import { AuthGate, useAuthStore, useUserPreferencesSync } from "@/features/auth";
import {
  DashboardStyles,
  useIoTStore,
  useMediaQuery,
  usePageVisibility,
  usePreferencesStore,
} from "@/features/iot";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import {
  useAndroidBackButtonBridge,
  useAndroidBackHandler,
} from "@/lib/capacitor/useAndroidBackButton";
import { useCrossTabSync } from "@/lib/hooks/use-cross-tab-sync";
import { useGpuDisplayObserver } from "@/lib/hooks/use-gpu-display";
import DashboardDrawers from "./DashboardDrawers";
import DashboardMain from "./DashboardMain";

const SIDEBAR_PLACEHOLDER_WIDTHS = ["w-24", "w-20", "w-28", "w-16"] as const;

function DashboardHeaderPlaceholder() {
  const isSidebarCollapsed = useIoTStore((s) => s.isSidebarCollapsed);

  return (
    <aside
      aria-hidden="true"
      className={`sticky top-0 z-20 hidden h-dvh shrink-0 flex-col overflow-hidden border-e border-sidebar-border bg-sidebar-bg transition-[width] duration-200 ease-out md:flex [&::-webkit-scrollbar]:hidden [scrollbar-width:none] ${isSidebarCollapsed ? "w-16 md:w-16" : "w-16 md:w-64"}`}
    >
      <div
        className={`flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border px-2 md:px-3 ${isSidebarCollapsed ? "justify-center" : "justify-between"}`}
      >
        {isSidebarCollapsed ? (
          <div className="size-9 rounded-lg bg-sidebar-hover/60" />
        ) : (
          <>
            <div className="h-6 w-28 rounded-md bg-sidebar-hover/60" />
            <div className="size-8 rounded-lg bg-sidebar-hover/60" />
          </>
        )}
      </div>

      <div className="custom-scrollbar flex min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-3 md:px-3">
        {SIDEBAR_PLACEHOLDER_WIDTHS.map((width) => (
          <div
            key={width}
            className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 ${isSidebarCollapsed ? "justify-center" : ""}`}
          >
            <div className="size-4 shrink-0 rounded bg-sidebar-hover/60" />
            {!isSidebarCollapsed && <div className={`h-3 rounded bg-sidebar-hover/45 ${width}`} />}
          </div>
        ))}
      </div>

      <div className="hidden shrink-0 flex-col justify-center gap-2 border-t border-sidebar-border px-2 py-2 md:flex md:px-3">
        <div className="h-10 w-full rounded-lg border border-sidebar-border bg-sidebar-hover/40" />
      </div>
    </aside>
  );
}

const DashboardHeader = dynamic(() => import("./DashboardHeader"), {
  loading: DashboardHeaderPlaceholder,
});

const CustomCursor = dynamic(
  () => import("@/components/custom-cursor").then((mod) => mod.CustomCursor),
  { ssr: false },
);

const SensorAnalyticsRecorder = dynamic(
  () => import("@/features/iot/public/SensorAnalyticsRecorder"),
  { ssr: false, loading: () => null },
);

const ScrollToTopButton = dynamic(() => import("../widgets/ScrollToTopButton"), {
  ssr: false,
});

const DeferredPlatformRuntime = dynamic(() => import("./DeferredPlatformRuntime"), {
  ssr: false,
});

function DashboardWorkspaceBackHandler() {
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.SUB_VIEW, activeWorkspaceView !== "home", () => {
    if (useIoTStore.getState().activeWorkspaceView === "home") return false;

    setActiveWorkspaceView("home");

    return true;
  });

  return null;
}

export default function DashboardContainer() {
  useGpuDisplayObserver();
  usePageVisibility();
  useCrossTabSync();
  useUserPreferencesSync();
  useAndroidBackButtonBridge();

  const session = useAuthStore((s) => s.session);
  const isRestoringSession = useAuthStore((s) => s.isCheckingStatus && !s.status);
  const initializeAuthStatus = useAuthStore((s) => s.initializeAuthStatus);

  const [isPostPaintReady, setIsPostPaintReady] = useState(false);
  const [hasFinePointer, setHasFinePointer] = useState(false);
  const isDesktopViewport = useMediaQuery("(min-width: 768px)");

  const isDrawerOrModalRequested = useIoTStore(
    (s) => s.isAutomationsMenuOpen || s.isAuxNodeModalOpen,
  );

  const accent3 = useIoTStore((s) => s.accent3);
  const accent4 = useIoTStore((s) => s.accent4);
  const accent4Secondary = usePreferencesStore((s) => s.accent4Secondary);
  const accent4CycleEnabled = usePreferencesStore((s) => s.accent4CycleEnabled);
  const isDark = useIoTStore((s) => s.isDark);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const darkBlackness = useIoTStore((s) => s.darkBlackness);
  const lightWhiteness = useIoTStore((s) => s.lightWhiteness);
  const selectedFont = useIoTStore((s) => s.selectedFont);
  const dashboardIconStyle = usePreferencesStore((s) => s.dashboardIconStyle);

  useEffect(() => {
    document.documentElement.dataset.dashboardIconStyle = dashboardIconStyle;
  }, [dashboardIconStyle]);

  useEffect(() => {
    void initializeAuthStatus();
  }, [initializeAuthStatus]);

  useEffect(() => {
    let cancelIdle: (() => void) | null = null;

    const rafId = window.requestAnimationFrame(() => {
      cancelIdle = scheduleIdleTask(() => {
        setHasFinePointer(window.matchMedia("(pointer: fine)").matches);
        setIsPostPaintReady(true);
      }, 2500);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      cancelIdle?.();
    };
  }, []);

  return (
    <>
      <DashboardWorkspaceBackHandler />
      <AudioInitializer />
      {session && isPostPaintReady && <SensorAnalyticsRecorder />}
      {session && isPostPaintReady && hasFinePointer && animationsEnabled && (
        <CustomCursor enabled={animationsEnabled} />
      )}
      <div className="style-nova bg-bg-main text-text-secondary min-h-dvh relative font-sans leading-relaxed selection:bg-accent3-medium selection:text-text-primary overflow-x-clip">
        <div>
          <DashboardStyles
            accent3={accent3}
            accent4={accent4}
            accent4Secondary={accent4Secondary}
            accent4CycleEnabled={accent4CycleEnabled}
            isDark={isDark}
            animationsEnabled={animationsEnabled}
            darkBlackness={darkBlackness}
            lightWhiteness={lightWhiteness}
            selectedFont={selectedFont}
          />

          {!session ? (
            isRestoringSession ? (
              <DashboardBootSkeleton />
            ) : (
              <AuthGate />
            )
          ) : (
            <>
              <a
                href="#dashboard-workspace-scroll"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[250] focus:rounded-xl focus:border focus:border-accent3 focus:bg-card-bg-solid focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-text-primary focus:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                پرش به محتوای اصلی
              </a>

              <div className="relative z-10 flex flex-row items-stretch w-full h-dvh overflow-hidden">
                {isDesktopViewport ? <DashboardHeader /> : <DashboardHeaderPlaceholder />}
                <div className="flex-1 min-w-0 flex flex-col justify-between w-full h-dvh overflow-hidden mx-auto">
                  <DashboardMain />
                </div>
              </div>

              {(isPostPaintReady || isDrawerOrModalRequested) && <DashboardDrawers />}
              {isPostPaintReady && <ScrollToTopButton />}
              {isPostPaintReady && <DeferredPlatformRuntime />}
            </>
          )}
        </div>
      </div>
    </>
  );
}
