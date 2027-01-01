"use client";

import { useMemo, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2, Send } from "@/components/ui/hugeicons-groups/controls";
import { Mic, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputType } from "@/features/iot/utils/analogOutput";
import { processVoiceCandidateText } from "@/features/voice/controller";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import VoiceCommandComposer from "./VoiceCommandComposer";

/** ساخت شناسه یکتا برای دستور صوتی جدید. */
function createVoiceCommandId(): string {
  return `voice_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * مدیریت لیست-محور دستورهای صوتی در تب «دستیار هوش مصنوعی».
 *
 * لیست دستورها همیشه در دسترس است؛ فرم ساخت/ویرایش و تست متنی به‌صورت تاشو باز می‌شوند.
 */
export default function VoiceCommandsEditor() {
  const segments = useIoTStore((s) => s.segments);
  const voiceCommands = useIoTStore((s) => s.voiceCommands);
  const setVoiceCommands = useIoTStore((s) => s.setVoiceCommands);
  const showToast = useIoTStore((s) => s.showToast);

  const digitalOutputs = useMemo(
    () =>
      segments.filter(
        (seg) =>
          seg.type !== "placeholder" &&
          !isReadOnlyInputSegment(seg) &&
          !isAnalogOutputType(seg.type),
      ),
    [segments],
  );

  const segmentNameByPin = useMemo(
    () => new Map(digitalOutputs.map((seg) => [seg.pin, seg.title || seg.pin] as const)),
    [digitalOutputs],
  );

  const [composerMode, setComposerMode] = useState<"closed" | "new" | string>("closed");
  const [testOpen, setTestOpen] = useState(false);
  const [testInput, setTestInput] = useState("");
  const [testResult, setTestResult] = useState("");

  const editingCommand = useMemo(
    () =>
      composerMode !== "closed" && composerMode !== "new"
        ? (voiceCommands.find((c) => c.id === composerMode) ?? null)
        : null,
    [composerMode, voiceCommands],
  );

  const handleSave = (draft: {
    id?: string;
    phrase: string;
    matchingMode: "semantic" | "exact";
    actions: VoiceCommand["actions"];
  }) => {
    const nextCommand: VoiceCommand = {
      id: draft.id ?? createVoiceCommandId(),
      phrase: draft.phrase,
      matchingMode: draft.matchingMode,
      actions: draft.actions,
    };

    setVoiceCommands((prev) =>
      draft.id ? prev.map((c) => (c.id === draft.id ? nextCommand : c)) : [...prev, nextCommand],
    );
    showToast(draft.id ? "دستور صوتی ویرایش شد." : "دستور صوتی ثبت شد.", "success");
    setComposerMode("closed");
  };

  const handleDelete = (id: string) => {
    setVoiceCommands((prev) => prev.filter((c) => c.id !== id));
    if (composerMode === id) setComposerMode("closed");
    showToast("دستور صوتی حذف شد.", "success");
  };

  const handleRunTextTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testInput.trim()) return;
    const message = await processVoiceCandidateText(testInput);
    setTestResult(message);
  };

  return (
    <div className="min-w-0 space-y-fluid-sm">
      <div className="flex flex-col gap-fluid-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="ai-assistant-commands-heading" className="heading-panel min-w-0">
            دستورهای صوتی
          </h2>
          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-border-color bg-bg-primary px-1.5 font-mono text-xs font-medium tabular-nums text-text-secondary">
            {voiceCommands.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={testOpen ? "secondary" : "outline"}
            size="sm"
            onClick={() => setTestOpen((open) => !open)}
            className="min-h-9 flex-1 text-xs font-semibold sm:flex-none"
          >
            <Send className="size-3.5" aria-hidden="true" />
            <span>تست متنی</span>
          </Button>
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={() => setComposerMode("new")}
            className="min-h-9 flex-1 text-xs font-semibold sm:min-w-32 sm:flex-none"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>دستور جدید</span>
          </Button>
        </div>
      </div>

      <AutoHeight deps={[testOpen, Boolean(testResult)]}>
        {testOpen ? (
          <Effect
            fade
            slide={{ direction: "down", offset: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            <form
              onSubmit={handleRunTextTest}
              className="space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3"
            >
              <div className="flex flex-wrap gap-2">
                <Input
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  placeholder="مثلاً: هی خانه لامپ آشپزخانه روشن بشه"
                  wrapperClassName="min-w-44 flex-1"
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  variant="accent"
                  size="sm"
                  className="min-h-9 text-xs font-semibold"
                >
                  اجرا
                </Button>
              </div>
              {testResult ? (
                <p className="rounded-lg border border-border-color/80 bg-bg-primary px-2.5 py-1.5 text-xs text-text-secondary">
                  {testResult}
                </p>
              ) : null}
            </form>
          </Effect>
        ) : null}
      </AutoHeight>

      <AutoHeight deps={[composerMode]}>
        {composerMode !== "closed" ? (
          <VoiceCommandComposer
            key={composerMode}
            editingCommand={editingCommand}
            digitalOutputs={digitalOutputs}
            onSave={handleSave}
            onCancel={() => setComposerMode("closed")}
          />
        ) : null}
      </AutoHeight>

      <div className="space-y-2 pt-1">
        {voiceCommands.length === 0 && composerMode === "closed" ? (
          <Effect
            fade
            slide={{ direction: "up", offset: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-dashed border-border-color p-3 @min-[24rem]/settings-card:items-center @min-[24rem]/settings-card:p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg-primary text-accent3">
                  <Mic className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-text-primary sm:text-sm">
                    هنوز دستور صوتی ثبت نشده است
                  </p>
                  <p className="text-xs text-text-secondary">
                    با «دستور جدید» عبارت دلخواه را به خروجی‌های دیجیتال وصل کنید.
                  </p>
                </div>
              </div>
            </div>
          </Effect>
        ) : (
          <ul className="space-y-2">
            {voiceCommands.map((cmd) => {
              const validActions = cmd.actions.filter((a) => a.targetPin);
              return (
                <li key={cmd.id}>
                  <article className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border-color bg-card-bg-solid p-3 transition-colors hover:border-border-color/90 sm:p-3.5">
                    <div className="flex min-w-0 flex-col gap-2 @min-[24rem]/settings-card:flex-row @min-[24rem]/settings-card:items-start @min-[24rem]/settings-card:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="heading-item break-words text-text-primary">
                            «{cmd.phrase}»
                          </h3>
                          <span className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 text-[11px] text-text-secondary">
                            {cmd.matchingMode === "exact" ? "دقیق" : "هوشمند"}
                          </span>
                        </div>
                      </div>

                      <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1.5 @min-[24rem]/settings-card:w-auto">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setComposerMode(cmd.id)}
                          className="min-h-8 gap-1 px-2.5 text-xs font-semibold"
                        >
                          <Edit2 className="size-3.5" aria-hidden="true" />
                          <span>ویرایش</span>
                        </Button>
                        <DeleteButton
                          size="sm"
                          classNames={{ root: "shrink-0", tile: "min-h-8 min-w-8" }}
                          onConfirm={() => handleDelete(cmd.id)}
                          label={`حذف دستور ${cmd.phrase}`}
                          confirmLabel="تأیید"
                          cancelLabel="انصراف"
                        />
                      </div>
                    </div>

                    {validActions.length > 0 ? (
                      <ul className="flex flex-wrap items-center gap-1.5">
                        {validActions.map((action) => {
                          const pin = action.targetPin ?? "";
                          const label = segmentNameByPin.get(pin) ?? pin;
                          return (
                            <li
                              key={`${cmd.id}-${pin}`}
                              className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-border-color bg-bg-primary px-2 py-1 text-xs"
                            >
                              <span
                                className={cn(
                                  "size-1.5 rounded-full",
                                  action.actionOn ? "bg-emerald-400" : "bg-rose-400",
                                )}
                              />
                              <span className="min-w-0 break-words font-medium text-text-primary">
                                {label}
                              </span>
                              <span
                                className={cn(
                                  "text-[11px] font-semibold",
                                  action.actionOn ? "text-emerald-400" : "text-rose-400",
                                )}
                              >
                                {action.actionOn ? "روشن" : "خاموش"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
