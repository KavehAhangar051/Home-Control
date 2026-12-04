"use client";

import { AnimatePresence, m } from "motion/react";
import React, { useMemo, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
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

const SEGMENT_FILTERS = [
  { value: "all", label: "همه انواع" },
  { value: "digital-output", label: "خروجی دیجیتال" },
  { value: "analog-output", label: "خروجی آنالوگ" },
  { value: "digital-input", label: "ورودی دیجیتال" },
  { value: "analog-input", label: "ورودی آنالوگ" },
  { value: "placeholder", label: "جایگاه خالی" },
] as const;

type SegmentFilter = (typeof SEGMENT_FILTERS)[number]["value"];

type SegmentCategory = Exclude<SegmentFilter, "all">;

function isRefCallback(
  ref: React.Ref<HTMLDivElement> | undefined,
): ref is React.RefCallback<HTMLDivElement> {
  return typeof ref === "function";
}

interface SegmentListProps {
  segments: Segment[];
  onRemoveSegment: (id: string) => void;
}

function getSegmentCategory(seg: Segment): SegmentCategory {
  if (seg.type === "placeholder") return "placeholder";

  if (isAnalogInputSegment(seg)) return "analog-input";

  if (isAnalogOutputSegment(seg)) return "analog-output";

  if (seg.type === "input") return "digital-input";

  return "digital-output";
}

function getSegmentCategoryLabel(seg: Segment): string {
  const category = getSegmentCategory(seg);

  return SEGMENT_FILTERS.find((filter) => filter.value === category)?.label ?? "قطعه";
}

function normalizeSearchText(value: string): string {
  return value.normalize("NFKC").replace(/[يى]/g, "ی").replace(/ك/g, "ک").toLocaleLowerCase("fa");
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
  const categoryLabel = getSegmentCategoryLabel(seg);
  const specLabel = getSegmentSpecLabel(seg);
  const showSpecLabel = specLabel !== categoryLabel;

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
      className="group flex min-w-0 flex-row items-start justify-between gap-3 !rounded-xl !border-border-color !bg-bg-main/70 !p-3 text-right shadow-none transition-[border-color,background-color] duration-150 md:hover:!border-accent3/45 md:hover:!bg-card-hover-bg/70"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3 transition-colors duration-150 group-hover:border-accent3/35 group-hover:bg-accent3/10">
          {React.createElement(getSegmentIcon(seg.icon), {
            className: "size-4",
            strokeWidth: 1.75,
            "aria-hidden": true,
          })}
        </span>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="min-w-0 break-words text-sm font-semibold leading-5 text-text-primary">
              {seg.title}
            </h3>
            <span className="shrink-0 text-[11px] font-medium text-text-secondary">
              {categoryLabel}
            </span>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-5 tabular-nums text-text-muted">
            <span
              dir={seg.type === "placeholder" ? "rtl" : "ltr"}
              className="font-mono font-medium text-text-secondary"
            >
              {pinLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>گروه {groupLabel}</span>
            {showSpecLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="break-words">{specLabel}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="shrink-0">
        <DeleteButton
          size="default"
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
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<SegmentFilter>("all");
  const [groupFilter, setGroupFilter] = useState("");

  const groupOptions = useMemo(
    () =>
      Array.from(new Set(segments.map((seg) => resolveSegmentGroup(seg.group)))).sort((a, b) =>
        a.localeCompare(b, "fa"),
      ),
    [segments],
  );

  const normalizedQuery = normalizeSearchText(searchQuery.trim());

  const filteredSegments = useMemo(
    () =>
      segments.filter((seg) => {
        const matchesType = typeFilter === "all" || getSegmentCategory(seg) === typeFilter;
        const matchesGroup = groupFilter === "" || resolveSegmentGroup(seg.group) === groupFilter;

        const searchText = normalizeSearchText(
          [
            seg.title,
            seg.pin,
            formatSegmentPinLabel(seg),
            resolveSegmentGroup(seg.group),
            getSegmentSpecLabel(seg),
            seg.type,
          ].join(" "),
        );

        const matchesQuery = normalizedQuery === "" || searchText.includes(normalizedQuery);

        return matchesType && matchesGroup && matchesQuery;
      }),
    [groupFilter, normalizedQuery, segments, typeFilter],
  );

  const clearFilters = () => {
    setSearchQuery("");
    setTypeFilter("all");
    setGroupFilter("");
  };

  return (
    <section aria-labelledby="segment-list-heading" className="@container/seglist space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-color/80 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3">
            <Sliders strokeWidth={1.7} className="size-3.5" aria-hidden="true" />
          </span>
          <h2 id="segment-list-heading" className="text-xs font-semibold text-text-primary">
            قطعات ثبت‌شده
          </h2>
        </div>
        <span
          role="status"
          aria-live="polite"
          className="font-mono text-[11px] font-medium tabular-nums text-text-muted"
        >
          {filteredSegments.length === segments.length
            ? `${segments.length} قطعه`
            : `${filteredSegments.length} از ${segments.length} قطعه`}
        </span>
      </div>

      {segments.length > 0 && (
        <div
          className={
            groupOptions.length > 1
              ? "grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(10rem,0.8fr)_minmax(10rem,0.8fr)]"
              : "grid grid-cols-1 gap-2 sm:grid-cols-2"
          }
        >
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="segment-list-search"
              className="block text-[11px] font-medium text-text-secondary"
            >
              جست‌وجو
            </label>
            <Input
              id="segment-list-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="نام قطعه، پایه یا مشخصات…"
              autoComplete="off"
              spellCheck={false}
              className="h-10 text-base sm:text-sm"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <span
              id="segment-type-filter-label"
              className="block text-[11px] font-medium text-text-secondary"
            >
              نوع قطعه
            </span>
            <Select
              id="segment-type-filter"
              aria-labelledby="segment-type-filter-label"
              dir="rtl"
              value={typeFilter}
              onChange={(event) => {
                const selected = SEGMENT_FILTERS.find(
                  (filter) => filter.value === event.target.value,
                );

                if (selected) setTypeFilter(selected.value);
              }}
              className="h-10 w-full rounded-xl"
            >
              {SEGMENT_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </Select>
          </div>

          {groupOptions.length > 1 && (
            <div className="min-w-0 space-y-1">
              <span
                id="segment-group-filter-label"
                className="block text-[11px] font-medium text-text-secondary"
              >
                گروه
              </span>
              <Select
                id="segment-group-filter"
                aria-labelledby="segment-group-filter-label"
                dir="rtl"
                value={groupFilter}
                onChange={(event) => setGroupFilter(event.target.value)}
                className="h-10 w-full rounded-xl"
              >
                <option value="">همه گروه‌ها</option>
                {groupOptions.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      )}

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
        ) : filteredSegments.length === 0 ? (
          <div
            key="no-segment-results"
            role="status"
            className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-8 text-center"
          >
            <p className="text-sm font-semibold text-text-primary">
              قطعه‌ای با این جست‌وجو یا فیلتر پیدا نشد
            </p>
            <p className="text-xs text-text-muted">عبارت جست‌وجو یا فیلترها را تغییر دهید.</p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-1 inline-flex min-h-11 items-center justify-center rounded-lg border border-border-color bg-card-bg px-3 text-xs font-semibold text-text-primary transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              پاک‌کردن جست‌وجو و فیلترها
            </button>
          </div>
        ) : (
          <m.div
            key="segments-grid"
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.14 } }}
            className="relative grid grid-cols-1 gap-2.5 pe-1 @xl/seglist:grid-cols-2"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {filteredSegments.map((seg, index) => (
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
    </section>
  );
}
