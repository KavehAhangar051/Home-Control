"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import type { IoTStoreState } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isCloudflareEnabled } from "@/features/iot/services/cloudflare";
import { scheduleIdleStorageWrite, scheduleIdleTask } from "@/lib/asyncScheduler";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { buildEspConfig, persistStoreConfigToCloudflare } from "./core/buildEspConfig";
import { evaluateCloudflarePushTransition } from "./core/cloudflareSyncCoordinator";

/**
 * Runtime output values have their own pin-specific Cloudflare endpoints. They must not
 * invalidate the durable configuration snapshot or trigger a full `/config` write.
 */
type Segment = IoTStoreState["segments"][number];

function scheduleLocalConfigPersistence(): void {
  if (!FEATURE_FLAGS.configLocalCache || typeof window === "undefined") return;

  scheduleIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG, () =>
    JSON.stringify(buildEspConfig(useIoTStore.getState())),
  );
}

const CONFIG_SEGMENT_FIELDS = [
  "id",
  "type",
  "pin",
  "title",
  "group",
  "extraGroups",
  "icon",
  "stateLabels",
  "mode",
  "digitalInputSource",
  "digitalSensorModel",
  "auto_off",
  "pwmResolution",
  "pwmFrequency",
  "adcResolution",
  "analogInputSource",
  "analogInterpretation",
  "adcSampleIntervalMs",
  "adcDeltaThreshold",
  "adcHighThreshold",
  "adcLowThreshold",
  "isVirtual",
  "nodeId",
  "remotePin",
  "moduleId",
  "moduleChannel",
  "outputCategory",
  "invertOutput",
  "rule",
] as const satisfies ReadonlyArray<keyof Segment>;

function areSegmentsConfigEqual(previous: Segment[], next: Segment[]): boolean {
  if (previous === next) return true;

  if (previous.length !== next.length) return false;

  for (let index = 0; index < previous.length; index++) {
    const previousSegment = previous[index];
    const nextSegment = next[index];

    if (previousSegment === nextSegment) continue;
    if (!previousSegment || !nextSegment) return false;

    for (const field of CONFIG_SEGMENT_FIELDS) {
      if (!Object.is(previousSegment[field], nextSegment[field])) return false;
    }
  }

  return true;
}

function selectWatchedConfigSlice(state: IoTStoreState) {
  return {
    segments: state.segments,
    automations: state.automations,
    macros: state.macros,
    voiceCommands: state.voiceCommands,
    auxNodes: state.auxNodes,
    hwModules: state.hwModules,
    compositeDevices: state.compositeDevices,
    wifiNetworks: state.wifiNetworks,
    wifiNetworksConfigured: state.wifiNetworksConfigured,
    wifiApConfig: state.wifiApConfig,
    mqttConfig: state.mqttConfig,
  };
}

function areWatchedConfigSlicesEqual(
  previous: ReturnType<typeof selectWatchedConfigSlice>,
  next: ReturnType<typeof selectWatchedConfigSlice>,
): boolean {
  return (
    areSegmentsConfigEqual(previous.segments, next.segments) &&
    previous.automations === next.automations &&
    previous.macros === next.macros &&
    previous.voiceCommands === next.voiceCommands &&
    previous.auxNodes === next.auxNodes &&
    previous.hwModules === next.hwModules &&
    previous.compositeDevices === next.compositeDevices &&
    previous.wifiNetworks === next.wifiNetworks &&
    previous.wifiNetworksConfigured === next.wifiNetworksConfigured &&
    previous.wifiApConfig === next.wifiApConfig &&
    previous.mqttConfig === next.mqttConfig
  );
}

