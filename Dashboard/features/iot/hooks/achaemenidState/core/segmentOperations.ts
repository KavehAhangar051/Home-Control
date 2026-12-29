/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations.ts
 * @description Public entry point for segment planning and rule validation.
 * Re-exports segment ID helpers, addition/group plans and rule validators
 * behind one stable import path.
 */

export {
  type AddSegmentDecision,
  type AddSegmentInput,
} from "./segmentOperations/segmentOperationTypes";
export {
  validateAnalogRangeRuleList,
} from "./segmentOperations/segmentAnalogRangeValidation";
export { validateRuleActionList } from "./segmentOperations/segmentActionValidation";
export {
  planGroupConfigRegistration,
  planGroupOrderRegistration,
  planRemoveGroup,
  type RemoveGroupPlan,
} from "./segmentOperations/segmentGroupPlan";
export { planAddSegment } from "./segmentOperations/segmentPlanAdd";
export {
  createHardwareSegmentId,
  createSegmentId,
} from "./segmentOperations/segmentPlanHelpers";
