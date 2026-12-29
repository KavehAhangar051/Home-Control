/**
 * @file features/iot/services/cloudflare/segmentRules.ts
 * @description Public entry point for segment rule normalization.
 * Re-exports the active-rule check and canonical rule normalizer behind
 * one stable import path.
 */

export { isSegmentRuleActive } from "./segmentRules/segmentRuleHelpers";
export { normalizeSegmentRule } from "./segmentRules/segmentRuleNormalizer";
