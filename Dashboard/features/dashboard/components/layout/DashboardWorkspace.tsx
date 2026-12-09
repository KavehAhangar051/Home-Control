"use client";

import dynamic from "next/dynamic";
import React, { useDeferredValue } from "react";
import { PageTransition } from "@/components/animate-ui/primitives/effects/page-transition";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import {
  useDashboardActions,
  useDashboardStatus,
} from "@/features/dashboard/context/DashboardContext";
import { WorkspaceSkeleton } from "@/features/iot";
import type { WorkspaceDisplayMode } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { useWorkspaceSwipe } from "../../hooks/useWorkspaceSwipe";
import { WorkspaceSectionSkeleton } from "./WorkspaceSectionSkeletons";

const WORKSPACE_VIEW_ORDER = [
  "home",
  "analytics",
  "modules",
  "lighting",
  "automations",
  "settings",
  "profile",
] as const;

const IoTWorkspace = dynamic(() => import("@/features/iot/public/IoTWorkspace"), {
  ssr: false,
});

const WelcomePortal = dynamic(() => import("@/features/iot/public/WelcomePortal"), {
  ssr: false,
});

const SensorAnalyticsWorkspace = dynamic(
  () => import("@/features/iot/public/SensorAnalyticsWorkspace"),
  {
    ssr: false,
    loading: () => <WorkspaceSectionSkeleton />,
  },
);

const ProfileWorkspace = createRetryableLazy(
  () => import("@/components/MasterHeader/ProfileWidget/ProfileWorkspace"),
  {
    clientOnly: true,
    loading: <WorkspaceSectionSkeleton />,
    fallbackTitle: "خطا در بارگذاری پروفایل",
    fallbackDescription: "بارگذاری بخش پروفایل ناموفق بود. دوباره وارد این بخش شوید.",
  },
);

const WorkspaceSection = createRetryableLazy(() => import("./WorkspaceSection"), {
  clientOnly: true,
  loading: <WorkspaceSectionSkeleton />,
  fallbackTitle: "خطا در بارگذاری این بخش",
  fallbackDescription:
    "دریافت فایل این بخش ناموفق بود. پس از برطرف شدن مشکل شبکه، می‌توانید بدون بارگذاری مجدد داشبورد تلاش کنید.",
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
        <WorkspaceSkeleton groupsCols={groupsCols} mode={workspaceDisplayMode} />
      </div>
    );
  }

  if (segmentsLength === 0) {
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
            handleTogglePin={handleTogglePin}
            handleSetPinState={handleSetPinState}
            handleUpdateSegmentMode={handleUpdateSegmentMode}
            handleUpdateSegmentAutoOff={handleUpdateSegmentAutoOff}
            handleUpdateSegmentRule={handleUpdateSegmentRule}
            handleSetupPlaceholder={handleSetupPlaceholder}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
});

export default function DashboardWorkspace() {
  const { isCheckingCloudConfig } = useDashboardStatus();

  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const activeAutomationsTab = useIoTStore((s) => s.activeAutomationsTab);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const shouldAnimateWorkspace = animationsEnabled;

  const segmentsLength = useIoTStore((s) => s.segments.length + s.compositeDevices.length);

  const selectedGroupFilter = useIoTStore((s) => s.selectedGroupFilter);
  const setSelectedGroupFilter = useIoTStore((s) => s.setSelectedGroupFilter);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const groupsCols = useIoTStore((s) => s.groupsCols);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const deferredDisplayMode = useDeferredValue(workspaceDisplayMode);
  const displayedDisplayMode = shouldAnimateWorkspace ? deferredDisplayMode : workspaceDisplayMode;

  const { onTouchStart, onTouchMove, onTouchEnd } = useWorkspaceSwipe(
    selectedGroupFilter,
    setSelectedGroupFilter,
    groupsOrder,
  );

  // Preload the active workspace engine chunk only when configured segments exist.
  React.useEffect(() => {
    if (activeWorkspaceView !== "home" || segmentsLength === 0) return;

    preloadWorkspaceEngine(workspaceDisplayMode);
  }, [activeWorkspaceView, segmentsLength, workspaceDisplayMode]);

  const isTrellisMode =
    (displayedDisplayMode === "trellis" ||
      displayedDisplayMode === "canvas" ||
      displayedDisplayMode === "spatial") &&
    (isCheckingCloudConfig || segmentsLength > 0);

  const isWorkflowCanvas =
    activeWorkspaceView === "automations" && activeAutomationsTab === "workflows";

  const isFullHeightWorkspace =
    isWorkflowCanvas || (activeWorkspaceView === "home" && isTrellisMode);

  return (
    <PageTransition
      pageKey={activeWorkspaceView}
      pageOrder={WORKSPACE_VIEW_ORDER}
      effect="flow"
      name="workspace-page"
      className={isFullHeightWorkspace ? "flex min-h-0 h-full w-full flex-1 flex-col" : "w-full"}
    >
      {activeWorkspaceView === "analytics" ? (
        <ErrorBoundary
          fallbackTitle="خطا در بارگذاری تحلیل سنسورها"
          fallbackDescription="بارگذاری بخش تحلیل سنسورها ناموفق بود. دوباره تلاش کنید."
          resetKeys={[activeWorkspaceView]}
        >
          <SensorAnalyticsWorkspace key="analytics" />
        </ErrorBoundary>
      ) : activeWorkspaceView === "profile" ? (
        <ProfileWorkspace key="profile" />
      ) : activeWorkspaceView !== "home" ? (
        <WorkspaceSection key={activeWorkspaceView} view={activeWorkspaceView} />
      ) : (
        <div
          className={`w-full flex flex-col items-center mx-auto ${isTrellisMode ? "flex-1 min-h-0 h-full" : ""}`}
          onTouchStart={isTrellisMode ? undefined : onTouchStart}
          onTouchMove={isTrellisMode ? undefined : onTouchMove}
          onTouchEnd={isTrellisMode ? undefined : onTouchEnd}
        >
          <main
            className={`flex-1 flex flex-col items-center text-center mx-auto w-full relative ${
              isTrellisMode ? "min-h-0 h-full justify-start gap-0" : "justify-center space-y-8 py-4"
            }`}
          >
            <h1 className="sr-only">نمای خانه و کنترل تجهیزات هوشمند</h1>
            <HomeWorkspaceMainContent
              isCheckingCloudConfig={isCheckingCloudConfig}
              isTrellisMode={isTrellisMode}
              workspaceDisplayMode={displayedDisplayMode}
              segmentsLength={segmentsLength}
              groupsCols={groupsCols}
              groupsOrder={groupsOrder}
              selectedGroupFilter={selectedGroupFilter}
              animationsEnabled={animationsEnabled}
            />
          </main>
        </div>
      )}
    </PageTransition>
  );
}
