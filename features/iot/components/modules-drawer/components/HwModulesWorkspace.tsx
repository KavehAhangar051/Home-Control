"use client";

import { ChevronDown, ChevronUp, Pencil } from "lucide-react";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import {
  createSegmentId,
  planGroupConfigRegistration,
  planGroupOrderRegistration,
} from "@/features/iot/hooks/achaemenidState/core/segmentOperations";
import type { HwModuleConfig, HwModuleKind, Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { withSegmentPublishers } from "@/features/iot/services/mqtt/lazyPublishers";
import { planRemoveHwModule, planSaveHwModule } from "@/features/iot/utils/hwModulePlanner";
import { isModuleChannelSegment, MAX_HW_MODULES } from "@/features/iot/utils/hwModuleUtils";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import HwModuleChannelGroupsPanel from "./HwModuleChannelGroupsPanel";
import HwModuleFormCard from "./HwModuleFormCard";

export default function HwModulesWorkspace() {
  const hwModules = useIoTStore((s) => s.hwModules);
  const segments = useIoTStore((s) => s.segments);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const setHwModules = useIoTStore((s) => s.setHwModules);
  const setSegments = useIoTStore((s) => s.setSegments);
  const setGroupsOrder = useIoTStore((s) => s.setGroupsOrder);
  const setGroupConfigs = useIoTStore((s) => s.setGroupConfigs);
  const showToast = useIoTStore((s) => s.showToast);

  const [editingModuleId, setEditingModuleId] = useState<number | null>(null);
  const [expandedModuleId, setExpandedModuleId] = useState<number | null>(null);
  const [kind, setKind] = useState<HwModuleKind>("shift_register_74hc595");
  const [title, setTitle] = useState("");
  const [groupName, setGroupName] = useState("");
  const [chipCount, setChipCount] = useState<number>(1);
  const [dataPin, setDataPin] = useState("14");
  const [clockPin, setClockPin] = useState("12");
  const [latchPin, setLatchPin] = useState("13");
  const [formError, setFormError] = useState<string | null>(null);

  const isEditMode = editingModuleId !== null;
  const isCapacityFull = !isEditMode && hwModules.length >= MAX_HW_MODULES;

  const syncLighting = useCallback((nextSegments: Segment[]) => {
    const nextLighting = nextSegments.filter(isLightingOutputSegment);

    void import("@/features/lighting").then(({ syncSelectedLightingSegments }) => {
      syncSelectedLightingSegments(nextLighting);
    });
  }, []);

  const resetForm = useCallback(() => {
    setEditingModuleId(null);
    setKind("shift_register_74hc595");
    setTitle("");
    setGroupName("");
    setChipCount(1);
    setDataPin("14");
    setClockPin("12");
    setLatchPin("13");
    setFormError(null);
  }, []);

  const handleStartEdit = useCallback((mod: HwModuleConfig) => {
    setEditingModuleId(mod.moduleId);
    setKind(mod.kind);
    setTitle(mod.title);
    setGroupName(mod.groupName);
    setChipCount(mod.chipCount);
    setDataPin(String(mod.pins.data));
    setClockPin(String(mod.pins.clock));
    setLatchPin(String(mod.pins.latch));
    setFormError(null);
  }, []);

  const handleSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const store = useIoTStore.getState();

      const result = planSaveHwModule({
        editingModuleId,
        input: {
          kind,
          title,
          groupName: groupName.trim() || title.trim(),
          chipCount,
          pins: { data: dataPin, clock: clockPin, latch: latchPin },
        },
        hwModules: store.hwModules,
        segments: store.segments,
        groupsOrder: store.groupsOrder,
        groupConfigs: store.groupConfigs,
        createId: createSegmentId,
      });

      if (!result.ok) {
        setFormError(result.errorMessage);
        showToast(result.errorMessage, "error");

        return;
      }

      setHwModules(result.nextHwModules);
      setSegments(result.nextSegments);
      setGroupsOrder(result.nextGroupsOrder);
      setGroupConfigs(result.nextGroupConfigs);
      syncLighting(result.nextSegments);

      setExpandedModuleId(result.module.moduleId);
      showToast(
        isEditMode
          ? `ماژول «${result.module.title}» به‌روزرسانی شد (${result.module.channelCount} خروجی دیجیتال).`
          : `ماژول «${result.module.title}» با ${result.module.channelCount} خروجی دیجیتال در گروه «${result.module.groupName}» ثبت شد.`,
        "success",
      );
      resetForm();
    },
    [
      chipCount,
      clockPin,
      dataPin,
      editingModuleId,
      groupName,
      isEditMode,
      kind,
      latchPin,
      resetForm,
      setGroupConfigs,
      setGroupsOrder,
      setHwModules,
      setSegments,
      showToast,
      syncLighting,
      title,
    ],
  );

  const handleRemoveModule = useCallback(
    (moduleId: number) => {
      const store = useIoTStore.getState();

      const plan = planRemoveHwModule({
        moduleId,
        hwModules: store.hwModules,
        segments: store.segments,
        groupsOrder: store.groupsOrder,
      });

      if (plan.removedSegments.length > 0) {
        withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
          for (const seg of plan.removedSegments) {
            publishDeleteSegmentCommand(seg.id, seg.pin);
          }
        });
      }

      setHwModules(plan.nextHwModules);
      setSegments(plan.nextSegments);
      setGroupsOrder(plan.nextGroupsOrder);
      syncLighting(plan.nextSegments);

      if (editingModuleId === moduleId) resetForm();

      if (expandedModuleId === moduleId) setExpandedModuleId(null);

      if (plan.removedModule) {
        showToast(`ماژول «${plan.removedModule.title}» و تمام خروجی‌های آن حذف شدند.`, "success");
      }
    },
    [
      editingModuleId,
      expandedModuleId,
      resetForm,
      setGroupsOrder,
      setHwModules,
      setSegments,
      showToast,
      syncLighting,
    ],
  );

  const handleUpdateChannelTitle = useCallback(
    (segmentId: string, nextTitle: string) => {
      setSegments((prev) =>
        prev.map((seg) => (seg.id === segmentId ? { ...seg, title: nextTitle } : seg)),
      );
    },
    [setSegments],
  );

  const handleToggleExtraGroup = useCallback(
    (segment: Segment, targetGroup: string, checked: boolean) => {
      const normalizedGroup = resolveSegmentGroup(targetGroup);

      if (normalizedGroup === resolveSegmentGroup(segment.group)) return;

      if (checked) {
        setGroupConfigs((prev) => planGroupConfigRegistration(prev, normalizedGroup));
        setGroupsOrder((prev) => planGroupOrderRegistration(prev, normalizedGroup));
      }

      setSegments((prev) =>
        prev.map((seg) => {
          if (seg.id !== segment.id) return seg;

          const current = Array.isArray(seg.extraGroups) ? seg.extraGroups : [];

          const nextExtra = checked
            ? current.includes(normalizedGroup)
              ? current
              : [...current, normalizedGroup]
            : current.filter((g) => g !== normalizedGroup);

          return { ...seg, extraGroups: nextExtra };
        }),
      );
    },
    [setGroupConfigs, setGroupsOrder, setSegments],
  );

  const availableGroups = useMemo(() => {
    const set = new Set<string>();

    for (const g of groupsOrder) {
      if (g.trim()) set.add(g.trim());
    }

    for (const seg of segments) {
      if (seg.type !== "placeholder") {
        set.add(resolveSegmentGroup(seg.group));

        for (const eg of seg.extraGroups ?? []) {
          if (eg.trim()) set.add(eg.trim());
        }
      }
    }

    return Array.from(set).sort((a, b) => a.localeCompare(b, "fa"));
  }, [groupsOrder, segments]);

  const segmentsByModuleId = useMemo(() => {
    const map = new Map<number, Segment[]>();

    for (const seg of segments) {
      if (!isModuleChannelSegment(seg) || seg.moduleId === undefined) continue;
      const list = map.get(seg.moduleId) ?? [];

      list.push(seg);
      map.set(seg.moduleId, list);
    }

    for (const list of map.values()) {
      list.sort((a, b) => (a.moduleChannel ?? 0) - (b.moduleChannel ?? 0));
    }

    return map;
  }, [segments]);

  return (
    <div className="space-y-fluid-md">
      <HwModuleFormCard
        isEditMode={isEditMode}
        isCapacityFull={isCapacityFull}
        kind={kind}
        title={title}
        groupName={groupName}
        chipCount={chipCount}
        dataPin={dataPin}
        clockPin={clockPin}
        latchPin={latchPin}
        formError={formError}
        onKindChange={setKind}
        onTitleChange={setTitle}
        onGroupNameChange={setGroupName}
        onChipCountChange={setChipCount}
        onDataPinChange={setDataPin}
        onClockPinChange={setClockPin}
        onLatchPinChange={setLatchPin}
        onCancelEdit={resetForm}
        onSubmit={handleSubmit}
      />

      <div className="sm:bezel-shell">
        <div className="bezel-core space-y-fluid-sm p-fluid-md">
          <div className="flex flex-wrap items-center justify-between gap-fluid-xs border-b border-border-color/80 pb-fluid-sm">
            <h2 className="heading-panel">ماژول‌های آماده ثبت‌شده ({hwModules.length})</h2>
            <span className="text-xs text-text-secondary">
              خروجی‌های هر ماژول علاوه بر گروه اختصاصی خود می‌توانند در سایر گروه‌ها نیز قرار گیرند.
            </span>
          </div>

          {hwModules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-text-primary">
                هنوز ماژول آماده‌ای ثبت نشده است
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                از فرم بالا یک شیفت‌رجیستر 74HC595 اضافه کنید تا ۸ تا ۳۲ خروجی دیجیتال با تنها ۳ پایه
                بسازید.
              </p>
            </div>
          ) : (
            <div className="space-y-fluid-xs">
              {hwModules.map((mod) => {
                const modSegments = segmentsByModuleId.get(mod.moduleId) ?? [];
                const isExpanded = expandedModuleId === mod.moduleId;

                return (
                  <Card
                    key={mod.id}
                    className="!rounded-xl !border-border-color !bg-bg-main/70 !p-fluid-sm !gap-fluid-xs shadow-none"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="heading-item wrap-anywhere">{mod.title}</h3>
                          <span className="inline-flex min-h-6 items-center rounded-md border border-accent3/30 bg-accent3/10 px-2 text-xs font-medium text-accent3">
                            74HC595 · {mod.channelCount} خروجی
                          </span>
                          <span className="inline-flex min-h-6 items-center rounded-md bg-card-bg-solid px-2 font-mono text-xs text-text-secondary">
                            گروه {mod.groupName}
                          </span>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-2 font-mono text-xs text-text-secondary"
                          dir="ltr"
                        >
                          <span>DS: GPIO {mod.pins.data}</span>
                          <span>·</span>
                          <span>SHCP: GPIO {mod.pins.clock}</span>
                          <span>·</span>
                          <span>STCP: GPIO {mod.pins.latch}</span>
                          <span>·</span>
                          <span>mod#{mod.moduleId}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setExpandedModuleId(isExpanded ? null : mod.moduleId)}
                          className="min-h-9 gap-1.5 text-xs"
                        >
                          {isExpanded ? (
                            <ChevronUp className="size-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                          )}
                          کانال‌ها و گروه‌ها ({modSegments.length})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleStartEdit(mod)}
                          className="min-h-9 gap-1.5 text-xs"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          ویرایش
                        </Button>
                        <DeleteButton
                          size="default"
                          resetAfter={0}
                          onConfirm={() => handleRemoveModule(mod.moduleId)}
                          label={`حذف ماژول ${mod.title}`}
                        />
                      </div>
                    </div>

                    {isExpanded && (
                      <HwModuleChannelGroupsPanel
                        modSegments={modSegments}
                        moduleGroupName={mod.groupName}
                        availableGroups={availableGroups}
                        onUpdateChannelTitle={handleUpdateChannelTitle}
                        onToggleExtraGroup={handleToggleExtraGroup}
                      />
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
