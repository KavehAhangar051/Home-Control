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

const previewLimit = 3;

function describeVoiceAction(action: AutomationAction, segments: Segment[], macros: Macro[]) {
  if (action.targetMacro !== undefined) {
    const macro = macros.find((item) => item.id === action.targetMacro);

    return {
      name: macro?.title || "ماکرو",
      label: macro ? "ماکرو" : "در دسترس نیست",
      missing: !macro,
    };
  }

  const segment = segments.find((item) => item.pin === action.targetPin);
  const state = action.actionOn === undefined ? "وضعیت نامشخص" : action.actionOn ? "روشن" : "خاموش";

  return {
    name: segment ? segment.title || segment.pin : `قطعه (${action.targetPin || "—"})`,
    label: segment ? state : "در دسترس نیست",
    missing: !segment,
  };
}

export function voiceActionPreview(
  actions: AutomationAction[],
  segments: Segment[],
  macros: Macro[],
  expanded: boolean,
) {
  const items = actions.map((action, position) => ({
    // Read-only slots follow execution order, including identical repeated targets.
    position,
    ...describeVoiceAction(action, segments, macros),
  }));

  const overflow = items.slice(previewLimit);

  return {
    visible: expanded ? items : items.slice(0, previewLimit),
    extraCount: overflow.length,
    hiddenMissing: expanded ? 0 : overflow.filter((item) => item.missing).length,
  };
}
