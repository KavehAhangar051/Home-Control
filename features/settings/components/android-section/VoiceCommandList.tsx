"use client";

import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ChevronDown, Mic, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { type AutomationAction, type Macro, type Segment, useIoTStore } from "@/features/iot";
import ActionBuilder from "@/features/iot/public/AutomationActionBuilder";
import type { VoiceCommand } from "@/features/iot/public/storeTypes";

type MatchingMode = NonNullable<VoiceCommand["matchingMode"]>;

const MATCHING_MODES: Array<{ id: MatchingMode; label: string; hint: string }> = [
  { id: "semantic", label: "معنایی", hint: "جمله‌های مشابه هم پذیرفته می‌شوند" },
  { id: "exact", label: "دقیق", hint: "فقط همین جمله اجرا می‌شود" },
];

function normalizePhrase(value: string): string {
  return value
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim();
}

function describeAction(
  action: AutomationAction,
  segments: readonly Segment[],
  macros: readonly Macro[],
): string {
  if (action.actionKind === "notify") {
    return action.notifyMessage?.trim() ? `اعلان: ${action.notifyMessage.trim()}` : "اعلان";
  }

  if (action.targetPin) {
    const segment = segments.find((item) => item.pin.trim() === action.targetPin?.trim());
    const name = segment?.title?.trim() || `GPIO ${action.targetPin}`;

    return `${name} ${action.actionOn === false ? "خاموش" : "روشن"}`;
  }

  if (action.targetMacro) {
    const macro = macros.find((item) => item.id === action.targetMacro);

    return `دکمهٔ ${macro?.title?.trim() || "نامشخص"}`;
  }

  return "بدون مقصد";
}

