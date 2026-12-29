/**
 * @file features/iot/services/cloudflare/mappers.ts
 * @description Public entry point for Cloudflare config mapping.
 * Re-exports config serializers, segment normalization, group resolution
 * and segment-rule normalization helpers behind one stable import path.
 */

export {
  deserializeFromCloudflare,
  serializeToCloudflare,
} from "./mappers/cloudflareSerialization";
export {
  resolveSegmentGroup,
} from "./mappers/cloudflareMapperHelpers";
export type {
  CloudflareRawPayload,
  CloudflareSerializedConfig,
} from "./mappers/cloudflareMapperTypes";
export { normalizeSegmentRecord } from "./mappers/cloudflareSegmentMapper";
export { isSegmentRuleActive, normalizeSegmentRule } from "./segmentRules";
