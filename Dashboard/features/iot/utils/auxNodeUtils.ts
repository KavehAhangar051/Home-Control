/**
 * @file features/iot/utils/auxNodeUtils.ts
 * @description Public entry point for the auxiliary ESP node modules. Re-exports
 * chip metadata, MAC/UTF-8 validation, normalization, pin allocation and the
 * pure create/update/remove planners behind one stable import path.
 */

export * from "./auxNode/auxNodeCreatePlan";
export * from "./auxNode/auxNodeMeta";
export * from "./auxNode/auxNodeNormalize";
export * from "./auxNode/auxNodePins";
export * from "./auxNode/auxNodeRemovePlan";
export * from "./auxNode/auxNodeUpdatePlan";
export * from "./auxNode/auxNodeValidation";
