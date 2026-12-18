import type {
  RuleAction,
  RuleGuardCondition,
  Segment,
  SegmentRule,
} from "@/features/iot/hooks/store/types";
import {
  clampAdcResolution,
  getAdcMaxValue,
  getMaxAnalogHysteresis,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import { getAnalogRangeActions } from "@/features/iot/utils/analogRangeActions";
import { isMacroNumericOperator } from "@/features/iot/utils/macroEngine.conditions";
import { createEmptyWorkflow, createWorkflowId, createWorkflowNode } from "./workflowEngine";
import { compileWorkflowTimeWindow } from "./workflowTimeWindow";
import type {
  WorkflowAdcGuard,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowTimeWindow,
} from "./workflowTypes";

interface MigrationGuard {
  logic: "and" | "or";
  inputs: Array<
    | { segment: Segment; expected: boolean }
    | { segment: Segment; adcGuard: WorkflowAdcGuard }
    | { timeWindow: WorkflowTimeWindow }
  >;
}

interface MigrationBranch {
  trigger: Pick<
    WorkflowNode,
    "digitalInputExpectedState" | "analogInputCondition" | "conditionOutput"
  >;
  guard?: MigrationGuard;
  actions: Array<{ target: Segment; on: boolean; delay: number; guard?: MigrationGuard }>;
}

type MigrationCandidate =
  | { source: Segment; status: "ready"; branches: MigrationBranch[] }
  | { source: Segment; status: "unsupported"; reason: string }
  | { source: Segment; status: "already-copied"; workflowId: string };

function getUnsupportedActionReason(action: RuleAction): string | undefined {
  const mode = action.actionType ?? 0;
  const delay = action.delay ?? 0;
  if (action.actionKind === "http" || action.httpRequest) return "درخواست HTTP";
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

function planGuard(
  conditions: readonly RuleGuardCondition[] | undefined,
  logic: "and" | "or" | undefined,
  byPin: ReadonlyMap<string, Segment | null>,
): MigrationGuard | string | undefined {
  const inputs: MigrationGuard["inputs"] = [];
  for (const condition of conditions ?? []) {
    if (condition.enabled === false) continue;
    if (condition.parameter === "time_range") {
      const timeWindow: WorkflowTimeWindow = {
        startTime: condition.startTime ?? "",
        endTime: condition.endTime ?? "",
        timeZone: condition.timeZone ?? "Asia/Tehran",
        mode: condition.timeMode ?? "inside",
        days: condition.days,
      };
      if (!compileWorkflowTimeWindow(timeWindow)) return "بازهٔ زمانی یا منطقهٔ زمانی نامعتبر است";
      inputs.push({ timeWindow });
      continue;
    }
    const segment = byPin.get(condition.sourcePin?.trim() ?? "");
    if (condition.parameter === "analog_input") {
      const unit = condition.unit ?? "percent";
      if (
        !segment ||
        !isAnalogInputSegment(segment) ||
        (unit !== "raw" && unit !== "percent") ||
        !isMacroNumericOperator(condition.operator)
      )
        return "شرط آنالوگ باید از ADC خام یا درصد معتبر استفاده کند";
      const resolution = clampAdcResolution(segment.adcResolution);
      const limit = unit === "raw" ? getAdcMaxValue(resolution) : 100;
      const valid = (value: unknown): value is number =>
        typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= limit;
      if (
        !valid(condition.value) ||
        ((condition.operator === "between" || condition.operator === "outside") &&
          !valid(condition.maxValue))
      ) {
        return "آستانهٔ شرط آنالوگ نامعتبر است";
      }
      inputs.push({
        segment,
        adcGuard: {
          operator: condition.operator,
          value: condition.value,
          maxValue: condition.maxValue,
          unit,
          resolution,
        },
      });
      continue;
    }
    if (condition.parameter !== "digital_input" && condition.parameter !== "digital_output")
      return "نوع شرط تکمیلی قابل کپی نیست";
    if (
      !segment ||
      segment.type !== (condition.parameter === "digital_input" ? "input" : "gpio_toggle") ||
      typeof condition.expectedState !== "boolean"
    ) {
      return "قطعهٔ مرجع شرط تکمیلی نامعتبر است";
    }
    inputs.push({ segment, expected: condition.expectedState });
  }
  if (inputs.length > 8) return "تعداد شرط‌های تکمیلی بیش از ظرفیت گره منطقی است";
  return inputs.length ? { logic: logic === "or" ? "or" : "and", inputs } : undefined;
}

function planBranches(
  source: Segment,
  rule: SegmentRule,
  byPin: ReadonlyMap<string, Segment | null>,
): MigrationBranch[] | string {
  const branches: MigrationBranch[] = [];
  const append = (
    entries: readonly RuleAction[],
    trigger: MigrationBranch["trigger"],
    guard?: MigrationGuard,
  ) => {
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
      const actionGuard = planGuard(entry.conditions, entry.conditionLogic, byPin);
      if (typeof actionGuard === "string") return actionGuard;
      actions.push({ target, on: entry.actionOn, delay: entry.delay ?? 0, guard: actionGuard });
    }
    if (actions.length) branches.push({ trigger, actions, guard });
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
      const rangeGuard = planGuard(range.conditions, range.conditionLogic, byPin);
      if (typeof rangeGuard === "string") return rangeGuard;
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
        const reason = append(
          actions,
          {
            conditionOutput: edge,
            analogInputCondition: {
              operator: "between_raw",
              minValue,
              maxValue,
              hysteresis,
              resolution,
            },
          },
          rangeGuard,
        );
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
  const node = (kind: WorkflowNode["kind"], x: number, row: number, segment?: Segment) =>
    createWorkflowNode({
      payload: { kind, segmentId: segment?.id },
      x,
      y: row,
      zIndex: 1,
      segments: segment ? [segment] : [],
    });
  const connect = (sourceId: string, targetId: string, targetPortIndex = 0) => {
    draft.edges.push({ id: createWorkflowId("edge"), sourceId, targetId, targetPortIndex });
  };
  const addGuard = (guard: MigrationGuard | undefined, sourceId: string, x: number) => {
    if (!guard) return { sourceId, x };
    const row = y;
    const merge = node("logic_and", x + 640, row);
    const group =
      guard.inputs.length > 1
        ? node(guard.logic === "or" ? "logic_or" : "logic_and", x + 320, row + 192)
        : null;
    draft.nodes.push({ ...merge, inputCount: 2 });
    if (group) draft.nodes.push({ ...group, inputCount: guard.inputs.length });
    connect(sourceId, merge.id);
    for (const [index, input] of guard.inputs.entries()) {
      const inputRow = row + 256 * (index + 1);
      const guardNode =
        "timeWindow" in input
          ? {
              ...createWorkflowNode({
                payload: { kind: "logic_and", isTimeWindow: true },
                x,
                y: inputRow,
                zIndex: 1,
                segments: [],
              }),
              label: "بازهٔ زمانی",
              timeWindow: input.timeWindow,
            }
          : {
              ...node("segment", x, inputRow, input.segment),
              actionMode: "condition_only" as const,
              adcGuard: "adcGuard" in input ? input.adcGuard : undefined,
              digitalInputExpectedState:
                "expected" in input && input.segment.type === "input" ? input.expected : undefined,
              digitalOutputExpectedState:
                "expected" in input && input.segment.type === "gpio_toggle"
                  ? input.expected
                  : undefined,
              conditionOutput: "level" as const,
            };
      draft.nodes.push(guardNode);
      connect(guardNode.id, group?.id ?? merge.id, group ? index : 1);
    }
    if (group) connect(group.id, merge.id, 1);
    y += 256 * guard.inputs.length;
    return { sourceId: merge.id, x: x + 960 };
  };

  for (const branch of branches) {
    const trigger = node("segment", 0, y, source);
    draft.nodes.push({ ...trigger, ...branch.trigger, actionMode: "condition_only" });
    const branchInput = addGuard(branch.guard, trigger.id, 320);
    for (const action of branch.actions) {
      const row = y;
      let { sourceId, x } = addGuard(action.guard, branchInput.sourceId, branchInput.x);
      if (action.delay > 0) {
        const timer = node("timer", x, row);
        draft.nodes.push({ ...timer, timerMode: "delay", timerSeconds: action.delay });
        connect(sourceId, timer.id);
        sourceId = timer.id;
        x += 320;
      }
      const target = node("segment", x, row, action.target);
      draft.nodes.push({ ...target, actionMode: action.on ? "turn_on" : "turn_off" });
      connect(sourceId, target.id);
      y += 192;
    }
  }
  return draft;
}
