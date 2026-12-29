"use client";

import { useCallback, useState } from "react";
import type {
  CompositeDevice,
  Segment,
  SegmentStateLabels,
  WorkspaceView,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { withSegmentPublishers } from "@/features/iot/services/mqtt/lazyPublishers";
import {
  type AnalogInputSegmentOptions,
  DEFAULT_ADC_RESOLUTION,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  type AnalogSegmentOptions,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import {
  type CreateAuxNodeInput,
  findAuxNodeByGroup,
  planCreateAuxNode,
  planRemoveSegmentWithAuxRestore,
  planUpdateAuxNode,
} from "@/features/iot/utils/auxNodeUtils";
import {
  normalizeCompositeDevice,
  validateCompositeDeviceDraft,
} from "@/features/iot/utils/compositeDevices";
import type { DigitalInputSegmentOptions } from "@/features/iot/utils/digitalInput";
import { findHwModuleByGroup, isModuleChannelSegment } from "@/features/iot/utils/hwModuleUtils";
import {
  isLightingOutputSegment,
  type OutputDeviceCategory,
} from "@/features/iot/utils/outputDevice";
import { outputDuty, outputState } from "@/features/iot/utils/outputPolarity";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { persistLocalEspConfigSnapshot } from "./core/buildEspConfig";
import {
  createSegmentId,
  planAddSegment,
  planGroupConfigRegistration,
  planGroupOrderRegistration,
  planRemoveGroup,
} from "./core/segmentOperations";

export interface VirtualSegmentAddOptions {
  isVirtual?: boolean;
  nodeId?: number;
  remotePin?: number;
}

interface UseSegmentManagementProps {
  setActiveWorkspaceView: (view: WorkspaceView) => void;
  updatePinOnServer: (
    pin: string,
    state: boolean,
    origin: import("@/lib/iot/types").CommandOrigin,
  ) => Promise<boolean>;
}

function ensureHardwareEditPermission(target: string): boolean {
  const bridgeUser = getActiveAuthUserSnapshot();

  if (canBridgeUserEditHardwareConfig(bridgeUser)) {
    return true;
  }

  reportAuthAuditEvent({
    action: "access.denied",
    target,
    allowed: false,
    detail: "تلاش برای تغییر پیکربندی سخت‌افزار یا ساختار گروه‌ها بدون مجوز",
  });
  useIoTStore.getState().showToast("مجوز ویرایش پیکربندی سخت‌افزار را نداری.", "error");

  return false;
}

export function useSegmentManagement({
  setActiveWorkspaceView,
  updatePinOnServer,
}: UseSegmentManagementProps) {
  const setSegments = useIoTStore((state) => state.setSegments);
  const setGroupsOrder = useIoTStore((state) => state.setGroupsOrder);
  const setGroupConfigs = useIoTStore((state) => state.setGroupConfigs);
  const setAuxNodes = useIoTStore((state) => state.setAuxNodes);
  const removeAuxNode = useIoTStore((state) => state.removeAuxNode);
  const removeHwModule = useIoTStore((state) => state.removeHwModule);
  const upsertCompositeDevice = useIoTStore((state) => state.upsertCompositeDevice);
  const removeCompositeDevice = useIoTStore((state) => state.removeCompositeDevice);
  const setCompositeDevices = useIoTStore((state) => state.setCompositeDevices);
  const [targetPlaceholderId, setTargetPlaceholderId] = useState<string | null>(null);

  const ensureGroupRegistered = useCallback(
    (finalGroup: string, groupIcon?: string) => {
      setGroupConfigs((prev) => planGroupConfigRegistration(prev, finalGroup, groupIcon));

      setGroupsOrder((prev) =>
        prev.includes(finalGroup) ? prev : planGroupOrderRegistration(prev, finalGroup),
      );
    },
    [setGroupConfigs, setGroupsOrder],
  );

  const handleAddSegment = useCallback(
    (
      type: string,
      pin: string,
      title?: string,
      group?: string,
      mode?: "switch" | "push",
      auto_off?: number,
      icon?: string,
      groupIcon?: string,
      analogConfig?: AnalogSegmentOptions,
      analogInputConfig?: AnalogInputSegmentOptions,
      virtualOptions?: VirtualSegmentAddOptions,
      stateLabels?: SegmentStateLabels,
      outputCategory?: OutputDeviceCategory,
      digitalInputConfig?: DigitalInputSegmentOptions,
      invertOutput?: boolean,
    ) => {
      if (!ensureHardwareEditPermission(`segment:add:${title || type}`)) {
        return;
      }

      const storeBefore = useIoTStore.getState();

      const decision = planAddSegment({
        input: {
          type,
          pin,
          ...(title !== undefined ? { title } : {}),
          ...(group !== undefined ? { group } : {}),
          ...(mode !== undefined ? { mode } : {}),
          ...(auto_off !== undefined ? { auto_off } : {}),
          ...(icon !== undefined ? { icon } : {}),
          ...(groupIcon !== undefined ? { groupIcon } : {}),
          ...(analogConfig !== undefined ? { analogConfig } : {}),
          ...(analogInputConfig !== undefined ? { analogInputConfig } : {}),
          ...(stateLabels !== undefined ? { stateLabels } : {}),
          ...(outputCategory !== undefined ? { outputCategory } : {}),
          ...(digitalInputConfig !== undefined ? { digitalInputConfig } : {}),
          ...(invertOutput !== undefined ? { invertOutput } : {}),
          ...(virtualOptions?.isVirtual !== undefined
            ? { isVirtual: virtualOptions.isVirtual }
            : {}),
          ...(virtualOptions?.nodeId !== undefined ? { nodeId: virtualOptions.nodeId } : {}),
          ...(virtualOptions?.remotePin !== undefined
            ? { remotePin: virtualOptions.remotePin }
            : {}),
        },
        segments: storeBefore.segments,
        auxNodes: storeBefore.auxNodes,
        hwModules: storeBefore.hwModules,
        targetPlaceholderId,
      });

      if ("errorMessage" in decision) {
        useIoTStore.getState().showToast(decision.errorMessage, "error");

        return;
      }

      ensureGroupRegistered(decision.finalGroup, groupIcon);

      if (targetPlaceholderId) {
        setTargetPlaceholderId(null);
      }

      setSegments(decision.nextSegments);

      const storeSnapshot = useIoTStore.getState();
      const created = decision.newSegment;
      const isAnalogOutput = isAnalogOutputSegment(created);
      const isAnalogInput = isAnalogInputSegment(created);
      const createdPin = created.pin;

      if (type !== "placeholder") {
        const pwmMeta = isAnalogOutput
          ? {
              ...(created.pwmResolution !== undefined
                ? { pwmResolution: created.pwmResolution }
                : {}),
              ...(created.pwmFrequency !== undefined ? { pwmFrequency: created.pwmFrequency } : {}),
              initialValue: outputDuty(created, created.analogValue ?? 0),
            }
          : undefined;

        const adcMeta = isAnalogInput
          ? {
              ...(created.adcResolution !== undefined
                ? { adcResolution: created.adcResolution }
                : {}),
              ...(created.adcSampleIntervalMs !== undefined
                ? { adcSampleIntervalMs: created.adcSampleIntervalMs }
                : {}),
              ...(created.adcDeltaThreshold !== undefined
                ? { adcDeltaThreshold: created.adcDeltaThreshold }
                : {}),
              ...(created.adcHighThreshold !== undefined
                ? { adcHighThreshold: created.adcHighThreshold }
                : {}),
              ...(created.adcLowThreshold !== undefined
                ? { adcLowThreshold: created.adcLowThreshold }
                : {}),
            }
          : undefined;

        if (created.isVirtual && created.nodeId !== undefined && created.remotePin !== undefined) {
          const virtualPayload = {
            virtualPin: Number(created.pin) | 0,
            nodeId: created.nodeId,
            remotePin: created.remotePin,
            id: created.id,
            type: created.type,
            initState: outputState(created, false),
            ...(pwmMeta !== undefined ? { analogOptions: pwmMeta } : {}),
            ...(adcMeta !== undefined ? { analogInputOptions: adcMeta } : {}),
          };

          withSegmentPublishers(({ publishAddVirtualSegmentCommand }) => {
            publishAddVirtualSegmentCommand(virtualPayload);
          });
        } else {
          withSegmentPublishers(({ publishAddSegmentCommand }) => {
            publishAddSegmentCommand(
              created.id,
              created.type,
              Number(created.pin) | 0,
              outputState(created, false),
              pwmMeta,
              adcMeta,
            );
          });
        }
      }

      if (isAnalogOutput && createdPin) {
        const initVal = created.analogValue ?? 0;
        const res = created.pwmResolution ?? 8;
        const lastNonZero = created.lastNonZeroValue ?? getAnalogMaxDuty(res);

        storeSnapshot.setPinsPwmResolution((prev) => ({ ...prev, [createdPin]: res }));
        storeSnapshot.setPinsAnalogValue((prev) => ({ ...prev, [createdPin]: initVal }));
        storeSnapshot.setPinsLastNonZeroValue((prev) => ({ ...prev, [createdPin]: lastNonZero }));
        storeSnapshot.setPinsState((prev) => ({ ...prev, [createdPin]: initVal > 0 }));
      } else if (isAnalogInput && createdPin) {
        const res = created.adcResolution ?? DEFAULT_ADC_RESOLUTION;

        storeSnapshot.setPinsPwmResolution((prev) => ({ ...prev, [createdPin]: res }));
        storeSnapshot.setPinsAnalogValue((prev) => ({ ...prev, [createdPin]: 0 }));
        storeSnapshot.setPinsState((prev) => ({ ...prev, [createdPin]: false }));
      } else if (
        createdPin &&
        type !== "placeholder" &&
        type !== "input" &&
        storeSnapshot.pinsState[createdPin] === undefined
      ) {
        if (created.isVirtual) {
          // 0x11 ADD_VIRTUAL_SEGMENT already carries initState=false; initialize local state without redundant 0x01
          storeSnapshot.setPinsState((prev) => ({ ...prev, [createdPin]: false }));
        } else {
          void updatePinOnServer(createdPin, false, "ui");
        }
      }

      void persistLocalEspConfigSnapshot();
    },
    [targetPlaceholderId, ensureGroupRegistered, setSegments, updatePinOnServer],
  );

  const handleCreateAuxNode = useCallback(
    (input: CreateAuxNodeInput): boolean => {
      if (!ensureHardwareEditPermission(`aux:create:${input.name}`)) {
        return false;
      }

      const store = useIoTStore.getState();

      const plan = planCreateAuxNode({
        input,
        auxNodes: store.auxNodes,
        groupsOrder: store.groupsOrder,
        groupConfigs: store.groupConfigs,
        segments: store.segments,
        createId: createSegmentId,
      });

      if (!plan.ok) {
        store.showToast(plan.errorMessage, "error");

        return false;
      }

      const auxPayload = {
        nodeId: plan.node.nodeId,
        mac: plan.node.mac,
        pinCapacity: plan.node.pinCapacity,
        chipType: plan.node.chipType,
        name: plan.node.name,
      };

      withSegmentPublishers(({ publishUpsertAuxNodeCommand }) => {
        publishUpsertAuxNodeCommand(auxPayload);
      });

      setAuxNodes(plan.nextAuxNodes);
      setGroupsOrder(plan.nextGroupsOrder);
      setGroupConfigs(plan.nextGroupConfigs);
      setSegments(plan.nextSegments);

      void persistLocalEspConfigSnapshot();
      store.showToast(
        `برد کمکی «${plan.node.name}» با ${plan.placeholdersCreated} جایگاه خالی ثبت شد.`,
        "success",
      );

      return true;
    },
    [setAuxNodes, setGroupConfigs, setGroupsOrder, setSegments],
  );

  const handleUpdateAuxNode = useCallback(
    (nodeId: number, input: CreateAuxNodeInput): boolean => {
      if (!ensureHardwareEditPermission(`aux:update:${nodeId}`)) {
        return false;
      }

      const store = useIoTStore.getState();

      const plan = planUpdateAuxNode({
        nodeId,
        input,
        auxNodes: store.auxNodes,
        groupsOrder: store.groupsOrder,
        groupConfigs: store.groupConfigs,
        segments: store.segments,
        createId: createSegmentId,
      });

      if (!plan.ok) {
        store.showToast(plan.errorMessage, "error");

        return false;
      }

      const updatedAuxPayload = {
        nodeId: plan.node.nodeId,
        mac: plan.node.mac,
        pinCapacity: plan.node.pinCapacity,
        chipType: plan.node.chipType,
        name: plan.node.name,
      };

      withSegmentPublishers(({ publishUpsertAuxNodeCommand }) => {
        publishUpsertAuxNodeCommand(updatedAuxPayload);
      });

      setAuxNodes(plan.nextAuxNodes);
      setGroupsOrder(plan.nextGroupsOrder);
      setGroupConfigs(plan.nextGroupConfigs);
      setSegments(plan.nextSegments);

      void persistLocalEspConfigSnapshot();
      store.showToast(`تنظیمات برد کمکی «${plan.node.name}» به‌روزرسانی شد.`, "success");

      return true;
    },
    [setAuxNodes, setGroupConfigs, setGroupsOrder, setSegments],
  );

  const handleAddPlaceholder = useCallback(
    (groupId: string) => {
      if (!ensureHardwareEditPermission(`placeholder:add:${groupId}`)) {
        return;
      }

      const store = useIoTStore.getState();
      const hwModule = findHwModuleByGroup(store.hwModules, groupId);

      if (hwModule) {
        const modSegments = store.segments.filter(
          (segment) => isModuleChannelSegment(segment) && segment.moduleId === hwModule.moduleId,
        );

        if (modSegments.length > 0) {
          withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
            for (const segment of modSegments) {
              publishDeleteSegmentCommand(segment.id, segment.pin);
            }
          });
        }

        removeHwModule(hwModule.moduleId);
        setGroupsOrder(
          (prev) => planRemoveGroup({ groupsOrder: prev, segments: [], groupId }).nextGroupsOrder,
        );
        setSegments((prev) => {
          const nextSegments = prev
            .filter(
              (segment) =>
                !(isModuleChannelSegment(segment) && segment.moduleId === hwModule.moduleId),
            )
            .map((segment) =>
              Array.isArray(segment.extraGroups) && segment.extraGroups.includes(groupId)
                ? {
                    ...segment,
                    extraGroups: segment.extraGroups.filter((g) => g !== groupId),
                  }
                : segment,
            );

          const remainingLighting = nextSegments.filter(isLightingOutputSegment);
          void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
            syncSelectedLightingSegments(remainingLighting);
          });

          return nextSegments;
        });
        void persistLocalEspConfigSnapshot();
        store.showToast(`ماژول «${hwModule.title}» و کانال‌های آن حذف شدند.`, "success");

        return;
      }

      const auxNode = findAuxNodeByGroup(store.auxNodes, groupId);

      const placeholder: Segment = {
        id: createSegmentId(),
        type: "placeholder",
        pin: "",
        title: auxNode ? "جایگاه خالی برد کمکی" : "جایگاه خالی",
        group: groupId,
      };

      if (auxNode) {
        placeholder.isVirtual = true;
        placeholder.nodeId = auxNode.nodeId;
      }

      setSegments([...store.segments, placeholder]);
      void persistLocalEspConfigSnapshot();
    },
    [setSegments],
  );

  const handleSetupPlaceholder = useCallback(
    (id: string) => {
      setTargetPlaceholderId(id);
      useIoTStore.getState().setActiveModulesTab("add");
      setActiveWorkspaceView("modules");
    },
    [setActiveWorkspaceView],
  );

  const clearTargetPlaceholder = useCallback(() => {
    setTargetPlaceholderId(null);
  }, []);

  const handleGroupColsChange = useCallback(
    (group: string, maxCols: number) => {
      setGroupConfigs((prev) => ({ ...prev, [group]: { ...prev[group], maxCols } }));
      void persistLocalEspConfigSnapshot();
    },
    [setGroupConfigs],
  );

  const handleRemoveSegment = useCallback(
    (id: string) => {
      if (!ensureHardwareEditPermission(`segment:remove:${id}`)) {
        return;
      }

      const store = useIoTStore.getState();

      const { removed, nextSegments } = planRemoveSegmentWithAuxRestore({
        id,
        segments: store.segments,
        auxNodes: store.auxNodes,
        createId: createSegmentId,
      });

      setSegments(nextSegments);
      void persistLocalEspConfigSnapshot();
      const nextLightingSegments = nextSegments.filter(isLightingOutputSegment);
      void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
        syncSelectedLightingSegments(nextLightingSegments);
      });

      if (removed && removed.type !== "placeholder") {
        withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
          publishDeleteSegmentCommand(removed.id, removed.pin);
        });
      }
    },
    [setSegments],
  );

  const handleRemoveGroup = useCallback(
    (groupId: string) => {
      if (!ensureHardwareEditPermission(`group:remove:${groupId}`)) {
        return;
      }

      const store = useIoTStore.getState();
      const hwModule = findHwModuleByGroup(store.hwModules, groupId);

      if (hwModule) {
        const modSegments = store.segments.filter(
          (segment) => isModuleChannelSegment(segment) && segment.moduleId === hwModule.moduleId,
        );

        if (modSegments.length > 0) {
          withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
            for (const segment of modSegments) {
              publishDeleteSegmentCommand(segment.id, segment.pin);
            }
          });
        }

        removeHwModule(hwModule.moduleId);
        setGroupsOrder(
          (prev) => planRemoveGroup({ groupsOrder: prev, segments: [], groupId }).nextGroupsOrder,
        );
        setSegments((prev) => {
          const nextSegments = prev
            .filter(
              (segment) =>
                !(isModuleChannelSegment(segment) && segment.moduleId === hwModule.moduleId),
            )
            .map((segment) =>
              Array.isArray(segment.extraGroups) && segment.extraGroups.includes(groupId)
                ? {
                    ...segment,
                    extraGroups: segment.extraGroups.filter((g) => g !== groupId),
                  }
                : segment,
            );

          const remainingLighting = nextSegments.filter(isLightingOutputSegment);
          void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
            syncSelectedLightingSegments(remainingLighting);
          });

          return nextSegments;
        });
        void persistLocalEspConfigSnapshot();
        store.showToast(`ماژول «${hwModule.title}» و کانال‌های آن حذف شدند.`, "success");

        return;
      }

      const auxNode = findAuxNodeByGroup(store.auxNodes, groupId);

      if (auxNode) {
        withSegmentPublishers(({ publishDeleteAuxNodeCommand }) => {
          publishDeleteAuxNodeCommand(auxNode.nodeId, true, auxNode.mac);
        });
        removeAuxNode(auxNode.nodeId);
        setGroupsOrder(
          (prev) => planRemoveGroup({ groupsOrder: prev, segments: [], groupId }).nextGroupsOrder,
        );
        setSegments((prev) => {
          const nextSegments = prev.filter(
            (segment) =>
              resolveSegmentGroup(segment.group) !== groupId &&
              !(segment.isVirtual && segment.nodeId === auxNode.nodeId),
          );

          const remainingLighting = nextSegments.filter(isLightingOutputSegment);
          void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
            syncSelectedLightingSegments(remainingLighting);
          });

          return nextSegments;
        });
        setCompositeDevices((prev) =>
          prev.filter((device) => resolveSegmentGroup(device.group) !== groupId),
        );
        void persistLocalEspConfigSnapshot();
        store.showToast(`برد کمکی «${auxNode.name}» و قطعه‌های آن حذف شدند.`, "success");

        return;
      }

      const segmentsToDelete = store.segments.filter(
        (segment) =>
          resolveSegmentGroup(segment.group) === groupId && segment.type !== "placeholder",
      );

      if (segmentsToDelete.length > 0) {
        withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
          for (const segment of segmentsToDelete) {
            publishDeleteSegmentCommand(segment.id, segment.pin);
          }
        });
      }

      setGroupsOrder(
        (prev) => planRemoveGroup({ groupsOrder: prev, segments: [], groupId }).nextGroupsOrder,
      );
      setCompositeDevices((prev) =>
        prev.filter((device) => resolveSegmentGroup(device.group) !== groupId),
      );
      setSegments((prev) => {
        const nextSegments = planRemoveGroup({
          groupsOrder: [],
          segments: prev,
          groupId,
        }).nextSegments;

        const remainingLighting = nextSegments.filter(isLightingOutputSegment);
        void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
          syncSelectedLightingSegments(remainingLighting);
        });

        return nextSegments;
      });
      void persistLocalEspConfigSnapshot();
    },
    [removeAuxNode, setCompositeDevices, setGroupsOrder, setSegments],
  );

  const handleUpsertCompositeDevice = useCallback(
    (draft: CompositeDevice, options?: { silent?: boolean }): boolean => {
      if (!ensureHardwareEditPermission(`composite:upsert:${draft.title}`)) {
        return false;
      }

      const store = useIoTStore.getState();
      const normalized = normalizeCompositeDevice(draft);

      if (!normalized) {
        store.showToast("مشخصات تجهیز ترکیبی کامل نیست.", "error");

        return false;
      }

      const validation = validateCompositeDeviceDraft(normalized, store.segments);

      if (!validation.valid) {
        store.showToast(validation.errorMessage ?? "پیکربندی تجهیز ترکیبی معتبر نیست.", "error");

        return false;
      }

      const existed = store.compositeDevices.some((item) => item.id === normalized.id);
      ensureGroupRegistered(normalized.group);
      upsertCompositeDevice(normalized);
      void persistLocalEspConfigSnapshot();

      if (!options?.silent) {
        store.showToast(
          existed
            ? `تجهیز «${normalized.title}» به‌روزرسانی شد.`
            : `تجهیز «${normalized.title}» در گروه «${normalized.group}» ثبت شد.`,
          "success",
        );
      }

      return true;
    },
    [ensureGroupRegistered, upsertCompositeDevice],
  );

  const handleRemoveCompositeDevice = useCallback(
    (id: string) => {
      if (!ensureHardwareEditPermission(`composite:remove:${id}`)) {
        return;
      }

      const store = useIoTStore.getState();
      const target = store.compositeDevices.find((item) => item.id === id);

      if (!target) return;

      removeCompositeDevice(id);
      void persistLocalEspConfigSnapshot();
      store.showToast(`تجهیز «${target.title}» حذف شد؛ قطعات پایه حفظ شدند.`, "success");
    },
    [removeCompositeDevice],
  );

  return {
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
  };
}
