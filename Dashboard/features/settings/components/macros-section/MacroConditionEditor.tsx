"use client";

import type { ConditionLogic, MacroActionCondition, Segment } from "@/features/iot";
import { ActionConditionsEditor } from "@/features/iot";

interface MacroConditionEditorProps {
  index: number;
  conditions: readonly MacroActionCondition[];
  conditionLogic?: ConditionLogic;
  segments: readonly Segment[];
  onChange: (nextConditions: MacroActionCondition[], nextLogic?: ConditionLogic) => void;
}

export function MacroConditionEditor({
  index,
  conditions,
  conditionLogic,
  segments,
  onChange,
}: MacroConditionEditorProps) {
  return (
    <ActionConditionsEditor
      actionLabel={`عملیات ${index + 1}`}
      conditions={conditions}
      {...(conditionLogic !== undefined ? { conditionLogic } : {})}
      segments={segments}
      allowTimeRange
      allowInputEvent
      allowFailureMessage
      maxConditions={16}
      animatedLogicSelector
      onChange={onChange}
    />
  );
}
