"use client";

import { memo, useMemo } from "react";
import { Check, Cpu } from "@/components/ui/hugeicons-groups/controls";
import { Lock, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot/hooks/store/types";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import {
  AUX_CHIP_META,
  getAuxNodeActiveSegmentCount,
  getOccupiedRemotePins,
  LOCAL_GPIO_MAX,
  LOCAL_GPIO_MIN,
} from "@/features/iot/utils/auxNodeUtils";
import { toAsciiDigits } from "@/lib/persianText";
import { cn } from "@/lib/utils";

interface VirtualPinSelectorProps {
  auxNodes: AuxNodeConfig[];
  selectedNodeId: number | null;
  onSelectNodeId: (nodeId: number) => void;
  remotePin: string;
  onChangeRemotePin: (val: string) => void;
  segments: Segment[];
  onOpenAuxNodeModal: () => void;
  validationMessage?: string;
  animationsEnabled?: boolean;
}

export default function VirtualPinSelector({
  auxNodes,
  selectedNodeId,
  onSelectNodeId,
  remotePin,
  onChangeRemotePin,
  segments,
  onOpenAuxNodeModal,
  validationMessage,
  animationsEnabled = true,
}: VirtualPinSelectorProps) {
  const selectedNode = useMemo(
    () => auxNodes.find((n) => n.nodeId === selectedNodeId) ?? auxNodes[0] ?? null,
    [auxNodes, selectedNodeId],
  );

  const occupiedRemotePins = useMemo(
    () => (selectedNode ? getOccupiedRemotePins(segments, selectedNode.nodeId) : new Set<number>()),
    [segments, selectedNode],
  );

  const usedCount = useMemo(
    () => (selectedNode ? getAuxNodeActiveSegmentCount(segments, selectedNode.nodeId) : 0),
    [segments, selectedNode],
  );

  const chipMeta = selectedNode ? AUX_CHIP_META[selectedNode.chipType] : null;

  const suggestions = useMemo(() => {
    if (!chipMeta) return null;
    const recommended = new Set(chipMeta.recommendedPins);
    let available = 0;

    const options = chipMeta.suggestedPins.map((pinNum) => {
      const isOccupied = occupiedRemotePins.has(pinNum);

      if (!isOccupied) available++;

      const tooltipText = isOccupied
        ? `GPIO ${pinNum} روی این برد قبلاً اشغال شده است`
        : chipMeta.pinNotes?.[pinNum] || `انتخاب GPIO ${pinNum}`;

      return { pinNum, isOccupied, isRecommended: recommended.has(pinNum), tooltipText };
    });

    return { options, available };
  }, [chipMeta, occupiedRemotePins]);

  if (!selectedNode || !chipMeta || !suggestions) {
    return (
      <div className="space-y-4 rounded-xl border border-dashed border-border-color bg-bg-main p-6 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3">
          <Cpu className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <p className="text-base font-bold text-text-primary">هنوز برد کمکی ثبت نشده است</p>
          <p className="mx-auto max-w-sm text-xs leading-6 text-text-secondary sm:text-[13px]">
            ابتدا یک برد کمکی با آدرس MAC ثبت کن تا پایه‌های آن در این فهرست قابل انتخاب شوند.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAuxNodeModal}
          className={cn(
            "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-input bg-card-bg-solid px-5 text-sm font-semibold text-text-primary pointer-fine:hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            animationsEnabled ? "transition-colors" : "transition-none",
            "motion-reduce:transition-none",
          )}
        >
          <Plus className="size-4" strokeWidth={2.25} aria-hidden="true" />
          <span>ثبت برد کمکی جدید</span>
        </button>
      </div>
    );
  }

  const isNodeFull = usedCount >= selectedNode.pinCapacity;

  const capacityPercent =
    selectedNode.pinCapacity > 0
      ? Math.min(100, Math.round((usedCount / selectedNode.pinCapacity) * 100))
      : 0;

  const trimmedRemote = remotePin.trim();
  const parsedRemote = trimmedRemote ? Number(trimmedRemote) : null;
  const fieldError = validationMessage?.trim();

  return (
    <div className="space-y-6">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="virtual-aux-node-select"
            className="text-sm font-semibold text-text-primary"
          >
            انتخاب برد کمکی (ESP)
          </Label>
          <button
            type="button"
            onClick={onOpenAuxNodeModal}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-lg px-3 text-xs font-semibold text-accent3 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-[13px]"
          >
            <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
            <span>برد جدید</span>
          </button>
        </div>

        <Select
          id="virtual-aux-node-select"
          name="segment-auxiliary-board"
          aria-label="انتخاب برد کمکی"
          value={selectedNode.nodeId}
          onChange={(e) => {
            const nextId = Number.parseInt(e.target.value, 10);

            if (!Number.isNaN(nextId)) {
              onSelectNodeId(nextId);
              onChangeRemotePin("");
            }
          }}
          className="h-11 font-sans text-base sm:text-sm"
        >
          {auxNodes.map((node) => {
            const meta = AUX_CHIP_META[node.chipType];

            return (
              <option key={node.nodeId} value={node.nodeId} className="bg-card-bg-solid">
                {node.name} ({meta.shortLabel})
              </option>
            );
          })}
        </Select>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                selectedNode.online
                  ? "bg-success/15 text-success"
                  : "bg-secondary text-text-secondary",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  selectedNode.online ? "bg-success" : "bg-text-muted/60",
                )}
              />
              {selectedNode.online ? "آنلاین" : "آفلاین"}
            </span>
            <span className="font-mono" dir="ltr">
              {chipMeta.label} · {selectedNode.mac}
            </span>
          </div>
          <span className={isNodeFull ? "font-semibold text-destructive" : "tabular-nums"}>
            {usedCount} از {selectedNode.pinCapacity} پایه استفاده شده
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          dir="rtl"
          aria-label="ظرفیت استفاده‌شده برد کمکی"
          aria-valuemin={0}
          aria-valuemax={selectedNode.pinCapacity}
          aria-valuenow={Math.min(usedCount, selectedNode.pinCapacity)}
          aria-valuetext={`${usedCount} از ${selectedNode.pinCapacity} پایه استفاده شده`}
        >
          <div
            className={`h-full w-full origin-right rounded-full bg-accent3 ${animationsEnabled ? "transition-transform duration-200" : "transition-none"} motion-reduce:transition-none`}
            style={{ transform: `scaleX(${capacityPercent / 100})` }}
          />
        </div>
        {isNodeFull && (
          <p className="text-xs font-semibold leading-5 text-destructive">
            ظرفیت این برد تکمیل شده است؛ یک برد دیگر انتخاب کن یا ظرفیت را آزاد کن.
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="virtual-remote-pin-input"
            className="text-sm font-semibold text-text-primary"
          >
            شماره پایه روی برد کمکی (GPIO)
          </Label>
          <span className="font-mono text-xs tabular-nums text-text-secondary" dir="ltr">
            {LOCAL_GPIO_MIN}..{LOCAL_GPIO_MAX}
          </span>
        </div>

        <Input
          id="virtual-remote-pin-input"
          name="segment-remote-gpio"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="مثال: 2…"
          aria-invalid={Boolean(fieldError) || undefined}
          aria-describedby={fieldError ? "virtual-remote-pin-error" : undefined}
          dir="ltr"
          value={remotePin}
          onChange={(e) => onChangeRemotePin(toAsciiDigits(e.target.value).replace(/[^0-9]/g, ""))}
          className="h-11 font-mono text-base tabular-nums text-start placeholder:font-sans placeholder:text-sm sm:text-sm sm:placeholder:text-xs"
        />
        {fieldError && (
          <p
            id="virtual-remote-pin-error"
            role="alert"
            className="flex items-start gap-2 text-xs leading-6 text-destructive sm:text-[13px]"
          >
            <Cpu className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{fieldError}</span>
          </p>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-secondary sm:text-[13px]">
              پایه‌های پیشنهادی {chipMeta.shortLabel}
            </span>
            <span className="text-xs tabular-nums text-text-secondary">
              {suggestions.available} پایه آزاد
            </span>
          </div>
          <div className="flex flex-wrap gap-2" dir="ltr">
            {suggestions.options.map((option) => (
              <RemotePinOption
                key={option.pinNum}
                {...option}
                isSelected={parsedRemote === option.pinNum}
                onChangeRemotePin={onChangeRemotePin}
                animationsEnabled={animationsEnabled}
              />
            ))}
          </div>
          {occupiedRemotePins.size > 0 && (
            <p className="text-xs leading-5 text-text-secondary">
              پایه‌های خط‌خورده قبلاً روی این برد استفاده شده‌اند و قابل انتخاب نیستند.
            </p>
          )}
          {parsedRemote !== null && chipMeta.pinNotes?.[parsedRemote] && (
            <p className="text-xs leading-6 text-text-secondary">
              نکته پایه {parsedRemote}: {chipMeta.pinNotes[parsedRemote]}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const RemotePinOption = memo(function RemotePinOption({
  pinNum,
  isOccupied,
  isRecommended,
  tooltipText,
  isSelected,
  onChangeRemotePin,
  animationsEnabled,
}: {
  pinNum: number;
  isOccupied: boolean;
  isRecommended: boolean;
  tooltipText: string;
  isSelected: boolean;
  onChangeRemotePin: (pin: string) => void;
  animationsEnabled: boolean;
}) {
  const pinButton = (
    <button
      type="button"
      disabled={isOccupied}
      aria-pressed={isSelected}
      aria-label={isRecommended && !isOccupied ? `${tooltipText}، پیشنهادی` : tooltipText}
      onClick={() => onChangeRemotePin(String(pinNum))}
      className={`relative inline-flex min-h-11 min-w-12 items-center justify-center rounded-xl border px-3 font-mono text-sm font-medium tabular-nums ${animationsEnabled ? "transition-colors" : "transition-none"} motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        isOccupied
          ? "cursor-not-allowed border-input bg-bg-main text-text-muted line-through"
          : isSelected
            ? "cursor-pointer border-accent3 bg-accent3 font-bold text-accent3-foreground"
            : isRecommended
              ? "cursor-pointer border-accent3 bg-accent3-transparent text-text-primary hover:border-accent3"
              : "cursor-pointer border-input bg-bg-main text-text-primary hover:border-accent3 hover:bg-card-hover-bg"
      }`}
    >
      {isOccupied ? (
        <Lock aria-hidden="true" className="absolute start-1 top-1 size-3" />
      ) : isSelected ? (
        <Check aria-hidden="true" strokeWidth={2.5} className="absolute start-1 top-1 size-3" />
      ) : isRecommended ? (
        <span aria-hidden="true" className="absolute start-1 top-0 text-xs text-accent3">
          ★
        </span>
      ) : null}
      D{pinNum}
    </button>
  );

  return isOccupied ? (
    <span className="inline-flex">{pinButton}</span>
  ) : (
    <Tooltip>
      <TooltipTrigger render={pinButton} />
      <TooltipContent>{tooltipText}</TooltipContent>
    </Tooltip>
  );
});
