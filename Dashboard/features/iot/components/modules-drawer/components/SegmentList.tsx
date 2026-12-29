"use client";

import { Plus } from "@/components/ui/dashboard-direct-icons";
import { useEffect, useId, useMemo, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { preloadDissolve } from "@/components/dissolve/dust";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sliders } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Macro, Segment } from "@/features/iot/hooks/store/types";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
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
import { buildSegmentCompositeUsageMap } from "@/features/iot/utils/compositeDevices";
import { getSegmentGroups, isSegmentInGroup } from "@/features/iot/utils/hwModuleUtils";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import { EASE_OUT } from "@/lib/ease";
import SegmentListItem from "./SegmentListItem";

const SEGMENT_FILTERS = [
  { value: "all", label: "همه انواع" },
  { value: "digital-output", label: "خروجی دیجیتال" },
  { value: "analog-output", label: "خروجی آنالوگ" },
  { value: "digital-input", label: "ورودی دیجیتال" },
  { value: "analog-input", label: "ورودی آنالوگ" },
  { value: "placeholder", label: "جایگاه خالی" },
  { value: "custom-button", label: "دکمه سفارشی" },
] as const;

type SegmentFilter = (typeof SEGMENT_FILTERS)[number]["value"];

type SegmentCategory = Exclude<SegmentFilter, "all">;

interface SegmentListProps {
  segments: Segment[];
  onRemoveSegment: (id: string) => void;
  onRequestAdd: () => void;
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
  return value
    .normalize("NFKC")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .toLocaleLowerCase("fa");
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
    const lightingSuffix = isLightingOutputSegment(seg) ? " · تجهیز روشنایی" : "";

    return `خروجی PWM · ${res} بیت · ${freq}Hz${lightingSuffix}`;
  }

  const lightingSuffix = isLightingOutputSegment(seg) ? " · تجهیز روشنایی" : "";

  return `${seg.mode === "push" ? "شستی لحظه‌ای" : "کلید دوحالته"}${lightingSuffix}`;
}

