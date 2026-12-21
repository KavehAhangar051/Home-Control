"use client";

import {
  Boxes,
  Copy,
  Frame,
  Power,
  Trash2,
} from "@/components/ui/dashboard-direct-icons";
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
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg border transition-transform duration-120 ease-[var(--ease-out)] motion-reduce:transition-none ${
              selected
                ? "scale-105 border-text-primary ring-2 ring-accent3/40"
                : "border-border-color can-hover:hover:scale-105"
            }`}
          >
            <span className={`size-4 rounded-full ${item.swatch}`} />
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
          <span className="font-bold text-text-primary">مشخصات کادر بلوک</span>
          <span className="text-[11px] text-text-muted">{enclosedCount} گره داخل کادر</span>
        </div>

        <div className="space-y-1">
          <label htmlFor="easy-setup-frame-title" className="block text-[11px] font-semibold text-text-secondary">عنوان کادر</label>
          <Input
            id="easy-setup-frame-title"
            value={frame.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="مثلاً: بلوک روشنایی سالن"
            className="h-8 bg-card-bg-solid text-xs"
          />
        </div>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-text-secondary">رنگ کادر</span>
          <ColorSwatches value={frame.color} onChange={(color) => onUpdate({ color })} />
        </div>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-text-secondary">نوع خط</span>
          <div className="grid grid-cols-3 gap-1">
            {EASY_SETUP_LINE_STYLES.map((style) => {
              const active = frame.lineStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onUpdate({ lineStyle: style.id as EasySetupFrameLineStyle })}
                  className={`h-8 cursor-pointer rounded-lg border text-[11px] font-semibold transition-colors ${
                    active
                      ? "border-accent3 bg-accent3/15 text-accent3"
                      : "border-border-color bg-card-bg-solid text-text-secondary hover:border-accent3/60"
                  }`}
                >
                  {style.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="easy-setup-frame-note" className="block text-[11px] font-semibold text-text-secondary">یادداشت کوتاه</label>
          <Input
            id="easy-setup-frame-note"
            value={frame.note ?? ""}
            onChange={(e) => onUpdate({ note: e.target.value })}
            placeholder="نشانه یا توضیح برای پیداکردن سریع‌تر..."
            className="h-8 bg-card-bg-solid text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onSelectEnclosed}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-[11px] font-semibold text-text-primary hover:border-accent3"
        >
          انتخاب گره‌های داخل
        </button>
        <button
          type="button"
          onClick={onFitToEnclosed}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-[11px] font-semibold text-text-primary hover:border-accent3"
        >
          تنظیم اندازه با محتوا
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onDuplicate}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
        >
          <Copy className="size-3.5" aria-hidden="true" />
          <span>کپی کادر</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive-soft px-2.5 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span>حذف کادر</span>
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-text-muted">
        حذف کادر فقط قاب رنگی را برمی‌دارد و قطعات داخل آن حفظ می‌شوند.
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
          <span className="font-bold text-text-primary">گره گروهی قابل‌استفاده مجدد</span>
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5 text-[10px] font-bold text-text-secondary">
            {summary.memberCount === 0 ? "خالی" : summary.allDigital ? "همه دیجیتال" : "ترکیبی"}
          </span>
        </div>

        <div className="space-y-1">
          <label htmlFor="easy-setup-group-title" className="block text-[11px] font-semibold text-text-secondary">نام گره گروهی</label>
          <Input
            id="easy-setup-group-title"
            value={group.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="مثلاً: کل چراغ‌های طبقه اول"
            className="h-8 bg-card-bg-solid text-xs"
          />
        </div>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-text-secondary">رنگ نشانه</span>
          <ColorSwatches value={group.color} onChange={(color) => onUpdate({ color })} />
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            disabled={summary.memberCount === 0}
            onClick={() => onSetAllState(true)}
            className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-success/50 bg-success/15 px-2.5 text-xs font-bold text-success hover:bg-success hover:text-white disabled:opacity-40"
          >
            <Power className="size-3.5" aria-hidden="true" />
            <span>روشن همه</span>
          </button>
          <button
            type="button"
            disabled={summary.memberCount === 0}
            onClick={() => onSetAllState(false)}
            className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-xs font-bold text-text-secondary hover:border-accent3 hover:text-text-primary disabled:opacity-40"
          >
            <Power className="size-3.5" aria-hidden="true" />
            <span>خاموش همه</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border-color bg-bg-primary/60 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-text-primary">اعضای خروجی گروه</span>
          <span className="text-[10px] text-text-muted">
            {summary.activeCount}/{summary.memberCount} روشن
          </span>
        </div>
        <div className="max-h-56 space-y-1 overflow-y-auto custom-scrollbar">
          {outputSegments.map((seg) => {
            const checked = memberSet.has(seg.id);
            const isAnalog = isAnalogOutputSegment(seg);
            return (
              <label
                key={seg.id}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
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
                    className="size-3.5 accent-accent3"
                  />
                  <span className="truncate font-semibold text-text-primary">{seg.title}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-text-muted" dir="ltr">
                  {isAnalog ? "PWM" : "DO"} · {seg.pin}
                </span>
              </label>
            );
          })}
          {outputSegments.length === 0 && (
            <p className="py-2 text-center text-[11px] text-text-muted">
              هیچ سگمنت خروجی‌ای برای اضافه‌کردن وجود ندارد.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onDuplicate}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-accent3/50 bg-accent3/10 px-2.5 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
        >
          <Copy className="size-3.5" aria-hidden="true" />
          <span>تکثیر گره</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive-soft px-2.5 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span>حذف گره</span>
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-text-muted">
        اتصال هر دکمه، فرمان صوتی، اتوماسیون یا رقص نور به این گره، به‌طور هم‌زمان به همه اعضای آن
        اعمال می‌شود.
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
        <div className="font-bold text-text-primary">{selectedNodes.length} گره انتخاب شده</div>
        <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
          می‌توانید این بلوک را با هم جابه‌جا کنید، دورش کادر خط‌چین بکشید یا خروجی‌هایش را به یک
          گره گروهی تبدیل کنید.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-text-muted">
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5">
            {outputCount} خروجی
          </span>
          <span className="rounded-md border border-border-color bg-card-bg-solid px-2 py-0.5">
            {duplicableCount} قابل تکثیر/حذف
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={onCreateFrame}
          className="inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/70 bg-amber-400/15 px-3 text-xs font-bold text-amber-800 hover:bg-amber-400/25 dark:text-amber-200"
        >
          <Frame className="size-3.5" aria-hidden="true" />
          <span>کادر‌بندی بلوک انتخاب‌شده</span>
        </button>

        <button
          type="button"
          disabled={outputCount === 0}
          onClick={onCreateCustomGroup}
          className="inline-flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-accent3/60 bg-accent3/10 px-3 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground disabled:opacity-40"
        >
          <Boxes className="size-3.5" aria-hidden="true" />
          <span>تبدیل خروجی‌ها به گره گروهی</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={duplicableCount === 0}
            onClick={onDuplicateBlock}
            className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-xs font-bold text-text-primary hover:border-accent3 disabled:opacity-40"
          >
            <Copy className="size-3.5" aria-hidden="true" />
            <span>کپی بلوک</span>
          </button>
          <button
            type="button"
            disabled={duplicableCount === 0}
            onClick={onDeleteBlock}
            className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive-soft px-2.5 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground disabled:opacity-40"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>حذف بلوک</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClearSelection}
          className="inline-flex min-h-8 w-full cursor-pointer items-center justify-center rounded-xl border border-border-color bg-transparent px-3 text-[11px] font-semibold text-text-secondary hover:bg-bg-primary"
        >
          لغو انتخاب
        </button>
      </div>

      <p className="text-[11px] leading-relaxed text-text-muted">
        برای محافظت از سخت‌افزار، کپی و حذف بلوک فقط روی دکمه‌ها، فرمان‌های صوتی، اتوماسیون‌ها و
        گره‌های گروهی اعمال می‌شود.
      </p>
    </div>
  );
}
