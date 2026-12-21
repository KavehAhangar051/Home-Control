"use client";
import type { AutomationAction } from "../../../hooks/store/types";

export function useAutomationActions(
  actions: AutomationAction[],
  setActions: (actions: AutomationAction[]) => void,
) {
  const addAction = (action: AutomationAction) => setActions([...actions, action]);
  const removeAction = (index: number) =>
    setActions(actions.filter((_, i) => i !== index));
  const updateAction = (index: number, patch: Partial<AutomationAction>) =>
    setActions(actions.map((a, i) => (i === index ? { ...a, ...patch } : a)));

  return { addAction, removeAction, updateAction };
}
