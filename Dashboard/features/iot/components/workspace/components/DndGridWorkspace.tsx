"use client";

import { PointerActivationConstraints, PointerSensor } from "@dnd-kit/dom";
import { DragDropProvider } from "@dnd-kit/react";
import { useEffect } from "react";
import { useAchaemenidDnd } from "@/features/iot/hooks/achaemenidState/useAchaemenidDnd";
import type { IoTWorkspaceProps } from "../core/types";
import TrashDropZone from "./TrashDropZone";
import WorkspaceDragOverlay from "./WorkspaceDragOverlay";
import WorkspaceGrid from "./WorkspaceGrid";

export default function DndGridWorkspace(props: IoTWorkspaceProps) {
  const { handleDragStart, handleDragEnd } = useAchaemenidDnd({
    handleRemoveGroup: props.handleRemoveGroup,
    handleRemoveSegment: props.handleRemoveSegment,
  });

  const activeDragId = props.activeSegmentId || props.activeGroupId;
  const isDragging = Boolean(activeDragId);

  useEffect(() => {
    if (!isDragging || typeof document === "undefined") return;

    const root = document.documentElement;
    root.dataset["dragging"] = "true";

    return () => {
      delete root.dataset["dragging"];
    };
  }, [isDragging]);

  return (
    <DragDropProvider
      sensors={(defaults) => [
        ...defaults.filter((sensor) => sensor !== PointerSensor),
        PointerSensor.configure({
          // Give native vertical scrolling a chance to win over accidental drags on touch.
          activationConstraints: [new PointerActivationConstraints.Distance({ value: 12 })],
        }),
      ]}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <WorkspaceGrid {...props} />
      <WorkspaceDragOverlay {...props} />
      <TrashDropZone activeId={activeDragId} />
    </DragDropProvider>
  );
}
