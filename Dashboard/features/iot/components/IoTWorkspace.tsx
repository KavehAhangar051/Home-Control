"use client";

import dynamic from "next/dynamic";
import React from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { WorkspaceDisplayMode } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "@/features/iot/services/dashboardPresentationEvents";
import { retryDynamicImport } from "@/lib/dynamicRetry";
import type { IoTWorkspaceProps } from "./workspace";
import BusQuickActionsBar from "./modules-drawer/components/buses/BusQuickActionsBar";
import WorkspaceSkeleton from "./workspace/components/WorkspaceSkeleton";

export type { IoTWorkspaceProps };

function GridLoading() {
  const columns = useIoTStore((state) => (state.selectedGroupFilter ? 1 : state.groupsCols));

  return <WorkspaceSkeleton mode="grid" groupsCols={columns} />;
}

const DndGridWorkspace = dynamic(
  () => retryDynamicImport(() => import("./workspace/components/DndGridWorkspace")),
  {
    ssr: false,
    loading: () => <GridLoading />,
  },
);

const TrellisWorkspace = dynamic(
  () => retryDynamicImport(() => import("./trellis/TrellisWorkspace")),
  {
    ssr: false,
    loading: () => <WorkspaceSkeleton mode="trellis" />,
  },
);

const CanvasWorkspace = dynamic(
  () => retryDynamicImport(() => import("./canvas/CanvasWorkspace")),
  {
    ssr: false,
    loading: () => <WorkspaceSkeleton mode="canvas" />,
  },
);

const SpatialWorkspace = dynamic(
  () => retryDynamicImport(() => import("./spatial/SpatialWorkspace")),
  {
    ssr: false,
    loading: () => <WorkspaceSkeleton mode="spatial" />,
  },
);

export default function IoTWorkspace({
  workspaceDisplayMode: propDisplayMode,
  ...props
}: IoTWorkspaceProps & { workspaceDisplayMode?: WorkspaceDisplayMode }) {
  const storeDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const workspaceDisplayMode = propDisplayMode ?? storeDisplayMode;
  const [presentationRevision, setPresentationRevision] = React.useState(0);

  React.useEffect(() => {
    const handlePresentationRestore = () => {
      setPresentationRevision((revision) => revision + 1);
    };

    window.addEventListener(DASHBOARD_PRESENTATION_RESTORED_EVENT, handlePresentationRestore);

    return () =>
      window.removeEventListener(DASHBOARD_PRESENTATION_RESTORED_EVENT, handlePresentationRestore);
  }, []);

  let content: React.ReactNode;

  if (workspaceDisplayMode === "trellis") {
    content = <TrellisWorkspace key={presentationRevision} {...props} />;
  } else if (workspaceDisplayMode === "canvas") {
    content = <CanvasWorkspace key={presentationRevision} {...props} />;
  } else if (workspaceDisplayMode === "spatial") {
    content = <SpatialWorkspace key={presentationRevision} {...props} />;
  } else {
    content = <DndGridWorkspace key={presentationRevision} {...props} />;
  }

  return (
    <TooltipProvider>
      <BusQuickActionsBar />
      {content}
    </TooltipProvider>
  );
}
