/**
 * @file features/iot/services/sharedPersonalizations.ts
 * @description Public entry point for shared personalization snapshots.
 */

export {
  applySharedPersonalizationSnapshot,
} from "./sharedPersonalizations/sharedPersonalizationApply";
export {
  buildSharedPersonalizationSnapshot,
  readSharedPersonalizationSnapshot,
} from "./sharedPersonalizations/sharedPersonalizationSnapshot";
