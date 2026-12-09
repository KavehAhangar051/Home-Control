import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { filterVisibleBridgeGroups } from "@/lib/authSessionBridge";
import { useMediaQuery } from "../../../hooks/useMediaQuery";

interface UseWorkspaceGridProps {
  groupsOrder: string[];
  initialGroupsCols: number;
  selectedGroupFilter?: string | null;
}

export function useWorkspaceGrid({
  groupsOrder,
  initialGroupsCols,
  selectedGroupFilter,
}: UseWorkspaceGridProps) {
  const isMobilePortrait = useMediaQuery("(max-width: 767px) and (orientation: portrait)");
  const bridgeUser = useBridgeAuthUser();
  const { segments, compositeDevices } = useIoTStore(
    useShallow((s) => ({
      segments: s.segments,
      compositeDevices: s.compositeDevices,
    })),
  );

  return useMemo(() => {
    const allowedGroups = filterVisibleBridgeGroups(
      bridgeUser,
      groupsOrder,
      segments,
      compositeDevices,
    );

    const filteredGroupsOrder = selectedGroupFilter
      ? allowedGroups.filter((g) => g === selectedGroupFilter)
      : allowedGroups;

    const groupsCols = isMobilePortrait ? 1 : selectedGroupFilter ? 1 : initialGroupsCols;

    return {
      isMobilePortrait,
      filteredGroupsOrder,
      groupsCols,
    };
  }, [
    bridgeUser,
    compositeDevices,
    groupsOrder,
    initialGroupsCols,
    isMobilePortrait,
    segments,
    selectedGroupFilter,
  ]);
}
