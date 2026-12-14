import type { Dispatch, SetStateAction } from "react";
import type { AutomationAction, Macro, Segment } from "@/features/iot";

// Identity belongs to the editing session, not to the persisted device action.
export interface VoiceActionRow {
  key: string;
  action: AutomationAction;
}

export type SetVoiceActionRows = Dispatch<SetStateAction<VoiceActionRow[]>>;

let nextKey = 0;

export function createActionRow(action: AutomationAction): VoiceActionRow {
  return { key: `voice-action-${++nextKey}`, action: { ...action } };
}

export function describeVoiceAction(
  action: AutomationAction,
  segments: Segment[],
  macros: Macro[],
) {
  if (action.targetMacro !== undefined) {
    const macro = macros.find((item) => item.id === action.targetMacro);

    return macro ? `ماکرو: ${macro.title}` : "ماکرو در دسترس نیست";
  }

  const segment = segments.find((item) => item.pin === action.targetPin);

  if (!segment) return `قطعه در دسترس نیست (${action.targetPin || "—"})`;

  const state = action.actionOn === undefined ? "وضعیت نامشخص" : action.actionOn ? "روشن" : "خاموش";

  return `${segment.title || segment.pin}: ${state}`;
}
