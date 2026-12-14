/**
 * Public API boundary for the IoT feature module.
 * Cross-feature consumers use this entry point; internal modules use local imports.
 */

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

export { persistStoreConfigToCloudflare } from "./hooks/achaemenidState/core/buildEspConfig";

export {
  validateAnalogRangeRuleList,
  validateRuleActionList,
} from "./hooks/achaemenidState/core/segmentOperations";

export { REFRESH_CLOUDFLARE_CONFIG_EVENT } from "./hooks/achaemenidState/useCloudflareInit";

export { readSavedDisplayMode } from "./hooks/store/slices/createUiSlice";

export type * from "./hooks/store/types";

export { useAlwaysOnVoiceBridge } from "./hooks/useAlwaysOnVoiceBridge";

export { useBridgeAuthUser } from "./hooks/useBridgeAuthUser";

export { useDashboardState } from "./hooks/useDashboardState";

export { useIoTStore } from "./hooks/useIoTStore";

export { useMediaQuery } from "./hooks/useMediaQuery";

export { usePageVisibility } from "./hooks/usePageVisibility";

export type {
  GroupPersonalization,
  SavedTrellisLayout,
  SavedTrellisLayoutPreset,
  SegmentPersonalization,
  UserProfileGender,
} from "./hooks/usePreferencesStore";

export { usePreferencesStore } from "./hooks/usePreferencesStore";

export { useVoiceCommand } from "./hooks/useVoiceCommand";

export * from "./services/cloudflareService";

export type * from "./services/config/types";

export {
  buildDashboardBackupBundle,
  restoreDashboardBackup,
  WORKFLOWS_UPDATED_EVENT,
} from "./services/configBackupService";

export { DASHBOARD_PRESENTATION_RESTORED_EVENT } from "./services/dashboardPresentationEvents";

export { defaultDeviceSyncGateway } from "./services/deviceGatewayAdapter";

export { getLocalWs } from "./services/localWs/client";

export * from "./services/mqttService";

export {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
} from "./services/sharedPersonalizations";

export * from "./utils/analogInput";

export * from "./utils/analogOutput";

export * from "./utils/compositeDevices";

export * from "./utils/hwModuleUtils";

export * from "./utils/outputDevice";

export { validateEsp32Pin } from "./utils/pinValidation";

export {
  buildVoskGrammarHints,
  type ConversationalStateClause,
  extractBestVoiceCommandCandidate,
  extractConversationalStateClauses,
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
  isHumanAddressedSpeech,
  isVoicePhraseNegated,
  isVoiceStatusQuestion,
  normalizePersianAsrConfusion,
  normalizeSemanticVoicePhrase,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
  type VoskGrammarHintInput,
} from "./utils/voiceIntentMatching";
