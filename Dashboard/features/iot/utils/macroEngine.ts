/**
 * Custom-button (macro) engine: condition evaluation, execution planning,
 * normalization, and draft validation.
 *
 * The implementation is split into focused modules (types, labels, condition
 * primitives, evaluation, execution, normalization, validation); this barrel
 * preserves the original `macroEngine` public API so existing imports keep working.
 */

export {
  DEFAULT_MACRO_HTTP_TIMEOUT_MS,
  VALID_MACRO_HTTP_METHODS,
} from "@/features/iot/utils/macroActionHelpers";

export {
  isRangeOperator,
  type MacroSegmentSnapshot,
  validateConditionEntry,
} from "./conditionValidation";

export {
  createDefaultMacroCondition,
  getMacroActionConditions,
  isControllableMacroOutput,
  isDigitalMacroOutput,
} from "./macroEngine.conditions";

export { evaluateMacroCondition } from "./macroEngine.evaluate";

export { evaluateMacroExecution } from "./macroEngine.execution";

export {
  MACRO_ANALOG_OUTPUT_OPERATOR_LABELS,
  MACRO_CONDITION_PARAMETER_META,
  MACRO_NUMERIC_OPERATOR_LABELS,
  MACRO_WEEKDAY_OPTIONS,
} from "./macroEngine.labels";

export { normalizeMacroRecord, normalizeRuleGuardCondition } from "./macroEngine.normalize";

export type {
  MacroAnalogDispatchAction,
  MacroBlockedAction,
  MacroConditionEvaluationResult,
  MacroDigitalDispatchAction,
  MacroEvaluationContext,
  MacroExecutionPlan,
  MacroHttpDispatchAction,
  MacroInputEvent,
  MacroScheduledDispatchAction,
} from "./macroEngine.types";

export { validateMacroDraft } from "./macroEngine.validate";
