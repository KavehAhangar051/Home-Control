/**
 * Public API for the IoT feature.
 * Cross-feature consumers use this entry point; internal modules use local imports.
 */

export { default as NodePerimeterSpark } from "./components/canvas/NodePerimeterSpark";
export { useSheetViewportGestures } from "./components/canvas/useSheetViewportGestures";
export {
  ActionConditionsEditor,
  RuleGuardConditionsEditor,
} from "./components/conditions/ActionConditionsEditor";
export { RuleEffectActionFields } from "./components/conditions/RuleEffectActionFields";
export { default as DashboardStyles } from "./components/DashboardStyles";
export {
  type ExecutionBoundaryKind,
  ExecutionBoundaryNotice,
} from "./components/ExecutionBoundaryNotice";

export { default as WorkspaceSkeleton } from "./components/workspace/components/WorkspaceSkeleton";

export {
  buildEspConfig,
  persistLocalEspConfigSnapshot,
  persistStoreConfigToCloudflare,
} from "./hooks/achaemenidState/core/buildEspConfig";

export {
  validateAnalogRangeRuleList,
  validateRuleActionList,
} from "./hooks/achaemenidState/core/segmentOperations";

export { REFRESH_CLOUDFLARE_CONFIG_EVENT } from "./hooks/achaemenidState/useCloudflareInit";
export type { DailyIconDayAssignments, DailyIconKind } from "./hooks/store/dailyIcons";
export { readSavedDisplayMode } from "./hooks/store/slices/createUiSlice";
export type * from "./hooks/store/types";
export { useBridgeAuthUser } from "./hooks/useBridgeAuthUser";
export { useDashboardState } from "./hooks/useDashboardState";
export { useIoTStore } from "./hooks/useIoTStore";
export { useMediaQuery } from "./hooks/useMediaQuery";
export { usePageVisibility } from "./hooks/usePageVisibility";
export type {
  GroupPersonalization,
  SavedTrellisLayout,
  SegmentPersonalization,
  UserProfile,
  UserProfileGender,
} from "./hooks/usePreferencesStore";
export { usePreferencesStore } from "./hooks/usePreferencesStore";
export { useVoiceCommand } from "./hooks/useVoiceCommand";
export {
  DAILY_ICON_DAYS,
  type DailyIconAssignment,
  type DailyIconDay,
  type DailyIconProfileAssignments,
} from "./public/DailyIcons";

export * from "./services/cloudflare";

export type * from "./services/config/types";

export {
  buildDashboardBackupBundle,
  restoreDashboardBackup,
  WORKFLOWS_UPDATED_EVENT,
} from "./services/configBackupService";

export { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "./services/dashboardPresentationEvents";

export { defaultDeviceSyncGateway } from "./services/deviceGatewayAdapter";
export {
  type DecodedJson,
  isBoundedJsonString,
  isDecodedJson,
  isJsonBoolean,
  isJsonFiniteNumber,
  isJsonIntegerInRange,
  isJsonLiteralMember,
  isJsonRecord,
  type JsonRecord,
} from "./services/jsonBoundary";
export { getLocalWs } from "./services/localWs/client";
export * from "./services/mqtt/client";
export * from "./services/mqtt/init";
export * from "./services/mqtt/pinPublishers";
export * from "./services/mqtt/segmentPublishers";
export * from "./services/mqtt/systemPublishers";
export {
  saveSegmentRuleEdits,
  segmentRuleScope,
} from "./services/segmentRuleJournal";
export {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
  readSharedPersonalizationSnapshot,
} from "./services/sharedPersonalizations";

export * from "./utils/analogInput";

export * from "./utils/analogOutput";

export * from "./utils/analogRangeActions";

export * from "./utils/auxNodeUtils";

export * from "./utils/compositeDevices";

export * from "./utils/digitalInput";

export * from "./utils/icons";

export * from "./utils/macroActionHelpers";

export * from "./utils/macroEngine";

export * from "./utils/outputDevice";

export { outputDuty, outputState } from "./utils/outputPolarity";

export { validateEsp32Pin } from "./utils/pinValidation";

export {
  areVoiceWordsEquivalent,
  buildConsonantSkeleton,
  buildVoskGrammarHints,
  type ConversationalStateClause,
  extractConversationalStateClauses,
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
  foldPersianPhoneticFallback,
  isHumanAddressedSpeech,
  isVoicePhraseNegated,
  isVoiceStatusQuestion,
  normalizeSemanticVoicePhrase,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
  splitGluedPersianTokens,
  type VoskGrammarHintInput,
  validateVoiceCommandPhrase,
} from "./utils/voiceIntentMatching";
