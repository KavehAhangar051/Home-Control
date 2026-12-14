import { m } from "motion/react";
import type React from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2 } from "@/components/ui/hugeicons-groups/controls";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import type { Macro, Segment, VoiceCommand } from "@/features/iot";
import { TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import { VoiceCommandEditor } from "./VoiceCommandEditor";
import type { SetVoiceActionRows, VoiceActionRow } from "./voiceActions";

function VoiceCommandCardFrame({
  children,
  frameRef,
  dissolving = false,
  lazyRender = false,
}: {
  children: React.ReactNode;
  frameRef?: React.RefObject<HTMLDivElement | null>;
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
  summary: string;
  onEditStart: () => void;
  onDelete: () => void;
}

export function VoiceCommandViewCard({
  cmd,
  summary,
  onEditStart,
  onDelete,
}: VoiceCommandViewCardProps) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onDelete();
  };

  return (
    <VoiceCommandCardFrame frameRef={ref} dissolving={dissolving} lazyRender>
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent3 bg-accent3-transparent text-accent3">
            <Mic className="size-5" strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className="block break-words text-sm font-semibold leading-6 text-text-primary sm:text-base">
              «<bdi>{cmd.phrase}</bdi>»
            </span>
            <p className="wrap-anywhere text-sm leading-6 text-text-primary">
              {summary || "بدون عملیات · فرمان را ویرایش کنید"}
            </p>
            <span className="block text-xs leading-5 text-text-secondary">
              {cmd.actions.length.toLocaleString("fa-IR")} عملیات ·{" "}
              {cmd.matchingMode === "exact" ? "تطبیق دقیق" : "تطبیق هوشمند"}
            </span>
          </div>
        </div>
        <div className="flex w-full shrink-0 items-center justify-end gap-2 border-t border-border-color/70 pt-2 sm:w-auto sm:border-0 sm:pt-0">
          <button
            type="button"
            onClick={onEditStart}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 text-xs font-medium text-text-secondary transition-[border-color,color,scale] duration-150 ease-[var(--ease-out)] hover:border-accent3 hover:text-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 [-webkit-tap-highlight-color:transparent] active:scale-[0.96] motion-reduce:transition-none"
            aria-label={`ویرایش دستور ${cmd.phrase}`}
          >
            <Edit2 className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>ویرایش</span>
          </button>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={handleConfirmDelete}
            label={`حذف دستور ${cmd.phrase}`}
          />
        </div>
      </div>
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
