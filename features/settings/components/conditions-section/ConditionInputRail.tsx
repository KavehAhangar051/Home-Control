"use client";

import { AnimatePresence, m } from "motion/react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  Activity,
  BellDot,
  ClockIcon,
  Cpu,
  Globe,
  MousePointerClick,
  Plus,
  Power,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { Select } from "@/components/ui/select";
import type { Segment, SegmentRule } from "@/features/iot";
import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  getAnalogInputDisplayRange,
  getSegmentIcon,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
  resolveSegmentGroup,
  useIoTStore,
} from "@/features/iot";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import { DURATION, EASE_DRAWER, EASE_OUT, EXIT_DURATION } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { type ConditionRuleStatusFilter, summarizeSegmentRule } from "./conditionCircuitModel";
import { CONDITION_PALETTE_MIME, type ConditionPaletteDragPayload } from "./conditionFlowGraph";
import { useLivePinValues, useTrackedPins } from "./useLivePinValues";
import {
  CONDITION_COMPONENT_FILTERS,
  type ConditionComponentFilter,
  type ConditionSegmentKindFilter,
  getConditionComponentLabel,
  normalizeConditionSearchQuery,
  parseConditionComponentFilter,
} from "./conditionSegmentFilters";

type PaletteTabMode = "inputs" | "blocks";

interface ConditionInputRailProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  segments: readonly Segment[];
  allInputSegments: readonly Segment[];
  outputSegments: readonly Segment[];
  activeSegment: Segment | null;
  selectedSegmentId: string | null;
  draftRules: Record<string, SegmentRule>;
  dirtySegmentIds: ReadonlySet<string>;
  searchQuery: string;
  kindFilter: ConditionSegmentKindFilter;
  componentFilter: ConditionComponentFilter;
  statusFilter: ConditionRuleStatusFilter;
  onSearchQueryChange: (next: string) => void;
  onKindFilterChange: (next: ConditionSegmentKindFilter) => void;
  onComponentFilterChange: (next: ConditionComponentFilter) => void;
  onStatusFilterChange: (next: ConditionRuleStatusFilter) => void;
  onClearFilters: () => void;
  onSelectSegment: (segmentId: string) => void;
  onAddFlowNode: (payload: ConditionPaletteDragPayload) => void;
  totalCounts: {
    all: number;
    configured: number;
    unconfigured: number;
    dirty: number;
  };
}

const PALETTE_TABS: ReadonlyArray<{
  id: PaletteTabMode;
  label: string;
  Icon: typeof Cpu;
}> = [
  { id: "inputs", label: "ورودی‌ها", Icon: Cpu },
  { id: "blocks", label: "مراحل مدار", Icon: Workflow },
];

function startPaletteDrag(e: React.DragEvent<HTMLElement>, payload: ConditionPaletteDragPayload) {
  e.dataTransfer.setData(CONDITION_PALETTE_MIME, JSON.stringify(payload));
  e.dataTransfer.setData("text/plain", JSON.stringify(payload));
  e.dataTransfer.effectAllowed = "copy";
}

