import { m } from "motion/react";
import { type ReactNode, type RefObject, useId, useState } from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2, Info } from "@/components/ui/hugeicons-groups/controls";
import { ChevronDown, Mic } from "@/components/ui/hugeicons-groups/shell";
import type { Macro, Segment, VoiceCommand } from "@/features/iot";
import { TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import { VoiceCommandEditor } from "./VoiceCommandEditor";
import { type SetVoiceActionRows, type VoiceActionRow, voiceActionPreview } from "./voiceActions";

function VoiceCommandCardFrame({
  children,
  frameRef,
  dissolving = false,
  lazyRender = false,
}: {
  children: ReactNode;
  frameRef?: RefObject<HTMLDivElement | null>;
  dissolving?: boolean;
  lazyRender?: boolean;
}) {
  const reduceMotion = useDashboardReducedMotion();

  return (
    <m.div
      ref={frameRef}
      style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
      initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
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
      transition={reduceMotion || dissolving ? { duration: 0 } : TRANSITION_ENTER_STANDARD}
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-border-color bg-card-bg-solid p-3 shadow-sm sm:p-4${lazyRender ? " [content-visibility:auto] [contain-intrinsic-size:auto_108px] [contain:layout_style_paint]" : ""}`}
    >
      {children}
    </m.div>
  );
}

interface VoiceCommandViewCardProps {
  cmd: VoiceCommand;
  segments: Segment[];
  macros: Macro[];
  onEditStart: () => void;
  onDelete: () => void;
}

export function VoiceCommandViewCard({
  cmd,
  segments,
  macros,
  onEditStart,
  onDelete,
}: VoiceCommandViewCardProps) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  const { visible, extraCount, hiddenMissing } = voiceActionPreview(
    cmd.actions,
    segments,
    macros,
    expanded,
  );

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onDelete();
  };

  return (
    <VoiceCommandCardFrame frameRef={ref} dissolving={dissolving} lazyRender>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 basis-32 items-start gap-2.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent3 bg-accent3-transparent text-accent3">
            <Mic className="size-5" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className="block wrap-anywhere text-sm font-semibold leading-6 text-text-primary sm:text-base">
              «<bdi>{cmd.phrase}</bdi>»
            </span>
            <span className="block text-xs leading-5 text-text-secondary">
              {cmd.actions.length.toLocaleString("fa-IR")} عملیات ·{" "}
              {cmd.matchingMode === "exact" ? "تطبیق دقیق" : "تطبیق هوشمند"}
            </span>
          </div>
        </div>
        <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={onEditStart}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 text-xs font-medium text-text-secondary transition-[border-color,color,scale] duration-150 ease-[var(--ease-out)] hover:border-accent3 hover:text-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 [-webkit-tap-highlight-color:transparent] active:scale-[0.96] motion-reduce:transition-none"
            aria-label={`ویرایش دستور ${cmd.phrase}`}
          >
            <Edit2 className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="hidden @md/settings-card:inline">ویرایش</span>
          </button>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={handleConfirmDelete}
            label={`حذف دستور ${cmd.phrase}`}
          />
        </div>
      </div>
      {visible.length ? (
        <div className="min-w-0">
          <ol id={listId} aria-label="عملیات فرمان" className="flex min-w-0 flex-wrap gap-1.5">
            {visible.map(({ position, name, label, missing }) => (
              <li
                key={position}
                className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border px-2.5 py-1 text-xs leading-5 ${missing ? "border-warning/40 bg-warning-soft text-warning" : "border-border-color bg-bg-primary text-text-primary"}`}
              >
                {missing && <Info aria-hidden="true" className="size-3.5 shrink-0" />}
                <bdi className="min-w-0 wrap-anywhere font-medium">{name}</bdi>
                <span
                  className={`min-w-0 wrap-anywhere border-s ps-2 font-semibold ${missing ? "border-warning/40" : "border-border-color text-text-secondary"}`}
                >
                  {label}
                </span>
              </li>
            ))}
          </ol>
          {extraCount > 0 && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => setExpanded((value) => !value)}
              className="mt-1 flex min-h-11 max-w-full cursor-pointer flex-wrap items-center gap-x-2 rounded-lg px-1 text-start text-xs font-medium leading-5 text-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <ChevronDown
                aria-hidden="true"
                className={`size-4 shrink-0 ${expanded ? "rotate-180" : ""}`}
              />
              {expanded ? "نمایش کمتر" : `نمایش ${extraCount.toLocaleString("fa-IR")} عملیات دیگر`}
              {hiddenMissing > 0 && (
                <span className="text-warning">
                  {hiddenMissing.toLocaleString("fa-IR")} مورد در دسترس نیست
                </span>
              )}
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs leading-5 text-warning">بدون عملیات · فرمان را ویرایش کنید</p>
      )}
    </VoiceCommandCardFrame>
  );
}

interface VoiceCommandEditCardProps {
  newCommandPhrase: string;
  setNewCommandPhrase: (val: string) => void;
  matchingMode: "semantic" | "exact";
  setMatchingMode: (val: "semantic" | "exact") => void;
  tempActions: VoiceActionRow[];
  setTempActions: SetVoiceActionRows;
  onSave: () => void;
  onCancel: () => void;
  segments: Segment[];
  macros: Macro[];
}

export function VoiceCommandEditCard({
  newCommandPhrase,
  setNewCommandPhrase,
  matchingMode,
  setMatchingMode,
  tempActions,
  setTempActions,
  onSave,
  onCancel,
  segments,
  macros,
}: VoiceCommandEditCardProps) {
  return (
    <VoiceCommandCardFrame>
      <VoiceCommandEditor
        newCommandPhrase={newCommandPhrase}
        setNewCommandPhrase={setNewCommandPhrase}
        matchingMode={matchingMode}
        setMatchingMode={setMatchingMode}
        tempActions={tempActions}
        setTempActions={setTempActions}
        onSave={onSave}
        onCancel={onCancel}
        segments={segments}
        macros={macros}
      />
    </VoiceCommandCardFrame>
  );
}