export function VoiceCommandList() {
  const baseId = useId();
  const voiceCommands = useIoTStore((state) => state.voiceCommands);
  const setVoiceCommands = useIoTStore((state) => state.setVoiceCommands);
  const segments = useIoTStore((state) => state.segments);
  const macros = useIoTStore((state) => state.macros);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);

  const duplicates = useMemo(() => {
    const seen = new Map<string, number>();

    for (const command of voiceCommands) {
      const key = normalizePhrase(command.phrase);

      if (key) {
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
    }

    return seen;
  }, [voiceCommands]);

  const addCommand = () => {
    const id = globalThis.crypto.randomUUID();

    setVoiceCommands((prev) => [
      ...prev,
      { id, phrase: "", actions: [], matchingMode: "semantic" },
    ]);
    setExpandedId(id);
    setFreshId(id);
  };

  const updateCommand = (id: string, updater: (current: VoiceCommand) => VoiceCommand) => {
    setVoiceCommands((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  };

  const removeCommand = (id: string) => {
    setVoiceCommands((prev) => prev.filter((item) => item.id !== id));
    setExpandedId((current) => (current === id ? null : current));
    setFreshId((current) => (current === id ? null : current));
  };

  return (
    <div className="min-w-0 space-y-3">
      <div className="min-w-0 space-y-2">
        <p className="min-w-0 text-xs leading-5 text-text-secondary">
          یک جمله بگو و کارش را انتخاب کن.
        </p>
        <Button
          type="button"
          variant="accent"
          size="lg"
          onClick={addCommand}
          className="h-auto min-h-11 w-full min-w-0 whitespace-normal"
        >
          <Plus className="size-4 shrink-0" aria-hidden="true" />
          فرمان تازه
        </Button>
      </div>

      {voiceCommands.length === 0 ? (
        <Empty className="gap-1 border border-dashed border-border-color bg-card-bg/60 py-6">
          <EmptyMedia variant="icon">
            <Mic aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>هنوز فرمانی نساخته‌ای</EmptyTitle>
          <EmptyDescription className="text-xs leading-5 text-text-muted">
            یک جمله بگو و انتخاب کن چه کاری انجام شود؛ مثلاً «چراغ حالا روشن».
          </EmptyDescription>
        </Empty>
      ) : (
        <ul className="min-w-0 space-y-2">
          {voiceCommands.map((command, index) => {
            const isExpanded = expandedId === command.id;
            const phrase = command.phrase.trim();
            const seenActions = new Map<string, number>();
            const summary = command.actions.map((action) => {
              const baseKey =
                action.actionKind === "notify"
                  ? "notify"
                  : (action.targetMacro ??
                    `pin:${action.targetPin ?? "?"}:${action.actionOn === false ? "off" : "on"}`);
              const occurrence = (seenActions.get(baseKey) ?? 0) + 1;

              seenActions.set(baseKey, occurrence);

              return {
                key: occurrence === 1 ? baseKey : `${baseKey}#${occurrence}`,
                label: describeAction(action, segments, macros),
              };
            });
            const isDuplicate =
              phrase.length > 0 && (duplicates.get(normalizePhrase(phrase)) ?? 0) > 1;
            const panelId = `${baseId}-voice-command-${command.id}`;

            return (
              <li
                key={command.id}
                className={cn(
                  "min-w-0 overflow-hidden rounded-xl border bg-card-bg-solid transition-colors",
                  isExpanded ? "border-accent3/60" : "border-border-color",
                )}
              >
                <div className="flex min-w-0 items-start gap-1.5 p-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() => {
                      setExpandedId(isExpanded ? null : command.id);
                      setFreshId(null);
                    }}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-start transition-colors hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-border-color bg-bg-main font-mono text-micro font-bold tabular-nums text-text-muted"
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "min-w-0 break-words text-sm font-bold",
                            phrase ? "text-text-primary" : "text-text-muted",
                          )}
                        >
                          {phrase || "بدون جمله"}
                        </span>
                        {isDuplicate && (
                          <span className="rounded-md border border-warning/40 bg-warning-soft px-1.5 py-0.5 text-nano font-bold text-warning">
                            تکراری
                          </span>
                        )}
                      </span>
                      <span className="flex min-w-0 flex-wrap items-center gap-1">
                        {summary.length === 0 ? (
                          <span className="text-micro font-medium text-text-muted">
                            کاری انتخاب نشده
                          </span>
                        ) : (
                          <>
                            {summary.slice(0, 2).map((entry) => (
                              <span
                                key={entry.key}
                                className="max-w-44 truncate rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 text-micro font-medium text-text-secondary"
                              >
                                {entry.label}
                              </span>
                            ))}
                            {summary.length > 2 && (
                              <span className="text-micro font-medium text-text-muted">
                                +{summary.length - 2}
                              </span>
                            )}
                          </>
                        )}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "ms-auto mt-1 size-4 shrink-0 self-center text-text-muted motion-safe:transition-transform",
                        isExpanded && "rotate-180",
                      )}
                    />
                  </button>

                  <div className="relative -my-1 flex min-h-11 w-10 shrink-0 items-center justify-center">
                    <DeleteButton
                      size="sm"
                      resetAfter={0}
                      onConfirm={() => removeCommand(command.id)}
                      label={`حذف فرمان «${phrase || index + 1}»`}
                      className="absolute start-0 top-1/2 z-30 -translate-y-1/2"
                      classNames={{
                        root: "bg-card-bg-solid shadow-md ring-1 ring-border-color",
                        tile: "after:absolute after:-inset-1.5 after:content-['']",
                        confirmation:
                          "bg-card-bg-solid shadow-md ring-1 ring-border/80 [&_button]:min-h-11 [&_button]:min-w-11",
                      }}
                    />
                  </div>
                </div>

                {isExpanded && (
                  <div
                    id={panelId}
                    className="min-w-0 space-y-3 border-t border-border-color bg-card-bg/40 p-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <Label
                        htmlFor={`${panelId}-phrase`}
                        className="text-xs font-semibold text-text-secondary"
                      >
                        چه جمله‌ای بگویی؟
                      </Label>
                      <Input
                        id={`${panelId}-phrase`}
                        value={command.phrase}
                        onChange={(event) =>
                          updateCommand(command.id, (current) => ({
                            ...current,
                            phrase: event.target.value,
                          }))
                        }
                        placeholder="مثلاً: چراغ حالا روشن"
                        maxLength={120}
                        autoFocus={freshId === command.id}
                        aria-invalid={isDuplicate || undefined}
                        aria-describedby={isDuplicate ? `${panelId}-phrase-error` : undefined}
                        className="h-11 bg-bg-main text-base @min-[420px]/settings-card:text-sm"
                      />
                      {isDuplicate && (
                        <p
                          id={`${panelId}-phrase-error`}
                          className="text-micro leading-5 text-warning"
                        >
                          این جمله پیش‌تر برای فرمان دیگری ثبت شده است؛ فرمان اول اجرا می‌شود.
                        </p>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <span className="text-xs font-semibold text-text-secondary">
                        چقدر سخت‌گیر باشد؟
                      </span>
                      <fieldset className="grid min-w-0 grid-cols-2 gap-1.5 border-0 p-0">
                        <legend className="sr-only">نوع تطابق جمله</legend>
                        {MATCHING_MODES.map((mode) => {
                          const isActive = (command.matchingMode ?? "semantic") === mode.id;

                          return (
                            <button
                              key={mode.id}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() =>
                                updateCommand(command.id, (current) => ({
                                  ...current,
                                  matchingMode: mode.id,
                                }))
                              }
                              className={cn(
                                "min-h-11 cursor-pointer rounded-lg border px-2 py-1.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3",
                                isActive
                                  ? "border-accent3 bg-accent3-transparent"
                                  : "border-border-color bg-bg-main hover:border-accent3/60",
                              )}
                            >
                              <span
                                className={cn(
                                  "block text-xs font-bold",
                                  isActive ? "text-accent3" : "text-text-primary",
                                )}
                              >
                                {mode.label}
                              </span>
                              <span className="mt-0.5 block text-micro leading-4 text-text-muted">
                                {mode.hint}
                              </span>
                            </button>
                          );
                        })}
                      </fieldset>
                    </div>

                    <div className="min-w-0 border-t border-border-color pt-3">
                      <ActionBuilder
                        actions={command.actions}
                        setActions={(actions) =>
                          updateCommand(command.id, (current) => ({ ...current, actions }))
                        }
                      />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
