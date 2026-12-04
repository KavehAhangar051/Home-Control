"use client";

import dynamic from "next/dynamic";
import React from "react";
import { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "@/features/iot/services/dashboardPresentationEvents";
import type { WorkspaceDisplayMode } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { retryDynamicImport } from "@/lib/dynamicRetry";
import type { IoTWorkspaceProps } from "./workspace";
import WorkspaceSkeleton from "./workspace/components/WorkspaceSkeleton";

export type { IoTWorkspaceProps };

const DndGridWorkspace = dynamic(
  () => retryDynamicImport(() => import("./workspace/components/DndGridWorkspace")),
  {
    ssr: false,
    loading: () => <WorkspaceSkeleton mode="grid" groupsCols={2} />,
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

  if (workspaceDisplayMode === "trellis") {
    return <TrellisWorkspace key={presentationRevision} {...props} />;
  }

  if (workspaceDisplayMode === "canvas") {
    return <CanvasWorkspace key={presentationRevision} {...props} />;
  }

  if (workspaceDisplayMode === "spatial") {
    return <SpatialWorkspace key={presentationRevision} {...props} />;
  }

  return <DndGridWorkspace key={presentationRevision} {...props} />;
}
