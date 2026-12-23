"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ConnectivityBanner } from "@/components/connectivity/ConnectivityBanner";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { filterFooterMacros } from "@/features/dashboard/components/widgets/MacroSidebar/macro-visibility";
import {
  useDashboardActions,
  useDashboardStatus,
} from "@/features/dashboard/context/DashboardContext";
import { useBridgeAuthUser, useIoTStore, useMediaQuery } from "@/features/iot";
import { canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { setPortalTarget } from "@/lib/hooks/use-portal-target";
import DashboardBreadcrumb from "./DashboardBreadcrumb";
import DashboardWorkspace from "./DashboardWorkspace";

const TinyAsrLiveBridgeHost = createRetryableLazy(
  () => import("@/features/iot/public/TinyAsrLiveBridgeHost"),
  { clientOnly: true },
);

const LowDataModeBanner = dynamic(() => import("@/features/iot/public/LowDataModeBanner"), {
  loading: () => null,
});

const MOBILE_DOCK_PLACEHOLDER_ITEMS = [0, 1, 2, 3, 4] as const;

function MobileDockNavPlaceholder() {
  return (
    <nav
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-2 min-[360px]:px-3 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="relative flex h-13 min-[360px]:h-14 max-w-[calc(100vw-1rem)] min-[360px]:max-w-[calc(100vw-1.5rem)] items-center justify-between gap-0.5 min-[360px]:gap-1 overflow-hidden rounded-[24px] min-[360px]:rounded-[26px] border border-border-color bg-card-bg-solid px-1 min-[360px]:px-2 py-1.5 shadow-2xl md:bg-card-bg-solid/95 md:backdrop-blur-xl">
        {MOBILE_DOCK_PLACEHOLDER_ITEMS.map((item) => (
          <div
            key={item}
            className="h-10 w-9 min-[360px]:size-11 shrink-0 rounded-[16px] min-[360px]:rounded-[18px] bg-sidebar-hover/55"
          />
        ))}
        <div className="mx-0.5 min-[360px]:mx-1 h-6 w-px shrink-0 bg-border-color/70" />
        <div className="h-10 w-9 min-[360px]:size-11 shrink-0 rounded-[16px] min-[360px]:rounded-[18px] bg-sidebar-hover/55" />
      </div>
    </nav>
  );
}

const MobileDockNav = dynamic(() => import("./MobileDockNav"), {
  loading: MobileDockNavPlaceholder,
});

const MacroSidebar = dynamic(() => import("@/features/dashboard/components/widgets/MacroSidebar"), {
  loading: () => null,
});

const ThemeToggle = dynamic(
  () => import("@/components/layout/theme-toggle").then((mod) => mod.ThemeToggle),
  { loading: () => null },
);

function DesktopMacroSidebarSlot() {
  const macros = useIoTStore((s) => s.macros);
  const hasVisibleMacros = useMemo(() => filterFooterMacros(macros).length > 0, [macros]);

  if (!hasVisibleMacros) return null;

  return <MacroSidebar compact dropup className="pointer-events-auto" />;
}

const registerFooterCenterPortal = (node: HTMLDivElement | null) => {
  setPortalTarget("dashboard-footer-center", node);
};

function resolveScrollContainerClass(params: {
  activeWorkspaceView: string;
  workspaceDisplayMode: string;
  activeAutomationsTab: string;
  hasOrLoadingContent: boolean;
}): string {
  const { activeWorkspaceView, workspaceDisplayMode, activeAutomationsTab, hasOrLoadingContent } =
    params;

  const isHomeCanvas =
    activeWorkspaceView === "home" &&
    (workspaceDisplayMode === "canvas" || workspaceDisplayMode === "spatial") &&
    hasOrLoadingContent;

  const isWorkflowCanvas =
    activeWorkspaceView === "automations" && activeAutomationsTab === "workflows";

  if (isHomeCanvas || isWorkflowCanvas) {
    return "overflow-clip overscroll-none gap-0 p-0";
  }

  const isTrellisActive =
    activeWorkspaceView === "home" && workspaceDisplayMode === "trellis" && hasOrLoadingContent;

  if (isTrellisActive) {
    return "overflow-hidden gap-3 p-2 pb-(--workspace-dock-clearance) md:p-4";
  }

  return "overflow-x-hidden overflow-y-auto overscroll-y-contain workspace-gutter gap-fluid-md pt-fluid-md pb-(--workspace-dock-clearance) md:pb-fluid-md";
}

function shouldDisplayHomeBanner(params: {
  activeWorkspaceView: string;
  hasSegments: boolean;
  lowDataMode: boolean;
  manualSaveMode: boolean;
  unsavedChangesCount: number;
}): boolean {
  if (params.activeWorkspaceView !== "home" || !params.hasSegments) {
    return false;
  }

  return params.lowDataMode || (params.manualSaveMode && params.unsavedChangesCount > 0);
}

export default function DashboardMain() {
  const [shouldLoadMobileDock, setShouldLoadMobileDock] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const syncViewport = () => setShouldLoadMobileDock(mediaQuery.matches);

    syncViewport();
    mediaQuery.addEventListener("change", syncViewport);

    return () => mediaQuery.removeEventListener("change", syncViewport);
  }, []);
  const { isCheckingCloudConfig } = useDashboardStatus();
  const { refetchIot, triggerCloudflarePush } = useDashboardActions();
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);

  const hasSegments = useIoTStore((s) => s.segments.length > 0 || s.compositeDevices.length > 0);

  const lowDataMode = useIoTStore((s) => s.lowDataMode);
  const manualSaveMode = useIoTStore((s) => s.manualSaveMode);
  const unsavedChangesCount = useIoTStore((s) => s.unsavedChangesCount);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);

  const hasOrLoadingContent = isCheckingCloudConfig || hasSegments;

  const scrollModeClass = resolveScrollContainerClass({
    activeWorkspaceView,
    workspaceDisplayMode,
    activeAutomationsTab,
    hasOrLoadingContent,
  });

  const showBanner = shouldDisplayHomeBanner({
    activeWorkspaceView,
    hasSegments,
    lowDataMode,
    manualSaveMode,
    unsavedChangesCount,
  });

  return (
    <>
      <DashboardBreadcrumb />

      <main
        id="dashboard-workspace-scroll"
        tabIndex={-1}
        className={`@container/workspace custom-scrollbar flex-1 min-h-0 min-w-0 flex flex-col w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset ${scrollModeClass}`}
      >
        {showBanner && (
          <LowDataModeBanner
            lowDataMode={lowDataMode}
            animationsEnabled={animationsEnabled}
            refetchIot={refetchIot}
            manualSaveMode={manualSaveMode}
            unsavedChangesCount={unsavedChangesCount}
            triggerCloudflarePush={triggerCloudflarePush}
          />
        )}

        {activeWorkspaceView !== "analytics" && (
          <div className="px-4 pt-3 sm:px-6">
            <ConnectivityBanner />
          </div>
        )}

        <DashboardWorkspace />
      </main>

      <footer
        dir="rtl"
        style={{ contain: "style" }}
        className="relative z-30 hidden h-14 w-full shrink-0 items-center justify-end border-t border-sidebar-border bg-sidebar-bg workspace-gutter [backface-visibility:hidden] md:flex"
      >
        {isDesktop && (
          <>
            <div
              id="dashboard-footer-center"
              ref={registerFooterCenterPortal}
              className="pointer-events-none absolute inset-0 flex items-center justify-center px-14"
            >
              <DesktopMacroSidebarSlot />
            </div>
            <ThemeToggle />
          </>
        )}
      </footer>

      {isAndroidNative && canUseVoice && <TinyAsrLiveBridgeHost />}

      {shouldLoadMobileDock ? <MobileDockNav /> : <MobileDockNavPlaceholder />}
    </>
  );
}