export function ConditionInputRail({
  isOpen,
  onClose,
  embedded = false,
  segments,
  allInputSegments,
  outputSegments,
  activeSegment,
  selectedSegmentId,
  draftRules,
  dirtySegmentIds,
  searchQuery,
  kindFilter,
  componentFilter,
  statusFilter,
  onSearchQueryChange,
  onKindFilterChange,
  onComponentFilterChange,
  onStatusFilterChange,
  onClearFilters,
  onSelectSegment,
  onAddFlowNode,
  totalCounts,
}: ConditionInputRailProps) {
  const [paletteTab, setPaletteTab] = useState<PaletteTabMode>(activeSegment ? "blocks" : "inputs");
  const [blocksQuery, setBlocksQuery] = useState("");
  const hasActiveSegment = Boolean(activeSegment);
  useEffect(() => {
    if (!hasActiveSegment) {
      setPaletteTab("inputs");
    }
  }, [hasActiveSegment]);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  // Live readouts are limited to the inputs actually listed in the rail.
  const trackedPins = useTrackedPins(
    useMemo(() => segments.map((segment) => segment.pin), [segments]),
  );
  const { pinsState, pinsAnalogValue } = useLivePinValues(trackedPins);
  const pinsPwmResolution = useIoTStore((s) => s.pinsPwmResolution);
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimateMotion = animationsEnabled && !dashboardReduced;

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.DRAWER, !embedded && isOpen, () => {
    onClose();
    return true;
  });

  const activeIsAnalog = activeSegment ? isAnalogInputSegment(activeSegment) : false;
  const activeIsSensor =
    activeSegment && !activeIsAnalog
      ? isDigitalSensorInput(activeSegment.type, activeSegment.digitalInputSource)
      : false;

  const normalizedBlocksQuery = normalizeConditionSearchQuery(blocksQuery);

  const matchesBlocksQuery = (fields: readonly string[]): boolean => {
    if (!normalizedBlocksQuery) return true;
    return fields.some((f) => normalizeConditionSearchQuery(f).includes(normalizedBlocksQuery));
  };

  const filteredOutputs = useMemo(() => {
    return outputSegments.filter((out) => {
      if (activeSegment && out.pin.trim() === activeSegment.pin.trim()) return false;
      if (!normalizedBlocksQuery) return true;
      return normalizeConditionSearchQuery(
        `${out.title} gpio ${out.pin} ${resolveSegmentGroup(out.group)}`,
      ).includes(normalizedBlocksQuery);
    });
  }, [activeSegment, normalizedBlocksQuery, outputSegments]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    kindFilter !== "all" ||
    componentFilter !== "all" ||
    statusFilter !== "all";

  const statusTabs: Array<{
    id: ConditionRuleStatusFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "همه", count: totalCounts.all },
    { id: "configured", label: "شرط‌دار", count: totalCounts.configured },
    { id: "unconfigured", label: "بدون شرط", count: totalCounts.unconfigured },
    { id: "dirty", label: "ذخیره‌نشده", count: totalCounts.dirty },
  ];

  const digitalStates = activeIsSensor
    ? [
        {
          reqHold: 0,
          code: "TRG",
          title: "تغییر وضعیت فوری سنسور",
          sub: "اجرا به محض تحریک از پورت فعال یا غیرفعال",
        },
      ]
    : [
        {
          reqHold: 0,
          code: "CLK",
          title: "تک‌کلیک لحظه‌ای",
          sub: "یک بار فشردن / رها کردن کلید",
        },
        {
          reqHold: RULE_TRIGGER_DOUBLE_CLICK,
          code: "DBL",
          title: "دابل‌کلیک سریع",
          sub: "دو بار فشردن متوالی کلید",
        },
        {
          reqHold: 3,
          code: "H·3s",
          title: "نگه‌داشتن ۳ ثانیه",
          sub: "فشار پیوسته به‌مدت ۳ ثانیه",
        },
        {
          reqHold: 5,
          code: "H·5s",
          title: "نگه‌داشتن ۵ ثانیه",
          sub: "فشار پیوسته به‌مدت ۵ ثانیه",
        },
        {
          reqHold: 10,
          code: "H·10s",
          title: "نگه‌داشتن ۱۰ ثانیه",
          sub: "فشار طولانی ۱۰ ثانیه‌ای",
        },
        {
          reqHold: -DEFAULT_HOLD_REPEAT_INTERVAL_MS,
          code: "RPT",
          title: "تکرار دوره‌ای حین نگه‌داشتن",
          sub: "ارسال پالس مداوم هر چند میلی‌ثانیه",
        },
      ];

  const filteredDigitalStates = digitalStates.filter((s) =>
    matchesBlocksQuery([s.title, s.sub, s.code, "حالت محرک"]),
  );

  const timerEntries: Array<{
    actionType: 1 | 2 | 3;
    delay: number;
    periodicIntervalSec?: number;
    code: string;
    title: string;
    sub: string;
  }> = [
    {
      actionType: 1,
      delay: 3,
      code: "T·ON",
      title: "تایمر تأخیر (Delay)",
      sub: "صبر پیش از فعال‌سازی خروجی (پیش‌فرض ۳ ثانیه)",
    },
    {
      actionType: 2,
      delay: 10,
      code: "T·PULSE",
      title: "تایمر مدت‌دار (Duration)",
      sub: "اجرا به مدت مشخص سپس برگشت (پیش‌فرض ۱۰ ثانیه)",
    },
    {
      actionType: 3,
      delay: 10,
      periodicIntervalSec: 1,
      code: "T·LOOP",
      title: "تایمر دوره‌ای (Periodic)",
      sub: "تکرار هر ۱ ثانیه به مدت ۱۰ ثانیه روی میکرو",
    },
  ];
  const filteredTimers = timerEntries.filter((t) =>
    matchesBlocksQuery([t.title, t.sub, t.code, "تایمر"]),
  );

  const guardEntries: Array<{
    conditionLogic: "and" | "or";
    code: string;
    title: string;
    sub: string;
  }> = [
    {
      conditionLogic: "and",
      code: "B·AND",
      title: "پیش‌شرط منطقی (AND)",
      sub: "همهٔ شرط‌های کمکی (ساعت یا ورودی دیگر) باید برقرار باشند",
    },
    {
      conditionLogic: "or",
      code: "B·OR",
      title: "پیش‌شرط منطقی (OR)",
      sub: "کافی است یکی از شرط‌های کمکی برقرار باشد",
    },
  ];
  const filteredGuards = guardEntries.filter((g) =>
    matchesBlocksQuery([g.title, g.sub, g.code, "شرط گیت"]),
  );

  const panelContent = (
    <>
      <div className="shrink-0 space-y-2.5 border-b border-border-color p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="heading-group truncate">کتابخانه گره‌ها و ورودی‌ها</h2>
            <p className="text-[11px] tabular-nums text-text-muted md:text-[10px]">
              {allInputSegments.length} ورودی ثبت‌شده · {totalCounts.configured} شرط‌دار
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن کتابخانه"
            className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-transform duration-150 ease-[var(--ease-out)] pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary [-webkit-tap-highlight-color:transparent] motion-safe:active:scale-[0.96] motion-reduce:transition-none md:hidden"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <Tabs
          value={paletteTab}
          onValueChange={(next) => setPaletteTab(next as PaletteTabMode)}
          variant="pill"
          icons="selected"
          sound
        >
          <TabsList aria-label="بخش‌های کتابخانه" className="w-full bg-bg-main p-1">
            {PALETTE_TABS.map(({ id, label, Icon }) => (
              <TabsTrigger
                key={id}
                value={id}
                icon={<Icon className="size-3 shrink-0" aria-hidden="true" />}
                className="min-h-11 flex-1 px-2 py-1 text-xs font-semibold md:min-h-7 md:text-[11px]"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {paletteTab === "inputs" ? (
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 start-2.5 size-3.5 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                aria-label="جستجو در ورودی‌ها"
                placeholder="نام ورودی یا GPIO…"
                className="h-11 w-full rounded-lg border border-border-color bg-bg-main ps-8 pe-8 text-xs text-text-primary outline-none transition-colors placeholder:text-text-muted focus:border-accent3 focus-visible:ring-2 focus-visible:ring-accent3/35 md:h-8 md:text-[11px]"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange("")}
                  aria-label="پاک کردن جستجو"
                  className="absolute top-1/2 end-1.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-text-muted pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Select
                size="xs"
                aria-label="نوع ورودی"
                value={kindFilter}
                onChange={(e) => onKindFilterChange(e.target.value as ConditionSegmentKindFilter)}
              >
                <option value="all">همه نوع‌ها</option>
                <option value="digital">فقط دیجیتال</option>
                <option value="analog">فقط آنالوگ</option>
              </Select>

              <Select
                size="xs"
                aria-label="نوع قطعه"
                value={componentFilter}
                onChange={(e) =>
                  onComponentFilterChange(parseConditionComponentFilter(e.target.value))
                }
              >
                {CONDITION_COMPONENT_FILTERS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <fieldset
              aria-label="فیلتر وضعیت شرط"
              className="grid grid-cols-2 gap-1 rounded-lg border border-border-color bg-bg-main p-1"
            >
              {statusTabs.map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onStatusFilterChange(tab.id)}
                    className={`flex min-h-10 cursor-pointer items-center justify-between gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors md:min-h-7 md:py-0.5 md:text-[10px] ${
                      active
                        ? "bg-accent3 text-accent3-foreground shadow-2xs"
                        : "text-text-secondary hover:bg-card-bg-solid hover:text-text-primary"
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span className="font-mono tabular-nums opacity-85">{tab.count}</span>
                  </button>
                );
              })}
            </fieldset>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 start-2.5 size-3.5 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={blocksQuery}
                onChange={(e) => setBlocksQuery(e.target.value)}
                aria-label="جستجو در گره‌ها و خروجی‌ها"
                placeholder="جستجو در گره‌ها و خروجی‌ها…"
                className="h-11 w-full rounded-lg border border-border-color bg-bg-main ps-8 pe-8 text-xs text-text-primary outline-none transition-colors placeholder:text-text-muted focus:border-accent3 focus-visible:ring-2 focus-visible:ring-accent3/35 md:h-8 md:text-[11px]"
              />
              {blocksQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBlocksQuery("")}
                  aria-label="پاک کردن جستجو"
                  className="absolute top-1/2 end-1.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-text-muted pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="px-0.5 text-[11px] leading-5 text-pretty text-text-muted md:text-[10px] md:leading-4">
              گره را روی بوم <strong className="text-text-secondary">بکشید</strong> یا{" "}
              <strong className="text-text-secondary">بزنید</strong>، بعد پورت‌هایشان را به هم وصل
              کنید.
            </p>
          </div>
        )}
      </div>

      {/* Scrollable Palette Body */}
      <div
        data-canvas-scroll-area="true"
        className={`custom-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-2.5 ${
          embedded
            ? "pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
            : "pb-[var(--workspace-dock-clearance)] md:pb-3"
        }`}
      >
        {paletteTab === "inputs" ? (
          segments.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-dashed border-border-color bg-bg-main px-3 py-6 text-center">
              <p className="text-xs font-semibold text-text-primary">ورودی‌ای پیدا نشد</p>
              <p className="text-[11px] text-text-muted">فیلتر جست‌وجو یا وضعیت را تغییر دهید.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-border-color bg-card-bg-solid px-2.5 text-[11px] font-semibold text-text-primary hover:border-accent3"
                >
                  پاک‌کردن فیلترها
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              {segments.map((segment) => {
                const isSelected = segment.id === selectedSegmentId;
                const isDirty = dirtySegmentIds.has(segment.id);
                const effectiveRule = draftRules[segment.id] ?? segment.rule;
                const summary = summarizeSegmentRule(segment, effectiveRule);
                const IconComp = getSegmentIcon(segment.icon);
                const groupName = resolveSegmentGroup(segment.group);
                const isAnalog = isAnalogInputSegment(segment);

                let liveReadout = "";
                let isLiveHigh = false;
                if (isAnalog) {
                  const res = clampAdcResolution(
                    pinsPwmResolution[segment.pin] ?? segment.adcResolution,
                  );
                  const raw = clampAdcValue(
                    pinsAnalogValue[segment.pin] ?? segment.analogValue ?? 0,
                    res,
                  );
                  const interp = normalizeAnalogInputInterpretation(
                    segment.analogInterpretation,
                    segment.analogInputSource ?? "sensor",
                    res,
                  );
                  const dispRange = getAnalogInputDisplayRange(interp, res);
                  const dispVal = analogInputRawToDisplayValue(raw, interp, res);
                  liveReadout = `${
                    dispRange.precision > 0
                      ? dispVal.toFixed(dispRange.precision)
                      : Math.round(dispVal)
                  } ${dispRange.unit}`;
                } else {
                  isLiveHigh = Boolean(pinsState[segment.pin] ?? segment.state);
                  liveReadout = isLiveHigh ? "فعال" : "عادی";
                }

                return (
                  <button
                    key={segment.id}
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      startPaletteDrag(e, { kind: "input", segmentId: segment.id })
                    }
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => onSelectSegment(segment.id)}
                    className={`group flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-start transition-colors md:min-h-0 md:cursor-grab md:active:cursor-grabbing ${
                      isSelected
                        ? "border-accent3 bg-accent3/10"
                        : "border-border-color/70 bg-bg-main/70 hover:border-accent3/50 hover:bg-secondary/60"
                    }`}
                  >
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-lg border ${
                        isSelected
                          ? "border-accent3 bg-accent3 text-accent3-foreground"
                          : "border-border-color bg-card-bg-solid text-accent3"
                      }`}
                    >
                      <IconComp className="size-4" aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-bold text-text-primary">
                          {segment.title}
                        </span>
                        <span
                          title={
                            isDirty ? "تغییر ذخیره‌نشده" : summary.hasRules ? "شرط‌دار" : "بدون شرط"
                          }
                          className={`size-2 shrink-0 rounded-full ${
                            isDirty
                              ? "bg-warning"
                              : summary.hasRules
                                ? "bg-success"
                                : "bg-border-color"
                          }`}
                        />
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[11px] text-text-muted md:text-[10px]">
                        <span className="truncate">
                          <bdi dir="ltr" className="font-mono tabular-nums">
                            GPIO {segment.pin}
                          </bdi>{" "}
                          · {groupName}
                        </span>
                        <span
                          dir="ltr"
                          className={`shrink-0 font-mono tabular-nums ${
                            isLiveHigh ? "font-bold text-success" : "text-text-secondary"
                          }`}
                        >
                          {liveReadout}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px]">
                        <span
                          className={
                            summary.hasRules ? "font-semibold text-accent3" : "text-text-muted"
                          }
                        >
                          {summary.hasRules
                            ? isAnalog
                              ? `${summary.rangeCount} بازه · ${summary.totalOutputs} خروجی`
                              : `${summary.highCount + summary.lowCount} اتصال خروجی`
                            : "بدون شرط"}
                        </span>
                        <span className="truncate text-text-muted">
                          {getConditionComponentLabel(segment)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : !activeSegment ? (
          <p className="py-6 text-center text-xs text-pretty text-text-muted">
            برای دیدن مراحل مدار، اول یک ورودی انتخاب کنید.
          </p>
        ) : (
          <div className="space-y-4">
            {/* Step 1: Base Input Node */}
            {matchesBlocksQuery([activeSegment.title, activeSegment.pin, "ورودی پایه"]) && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-[10px] font-bold text-text-muted">
                  <span>۱. سگمنت ورودی پایه</span>
                  <span dir="ltr" className="font-mono">
                    {activeIsAnalog ? "AI" : "DI (HIGH / LOW)"}
                  </span>
                </div>
                <button
                  type="button"
                  draggable
                  onDragStart={(e) =>
                    startPaletteDrag(e, { kind: "input", segmentId: activeSegment.id })
                  }
                  onClick={() => onAddFlowNode({ kind: "input", segmentId: activeSegment.id })}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-accent3/45 bg-accent3/10 px-2.5 py-2 text-start transition-colors hover:border-accent3 hover:bg-accent3/15 md:cursor-grab md:active:cursor-grabbing"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent3 text-accent3-foreground">
                    <Cpu className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-bold text-text-primary">
                      {activeSegment.title} (GPIO {activeSegment.pin})
                    </span>
                    <span className="block text-[11px] text-text-muted md:text-[10px]">
                      {activeIsAnalog
                        ? "۱ پورت خروجی سیگنال آنالوگ"
                        : "۲ پورت خروجی: فعال (HIGH) و غیرفعال (LOW)"}
                    </span>
                  </span>
                </button>
              </div>
            )}

            {/* Step 2: Digital State OR Analog Range Comparator */}
            <div className="space-y-1.5">
              <div className="px-1 text-[10px] font-bold text-text-muted">
                {activeIsAnalog
                  ? "۲. گره بازه آستانه آنالوگ (اختیاری / الزامی برای خروجی)"
                  : "۲. گره حالت محرک دیجیتال (اختیاری)"}
              </div>

              {activeIsAnalog ? (
                matchesBlocksQuery(["بازه آستانه آنالوگ", "هیسترزیس", "cmp", "range"]) && (
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => startPaletteDrag(e, { kind: "analog_range" })}
                    onClick={() => onAddFlowNode({ kind: "analog_range" })}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-success/45 bg-success/10 px-2.5 py-2 text-start transition-colors hover:border-success hover:bg-success/15 md:cursor-grab md:active:cursor-grabbing"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-success text-white">
                      <SlidersHorizontal className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-bold text-text-primary">
                        بازه آستانه (CMP · بازه)
                      </span>
                      <span className="block text-[11px] text-text-muted md:text-[10px]">
                        دارای خروجی‌های ورود، خروج و تناسب PWM
                      </span>
                    </span>
                    <Plus className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                  </button>
                )
              ) : (
                <div className="space-y-1">
                  {filteredDigitalStates.map((trig) => (
                    <button
                      key={trig.reqHold}
                      type="button"
                      draggable
                      onDragStart={(e) =>
                        startPaletteDrag(e, { kind: "digital_state", reqHold: trig.reqHold })
                      }
                      onClick={() =>
                        onAddFlowNode({ kind: "digital_state", reqHold: trig.reqHold })
                      }
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-color bg-bg-main px-2.5 py-2 text-start transition-colors hover:border-accent3 hover:bg-secondary/60 md:cursor-grab md:active:cursor-grabbing"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-success/40 bg-success/10 text-success">
                        <MousePointerClick className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-bold text-text-primary">
                            {trig.title}
                          </span>
                          <span dir="ltr" className="font-mono text-[10px] font-bold text-success">
                            {trig.code}
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-text-muted md:text-[10px]">
                          {trig.sub}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Optional Timer Nodes */}
            {filteredTimers.length > 0 && (
              <div className="space-y-1.5">
                <div className="px-1 text-[10px] font-bold text-text-muted">
                  ۳. گره تایمر (اختیاری)
                </div>
                <div className="space-y-1">
                  {filteredTimers.map((t) => (
                    <button
                      key={t.code}
                      type="button"
                      draggable
                      onDragStart={(e) =>
                        startPaletteDrag(e, {
                          kind: "timer",
                          actionType: t.actionType,
                          delay: t.delay,
                          periodicIntervalSec: t.periodicIntervalSec,
                        })
                      }
                      onClick={() =>
                        onAddFlowNode({
                          kind: "timer",
                          actionType: t.actionType,
                          delay: t.delay,
                          periodicIntervalSec: t.periodicIntervalSec,
                        })
                      }
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-color bg-bg-main px-2.5 py-2 text-start transition-colors hover:border-warning hover:bg-warning/5 md:cursor-grab md:active:cursor-grabbing"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-warning/40 bg-warning/10 text-warning">
                        <ClockIcon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-bold text-text-primary">
                            {t.title}
                          </span>
                          <span dir="ltr" className="font-mono text-[10px] font-bold text-warning">
                            {t.code}
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-text-muted md:text-[10px]">
                          {t.sub}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 4: Optional Guard Nodes */}
            {filteredGuards.length > 0 && (
              <div className="space-y-1.5">
                <div className="px-1 text-[10px] font-bold text-text-muted">
                  ۴. شرط کمکی اجرا (اختیاری)
                </div>
                <div className="space-y-1">
                  {filteredGuards.map((g) => (
                    <button
                      key={g.code}
                      type="button"
                      draggable
                      onDragStart={(e) =>
                        startPaletteDrag(e, {
                          kind: "guard",
                          conditionLogic: g.conditionLogic,
                        })
                      }
                      onClick={() =>
                        onAddFlowNode({
                          kind: "guard",
                          conditionLogic: g.conditionLogic,
                        })
                      }
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-color bg-bg-main px-2.5 py-2 text-start transition-colors hover:border-accent3 hover:bg-accent3/5 md:cursor-grab md:active:cursor-grabbing"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-accent3/40 bg-accent3/10 text-accent3">
                        <ShieldCheck className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-bold text-text-primary">
                            {g.title}
                          </span>
                          <span dir="ltr" className="font-mono text-[10px] font-bold text-accent3">
                            {g.code}
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-text-muted md:text-[10px]">
                          {g.sub}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Step 5: Reference Output Segments & HTTP */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[10px] font-bold text-text-muted">
                <span>۵. سگمنت مرجع و عملیات خروجی</span>
                <span className="font-mono tabular-nums">{filteredOutputs.length}</span>
              </div>

              <div className="space-y-1">
                {filteredOutputs.map((out) => {
                  const OutIcon = getSegmentIcon(out.icon);
                  const isPwm = isAnalogOutputSegment(out);
                  return (
                    <div
                      key={out.id}
                      className="flex items-center gap-1 rounded-xl border border-border-color/70 bg-bg-main/70 p-1 transition-colors hover:border-accent3/70"
                    >
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) =>
                          startPaletteDrag(e, {
                            kind: "output",
                            actionKind: "segment",
                            targetPin: out.pin,
                          })
                        }
                        onClick={() =>
                          onAddFlowNode({
                            kind: "output",
                            actionKind: "segment",
                            targetPin: out.pin,
                          })
                        }
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-start hover:bg-accent3/10 md:cursor-grab md:active:cursor-grabbing"
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border-color bg-card-bg-solid text-accent3">
                          <OutIcon className="size-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-bold text-text-primary">
                            {out.title}
                          </span>
                          <span
                            dir="ltr"
                            className="block font-mono text-[11px] text-text-muted md:text-[10px]"
                          >
                            GPIO {out.pin} {isPwm ? "· PWM" : ""}
                          </span>
                        </span>
                        <Plus className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
                      </button>

                      {activeIsAnalog && isPwm && (
                        <button
                          type="button"
                          draggable
                          title="افزودن با نگاشت تناسبی PWM"
                          onDragStart={(e) =>
                            startPaletteDrag(e, {
                              kind: "output",
                              actionKind: "segment",
                              targetPin: out.pin,
                              isProportional: true,
                            })
                          }
                          onClick={() =>
                            onAddFlowNode({
                              kind: "output",
                              actionKind: "segment",
                              targetPin: out.pin,
                              isProportional: true,
                            })
                          }
                          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-accent3/40 bg-accent3/10 px-1.5 text-[10px] font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
                        >
                          <Activity className="size-3" aria-hidden="true" />
                          <span>تناسب</span>
                        </button>
                      )}
                    </div>
                  );
                })}

                {matchesBlocksQuery(["پیام اعلان", "اعلان", "toast", "notify", "پیام"]) && (
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      startPaletteDrag(e, {
                        kind: "output",
                        actionKind: "notify",
                        targetPin: "",
                      })
                    }
                    onClick={() =>
                      onAddFlowNode({
                        kind: "output",
                        actionKind: "notify",
                        targetPin: "",
                      })
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-accent3/45 bg-accent3/5 px-2.5 py-2 text-start transition-colors hover:border-accent3 hover:bg-accent3/15 md:cursor-grab md:active:cursor-grabbing"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent3/15 text-accent3">
                        <BellDot className="size-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-bold text-accent3">
                          نمایش پیام اعلان
                        </span>
                        <span className="block text-[11px] text-text-muted md:text-[10px]">
                          اعلان داخل داشبورد (بدون سخت‌افزار)
                        </span>
                      </span>
                    </span>
                    <Plus className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
                  </button>
                )}

                {matchesBlocksQuery(["درخواست وب", "http", "webhook", "api"]) && (
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      startPaletteDrag(e, {
                        kind: "output",
                        actionKind: "http",
                        targetPin: "",
                      })
                    }
                    onClick={() =>
                      onAddFlowNode({
                        kind: "output",
                        actionKind: "http",
                        targetPin: "",
                      })
                    }
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-accent3/45 bg-accent3/5 px-2.5 py-2 text-start transition-colors hover:border-accent3 hover:bg-accent3/15 md:cursor-grab md:active:cursor-grabbing"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent3/15 text-accent3">
                        <Globe className="size-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-bold text-accent3">
                          درخواست وب (HTTP)
                        </span>
                        <span className="block text-[11px] text-text-muted md:text-[10px]">
                          Webhook / API ابری
                        </span>
                      </span>
                    </span>
                    <Plus className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
                  </button>
                )}
              </div>

              {filteredOutputs.length === 0 && (
                <div className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-color px-3 py-4 text-[11px] text-text-muted">
                  <Power className="size-3.5" aria-hidden="true" />
                  <span>خروجی دیگری با این نام یافت نشد.</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );

  if (embedded) {
    if (!isOpen) return null;

    return (
      <aside
        dir="rtl"
        aria-label="کتابخانه گره‌ها و ورودی‌های شرط"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        className="flex size-full min-h-0 min-w-0 flex-col bg-card-bg-solid"
      >
        {panelContent}
      </aside>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <m.aside
          key="conditions-palette-drawer"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="کتابخانه گره‌ها و ورودی‌های شرط"
          initial={shouldAnimateMotion ? { opacity: 0, x: "-100%" } : false}
          animate={{
            opacity: 1,
            x: 0,
            transition: {
              duration: shouldAnimateMotion ? DURATION.standard : 0,
              ease: EASE_DRAWER,
            },
          }}
          exit={
            shouldAnimateMotion
              ? {
                  opacity: 0,
                  x: "-100%",
                  transition: {
                    duration: EXIT_DURATION.standard,
                    ease: EASE_OUT,
                  },
                }
              : { opacity: 0, transition: { duration: 0 } }
          }
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className="absolute inset-y-0 left-0 z-30 flex max-h-[100dvh] w-[min(19rem,90vw)] flex-col border-r border-border-color bg-card-bg-solid shadow-xl"
        >
          <PresenceGate>
            {({ gate }) => (
              <div inert={gate.inert} style={gate.style} className="flex min-h-0 flex-1 flex-col">
                {panelContent}
              </div>
            )}
          </PresenceGate>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
