"use client";

import { useMemo, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Check, Edit2, Info, Power } from "@/components/ui/hugeicons-groups/controls";
import { Plus, X } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import type { AutomationAction, Segment, VoiceCommand } from "@/features/iot/hooks/store/types";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { PlatformIcon } from "../PlatformSettingsUI";

interface VoiceCommandComposerProps {
  editingCommand: VoiceCommand | null;
  digitalOutputs: readonly Segment[];
  onSave: (draft: {
    id?: string;
    phrase: string;
    matchingMode: "semantic" | "exact";
    actions: AutomationAction[];
  }) => void;
  onCancel: () => void;
}

/**
 * فرم تاشو افزودن/ویرایش دستور صوتی با انتخاب مستقیم سگمنت‌های دیجیتال و وضعیت روشن/خاموش.
 */
export default function VoiceCommandComposer({
  editingCommand,
  digitalOutputs,
  onSave,
  onCancel,
}: VoiceCommandComposerProps) {
  const [phrase, setPhrase] = useState(editingCommand?.phrase ?? "");
  const [matchingMode, setMatchingMode] = useState<"semantic" | "exact">(
    editingCommand?.matchingMode ?? "semantic",
  );
  const [actions, setActions] = useState<AutomationAction[]>(() =>
    editingCommand
      ? editingCommand.actions.filter((a) => a.targetPin && typeof a.actionOn === "boolean")
      : [],
  );
  const [segmentQuery, setSegmentQuery] = useState("");
  const [formError, setFormError] = useState("");

  const actionByPin = useMemo(
    () => new Map(actions.map((a) => [a.targetPin ?? "", Boolean(a.actionOn)] as const)),
    [actions],
  );

  const filteredOutputs = useMemo(() => {
    const q = segmentQuery.trim().toLowerCase();
    if (!q) return digitalOutputs;
    return digitalOutputs.filter(
      (seg) => seg.title?.toLowerCase().includes(q) || seg.pin.toLowerCase().includes(q),
    );
  }, [digitalOutputs, segmentQuery]);

  const toggleSegment = (pin: string) => {
    setFormError("");
    setActions((prev) => {
      if (prev.some((a) => a.targetPin === pin)) {
        return prev.filter((a) => a.targetPin !== pin);
      }
      return [...prev, { actionKind: "segment", targetPin: pin, actionOn: true }];
    });
  };

  const setSegmentState = (pin: string, actionOn: boolean) => {
    setFormError("");
    setActions((prev) => {
      const exists = prev.some((a) => a.targetPin === pin);
      if (!exists) {
        return [...prev, { actionKind: "segment", targetPin: pin, actionOn }];
      }
      return prev.map((a) => (a.targetPin === pin ? { ...a, actionOn } : a));
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = phrase.trim();
    if (!trimmed) {
      setFormError("عبارت دستور صوتی را بنویسید.");
      return;
    }
    if (actions.length === 0) {
      setFormError("حداقل یک خروجی دیجیتال را انتخاب کنید.");
      return;
    }
    onSave({
      ...(editingCommand ? { id: editingCommand.id } : {}),
      phrase: trimmed,
      matchingMode,
      actions,
    });
  };

  return (
    <Effect
      fade
      slide={{ direction: "down", offset: 8 }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
      className="pt-fluid-sm"
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-fluid-sm rounded-2xl border border-accent3/35 bg-card-bg-solid p-3.5 sm:p-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border-color/80 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-border-color bg-bg-main text-accent3 sm:size-9">
              <PlatformIcon icon={editingCommand ? Edit2 : Plus} />
            </span>
            <div className="min-w-0">
              <h3 className="heading-item truncate">
                {editingCommand ? "ویرایش دستور صوتی" : "دستور صوتی جدید"}
              </h3>
              <p className="text-xs text-text-secondary">
                عبارت را بنویسید و خروجی‌ها را با یک لمس انتخاب کنید.
              </p>
            </div>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onCancel} aria-label="بستن">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="voice-cmd-phrase" className="text-xs font-semibold text-text-primary">
              عبارت فارسی (بعد از «هی خانه»)
            </label>
            <fieldset
              aria-label="نوع تطابق"
              className="m-0 inline-flex rounded-lg border border-border-color bg-bg-primary p-0.5"
            >
              {(
                [
                  ["semantic", "هوشمند"],
                  ["exact", "دقیق"],
                ] as const
              ).map(([mode, label]) => {
                const active = matchingMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMatchingMode(mode)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      active
                        ? "bg-accent3 text-accent3-foreground shadow-xs"
                        : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </fieldset>
          </div>
          <Input
            id="voice-cmd-phrase"
            value={phrase}
            onChange={(e) => {
              setPhrase(e.target.value);
              if (formError) setFormError("");
            }}
            placeholder="مثلاً: لامپ آشپزخانه روشن بشه"
          />
        </div>

        <div className="space-y-2 border-t border-border-color/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text-primary">خروجی‌های دیجیتال هدف</span>
            <span className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 font-mono text-[11px] tabular-nums text-text-secondary">
              {actions.length} انتخاب‌شده
            </span>
          </div>

          {digitalOutputs.length > 6 ? (
            <Input
              value={segmentQuery}
              onChange={(e) => setSegmentQuery(e.target.value)}
              placeholder="جستجوی نام یا پین سگمنت…"
              className="h-9 text-xs"
            />
          ) : null}

          {digitalOutputs.length === 0 ? (
            <div className="flex items-start gap-2 rounded-xl border border-dashed border-border-color px-3 py-2.5 text-xs text-text-secondary">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>هنوز خروجی دیجیتالی در داشبورد تعریف نشده است.</span>
            </div>
          ) : (
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pe-0.5 sm:grid-cols-2">
              {filteredOutputs.map((seg) => {
                const selected = actionByPin.has(seg.pin);
                const isOn = actionByPin.get(seg.pin) ?? true;
                return (
                  <div
                    key={seg.pin}
                    className={cn(
                      "flex min-w-0 flex-col gap-2 rounded-xl border p-2 transition-colors @min-[22rem]/settings-card:flex-row @min-[22rem]/settings-card:items-center @min-[22rem]/settings-card:justify-between",
                      selected
                        ? "border-accent3/60 bg-accent3/8"
                        : "border-border-color bg-bg-primary/60 hover:border-border-color/90",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSegment(seg.pin)}
                      aria-pressed={selected}
                      className="flex min-w-0 flex-1 items-center gap-2 text-start"
                    >
                      <span
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-lg border transition-colors",
                          selected
                            ? "border-accent3 bg-accent3 text-accent3-foreground"
                            : "border-border-color bg-bg-main text-text-muted",
                        )}
                      >
                        {selected ? (
                          <Check className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Power className="size-3.5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-text-primary">
                          {seg.title || seg.pin}
                        </span>
                        <span className="block font-mono text-[10px] text-text-muted">
                          {seg.pin}
                        </span>
                      </span>
                    </button>

                    <fieldset
                      aria-label={`حالت ${seg.title || seg.pin}`}
                      className="m-0 inline-flex shrink-0 self-start rounded-lg border border-border-color bg-bg-main p-0.5 @min-[22rem]/settings-card:self-auto"
                    >
                      <button
                        type="button"
                        onClick={() => setSegmentState(seg.pin, true)}
                        className={cn(
                          "rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                          selected && isOn
                            ? "bg-emerald-500/20 text-emerald-400"
                            : "text-text-secondary hover:text-text-primary",
                        )}
                      >
                        روشن
                      </button>
                      <button
                        type="button"
                        onClick={() => setSegmentState(seg.pin, false)}
                        className={cn(
                          "rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                          selected && !isOn
                            ? "bg-rose-500/20 text-rose-400"
                            : "text-text-secondary hover:text-text-primary",
                        )}
                      >
                        خاموش
                      </button>
                    </fieldset>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-fluid-xs border-t border-border-color/80 pt-3 @min-[22rem]/settings-card:grid-cols-2 sm:flex sm:justify-end">
          <Button
            type="submit"
            variant="accent"
            size="sm"
            className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:w-auto sm:min-w-32 sm:text-sm"
          >
            {editingCommand ? "ذخیره تغییرات" : "ثبت دستور"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:w-auto sm:text-sm"
          >
            انصراف
          </Button>
        </div>
      </form>
    </Effect>
  );
}
