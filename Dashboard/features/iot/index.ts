/**
 * Public feature API for cross-feature consumers.
 * Keep implementation details behind this entry point.
 */

export { useIoTStore } from "./hooks/useIoTStore";

export { useDashboardState } from "./hooks/useDashboardState";

export type {
  AnalogRangeAction,
  AnalogRangeRule,
  Macro,
  MacroAction,
  Segment,
} from "./hooks/store/types";

export { defaultDeviceSyncGateway } from "./services/deviceGatewayAdapter";

export {
  buildDashboardBackupBundle,
  restoreDashboardBackup,
} from "./services/configBackupService";

export {
  adcValueToPercent,
  adcValueToVoltage,
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getMaxAnalogHysteresis,
  getSuggestedAnalogHysteresis,
  normalizeAnalogInputInterpretation,
  isReadOnlyInputSegment,
  MAX_ANALOG_RANGE_RULES,
} from "./utils/analogInput";

export {
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "./utils/analogOutput";

export { normalizeAnalogRangeRuleActions } from "./utils/analogRangeActions";

export {
  getMacroActionConditions,
  isControllableMacroOutput,
  normalizeMacroRecord,
  validateMacroDraft,
} from "./utils/macroEngine";
