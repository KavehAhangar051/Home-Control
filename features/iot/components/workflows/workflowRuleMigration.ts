import type { RuleAction, Segment, SegmentRule } from "@/features/iot/hooks/store/types";
import {
  clampAdcResolution,
  getAdcMaxValue,
  getMaxAnalogHysteresis,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import { createEmptyWorkflow, createWorkflowId, createWorkflowNode } from "./workflowEngine";
import type { WorkflowDefinition, WorkflowNode } from "./workflowTypes";

interface MigrationBranch {
  trigger: Pick<
    WorkflowNode,
    "digitalInputExpectedState" | "analogInputCondition" | "conditionOutput"
  >;
  actions: Array<{ target: Segment; on: boolean; delay: number }>;
}

type MigrationCandidate =
  | { source: Segment; status: "ready"; branches: MigrationBranch[] }
  | { source: Segment; status: "unsupported"; reason: string }
  | { source: Segment; status: "already-copied"; workflowId: string };

function getUnsupportedActionReason(action: RuleAction): string | undefined {
  const mode = action.actionType ?? 0;
  const delay = action.delay ?? 0;
  if (action.actionKind === "http" || action.httpRequest) return "درخواست HTTP";
  if (action.conditions?.length) return "شرط تکمیلی روی عملیات";
  if (action.reqHold !== 0) return "نگه‌داشتن یا الگوی ورودی";
  if (mode === 2) return "فرمان مدت‌دار";
  if (
    !(
      (mode === 0 && delay === 0) ||
      (mode === 1 && Number.isInteger(delay) && delay >= 1 && delay <= 60)
    )
  )
    return "زمان‌بندی ناسازگار";
  if (
    action.targetValue != null ||
    action.analogMode !== undefined ||
    action.stepDelta !== undefined ||
    action.powerToggle ||
    action.effectConfig
  )
    return "عملیات آنالوگ یا افکت خروجی";
  if (
    typeof action.actionOn !== "boolean" ||
    (action.actionKind !== undefined && action.actionKind !== "segment")
  )
    return "عملیات نامعتبر";
}

function planBranches(
  source: Segment,
  rule: SegmentRule,
  byPin: ReadonlyMap<string, Segment | null>,
): MigrationBranch[] | string {
  const branches: MigrationBranch[] = [];
  const append = (entries: readonly RuleAction[], trigger: MigrationBranch["trigger"]) => {
    const seen = new Set<string>();
    const actions: MigrationBranch["actions"] = [];
    for (const entry of entries) {
      const target = byPin.get(entry.targetPin);
      const reason = getUnsupportedActionReason(entry);
      if (reason) return reason;
      if (!target) return "خروجی پیدا نشد یا پایه تکراری است";
      if (target.type !== "gpio_toggle" || target.mode === "push" || (target.auto_off ?? 0) !== 0) {
        return "نوع یا تایمر خروجی پشتیبانی نمی‌شود";
      }
      if (seen.has(target.pin)) return "فرمان تکراری برای یک خروجی در همان شاخه";
      seen.add(target.pin);
      actions.push({ target, on: entry.actionOn, delay: entry.delay ?? 0 });
    }
    if (actions.length) branches.push({ trigger, actions });
    return undefined;
  };

  if (source.type === "input" && !rule.analogRanges?.length) {
    for (const expectedState of [true, false]) {
      const actions = (expectedState ? rule.highActions : rule.lowActions) ?? [];
      const reason = append(actions, {
        digitalInputExpectedState: expectedState,
        conditionOutput: "enter",
      });
      if (reason) return reason;
    }
  } else if (
    isAnalogInputSegment(source) &&
    !rule.highActions?.length &&
    !rule.lowActions?.length
  ) {
    const resolution = clampAdcResolution(source.adcResolution);
    const maxAdc = getAdcMaxValue(resolution);
    for (const range of rule.analogRanges ?? []) {
      const { minValue, maxValue, hysteresis } = range;
      if (range.enabled === false) return "بازهٔ غیرفعال";
      if (range.conditions?.length) return "شرط تکمیلی روی بازه";
      if (range.proportionalActions?.length) return "کنترل تناسبی";
      if (
        !Number.isInteger(minValue) ||
        !Number.isInteger(maxValue) ||
        minValue < 0 ||
        minValue > maxValue ||
        maxValue > maxAdc ||
        !Number.isInteger(hysteresis) ||
        hysteresis < 0 ||
        hysteresis > getMaxAnalogHysteresis(resolution)
      )
        return "حدود بازه یا هیسترزیس نامعتبر است";

      for (const edge of ["enter", "exit"] as const) {
        const actions = getAnalogRangeActions(range, edge).map((action) => ({
          ...action,
          targetPin: String(action.targetPin),
          actionOn: action.actionState ?? true,
          reqHold: 0,
        }));
        const reason = append(actions, {
          conditionOutput: edge,
          analogInputCondition: {
            operator: "between_raw",
            minValue,
            maxValue,
            hysteresis,
            resolution,
          },
        });
        if (reason) return reason;
      }
    }
  }
  return branches.length ? branches : "قانون قابل کپی برای این نوع ورودی پیدا نشد";
}

export function planWorkflowRuleMigration(
  segments: Segment[],
  workflows: readonly WorkflowDefinition[],
): MigrationCandidate[] {
  const copiedIds = new Map(workflows.map((workflow) => [workflow.copiedInputRuleId, workflow.id]));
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
    const workflowId = copiedIds.get(source.id);
    if (workflowId) {
      result.push({ source, status: "already-copied", workflowId });
      continue;
    }

    const planned =
      byPin.get(source.pin) === source
        ? planBranches(source, rule, byPin)
        : "پایهٔ ورودی نامعتبر یا تکراری است";
    result.push(
      typeof planned === "string"
        ? { source, status: "unsupported", reason: planned }
        : { source, status: "ready", branches: planned },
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
      ...branch.trigger,
      actionMode: "condition_only",
    });
    for (const action of branch.actions) {
      let sourceId = trigger.id;
      if (action.delay > 0) {
        const timer = createWorkflowNode({
          payload: { kind: "timer" },
          x: 320,
          y,
          zIndex: 1,
          segments: [],
        });
        draft.nodes.push({ ...timer, timerMode: "delay", timerSeconds: action.delay });
        draft.edges.push({ id: createWorkflowId("edge"), sourceId, targetId: timer.id });
        sourceId = timer.id;
      }
      const target = createWorkflowNode({
        payload: { kind: "segment", segmentId: action.target.id },
        x: action.delay > 0 ? 640 : 320,
        y,
        zIndex: 1,
        segments: [action.target],
      });
      draft.nodes.push({ ...target, actionMode: action.on ? "turn_on" : "turn_off" });
      draft.edges.push({ id: createWorkflowId("edge"), sourceId, targetId: target.id });
      y += 192;
    }
  }
  return draft;
}
