"use client";

import dynamic from "next/dynamic";
import React, { useEffect, useMemo } from "react";
import { PageTransition } from "@/components/animate-ui/primitives/effects/page-transition";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { canAccessWorkspaceView, filterVisibleGroupsForUser, useAuthStore } from "@/features/auth";
import { filterVisibleMacros } from "@/features/dashboard/components/widgets/MacroSidebar/macro-visibility";
import {
  useDashboardActions,
  useDashboardStatus,
} from "@/features/dashboard/context/DashboardContext";
import type { Macro, WorkspaceDisplayMode } from "@/features/iot";
import {
  useBridgeAuthUser,
  useIoTStore,
  usePreferencesStore,
  WorkspaceSkeleton,
} from "@/features/iot";
import { useWorkspaceSwipe } from "../../hooks/useWorkspaceSwipe";
import { scheduleFrequentWorkspacePrefetch } from "./preloadWorkspaceSection";
import {
  DataTableSkeleton,
  ProfilePageSkeleton,
  StatsRowSkeleton,
  WorkspaceSectionSkeleton,
} from "./WorkspaceSectionSkeletons";

const WORKSPACE_VIEW_ORDER = [
  "home",
  "easy_setup",
  "analytics",
  "modules",
  "lighting",
  "automations",
  "settings",
  "users",
  "profile",
] as const;

const IoTWorkspace = dynamic(() => import("@/features/iot/public/IoTWorkspace"), {
  ssr: false,
  loading: () => <WorkspaceSectionSkeleton />,
});

// Keep the first-visit welcome content server-rendered so the page's primary
// content is available before the dashboard client bundle hydrates.
const WelcomePortal = dynamic(() => import("@/features/iot/public/WelcomePortal"));

const SensorAnalyticsWorkspace = dynamic(
  () => import("@/features/iot/public/SensorAnalyticsWorkspace"),
  {
    ssr: false,
    loading: () => <StatsRowSkeleton />,
  },
);

const ProfileWorkspace = createRetryableLazy(
  () => import("@/components/MasterHeader/ProfileWidget/ProfileWorkspace"),
  {
    clientOnly: true,
    loading: <ProfilePageSkeleton />,
    fallbackTitle: "خطا در بارگذاری پروفایل",
    fallbackDescription: "بارگذاری بخش پروفایل ناموفق بود. دوباره وارد این بخش شو.",
  },
);

/** `UsersManagementWorkspace` takes no props; the lazy wrapper still needs a props type. */
type UsersManagementWorkspaceProps = Record<never, never>;

const UsersManagementWorkspace = createRetryableLazy<UsersManagementWorkspaceProps>(
  () =>
    import("@/features/auth").then((mod) => ({
      default: mod.UsersManagementWorkspace,
    })),
  {
    clientOnly: true,
    loading: <DataTableSkeleton />,
    fallbackTitle: "خطا در بارگذاری مدیریت کاربران",
    fallbackDescription: "بارگذاری بخش مدیریت کاربران ناموفق بود. دوباره وارد این بخش شو.",
  },
);

const WorkspaceSection = createRetryableLazy(() => import("./WorkspaceSection"), {
  clientOnly: true,
  loading: <WorkspaceSectionSkeleton />,
  fallbackTitle: "خطا در بارگذاری این بخش",
  fallbackDescription:
    "دریافت فایل این بخش ناموفق بود. مشکل شبکه را برطرف کن و دوباره تلاش کن؛ نیازی به بارگذاری مجدد داشبورد نیست.",
});

function preloadWorkspaceEngine(mode: WorkspaceDisplayMode) {
  if (mode === "trellis") {
    void import("@/features/iot/public/TrellisWorkspace").catch(() => undefined);
  } else if (mode === "canvas") {
    void import("@/features/iot/public/CanvasWorkspace").catch(() => undefined);
  } else if (mode === "spatial") {
    void import("@/features/iot/public/SpatialWorkspace").catch(() => undefined);
  } else {
    void import("@/features/iot/public/DndGridWorkspace").catch(() => undefined);
  }
}

interface HomeWorkspaceMainContentProps {
  isCheckingCloudConfig: boolean;
  isTrellisMode: boolean;
  workspaceDisplayMode: WorkspaceDisplayMode;
  segmentsLength: number;
  groupsCols: number;
  groupsOrder: string[];
  selectedGroupFilter: string | null;
  animationsEnabled: boolean;
  workspaceMacros: Macro[];
  handleExecuteMacro: (macro: Macro) => void;
}