export function useCloudflarePush(isFullyReady: boolean, remoteSyncEpoch = 0) {
  const lastSyncedSignatureRef = useRef<string | null>(null);
  const lastRemoteEpochRef = useRef(remoteSyncEpoch);

  const triggerCloudflarePush = useCallback(async () => {
    if (!isFullyReady) return;

    const bridgeUser = getActiveAuthUserSnapshot();

    if (bridgeUser && !canBridgeUserEditHardwareConfig(bridgeUser)) return;

    scheduleLocalConfigPersistence();

    if (!isCloudflareEnabled() || getActiveAuthBackend() !== "cloudflare") return;

    const { result, signature } = await persistStoreConfigToCloudflare();

    if (result.success) {
      lastSyncedSignatureRef.current = signature;
    }
  }, [isFullyReady]);

  const onFlushConfigPush = useEffectEvent((configSignature: string) => {
    const bridgeUser = getActiveAuthUserSnapshot();

    if (bridgeUser && !canBridgeUserEditHardwareConfig(bridgeUser)) {
      lastSyncedSignatureRef.current = configSignature;

      return;
    }

    const latestState = useIoTStore.getState();
    scheduleLocalConfigPersistence();

    if (getActiveAuthBackend() !== "cloudflare") {
      lastSyncedSignatureRef.current = configSignature;

      return;
    }

    if (latestState.manualSaveMode) {
      lastSyncedSignatureRef.current = configSignature;
      latestState.incrementUnsavedChanges();
    } else {
      void triggerCloudflarePush();
    }
  });

  useEffect(() => {
    if (!isFullyReady) {
      lastSyncedSignatureRef.current = null;
      lastRemoteEpochRef.current = remoteSyncEpoch;

      return;
    }

    let evaluationQueued = false;
    let disposed = false;

    // Capture a lightweight config snapshot for baseline establishment without blocking
    // the boot/epoch commit frame with synchronous JSON.stringify.
    let pendingBaselineConfig: ReturnType<typeof buildEspConfig> | null =
      lastSyncedSignatureRef.current === null || lastRemoteEpochRef.current !== remoteSyncEpoch
        ? buildEspConfig(useIoTStore.getState())
        : null;

    const ensureBaselineSignature = () => {
      if (!pendingBaselineConfig) return;

      const baselineSignature = JSON.stringify(pendingBaselineConfig);
      pendingBaselineConfig = null;

      const decision = evaluateCloudflarePushTransition({
        isFullyReady,
        remoteSyncEpoch,
        lastRemoteEpoch: lastRemoteEpochRef.current,
        lastSyncedSignature: lastSyncedSignatureRef.current,
        configSignature: baselineSignature,
      });

      if (decision === "baseline") {
        lastRemoteEpochRef.current = remoteSyncEpoch;
        lastSyncedSignatureRef.current = baselineSignature;
      } else if (decision === "reset") {
        lastSyncedSignatureRef.current = null;
        lastRemoteEpochRef.current = remoteSyncEpoch;
      }
    };

    const cancelBaselineIdle = pendingBaselineConfig
      ? scheduleIdleTask(ensureBaselineSignature, 1000)
      : null;

    const scheduleConfigEvaluation = () => {
      if (evaluationQueued) return;

      evaluationQueued = true;

      // Coalesce synchronous Zustand updates without adding a user-visible timer delay.
      queueMicrotask(() => {
        evaluationQueued = false;

        if (disposed) return;

        ensureBaselineSignature();

        const configSignature = JSON.stringify(buildEspConfig(useIoTStore.getState()));

        const decision = evaluateCloudflarePushTransition({
          isFullyReady,
          remoteSyncEpoch,
          lastRemoteEpoch: lastRemoteEpochRef.current,
          lastSyncedSignature: lastSyncedSignatureRef.current,
          configSignature,
        });

        if (decision === "reset") {
          lastSyncedSignatureRef.current = null;
          lastRemoteEpochRef.current = remoteSyncEpoch;

          return;
        }

        if (decision === "baseline") {
          lastRemoteEpochRef.current = remoteSyncEpoch;
          lastSyncedSignatureRef.current = configSignature;

          return;
        }

        if (decision === "schedule") {
          onFlushConfigPush(configSignature);
        }
      });
    };

    const unsubscribe = useIoTStore.subscribe(selectWatchedConfigSlice, scheduleConfigEvaluation, {
      equalityFn: areWatchedConfigSlicesEqual,
    });

    return () => {
      disposed = true;
      unsubscribe();
      cancelBaselineIdle?.();
    };
  }, [isFullyReady, remoteSyncEpoch]);

  return { triggerCloudflarePush };
}
