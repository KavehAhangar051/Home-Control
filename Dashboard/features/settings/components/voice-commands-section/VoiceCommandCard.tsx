import { m, useReducedMotion } from "motion/react";
import type React from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2 } from "@/components/ui/hugeicons-groups/controls";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type {
  AutomationAction,
  Macro,
  Segment,
  VoiceCommand,
} from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import { VoiceCommandEditor } from "./VoiceCommandEditor";

interface Props {
  cmd: VoiceCommand;
  isEditing: boolean;
  onEditStart: () => void;
  onDelete: () => void;
  newCommandPhrase: string;
  setNewCommandPhrase: (val: string) => void;
  tempActions: AutomationAction[];
  setTempActions: (val: AutomationAction[]) => void;
  onSave: () => void;
  onCancel: () => void;
  segments: Segment[];
  macros: Macro[];
}

function VoiceCommandCardFrame({
  children,
  frameRef,
  dissolving = false,
}: {
  children: React.ReactNode;
  frameRef?: React.RefObject<HTMLDivElement | null>;
  dissolving?: boolean;
}) {
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const prefersReduced = useReducedMotion();
  const reduceMotion = !animationsEnabled || Boolean(prefersReduced);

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
      className="bg-card-bg-solid border border-border-color p-4 rounded-2xl shadow-sm flex flex-col gap-3"
    >
      {children}
    </m.div>
  );
}

interface VoiceCommandViewCardProps {
  cmd: VoiceCommand;
  onEditStart: () => void;
  onDelete: () => void;
}

export function VoiceCommandViewCard({ cmd, onEditStart, onDelete }: VoiceCommandViewCardProps) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    onDelete();
  };

  return (
    <VoiceCommandCardFrame frameRef={ref} dissolving={dissolving}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="size-10 flex items-center justify-center bg-accent3-transparent border border-accent3 rounded-xl text-xl text-accent3">
            <Mic className="size-5" strokeWidth={2} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="font-bold text-text-primary">&quot;{cmd.phrase}&quot;</span>
            <span className="text-xs text-text-secondary opacity-80">
              {cmd.actions.length} عملیات
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onEditStart}
                  className="p-2 bg-card-bg-solid border border-border-color text-text-secondary hover:text-accent3 hover:border-accent3 rounded-xl transition-[border-color,color,scale] duration-150 ease-[var(--ease-out)] active:scale-[0.96] motion-reduce:transition-none"
                  aria-label={`ویرایش دستور ${cmd.phrase}`}
                >
                  <Edit2 className="size-4" strokeWidth={2} />
                </button>
              }
            />
            <TooltipContent>ویرایش</TooltipContent>
          </Tooltip>
          <DeleteButton
            size="sm"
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
  tempActions: AutomationAction[];
  setTempActions: (val: AutomationAction[]) => void;
  onSave: () => void;
  onCancel: () => void;
  segments: Segment[];
  macros: Macro[];
}

export function VoiceCommandEditCard({
  newCommandPhrase,
  setNewCommandPhrase,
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

export function VoiceCommandCard({
  cmd,
  isEditing,
  onEditStart,
  onDelete,
  newCommandPhrase,
  setNewCommandPhrase,
  tempActions,
  setTempActions,
  onSave,
  onCancel,
  segments,
  macros,
}: Props) {
  if (isEditing) {
    return (
      <VoiceCommandEditCard
        newCommandPhrase={newCommandPhrase}
        setNewCommandPhrase={setNewCommandPhrase}
        tempActions={tempActions}
        setTempActions={setTempActions}
        onSave={onSave}
        onCancel={onCancel}
        segments={segments}
        macros={macros}
      />
    );
  }

  return <VoiceCommandViewCard cmd={cmd} onEditStart={onEditStart} onDelete={onDelete} />;
}
