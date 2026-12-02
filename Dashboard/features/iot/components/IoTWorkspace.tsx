"use client";

import dynamic from "next/dynamic";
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

  if (workspaceDisplayMode === "trellis") {
    return <TrellisWorkspace {...props} />;
  }

  if (workspaceDisplayMode === "canvas") {
    return <CanvasWorkspace {...props} />;
  }

  if (workspaceDisplayMode === "spatial") {
    return <SpatialWorkspace {...props} />;
  }

  return <DndGridWorkspace {...props} />;
}