const HomeWorkspaceMainContent = React.memo(function HomeWorkspaceMainContent({
  isCheckingCloudConfig,
  isTrellisMode,
  workspaceDisplayMode,
  segmentsLength,
  groupsCols,
  groupsOrder,
  selectedGroupFilter,
  animationsEnabled,
  workspaceMacros,
  handleExecuteMacro,
}: HomeWorkspaceMainContentProps) {
  const {
    handleGroupColsChange,
    handleAddPlaceholder,
    handleRemoveGroup,
    handleRemoveSegment,
    handleTogglePin,
    handleSetPinState,
    handleUpdateSegmentMode,
    handleUpdateSegmentAutoOff,
    handleUpdateSegmentRule,
    handleSetupPlaceholder,
  } = useDashboardActions();

  const activeSegmentId = useIoTStore((s) => s.activeSegmentId);
  const activeGroupId = useIoTStore((s) => s.activeGroupId);
  const groupConfigs = useIoTStore((s) => s.groupConfigs);

  if (isCheckingCloudConfig && segmentsLength === 0) {
    return (
      <div className={`w-full flex flex-col gap-4 ${isTrellisMode ? "flex-1 min-h-0 h-full" : ""}`}>
        <WorkspaceSkeleton
          groupsCols={selectedGroupFilter ? 1 : groupsCols}
          mode={workspaceDisplayMode}
        />
      </div>
    );
  }

  if (segmentsLength === 0 && workspaceDisplayMode !== "spatial") {
    return <WelcomePortal />;
  }

  return (
    <div
      className={`w-full flex flex-col ${isTrellisMode ? "flex-1 min-h-0 h-full gap-0" : "gap-4"}`}
    >
      <div className={isTrellisMode ? "flex-1 min-h-0 w-full flex flex-col" : "w-full"}>
        <ErrorBoundary
          fallbackTitle="خطا در رندر فضای کاری دستگاه‌ها"
          resetKeys={[workspaceDisplayMode, selectedGroupFilter]}
        >
          <IoTWorkspace
            workspaceDisplayMode={workspaceDisplayMode}
            groupsOrder={groupsOrder}
            groupsCols={groupsCols}
            groupConfigs={groupConfigs}
            isLoadingIoT={false}
            activeSegmentId={activeSegmentId}
            activeGroupId={activeGroupId}
            animationsEnabled={animationsEnabled}
            selectedGroupFilter={selectedGroupFilter}
            handleGroupColsChange={handleGroupColsChange}
            handleAddPlaceholder={handleAddPlaceholder}
            handleRemoveGroup={handleRemoveGroup}
            handleRemoveSegment={handleRemoveSegment}
            handleTogglePin={(pin) => handleTogglePin(pin, "ui")}
            handleSetPinState={(pin, state, preventMqtt) =>
              handleSetPinState(pin, state, "ui", preventMqtt)
            }
            handleUpdateSegmentMode={handleUpdateSegmentMode}
            handleUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
            handleUpdateSegmentRule={handleUpdateSegmentRule}
            handleSetupPlaceholder={handleSetupPlaceholder}
            workspaceMacros={workspaceMacros}
            handleExecuteMacro={handleExecuteMacro}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
});

export default function DashboardWorkspace() {
  const { isCheckingCloudConfig } = useDashboardStatus();
  const { handleExecuteMacro } = useDashboardActions();

  const activeUser = useAuthStore((s) => s.session?.user ?? null);
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);

  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const macros = useIoTStore((s) => s.macros);
  const bridgeUser = useBridgeAuthUser();

  const workspaceMacros = useMemo(
    () => filterVisibleMacros(macros, { bridgeUser, segments, compositeDevices }),
    [bridgeUser, compositeDevices, macros, segments],
  );

  const segmentsLength = segments.length + compositeDevices.length;

  const selectedGroupFilter = useIoTStore((s) => s.selectedGroupFilter);
  const setSelectedGroupFilter = useIoTStore((s) => s.setSelectedGroupFilter);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const groupsCols = useIoTStore((s) => s.groupsCols);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const swipeGroupNavigationEnabled = usePreferencesStore((s) => s.swipeGroupNavigationEnabled);
  const displayedDisplayMode = workspaceDisplayMode;

  const safeWorkspaceView =
    !activeUser || canAccessWorkspaceView(activeUser, activeWorkspaceView)
      ? activeWorkspaceView
      : "home";

  useEffect(() => {
    if (activeUser && activeWorkspaceView !== safeWorkspaceView) {
      setActiveWorkspaceView(safeWorkspaceView);
    }
  }, [activeUser, activeWorkspaceView, safeWorkspaceView, setActiveWorkspaceView]);

  const visibleGroupsOrder = useMemo(
    () =>
      activeUser
        ? filterVisibleGroupsForUser(activeUser, groupsOrder, segments, compositeDevices)
        : groupsOrder,
    [activeUser, compositeDevices, groupsOrder, segments],
  );

  const { onTouchStart, onTouchEnd, onTouchCancel } = useWorkspaceSwipe(
    selectedGroupFilter,
    setSelectedGroupFilter,
    visibleGroupsOrder,
    swipeGroupNavigationEnabled,
  );

  // Preload the active workspace engine chunk only when configured segments exist.
  React.useEffect(() => {
    if (safeWorkspaceView !== "home" || (segmentsLength === 0 && workspaceDisplayMode !== "spatial")) return;

    preloadWorkspaceEngine(workspaceDisplayMode);
  }, [safeWorkspaceView, segmentsLength, workspaceDisplayMode]);

  // Speculatively warm up frequent lazy workspace views during idle time after mount settles
  // so first clicks on sidebar or dock destinations render with zero chunk load delay.
  React.useEffect(() => scheduleFrequentWorkspacePrefetch(1600), []);

  const isTrellisMode =
    (displayedDisplayMode === "trellis" ||
      displayedDisplayMode === "canvas" ||
      displayedDisplayMode === "spatial") &&
    (isCheckingCloudConfig || segmentsLength > 0 || displayedDisplayMode === "spatial");

  const isFullHeightWorkspace =
    safeWorkspaceView === "easy_setup" || (safeWorkspaceView === "home" && isTrellisMode);

  return (
    <PageTransition
      pageKey={safeWorkspaceView}
      pageOrder={WORKSPACE_VIEW_ORDER}
      effect="flow"
      mode="compositor"
      duration={120}
      name="workspace-page"
      className={isFullHeightWorkspace ? "flex min-h-0 h-full w-full flex-1 flex-col" : "w-full"}
    >
      {safeWorkspaceView === "analytics" ? (
        <ErrorBoundary
          fallbackTitle="خطا در بارگذاری تحلیل سنسورها"
          fallbackDescription="بارگذاری بخش تحلیل سنسورها ناموفق بود. دوباره تلاش کن."
          resetKeys={[safeWorkspaceView]}
        >
          <SensorAnalyticsWorkspace key="analytics" />
        </ErrorBoundary>
      ) : safeWorkspaceView === "profile" ? (
        <ProfileWorkspace key="profile" />
      ) : safeWorkspaceView === "users" ? (
        <UsersManagementWorkspace key="users" />
      ) : safeWorkspaceView !== "home" ? (
        <WorkspaceSection key={safeWorkspaceView} view={safeWorkspaceView} />
      ) : (
        <div
          className={`w-full flex flex-col items-center mx-auto ${isTrellisMode ? "flex-1 min-h-0 h-full" : ""}`}
          onTouchStart={isTrellisMode ? undefined : onTouchStart}
          onTouchEnd={isTrellisMode ? undefined : onTouchEnd}
          onTouchCancel={isTrellisMode ? undefined : onTouchCancel}
        >
          <div
            className={`flex-1 flex flex-col items-center text-center mx-auto w-full relative ${
              isTrellisMode ? "min-h-0 h-full justify-start gap-0" : "justify-center"
            }`}
          >
            <h1 className="sr-only">نمای خانه و کنترل تجهیزات هوشمند</h1>
            <HomeWorkspaceMainContent
              isCheckingCloudConfig={isCheckingCloudConfig}
              isTrellisMode={isTrellisMode}
              workspaceDisplayMode={displayedDisplayMode}
              segmentsLength={segmentsLength}
              groupsCols={groupsCols}
              groupsOrder={visibleGroupsOrder}
              selectedGroupFilter={selectedGroupFilter}
              animationsEnabled={animationsEnabled}
              workspaceMacros={workspaceMacros}
              handleExecuteMacro={(macro) => {
                void handleExecuteMacro(macro, "scene");
              }}
            />
          </div>
        </div>
      )}
    </PageTransition>
  );
}
