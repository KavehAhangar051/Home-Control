"use client";

import { useCloudflareInit } from "./achaemenidState/useCloudflareInit";
import { useCloudflarePush } from "./achaemenidState/useCloudflarePush";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useConnectionStrategy } from "./achaemenidState/useConnectionStrategy";
import { usePinOperations } from "./achaemenidState/usePinOperations";
import { useSegmentManagement } from "./achaemenidState/useSegmentManagement";
import { useSegmentUpdates } from "./achaemenidState/useSegmentUpdates";
import { useDashboardRuleRuntime } from "./useDashboardRuleRuntime";
import { useIoTStore } from "./useIoTStore";

/**
 * The dashboard state machine: owns connection strategy, pin/segment/automation actions
 * and Cloudflare synchronization. Exported once, under its public name.
 */
export function useDashboardState() {
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const handleApplyEspConfig = useIoTStore((s) => s.applyEspConfig);

  useConnectionStrategy();

  const mounted = useHydrated();

  const {
    isFullyReady,
    isCheckingCloudConfig,
    setIsFullyReady,
    remoteSyncEpoch,
    handleBypassSync,
    workerUrl,
    setWorkerUrl,
    handleRetrySync,
  } = useCloudflareInit({
    mounted,
    handleApplyEspConfig,
  });

  const { triggerCloudflarePush } = useCloudflarePush(isFullyReady, remoteSyncEpoch);

  const {
    isLoadingIoT,
    updatePinOnServer,
    handleTogglePin,
    handleSetPinState,
    handleSetPinAnalogValue,
    handleBatchPinState,
    handleExecuteMacro,
    handleReadAnalogInput,
  } = usePinOperations();

  useDashboardRuleRuntime({
    handleSetPinState,
    handleSetPinAnalogValue,
  });

  const {
    targetPlaceholderId,
    clearTargetPlaceholder,
    handleAddSegment,
    handleCreateAuxNode,
    handleUpdateAuxNode,
    handleAddPlaceholder,
    handleSetupPlaceholder,
    handleGroupColsChange,
    handleRemoveSegment,
    handleRemoveGroup,
    handleUpsertCompositeDevice,
    handleRemoveCompositeDevice,
  } = useSegmentManagement({
    setActiveWorkspaceView,
    updatePinOnServer,
  });

  const {
    handleUpdateSegmentMode,
    handleUpdateSegmentRule,
    handleUpdateSegmentAutoOff,
    handleUpdateAnalogInputConfig,
    handleUpdateOutputCategory,
    handleUpdateOutputPolarity,
  } = useSegmentUpdates();

  return {
    isLoadingIoT,
    mounted,
    refetchIot: handleRetrySync,
    isFullyReady,
    isCheckingCloudConfig,
    setIsFullyReady,
    targetPlaceholderId,
    clearTargetPlaceholder,
    handleApplyEspConfig,
    handleAddSegment,
    handleCreateAuxNode,
    handleUpdateAuxNode,
    handleAddPlaceholder,
    handleSetupPlaceholder,
    handleGroupColsChange,
    handleRemoveSegment,
    handleUpdateSegmentMode,
    handleUpdateSegmentRule,
    handleUpdateSegmentAutoOff,
    handleUpdateAnalogInputConfig,
    handleUpdateOutputCategory,
    handleUpdateOutputPolarity,
    handleRemoveGroup,
    handleUpsertCompositeDevice,
    handleRemoveCompositeDevice,
    handleTogglePin,
    handleSetPinState,
    handleSetPinAnalogValue,
    handleBatchPinState,
    handleExecuteMacro,
    handleReadAnalogInput,
    handleBypassSync,
    workerUrl,
    setWorkerUrl,
    handleRetrySync,
    triggerCloudflarePush,
  };
}
