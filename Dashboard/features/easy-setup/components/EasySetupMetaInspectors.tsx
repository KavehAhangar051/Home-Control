"use client";

import { Button } from "@/components/ui/button";
import { Boxes, Copy, Frame, Power, Trash2 } from "@/components/ui/dashboard-direct-icons";
import { Input } from "@/components/ui/input";
import { isAnalogOutputSegment, isReadOnlyInputSegment, type Segment } from "@/features/iot";
import type {
  EasySetupCustomGroup,
  EasySetupFrame,
  EasySetupFrameColor,
  EasySetupFrameLineStyle,
  EasySetupNode,
} from "../model/easySetupTypes";
import {
  EASY_SETUP_FRAME_COLORS,
  EASY_SETUP_LINE_STYLES,
  summarizeCustomGroup,
} from "../model/easySetupWorkspaceMeta";

function ColorSwatches({
  value,
  onChange,
}: {
  value: EasySetupFrameColor;
  onChange: (color: EasySetupFrameColor) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5 border-0 p-0 m-0">
      <legend className="sr-only">انتخاب رنگ</legend>
      {EASY_SETUP_FRAME_COLORS.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={selected}
            title={item.label}
            aria-label={item.label}
            onClick={() => onChange(item.id)}
            className={`flex size-11 cursor-pointer items-center justify-center rounded-lg border transition-transform duration-120 ease-[var(--ease-out)] motion-reduce:transition-none @min-[720px]/easy-setup:size-8 ${
              selected
                ? "scale-105 border-text-primary ring-2 ring-accent3/40"
                : "border-border-color can-hover:hover:scale-105"
            }`}
          >
            <span className={`size-5 rounded-full @min-[720px]/easy-setup:size-4 ${item.swatch}`} />
          </button>
        );
      })}
    </fieldset>
  );
}

