"use client";

import { BellDot, Home } from "@/components/ui/dashboard-direct-icons";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/reui/breadcrumb";
import { resolveSettingsTabId } from "@/features/dashboard/navigation";
import { useBridgeAuthUser, useIoTStore, useMediaQuery } from "@/features/iot";
import MobileStatusSummary from "./MobileStatusSummary";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import { filterVisibleBridgeGroups } from "@/lib/authSessionBridge";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import versionMetadata from "@/version.json";
import BleConnectionControl from "./BleConnectionControl";

const DashboardBreadcrumbTrail = dynamic(() => import("./DashboardBreadcrumbTrail"), {
  loading: () => null,
});

const GroupFilterSelector = dynamic(() => import("@/components/MasterHeader/GroupFilterSelector"), {
  loading: () => null,
});

const ThemeToggle = dynamic(
  () => import("@/components/layout/theme-toggle").then((mod) => mod.ThemeToggle),
  { loading: () => null },
);

export default function DashboardBreadcrumb() {
  const isDesktopViewport = useMediaQuery("(min-width: 768px)");
  const isWideDesktopViewport = useMediaQuery("(min-width: 1280px)");
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const activeView = useIoTStore((s) => s.activeWorkspaceView);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const [availableUpdate, setAvailableUpdate] = useState<string | null>(null);

  useEffect(() => {
    // Web/GitHub Pages always serves the live deployment; automatic background OTA
    // release polling is only needed inside Capacitor native bundles and avoids
    // unauthenticated GitHub API rate-limit errors in web browsers.
    if (!isCapacitorNativePlatform()) return;

    let mounted = true;
    let activeTimeoutCleanup: (() => void) | null = null;

    const checkOnce = async () => {
      const [
        { fetchLatestOtaRelease, normalizeLegacyDashboardVersion },
        { compareSemVer },
        { getCapacitorUpdater },
        { createTimeoutSignal },
      ] = await Promise.all([
        import("@/features/settings/public/OtaReleaseService"),
        import("@/lib/versioning/semver"),
        import("@/features/settings/public/CapacitorUpdaterBridge"),
        import("@/lib/resilience"),
      ]);

      if (!mounted) return;

      const timeoutHandle = createTimeoutSignal(15000);
      activeTimeoutCleanup = timeoutHandle.cleanup;

      const latest = await (async () => {
        try {
          return await fetchLatestOtaRelease(timeoutHandle.signal);
        } finally {
          timeoutHandle.cleanup();
          activeTimeoutCleanup = null;
        }
      })();

      if (!latest || !mounted) return;

      let installedVersion = versionMetadata.dashboard;

      const updater = getCapacitorUpdater();

      const current = await Promise.race([
        updater.current(),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
      ]).catch(() => null);

      const activeBundleVersion = current?.bundle?.version;

      if (activeBundleVersion && activeBundleVersion !== "builtin") {
        installedVersion = activeBundleVersion;
      } else {
        const builtin = await Promise.race([
          updater.getBuiltinVersion(),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000)),
        ]).catch(() => null);

        installedVersion = builtin?.version || installedVersion;
      }

      const comparableInstalledVersion = normalizeLegacyDashboardVersion(installedVersion);

      const comparison = comparableInstalledVersion
        ? compareSemVer(latest.version, comparableInstalledVersion)
        : null;

      if (mounted && comparison !== null && comparison > 0) {
        setAvailableUpdate(latest.version);
      }
    };

    const cancelIdle = scheduleIdleTask(() => {
      void checkOnce().catch(() => {
        // Update discovery is non-blocking; the Updates tab remains available manually.
      });
    }, 3500);

    return () => {
      mounted = false;
      activeTimeoutCleanup?.();
      cancelIdle();
    };
  }, []);

  const {
    groupsOrder,
    segments,
    compositeDevices,
    selectedGroupFilter,
    setSelectedGroupFilter,
    animationsEnabled,
  } = useIoTStore(
    useShallow((s) => ({
      groupsOrder: s.groupsOrder,
      segments: s.segments,
      compositeDevices: s.compositeDevices,
      selectedGroupFilter: s.selectedGroupFilter,
      setSelectedGroupFilter: s.setSelectedGroupFilter,
      animationsEnabled: s.animationsEnabled,
    })),
  );

  const visibleGroups = useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, compositeDevices, groupsOrder, segments],
  );

  const hasQuickGroupFilter =
    activeView === "home" &&
    segments.length + compositeDevices.length > 0 &&
    visibleGroups.length > 0;

  return (
    <header
      dir="rtl"
      style={{ contain: "style" }}
      className="@container/dashboard-header relative z-30 flex w-full shrink-0 flex-col border-b border-sidebar-border bg-sidebar-bg pt-[env(safe-area-inset-top,0px)] workspace-gutter [backface-visibility:hidden]"
    >
      <div className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 @sm/dashboard-header:min-h-14 @sm/dashboard-header:flex-nowrap @sm/dashboard-header:gap-3">
        <Breadcrumb dir="rtl" className="relative z-10 min-w-0 flex-1">
          <BreadcrumbList className="min-w-0 flex-wrap gap-1.5 text-sm text-sidebar-muted @sm/dashboard-header:gap-2">
            <BreadcrumbItem className="hidden @sm/dashboard-header:inline-flex">
              <button
                type="button"
                onClick={() => setActiveWorkspaceView("home")}
                aria-current={activeView === "home" ? "page" : undefined}
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-medium text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <Home className="size-4 shrink-0" aria-hidden="true" />
                <span>خانه</span>
              </button>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden text-sidebar-muted opacity-60 @sm/dashboard-header:inline-flex" />
            {activeView === "home" ? (
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-semibold text-sidebar-text sm:px-2">
                  <Home className="size-4 shrink-0 text-accent3" aria-hidden="true" />
                  <span className="truncate">داشبورد خانه</span>
                  {!isDesktopViewport &&
                    workspaceDisplayMode !== "canvas" &&
                    workspaceDisplayMode !== "spatial" && <MobileStatusSummary />}
                </BreadcrumbPage>
              </BreadcrumbItem>
            ) : (
              <DashboardBreadcrumbTrail activeView={activeView} />
            )}
          </BreadcrumbList>
        </Breadcrumb>

        {isWideDesktopViewport && hasQuickGroupFilter && (
          <div className="hidden min-w-0 flex-1 items-center justify-center px-2 xl:flex">
            <GroupFilterSelector
              groupsOrder={groupsOrder}
              selectedGroupFilter={selectedGroupFilter}
              setSelectedGroupFilter={setSelectedGroupFilter}
              animationsEnabled={animationsEnabled}
              isCompact
            />
          </div>
        )}

        <div className="relative z-10 flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5 @sm/dashboard-header:gap-2">
          {availableUpdate && (
            <button
              type="button"
              onClick={() => {
                setActiveSettingsTab(resolveSettingsTabId("updates", isAndroidNative));
                setActiveWorkspaceView("settings");
              }}
              aria-label={`نسخه جدید داشبورد ${availableUpdate} در دسترس است؛ مشاهده به‌روزرسانی‌ها`}
              className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-accent3/40 bg-accent3/10 px-2.5 py-2 text-xs font-semibold text-accent3 transition-colors hover:bg-accent3/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @sm/dashboard-header:gap-2 @sm/dashboard-header:px-3"
            >
              <BellDot className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden @sm/dashboard-header:inline">نسخه جدید</span>
              <span dir="ltr" className="tabular-nums">
                {availableUpdate}
              </span>
            </button>
          )}
          <BleConnectionControl />
          {activeView === "home" && !isDesktopViewport && <ThemeToggle touchTarget />}
        </div>
      </div>

      {isDesktopViewport && !isWideDesktopViewport && hasQuickGroupFilter && (
        <div className="hidden w-full items-center justify-center border-t border-sidebar-border/70 py-1.5 md:flex xl:hidden">
          <GroupFilterSelector
            groupsOrder={groupsOrder}
            selectedGroupFilter={selectedGroupFilter}
            setSelectedGroupFilter={setSelectedGroupFilter}
            animationsEnabled={animationsEnabled}
          />
        </div>
      )}
    </header>
  );
}
