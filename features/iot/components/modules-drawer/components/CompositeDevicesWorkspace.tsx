"use client";

import {
  ArrowUpLeft,
  Check,
  Layers,
  Pencil,
  Plus,
  X,
} from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useDashboardActions } from "@/features/dashboard";
import type {
  CompositeDevice,
  CompositeDeviceKind,
  Segment,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { isAnalogInputSegment, isDigitalInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import {
  buildThermostatHardwareRule,
  COMPOSITE_DEVICE_KINDS,
  createCompositeDeviceId,
  DEFAULT_RGB_HEX,
  DEFAULT_THERMOSTAT_HYSTERESIS_C,
  DEFAULT_THERMOSTAT_TARGET_C,
  getCompositeDeviceKindMeta,
  getCompositeDeviceMemberIds,
  validateCompositeDeviceDraft,
} from "@/features/iot/utils/compositeDevices";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { EASE_OUT } from "@/lib/ease";
import CompositeDeviceKindFields, {
  type CompositeKindDraftState,
} from "./CompositeDeviceKindFields";
import IconPicker from "./IconPicker";

const NEW_GROUP_SENTINEL = "__new_group__";

function createInitialKindDraft(): CompositeKindDraftState {
  return {
    sensorSegmentId: "",
    thermostatOutputs: [],
    targetTempC: DEFAULT_THERMOSTAT_TARGET_C,
    hysteresisC: DEFAULT_THERMOSTAT_HYSTERESIS_C,
    thermostatMode: "auto",
    syncHardwareRules: true,
    doorSensorId: "",
    doorActuatorId: "",
    doorLockId: "",
    doorActiveMeansOpen: true,
    doorActionMode: "pulse",
    rgbRedId: "",
    rgbGreenId: "",
    rgbBlueId: "",
    rgbWhiteId: "",
    bundleMemberIds: [],
  };
}

function buildKindDraftFromDevice(device: CompositeDevice): CompositeKindDraftState {
  const base = createInitialKindDraft();

  if (device.kind === "thermostat") {
    return {
      ...base,
      sensorSegmentId: device.thermostat.sensorSegmentId,
      thermostatOutputs: device.thermostat.outputs.map((item) => ({ ...item })),
      targetTempC: device.thermostat.targetTempC,
      hysteresisC: device.thermostat.hysteresisC,
      thermostatMode: device.thermostat.mode,
      syncHardwareRules: device.thermostat.syncHardwareRules,
    };
  }

  if (device.kind === "smart_door") {
    return {
      ...base,
      doorSensorId: device.smartDoor.sensorSegmentId,
      doorActuatorId: device.smartDoor.controlSegmentId,
      doorLockId: device.smartDoor.lockSegmentId ?? "",
      doorActiveMeansOpen: device.smartDoor.activeMeansOpen,
      doorActionMode: device.smartDoor.actionMode,
    };
  }

  if (device.kind === "rgb_controller") {
    return {
      ...base,
      rgbRedId: device.rgbController.redSegmentId,
      rgbGreenId: device.rgbController.greenSegmentId,
      rgbBlueId: device.rgbController.blueSegmentId,
      rgbWhiteId: device.rgbController.whiteSegmentId ?? "",
    };
  }

  return {
    ...base,
    bundleMemberIds: [...device.customBundle.memberSegmentIds],
  };
}

interface SavedCompositeDeviceRowProps {
  device: CompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
  isEditing: boolean;
  onEdit: (deviceId: string) => void;
  onRemove: (deviceId: string) => void;
  onJumpToHome: () => void;
}

function SavedCompositeDeviceRow({
  device,
  segmentsById,
  isEditing,
  onEdit,
  onRemove,
  onJumpToHome,
}: SavedCompositeDeviceRowProps) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();
  const meta = getCompositeDeviceKindMeta(device.kind);
  const rawIcon = device.icon?.trim() ?? "";
  const isRegisteredIcon = Boolean(rawIcon) && hasIcon(rawIcon);
  const showEmoji = Boolean(rawIcon) && !isRegisteredIcon && !/^[A-Za-z0-9_-]+$/.test(rawIcon);
  const DeviceIcon = getSegmentIcon(isRegisteredIcon ? rawIcon : meta.defaultIcon);

  const memberTitles = useMemo(() => {
    const ids = getCompositeDeviceMemberIds(device);
    const titles: string[] = [];

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (!id) continue;
      const seg = segmentsById.get(id);

      if (seg) titles.push(seg.title);
    }

    return titles;
  }, [device, segmentsById]);

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onRemove(device.id);
  };

  return (
    <li className="min-w-0">
      <Card
        ref={ref}
        style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
        className={`flex min-w-0 flex-row items-start justify-between gap-3 !rounded-xl !p-3.5 text-start shadow-none transition-[border-color,background-color] duration-150 ${
          isEditing
            ? "!border-accent3 !bg-accent3/8"
            : "!border-border-color !bg-bg-main/70 md:hover:!border-accent3/45"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent3/30 bg-accent3/10 text-accent3">
            {showEmoji ? (
              <span className="text-base leading-none">{device.icon}</span>
            ) : (
              React.createElement(DeviceIcon, {
                className: "size-4",
                strokeWidth: 1.75,
                "aria-hidden": true,
              })
            )}
          </span>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="heading-item min-w-0 break-words">{device.title}</h3>
              <span className="inline-flex min-h-6 shrink-0 items-center rounded-md border border-accent3/25 bg-accent3/10 px-2 text-micro font-medium text-accent3">
                {meta.shortLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
              <span className="inline-flex min-h-6 items-center rounded-lg bg-card-bg-solid px-2.5">
                گروه {device.group}
              </span>
              {device.hideMemberSegments && (
                <span className="text-micro text-text-muted">قطعات پایه مخفی در خانه</span>
              )}
            </div>

            {memberTitles.length > 0 && (
              <p className="break-words text-xs leading-5 text-text-secondary">
                قطعات متصل: {memberTitles.join("، ")}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onJumpToHome}
            aria-label={`مشاهده ${device.title} در داشبورد خانه`}
            className="min-h-9 px-2.5 text-xs"
          >
            <ArrowUpLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">خانه</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onEdit(device.id)}
            aria-label={`ویرایش ${device.title}`}
            className="min-h-9 px-2.5 text-xs"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">ویرایش</span>
          </Button>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={handleConfirmDelete}
            label={`حذف تجهیز ${device.title}`}
            classNames={{ confirmation: "shadow-md ring-1 ring-border/80" }}
          />
        </div>
      </Card>
    </li>
  );
}

export default function CompositeDevicesWorkspace() {
  const formId = useId();

  const { handleUpsertCompositeDevice, handleRemoveCompositeDevice, handleUpdateSegmentRule } =
    useDashboardActions();

  const segments = useIoTStore((state) => state.segments);
  const compositeDevices = useIoTStore((state) => state.compositeDevices);
  const groupsOrder = useIoTStore((state) => state.groupsOrder);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const editingCompositeDeviceId = useIoTStore((state) => state.editingCompositeDeviceId);
  const compositeDraftGroup = useIoTStore((state) => state.compositeDraftGroup);
  const openCompositeDeviceEditor = useIoTStore((state) => state.openCompositeDeviceEditor);
  const clearCompositeDeviceEditor = useIoTStore((state) => state.clearCompositeDeviceEditor);
  const setActiveModulesTab = useIoTStore((state) => state.setActiveModulesTab);
  const setActiveWorkspaceView = useIoTStore((state) => state.setActiveWorkspaceView);

  const availableGroups = useMemo(() => {
    const groupSet = new Set<string>();

    for (let i = 0; i < groupsOrder.length; i++) {
      const group = groupsOrder[i]?.trim();
      if (group) groupSet.add(group);
    }

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg) groupSet.add(resolveSegmentGroup(seg.group));
    }

    for (let i = 0; i < compositeDevices.length; i++) {
      const group = compositeDevices[i]?.group.trim();
      if (group) groupSet.add(group);
    }

    return Array.from(groupSet).sort((a, b) => a.localeCompare(b, "fa"));
  }, [compositeDevices, groupsOrder, segments]);

  const segmentsById = useMemo(() => {
    const map = new Map<string, Segment>();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg) map.set(seg.id, seg);
    }

    return map;
  }, [segments]);

  const categorizedSegments = useMemo(() => {
    const analogInputs: Segment[] = [];
    const digitalInputs: Segment[] = [];
    const digitalOutputs: Segment[] = [];
    const analogOutputs: Segment[] = [];
    const allOutputs: Segment[] = [];
    const allActiveSegments: Segment[] = [];

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];

      if (!seg || seg.type === "placeholder") continue;

      allActiveSegments.push(seg);

      if (isAnalogInputSegment(seg)) {
        analogInputs.push(seg);
      } else if (isDigitalInputSegment(seg)) {
        digitalInputs.push(seg);
      } else if (isAnalogOutputSegment(seg)) {
        analogOutputs.push(seg);
        allOutputs.push(seg);
      } else if (seg.type === "gpio_toggle") {
        digitalOutputs.push(seg);
        allOutputs.push(seg);
      }
    }

    return {
      analogInputs,
      digitalInputs,
      digitalOutputs,
      analogOutputs,
      allOutputs,
      allActiveSegments,
    };
  }, [segments]);

  const [kind, setKind] = useState<CompositeDeviceKind>("thermostat");
  const [title, setTitle] = useState("");

  const [selectedGroup, setSelectedGroup] = useState<string>(
    () => availableGroups[0] ?? NEW_GROUP_SENTINEL,
  );

  const [customGroupName, setCustomGroupName] = useState("");
  const [icon, setIcon] = useState<string>(getCompositeDeviceKindMeta("thermostat").defaultIcon);
  const [hideMemberSegments, setHideMemberSegments] = useState(true);

  const [kindDraft, setKindDraft] = useState<CompositeKindDraftState>(() =>
    createInitialKindDraft(),
  );

  const [validationError, setValidationError] = useState<string | null>(null);

  const editingDevice = useMemo(
    () =>
      editingCompositeDeviceId
        ? (compositeDevices.find((item) => item.id === editingCompositeDeviceId) ?? null)
        : null,
    [compositeDevices, editingCompositeDeviceId],
  );

  // Sync editor form whenever user opens an existing device for edit or triggers quick-add from a group menu.
  useEffect(() => {
    if (editingDevice) {
      setKind(editingDevice.kind);
      setTitle(editingDevice.title);
      setIcon(editingDevice.icon || getCompositeDeviceKindMeta(editingDevice.kind).defaultIcon);
      setHideMemberSegments(editingDevice.hideMemberSegments);
      setKindDraft(buildKindDraftFromDevice(editingDevice));
      setValidationError(null);

      if (availableGroups.includes(editingDevice.group)) {
        setSelectedGroup(editingDevice.group);
        setCustomGroupName("");
      } else {
        setSelectedGroup(NEW_GROUP_SENTINEL);
        setCustomGroupName(editingDevice.group);
      }

      return;
    }

    if (compositeDraftGroup) {
      if (availableGroups.includes(compositeDraftGroup)) {
        setSelectedGroup(compositeDraftGroup);
        setCustomGroupName("");
      } else {
        setSelectedGroup(NEW_GROUP_SENTINEL);
        setCustomGroupName(compositeDraftGroup);
      }
    }
  }, [availableGroups, compositeDraftGroup, editingDevice]);

  // Keep default group selection valid if groups appear after initial mount.
  useEffect(() => {
    if (
      !editingDevice &&
      selectedGroup === NEW_GROUP_SENTINEL &&
      !customGroupName.trim() &&
      availableGroups[0]
    ) {
      setSelectedGroup(availableGroups[0]);
    }
  }, [availableGroups, customGroupName, editingDevice, selectedGroup]);

  const handlePatchKindDraft = useCallback((patch: Partial<CompositeKindDraftState>) => {
    setKindDraft((prev) => ({ ...prev, ...patch }));
    setValidationError(null);
  }, []);

  const handleSelectKind = useCallback(
    (nextKind: CompositeDeviceKind) => {
      if (editingDevice) return;

      setKind(nextKind);
      setIcon(getCompositeDeviceKindMeta(nextKind).defaultIcon);
      setValidationError(null);
    },
    [editingDevice],
  );

  const resetForm = useCallback(() => {
    clearCompositeDeviceEditor();
    setKind("thermostat");
    setTitle("");
    setIcon(getCompositeDeviceKindMeta("thermostat").defaultIcon);
    setHideMemberSegments(true);
    setKindDraft(createInitialKindDraft());
    setValidationError(null);
    setSelectedGroup(availableGroups[0] ?? NEW_GROUP_SENTINEL);
    setCustomGroupName("");
  }, [availableGroups, clearCompositeDeviceEditor]);

  const handleJumpToAddSegment = useCallback(() => {
    setActiveModulesTab("add");
  }, [setActiveModulesTab]);

  const handleJumpToHome = useCallback(() => {
    setActiveWorkspaceView("home");
  }, [setActiveWorkspaceView]);

  const handleEditSavedDevice = useCallback(
    (deviceId: string) => {
      openCompositeDeviceEditor({ deviceId });
    },
    [openCompositeDeviceEditor],
  );

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      const resolvedGroup =
        selectedGroup === NEW_GROUP_SENTINEL ? customGroupName.trim() : selectedGroup.trim();

      const finalGroup = resolvedGroup || "عمومی";
      const meta = getCompositeDeviceKindMeta(kind);
      const trimmedTitle = title.trim();
      const baseId = editingDevice?.id ?? createCompositeDeviceId();
      const finalIcon = icon.trim() || meta.defaultIcon;

      let candidate: CompositeDevice;

      if (kind === "thermostat") {
        candidate = {
          id: baseId,
          kind: "thermostat",
          title: trimmedTitle,
          group: finalGroup,
          icon: finalIcon,
          hideMemberSegments,
          thermostat: {
            sensorSegmentId: kindDraft.sensorSegmentId,
            outputs: kindDraft.thermostatOutputs,
            targetTempC: kindDraft.targetTempC,
            hysteresisC: kindDraft.hysteresisC,
            mode: kindDraft.thermostatMode,
            syncHardwareRules: kindDraft.syncHardwareRules,
          },
        };
      } else if (kind === "smart_door") {
        candidate = {
          id: baseId,
          kind: "smart_door",
          title: trimmedTitle,
          group: finalGroup,
          icon: finalIcon,
          hideMemberSegments,
          smartDoor: {
            sensorSegmentId: kindDraft.doorSensorId,
            controlSegmentId: kindDraft.doorActuatorId,
            ...(kindDraft.doorLockId ? { lockSegmentId: kindDraft.doorLockId } : {}),
            activeMeansOpen: kindDraft.doorActiveMeansOpen,
            actionMode: kindDraft.doorActionMode,
          },
        };
      } else if (kind === "rgb_controller") {
        const lastNonZeroHex =
          editingDevice?.kind === "rgb_controller"
            ? editingDevice.rgbController.lastNonZeroHex
            : DEFAULT_RGB_HEX;

        candidate = {
          id: baseId,
          kind: "rgb_controller",
          title: trimmedTitle,
          group: finalGroup,
          icon: finalIcon,
          hideMemberSegments,
          rgbController: {
            redSegmentId: kindDraft.rgbRedId,
            greenSegmentId: kindDraft.rgbGreenId,
            blueSegmentId: kindDraft.rgbBlueId,
            ...(kindDraft.rgbWhiteId ? { whiteSegmentId: kindDraft.rgbWhiteId } : {}),
            ...(lastNonZeroHex !== undefined ? { lastNonZeroHex } : {}),
          },
        };
      } else {
        candidate = {
          id: baseId,
          kind: "custom_bundle",
          title: trimmedTitle,
          group: finalGroup,
          icon: finalIcon,
          hideMemberSegments,
          customBundle: {
            memberSegmentIds: kindDraft.bundleMemberIds,
          },
        };
      }

      const validation = validateCompositeDeviceDraft(candidate, segments);

      if (!validation.valid) {
        setValidationError(validation.errorMessage ?? "اطلاعات تجهیز را تکمیل کن.");

        return;
      }

      const saved = handleUpsertCompositeDevice(candidate);

      if (!saved) return;

      if (candidate.kind === "thermostat" && candidate.thermostat.syncHardwareRules) {
        const sensorSeg = segmentsById.get(candidate.thermostat.sensorSegmentId);

        if (sensorSeg) {
          const compiledRule = buildThermostatHardwareRule({
            device: candidate,
            sensorSegment: sensorSeg,
            segmentsById,
          });

          handleUpdateSegmentRule(sensorSeg.id, compiledRule);
        }
      }

      resetForm();
    },
    [
      customGroupName,
      editingDevice,
      handleUpdateSegmentRule,
      handleUpsertCompositeDevice,
      hideMemberSegments,
      icon,
      kind,
      kindDraft,
      resetForm,
      segments,
      segmentsById,
      selectedGroup,
      title,
    ],
  );

  const isCreatingNewGroup = selectedGroup === NEW_GROUP_SENTINEL;
  const currentMeta = getCompositeDeviceKindMeta(kind);

  return (
    <div className="@container/composite-builder space-y-fluid-md text-start" dir="rtl">
      {/* Builder Card */}
      <div className="min-w-0 sm:bezel-shell">
        <div className="bezel-core min-w-0 p-fluid-md">
          <form onSubmit={handleSubmit} className="space-y-fluid-sm">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-color/80 pb-fluid-sm">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3">
                  <Layers className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="heading-panel">
                    {editingDevice ? `ویرایش «${editingDevice.title}»` : "ساخت تجهیز ترکیبی جدید"}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    چند پایه مرتبط را به‌صورت یک تجهیز هوشمند یکپارچه در گروه دلخواه نمایش بده.
                  </p>
                </div>
              </div>

              {editingDevice && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetForm}
                  className="min-h-9 gap-1.5 text-xs"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  انصراف از ویرایش
                </Button>
              )}
            </div>

            {/* Kind Selector Cards */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-text-primary">نوع تجهیز</span>
              <fieldset
                aria-label="انتخاب نوع تجهیز ترکیبی"
                className="m-0 grid grid-cols-1 gap-2 border-0 p-0 @sm/composite-builder:grid-cols-2 @xl/composite-builder:grid-cols-4"
              >
                {COMPOSITE_DEVICE_KINDS.map((item) => {
                  const isSelected = kind === item.kind;
                  const KindIcon = getSegmentIcon(item.defaultIcon);

                  return (
                    <button
                      key={item.kind}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={Boolean(editingDevice) && !isSelected}
                      onClick={() => handleSelectKind(item.kind)}
                      className={`flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-3 text-start transition-[background-color,border-color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                        isSelected
                          ? "border-accent3 bg-accent3/10"
                          : "border-border-color bg-bg-main/60 hover:border-accent3/45"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span
                          className={`flex size-8 items-center justify-center rounded-lg border ${
                            isSelected
                              ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                              : "border-border-color bg-card-bg-solid text-accent3"
                          }`}
                        >
                          {React.createElement(KindIcon, {
                            className: "size-4",
                            strokeWidth: 1.75,
                            "aria-hidden": true,
                          })}
                        </span>
                        {isSelected && (
                          <Check
                            className="size-4 text-accent3"
                            strokeWidth={2.2}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <span className="block text-xs font-semibold text-text-primary">
                          {item.label}
                        </span>
                        <span className="block text-micro leading-4 text-text-secondary">
                          {item.summary}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </fieldset>
            </div>

            {/* Common Fields: Title + Target Group */}
            <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={`${formId}-title`}
                  className="block text-xs font-semibold text-text-primary"
                >
                  نام تجهیز
                </label>
                <Input
                  id={`${formId}-title`}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setValidationError(null);
                  }}
                  placeholder={`مثلاً ${currentMeta.defaultTitle} پذیرایی`}
                  maxLength={48}
                  autoComplete="off"
                  className="h-11 text-base sm:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <span
                  id={`${formId}-group-label`}
                  className="block text-xs font-semibold text-text-primary"
                >
                  گروه نمایش در داشبورد
                </span>
                <Select
                  id={`${formId}-group`}
                  aria-labelledby={`${formId}-group-label`}
                  dir="rtl"
                  value={selectedGroup}
                  onChange={(event) => {
                    setSelectedGroup(event.target.value);
                    setValidationError(null);
                  }}
                  className="h-11 w-full rounded-xl"
                >
                  {availableGroups.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                  <option value={NEW_GROUP_SENTINEL}>ساخت گروه جدید…</option>
                </Select>
              </div>
            </div>

            {/* New Group Name Input */}
            <AutoHeight deps={[isCreatingNewGroup]}>
              {isCreatingNewGroup && (
                <div className="space-y-1.5 pt-0.5">
                  <label
                    htmlFor={`${formId}-new-group`}
                    className="block text-xs font-semibold text-text-primary"
                  >
                    نام گروه جدید
                  </label>
                  <Input
                    id={`${formId}-new-group`}
                    value={customGroupName}
                    onChange={(event) => {
                      setCustomGroupName(event.target.value);
                      setValidationError(null);
                    }}
                    placeholder="مثلاً پذیرایی یا حیاط"
                    maxLength={40}
                    autoComplete="off"
                    className="h-11 text-base sm:text-sm"
                  />
                </div>
              )}
            </AutoHeight>

            {/* Kind-Specific Member Bindings & Controls */}
            <div className="rounded-xl border border-border-color/80 bg-card-bg-solid/50 p-3.5 sm:p-4">
              <CompositeDeviceKindFields
                kind={kind}
                draft={kindDraft}
                onPatchDraft={handlePatchKindDraft}
                analogInputs={categorizedSegments.analogInputs}
                digitalInputs={categorizedSegments.digitalInputs}
                digitalOutputs={categorizedSegments.digitalOutputs}
                analogOutputs={categorizedSegments.analogOutputs}
                allOutputs={categorizedSegments.allOutputs}
                allActiveSegments={categorizedSegments.allActiveSegments}
                animationsEnabled={animationsEnabled}
                onJumpToAddSegment={handleJumpToAddSegment}
              />
            </div>

            {/* Icon Picker + Hide Member Segments Toggle */}
            <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-2">
              <IconPicker
                label="آیکون تجهیز"
                isOptional
                selectedIcon={icon}
                onSelectIcon={setIcon}
              />

              <button
                type="button"
                role="switch"
                aria-checked={hideMemberSegments}
                onClick={() => setHideMemberSegments((prev) => !prev)}
                className="flex min-h-14 cursor-pointer items-center justify-between gap-3 self-end rounded-xl border border-border-color bg-bg-main/60 px-3.5 py-2.5 text-start transition-colors hover:border-accent3/50"
              >
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-text-primary">
                    مخفی‌کردن کارت‌های پایه در خانه
                  </span>
                  <span className="mt-0.5 block text-micro leading-4 text-text-secondary">
                    پایه‌های عضو فقط در قالب این تجهیز نمایش داده شوند.
                  </span>
                </div>
                <GrainToggleEffect
                  value={hideMemberSegments}
                  size="sm"
                  reducedMotion={!animationsEnabled}
                />
              </button>
            </div>

            {/* Validation Error */}
            <AutoHeight deps={[validationError]}>
              {validationError && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
                >
                  {validationError}
                </div>
              )}
            </AutoHeight>

            {/* Submit Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-color/80 pt-3">
              {editingDevice && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={resetForm}
                  className="min-h-11 text-xs font-semibold"
                >
                  انصراف
                </Button>
              )}
              <Button
                type="submit"
                variant="default"
                size="lg"
                className="min-h-11 gap-2 px-5 text-xs font-semibold"
              >
                <Plus className="size-4" aria-hidden="true" />
                {editingDevice ? "ذخیره تغییرات تجهیز" : "ساخت تجهیز ترکیبی"}
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* Saved Composite Devices List */}
      <div className="min-w-0 sm:bezel-shell">
        <section
          aria-labelledby={`${formId}-saved-heading`}
          className="bezel-core min-w-0 space-y-fluid-sm p-fluid-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-color/80 pb-fluid-sm">
            <div className="flex items-center gap-2">
              <h2 id={`${formId}-saved-heading`} className="heading-panel">
                تجهیزات ترکیبی ساخته‌شده
              </h2>
              <span className="font-mono text-xs font-medium tabular-nums text-text-secondary">
                {compositeDevices.length} تجهیز
              </span>
            </div>
          </div>

          {compositeDevices.length === 0 ? (
            <Effect
              fade
              slide={{ direction: "up", offset: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="space-y-2 rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-8 text-center"
            >
              <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3">
                <Layers className="size-5" strokeWidth={1.7} aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-text-primary">
                هنوز تجهیز ترکیبی ساخته نشده است
              </p>
              <p className="mx-auto max-w-md text-xs leading-5 text-text-secondary">
                با فرم بالا چند پایه مرتبط را به ترموستات، در هوشمند، کنترلر RGB یا تجهیز سفارشی
                تبدیل کن.
              </p>
            </Effect>
          ) : (
            <ul
              aria-label="فهرست تجهیزات ترکیبی"
              className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 @xl/composite-builder:grid-cols-2"
            >
              {compositeDevices.map((device) => (
                <SavedCompositeDeviceRow
                  key={device.id}
                  device={device}
                  segmentsById={segmentsById}
                  isEditing={editingDevice?.id === device.id}
                  onEdit={handleEditSavedDevice}
                  onRemove={handleRemoveCompositeDevice}
                  onJumpToHome={handleJumpToHome}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