function MacroListItem({ macro }: { macro: Macro }) {
  const Icon = macro.icon && hasIcon(macro.icon) ? getSegmentIcon(macro.icon) : null;

  return (
    <li className="min-w-0">
      <Card className="flex min-w-0 flex-row items-center gap-3 border-border-color bg-card-bg-solid p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-accent3/30 bg-accent3/10 text-accent3">
          {Icon ? (
            <Icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <span className="text-base leading-none" aria-hidden="true">
              {macro.icon || "⚡"}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-text-primary">
            {macro.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1 text-micro text-text-secondary">
            <span className="rounded-md border border-accent3/30 bg-accent3/10 px-1.5 py-0.5">
              دکمه سفارشی
            </span>
            <span className="rounded-md border border-border-color bg-bg-main px-1.5 py-0.5">
              گروه: {macro.group || "فوتر"}
            </span>
            <span className="rounded-md border border-border-color bg-bg-main px-1.5 py-0.5">
              {macro.actions.length} عملیات
            </span>
          </span>
        </span>
      </Card>
    </li>
  );
}

export default function SegmentList({ segments, onRemoveSegment, onRequestAdd }: SegmentListProps) {
  const id = useId();
  const compositeDevices = useIoTStore((state) => state.compositeDevices);
  const macros = useIoTStore((state) => state.macros);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<SegmentFilter>("all");
  const [groupFilter, setGroupFilter] = useState("");
  const hasSegments = segments.length > 0;

  useEffect(() => {
    if (hasSegments) {
      preloadDissolve();
    }
  }, [hasSegments]);

  const searchId = `${id}-search`;
  const typeFilterId = `${id}-type-filter`;
  const groupFilterId = `${id}-group-filter`;

  const compositeUsageMap = useMemo(
    () => buildSegmentCompositeUsageMap(compositeDevices),
    [compositeDevices],
  );

  const groupOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...segments.flatMap((seg) => getSegmentGroups(seg)),
          ...macros.map((macro) => macro.group).filter((group): group is string => Boolean(group)),
        ]),
      ).sort((a, b) => a.localeCompare(b, "fa")),
    [macros, segments],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<SegmentFilter, number> = {
      all: segments.length + macros.length,
      "digital-output": 0,
      "analog-output": 0,
      "digital-input": 0,
      "analog-input": 0,
      placeholder: 0,
      "custom-button": macros.length,
    };

    for (const seg of segments) {
      counts[getSegmentCategory(seg)] += 1;
    }

    return counts;
  }, [macros, segments]);

  const normalizedQuery = normalizeSearchText(searchQuery.trim());

  const filteredSegments = useMemo(
    () =>
      segments.filter((seg) => {
        if (typeFilter === "custom-button") return false;

        if (typeFilter !== "all" && getSegmentCategory(seg) !== typeFilter) return false;

        if (groupFilter !== "" && !isSegmentInGroup(seg, groupFilter)) return false;

        if (normalizedQuery === "") return true;

        const searchText = normalizeSearchText(
          [
            seg.title,
            seg.pin,
            formatSegmentPinLabel(seg),
            ...getSegmentGroups(seg),
            getSegmentSpecLabel(seg),
            seg.type,
          ].join(" "),
        );

        return searchText.includes(normalizedQuery);
      }),
    [groupFilter, normalizedQuery, segments, typeFilter],
  );

  const filteredMacros = useMemo(
    () =>
      macros.filter((macro) => {
        if (typeFilter !== "all" && typeFilter !== "custom-button") return false;

        if (groupFilter !== "" && macro.group !== groupFilter) return false;

        if (normalizedQuery === "") return true;

        return normalizeSearchText(
          [macro.title, macro.group ?? "", "دکمه سفارشی", String(macro.actions.length)].join(" "),
        ).includes(normalizedQuery);
      }),
    [groupFilter, macros, normalizedQuery, typeFilter],
  );

  const hasActiveFilters = normalizedQuery !== "" || typeFilter !== "all" || groupFilter !== "";

  const clearFilters = () => {
    setSearchQuery("");
    setTypeFilter("all");
    setGroupFilter("");
  };

  const filteredCount = filteredSegments.length + filteredMacros.length;
  const totalCount = segments.length + macros.length;

  const resultLabel =
    filteredCount === totalCount ? `${totalCount} مورد` : `${filteredCount} از ${totalCount} مورد`;

  return (
    <section aria-labelledby={`${id}-heading`} className="@container/seglist space-y-fluid-sm">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border-color/80 pb-fluid-sm">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3">
            <Sliders strokeWidth={1.7} className="size-4" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h2 id={`${id}-heading`} className="heading-panel min-w-0">
              قطعات ثبت‌شده
            </h2>
            <span
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="shrink-0 font-mono text-xs font-medium tabular-nums text-text-secondary"
            >
              {resultLabel}
            </span>
          </div>
        </div>

        <Button
          variant="default"
          size="lg"
          onClick={onRequestAdd}
          className="min-h-11 shrink-0 gap-1.5 px-2.5 text-xs font-semibold sm:gap-2 sm:px-4"
        >
          <Plus className="size-4 shrink-0" aria-hidden="true" />
          افزودن قطعه
        </Button>
      </div>

      {segments.length > 0 && (
        <div
          className={
            groupOptions.length > 1
              ? "grid grid-cols-1 gap-2 min-[340px]:grid-cols-2 @xl/seglist:grid-cols-[minmax(0,1.5fr)_minmax(10rem,0.8fr)_minmax(10rem,0.8fr)]"
              : "grid grid-cols-1 gap-2 @md/seglist:grid-cols-[minmax(0,1.4fr)_minmax(10rem,0.8fr)]"
          }
        >
          <div
            className={
              groupOptions.length > 1
                ? "min-w-0 space-y-1.5 min-[340px]:col-span-2 @xl/seglist:col-span-1"
                : "min-w-0 space-y-1.5"
            }
          >
            <label htmlFor={searchId} className="block text-xs font-medium text-text-secondary">
              جست‌وجو
            </label>
            <Input
              id={searchId}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="نام قطعه، پایه یا مشخصات…"
              autoComplete="off"
              spellCheck={false}
              className="h-11 text-base sm:text-sm"
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <span
              id={`${typeFilterId}-label`}
              className="block text-xs font-medium text-text-secondary"
            >
              نوع قطعه
            </span>
            <Select
              id={typeFilterId}
              aria-labelledby={`${typeFilterId}-label`}
              dir="rtl"
              value={typeFilter}
              onChange={(event) => {
                const selected = SEGMENT_FILTERS.find(
                  (filter) => filter.value === event.target.value,
                );

                if (selected) setTypeFilter(selected.value);
              }}
              className="h-11 w-full min-w-0 rounded-xl"
            >
              {SEGMENT_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label} ({categoryCounts[filter.value]})
                </option>
              ))}
            </Select>
          </div>

          {groupOptions.length > 1 && (
            <div className="min-w-0 space-y-1.5">
              <span
                id={`${groupFilterId}-label`}
                className="block text-xs font-medium text-text-secondary"
              >
                گروه
              </span>
              <Select
                id={groupFilterId}
                aria-labelledby={`${groupFilterId}-label`}
                dir="rtl"
                value={groupFilter}
                onChange={(event) => setGroupFilter(event.target.value)}
                className="h-11 w-full min-w-0 rounded-xl"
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

      {hasActiveFilters && (
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={clearFilters}
            className="min-h-11 px-3 text-xs font-semibold"
          >
            پاک‌کردن فیلترها
          </Button>
        </div>
      )}

      {segments.length === 0 && macros.length === 0 ? (
        <Effect
          fade
          slide={{ direction: "up", offset: 6 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className="space-y-2 rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-9 text-center"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-xl border border-border-color bg-card-bg-solid text-accent3">
            <Sliders className="size-5" strokeWidth={1.7} aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-text-primary">هنوز قطعه‌ای ثبت نشده است</p>
          <p className="mx-auto max-w-sm text-xs leading-5 text-text-secondary">
            با افزودن اولین قطعه، اطلاعات آن در این فهرست نمایش داده می‌شود.
          </p>
        </Effect>
      ) : filteredSegments.length === 0 && filteredMacros.length === 0 ? (
        <div
          role="status"
          className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-8 text-center"
        >
          <p className="text-sm font-semibold text-text-primary">
            قطعه‌ای با این جست‌وجو یا فیلتر پیدا نشد
          </p>
          <p className="text-xs text-text-secondary">عبارت جست‌وجو یا فیلترها را تغییر بده.</p>
          <Button
            variant="outline"
            size="lg"
            onClick={clearFilters}
            className="mt-1 min-h-11 text-xs font-semibold"
          >
            پاک‌کردن جست‌وجو و فیلترها
          </Button>
        </div>
      ) : (
        <ul
          aria-label="فهرست قطعات ثبت‌شده"
          className="relative m-0 grid list-none grid-cols-1 gap-fluid-xs p-0 @xl/seglist:grid-cols-2"
        >
          {filteredSegments.map((seg) => {
            const compositeTitles = compositeUsageMap.get(seg.id);
            return (
              <SegmentListItem
                key={seg.id}
                seg={seg}
                pinLabel={seg.type === "placeholder" ? "جایگاه" : formatSegmentPinLabel(seg)}
                groupLabel={resolveSegmentGroup(seg.group)}
                categoryLabel={getSegmentCategoryLabel(seg)}
                specLabel={getSegmentSpecLabel(seg)}
                {...(compositeTitles !== undefined ? { compositeTitles } : {})}
                onRemoveSegment={onRemoveSegment}
              />
            );
          })}
          {filteredMacros.map((macro) => (
            <MacroListItem key={macro.id} macro={macro} />
          ))}
        </ul>
      )}
    </section>
  );
}