export function EasySetupFrameInspector({
  frame,
  enclosedCount,
  onUpdate,
  onSelectEnclosed,
  onFitToEnclosed,
  onDuplicate,
  onDelete,
}: {
  frame: EasySetupFrame;
  enclosedCount: number;
  onUpdate: (patch: Partial<EasySetupFrame>) => void;
  onSelectEnclosed: () => void;
  onFitToEnclosed: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-border-color bg-bg-primary/60 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-text-primary">تنظیمات کادر</span>
          <span className="text-xs text-text-muted tabular-nums">
            {enclosedCount > 0 ? `${enclosedCount} گره داخل کادر` : "کادر خالی است"}
          </span>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="easy-setup-frame-title"
            className="block text-xs font-semibold text-text-secondary"
          >
            عنوان کادر
          </label>
          <Input
            id="easy-setup-frame-title"
            value={frame.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="روشنایی سالن"
            className="h-11 bg-card-bg-solid text-base @min-[720px]/easy-setup:h-8 @min-[720px]/easy-setup:text-sm"
          />
        </div>

        <div className="space-y-1">
          <span className="text-xs font-semibold text-text-secondary">رنگ کادر</span>
          <ColorSwatches value={frame.color} onChange={(color) => onUpdate({ color })} />
        </div>

        <div className="space-y-1">
          <span className="text-xs font-semibold text-text-secondary">نوع خط</span>
          <div className="grid grid-cols-3 gap-1">
            {EASY_SETUP_LINE_STYLES.map((style) => {
              const active = frame.lineStyle === style.id;
              return (
                <Button
                  key={style.id}
                  type="button"
                  size="sm"
                  variant={active ? "accent" : "outline"}
                  aria-pressed={active}
                  onClick={() => onUpdate({ lineStyle: style.id as EasySetupFrameLineStyle })}
                  className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-8"
                >
                  {style.label}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="easy-setup-frame-note"
            className="block text-xs font-semibold text-text-secondary"
          >
            یادداشت کوتاه
          </label>
          <Input
            id="easy-setup-frame-note"
            value={frame.note ?? ""}
            onChange={(e) => onUpdate({ note: e.target.value })}
            placeholder="روشن‌ها کنار پنجره"
            className="h-11 bg-card-bg-solid text-base @min-[720px]/easy-setup:h-8 @min-[720px]/easy-setup:text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onSelectEnclosed}
          className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-9"
        >
          انتخاب گره‌های داخل کادر
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onFitToEnclosed}
          className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-9"
        >
          جا دادن کادر دور گره‌ها
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onDuplicate}
          className="min-h-11 w-full gap-1.5 border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground @min-[720px]/easy-setup:min-h-9"
        >
          <Copy className="size-3.5" aria-hidden="true" />
          <span>کپی کادر</span>
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={onDelete}
          className="min-h-11 w-full gap-1.5 px-2.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span>حذف کادر</span>
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-text-muted">
        با حذف کادر، گره‌های داخلش باقی می‌مانند.
      </p>
    </div>
  );
}

export function EasySetupCustomGroupInspector({
  group,
  segments,
  pinsState,
  onUpdate,
  onSetAllState,
  onDuplicate,
  onDelete,
}: {
  group: EasySetupCustomGroup;
  segments: readonly Segment[];
  pinsState: ReadonlyMap<string, boolean>;
  onUpdate: (patch: Partial<EasySetupCustomGroup>) => void;
  onSetAllState: (state: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const outputSegments = segments.filter(
    (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s),
  );
  const summary = summarizeCustomGroup(group, segments, pinsState);
  const memberSet = new Set(group.memberSegmentIds);

  const toggleMember = (segmentId: string) => {
    const next = memberSet.has(segmentId)
      ? group.memberSegmentIds.filter((id) => id !== segmentId)
      : [...group.memberSegmentIds, segmentId];
    onUpdate({ memberSegmentIds: next });
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-border-color bg-bg-primary/60 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-text-primary">گره گروهی</span>
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5 text-xs font-bold text-text-secondary">
            {summary.memberCount === 0 ? "خالی" : summary.allDigital ? "دیجیتال" : "ترکیبی"}
          </span>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="easy-setup-group-title"
            className="block text-xs font-semibold text-text-secondary"
          >
            نام گره گروهی
          </label>
          <Input
            id="easy-setup-group-title"
            value={group.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="کل چراغ‌های طبقه اول"
            className="h-11 bg-card-bg-solid text-base @min-[720px]/easy-setup:h-8 @min-[720px]/easy-setup:text-sm"
          />
        </div>

        <div className="space-y-1">
          <span className="text-xs font-semibold text-text-secondary">رنگ گره</span>
          <ColorSwatches value={group.color} onChange={(color) => onUpdate({ color })} />
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={summary.memberCount === 0}
            onClick={() => onSetAllState(true)}
            className="min-h-11 w-full gap-1 border-success/50 bg-success/15 px-2.5 text-xs font-bold text-success hover:bg-success hover:text-white @min-[720px]/easy-setup:min-h-9"
          >
            <Power className="size-3.5" aria-hidden="true" />
            <span>روشن همه</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={summary.memberCount === 0}
            onClick={() => onSetAllState(false)}
            className="min-h-11 w-full gap-1 bg-card-bg-solid px-2.5 text-xs font-bold text-text-secondary hover:border-accent3 hover:text-text-primary @min-[720px]/easy-setup:min-h-9"
          >
            <Power className="size-3.5" aria-hidden="true" />
            <span>خاموش همه</span>
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border-color bg-bg-primary/60 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-text-primary">خروجی‌های گروه</span>
          <span className="text-xs text-text-muted tabular-nums">
            {summary.activeCount}/{summary.memberCount} روشن
          </span>
        </div>
        <div className="custom-scrollbar max-h-44 space-y-1 overflow-y-auto @min-[720px]/easy-setup:max-h-56">
          {outputSegments.map((seg) => {
            const checked = memberSet.has(seg.id);
            const isAnalog = isAnalogOutputSegment(seg);
            return (
              <label
                key={seg.id}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors @min-[720px]/easy-setup:min-h-9 ${
                  checked
                    ? "border-accent3/60 bg-accent3/10"
                    : "border-border-color bg-card-bg-solid hover:border-accent3/40"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMember(seg.id)}
                    className="size-4 accent-accent3 @min-[720px]/easy-setup:size-3.5"
                  />
                  <span className="truncate font-semibold text-text-primary">{seg.title}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-text-muted" dir="ltr">
                  {isAnalog ? "PWM" : "دیجیتال"} · {seg.pin}
                </span>
              </label>
            );
          })}
          {outputSegments.length === 0 && (
            <p className="py-2 text-center text-xs text-text-muted">
              هنوز خروجی‌ای نداری. اول یک قطعه خروجی بساز.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onDuplicate}
          className="min-h-11 w-full gap-1.5 border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground @min-[720px]/easy-setup:min-h-9"
        >
          <Copy className="size-3.5" aria-hidden="true" />
          <span>کپی گره</span>
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={onDelete}
          className="min-h-11 w-full gap-1.5 px-2.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span>حذف گره</span>
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-text-muted">
        دکمه، فرمان صوتی، اتوماسیون یا رقص نوری که به این گره وصل کنی، روی همه اعضای گروه اجرا
        می‌شود.
      </p>
    </div>
  );
}

export function EasySetupMultiSelectionInspector({
  selectedNodes,
  onCreateFrame,
  onCreateCustomGroup,
  onDuplicateBlock,
  onDeleteBlock,
  onClearSelection,
}: {
  selectedNodes: readonly EasySetupNode[];
  onCreateFrame: () => void;
  onCreateCustomGroup: () => void;
  onDuplicateBlock: () => void;
  onDeleteBlock: () => void;
  onClearSelection: () => void;
}) {
  const outputCount = selectedNodes.filter((n) => n.kind === "segment_output").length;
  const duplicableCount = selectedNodes.filter(
    (n) =>
      n.kind === "macro" ||
      n.kind === "voice" ||
      n.kind === "automation" ||
      n.kind === "custom_group",
  ).length;

  return (
    <div className="space-y-3 text-xs">
      <div className="rounded-xl border border-border-color bg-bg-primary/60 p-3">
        <div className="font-bold text-text-primary">{selectedNodes.length} گره انتخاب‌شده</div>
        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
          این گره‌ها را با هم جابه‌جا کن، دورشان کادر بکش یا خروجی‌هایشان را به یک گره گروهی تبدیل کن.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-text-muted tabular-nums">
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5">
            {outputCount} خروجی
          </span>
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5">
            {duplicableCount} گره قابل کپی یا حذف
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCreateFrame}
          className="min-h-11 w-full gap-1.5 border-amber-400/70 bg-amber-400/15 px-3 text-xs font-bold text-amber-800 hover:bg-amber-400/25 dark:text-amber-200 @min-[720px]/easy-setup:min-h-9"
        >
          <Frame className="size-3.5" aria-hidden="true" />
          <span>ساخت کادر دور گره‌ها</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={outputCount === 0}
          onClick={onCreateCustomGroup}
          className="min-h-11 w-full gap-1.5 border-accent3/60 bg-accent3/10 px-3 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground @min-[720px]/easy-setup:min-h-9"
        >
          <Boxes className="size-3.5" aria-hidden="true" />
          <span>ساخت گره گروهی از خروجی‌ها</span>
        </Button>

        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={duplicableCount === 0}
            onClick={onDuplicateBlock}
            className="min-h-11 w-full gap-1.5 px-2.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
          >
            <Copy className="size-3.5" aria-hidden="true" />
            <span>کپی گره‌ها</span>
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={duplicableCount === 0}
            onClick={onDeleteBlock}
            className="min-h-11 w-full gap-1.5 px-2.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>حذف گره‌ها</span>
          </Button>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClearSelection}
          className="min-h-11 w-full px-3 text-xs font-semibold text-text-secondary @min-[720px]/easy-setup:min-h-8"
        >
          لغو انتخاب
        </Button>
      </div>

      <p className="text-xs leading-relaxed text-text-muted">
        قطعه‌های سخت‌افزاری کپی یا حذف نمی‌شوند. کپی و حذف فقط روی دکمه‌ها، فرمان‌های صوتی، اتوماسیون‌ها و
        گره‌های گروهی کار می‌کند.
      </p>
    </div>
  );
}
