import type { RuleAction, Segment } from "@/features/iot/hooks/store/types";
import { createEmptyWorkflow, createWorkflowId, createWorkflowNode } from "./workflowEngine";
import type { WorkflowDefinition } from "./workflowTypes";

interface MigrationBranch {
  expectedState: boolean;
  actions: Array<{ target: Segment; on: boolean }>;
}

type MigrationCandidate =
  | { source: Segment; status: "ready"; branches: MigrationBranch[] }
  | { source: Segment; status: "unsupported" | "already-copied" };

function isSimpleAction(action: RuleAction): boolean {
  return (
    (action.actionKind === undefined || action.actionKind === "segment") &&
    typeof action.actionOn === "boolean" &&
    (action.actionType ?? 0) === 0 &&
    (action.delay ?? 0) === 0 &&
    action.reqHold === 0 &&
    !action.conditions?.length &&
    action.targetValue == null &&
    action.analogMode === undefined &&
    action.stepDelta === undefined &&
    !action.powerToggle &&
    !action.effectConfig &&
    !action.httpRequest
  );
}

export function planWorkflowRuleMigration(
  segments: Segment[],
  workflows: readonly WorkflowDefinition[],
): MigrationCandidate[] {
  const copiedIds = new Set(workflows.map((workflow) => workflow.copiedInputRuleId));
  const byPin = new Map<string, Segment | null>();
  for (const segment of segments) {
    if (segment.pin && segment.type !== "placeholder") {
      byPin.set(segment.pin, byPin.has(segment.pin) ? null : segment);
    }
  }

  const result: MigrationCandidate[] = [];
  for (const source of segments) {
    const rule = source.rule;
    if (
      !rule ||
      !(rule.highActions?.length || rule.lowActions?.length || rule.analogRanges?.length)
    )
      continue;
    if (copiedIds.has(source.id)) {
      result.push({ source, status: "already-copied" });
      continue;
    }

    const branches: MigrationBranch[] = [];
    let supported =
      source.type === "input" && byPin.get(source.pin) === source && !rule.analogRanges?.length;
    for (const expectedState of [true, false]) {
      const entries = (expectedState ? rule.highActions : rule.lowActions) ?? [];
      const seen = new Set<string>();
      const actions: MigrationBranch["actions"] = [];
      for (const entry of entries) {
        const target = byPin.get(entry.targetPin);
        if (
          !isSimpleAction(entry) ||
          !target ||
          target.type !== "gpio_toggle" ||
          target.mode === "push" ||
          (target.auto_off ?? 0) !== 0 ||
          seen.has(target.pin)
        ) {
          supported = false;
          break;
        }
        seen.add(target.pin);
        actions.push({ target, on: entry.actionOn });
      }
      if (actions.length) branches.push({ expectedState, actions });
    }

    result.push(
      supported && branches.length
        ? { source, status: "ready", branches }
        : { source, status: "unsupported" },
    );
  }
  return result;
}

export function makeWorkflowRuleDraft(
  candidate: Extract<MigrationCandidate, { status: "ready" }>,
): WorkflowDefinition {
  const { source, branches } = candidate;
  const draft = createEmptyWorkflow(`پیش‌نویس شرط: ${source.title}`);
  draft.copiedInputRuleId = source.id;
  let y = 0;
  for (const branch of branches) {
    const trigger = createWorkflowNode({
      payload: { kind: "segment", segmentId: source.id },
      x: 0,
      y,
      zIndex: 1,
      segments: [source],
    });
    draft.nodes.push({
      ...trigger,
      digitalInputExpectedState: branch.expectedState,
      conditionOutput: "enter",
      actionMode: "condition_only",
    });
    for (const action of branch.actions) {
      const target = createWorkflowNode({
        payload: { kind: "segment", segmentId: action.target.id },
        x: 320,
        y,
        zIndex: 1,
        segments: [action.target],
      });
      draft.nodes.push({ ...target, actionMode: action.on ? "turn_on" : "turn_off" });
      draft.edges.push({ id: createWorkflowId("edge"), sourceId: trigger.id, targetId: target.id });
      y += 192;
    }
  }
  return draft;
}
