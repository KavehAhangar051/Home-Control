"use client";

import { AnimatePresence, m } from "motion/react";
import React from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Sliders } from "@/components/ui/hugeicons-groups/shell";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import {
  clampAdcResolution,
  clampAdcSampleInterval,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  clampPwmFrequency,
  clampPwmResolution,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import { formatSegmentPinLabel } from "@/features/iot/utils/auxNodeUtils";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { getStaggerDelay, TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import type { Segment } from "../core/types";

const MotionCard = m.create(Card);

function isRefCallback(
  ref: React.Ref<HTMLDivElement> | undefined,
): ref is React.RefCallback<HTMLDivElement> {
  return typeof ref === "function";
}

interface SegmentListProps {
  segments: Segment[];
  onRemoveSegment: (id: string) => void;
}

function getSegmentSpecLabel(seg: Segment): string {
  if (seg.type === "placeholder") {
    return seg.isVirtual ? "جایگاه برد کمکی" : "جایگاه خالی";
  }

  if (seg.type === "input") {
    return "ورودی دیجیتال";
  }

  if (isAnalogInputSegment(seg)) {
    const res = clampAdcResolution(seg.adcResolution);
    const interval = clampAdcSampleInterval(seg.adcSampleIntervalMs);
    const threshold = (seg.adcHighThreshold ?? 0) > 0 ? ` · ATH ${seg.adcHighThreshold}` : "";

    return `ورودی ADC · ${res} بیت · ${interval}ms${threshold}`;
  }

  if (isAnalogOutputSegment(seg)) {
    const res = clampPwmResolution(seg.pwmResolution);
    const freq = clampPwmFrequency(seg.pwmFrequency);

    return `خروجی PWM · ${res} بیت · ${freq}Hz`;
  }

  return seg.mode === "push" ? "شستی لحظه‌ای" : "کلید دوحالته";
}

function SegmentListItem({
  ref: forwardedRef,
  seg,
  index,
  reduceMotion,
  onRemoveSegment,
}: {
  ref?: React.Ref<HTMLDivElement>;
  seg: Segment;
  index: number;
  reduceMotion: boolean;
  onRemoveSegment: (id: string) => void;
}) {
  const { ref: dissolveRef, dissolving, dissolve } = useDissolve<HTMLDivElement>();
  const pinLabel = seg.type === "placeholder" ? "جایگاه" : formatSegmentPinLabel(seg);
  const groupLabel = resolveSegmentGroup(seg.group);
  const specLabel = getSegmentSpecLabel(seg);

  const setItemRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      dissolveRef.current = node;

      if (isRefCallback(forwardedRef)) {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [dissolveRef, forwardedRef],
  );

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onRemoveSegment(seg.id);
  };

  return (
    <MotionCard
      ref={setItemRef}
      style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: dissolving ? 0 : 1, y: 0, scale: 1 }}
      exit={
        reduceMotion || dissolving
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              y: -8,
              scale: 0.98,
              transition: TRANSITION_EXIT_STANDARD,
            }
      }
      transition={
        reduceMotion || dissolving
          ? { duration: 0 }
          : {
              ...TRANSITION_ENTER_STANDARD,
              delay: getStaggerDelay(index, 0.03, 0.24),
            }
      }
      className="group flex flex-row items-center justify-between gap-3 !rounded-xl !border-border-color !bg-bg-main/70 !p-3 text-right shadow-none transition-[border-color,background-color] duration-150 md:hover:!border-accent3/45 md:hover:!bg-card-hover-bg/70"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3 transition-colors duration-150 group-hover:border-accent3/35 group-hover:bg-accent3/10">
          {React.createElement(getSegmentIcon(seg.icon), {
            className: "size-4",
            strokeWidth: 1.75,
            "aria-hidden": true,
          })}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-[13px] font-semibold text-text-primary">
              {seg.title}
            </span>
            <span className="shrink-0 text-[11px] text-text-muted">· {groupLabel}</span>
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] tabular-nums text-text-muted">
            <span dir="ltr" className="font-mono font-medium text-text-secondary">
              {pinLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{specLabel}</span>
          </div>
        </div>
      </div>

      <div className="shrink-0">
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={handleConfirmDelete}
          label={`حذف ${seg.title}`}
        />
      </div>
    </MotionCard>
  );
}

export default function SegmentList({ segments, onRemoveSegment }: SegmentListProps) {
  const reduceMotion = useDashboardReducedMotion();

  return (
    <div className="@container/seglist space-y-3">
      <div className="flex items-center justify-between border-b border-border-color/80 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3">
            <Sliders strokeWidth={1.7} className="size-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold text-text-primary">قطعات ثبت‌شده</span>
        </div>
        <span className="font-mono text-[11px] font-medium tabular-nums text-text-muted">
          {segments.length} مورد
        </span>
      </div>

      <AnimatePresence initial={false} mode="wait">
        {segments.length === 0 ? (
          <Effect
            key="empty-segments"
            fade
            blur={{ initialBlur: 5, blur: 0 }}
            slide={{ direction: "up", offset: 6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-1 rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-8 text-center"
          >
            <p className="text-xs font-semibold text-text-secondary">قطعه‌ای ثبت نشده است</p>
            <p className="text-[11px] text-text-muted">
              از فرم بالا قطعه جدیدی تعریف کنید تا در این فهرست نمایش داده شود.
            </p>
          </Effect>
        ) : (
          <m.div
            key="segments-grid"
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.14 } }}
            className="custom-scrollbar relative grid max-h-[420px] grid-cols-1 gap-2.5 overflow-y-auto pe-1 @xl/seglist:grid-cols-2"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {segments.map((seg, index) => (
                <SegmentListItem
                  key={seg.id}
                  seg={seg}
                  index={index}
                  reduceMotion={reduceMotion}
                  onRemoveSegment={onRemoveSegment}
                />
              ))}
            </AnimatePresence>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
