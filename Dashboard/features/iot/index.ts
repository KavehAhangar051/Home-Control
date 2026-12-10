/**
 * Public API for the IoT feature.
 * Cross-feature consumers use this entry point; internal modules use local imports.
 */

export { useIoTStore } from "./hooks/useIoTStore";

export { useBridgeAuthUser } from "./hooks/useBridgeAuthUser";

export { useDashboardState } from "./hooks/useDashboardState";

export { useMediaQuery } from "./hooks/useMediaQuery";

export { usePageVisibility } from "./hooks/usePageVisibility";

export { usePreferencesStore } from "./hooks/usePreferencesStore";

export {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
} from "./services/sharedPersonalizations";

export type {
  GroupPersonalization,
  SavedTrellisLayout,
  SegmentPersonalization,
  UserProfile,
  UserProfileGender,
} from "./hooks/usePreferencesStore";

export { useVoiceCommand } from "./hooks/useVoiceCommand";

export type * from "./hooks/store/types";

export type * from "./services/config/types";

export { defaultDeviceSyncGateway } from "./services/deviceGatewayAdapter";

export { buildDashboardBackupBundle, restoreDashboardBackup } from "./services/configBackupService";

export { persistStoreConfigToCloudflare } from "./hooks/achaemenidState/core/buildEspConfig";

export { REFRESH_CLOUDFLARE_CONFIG_EVENT } from "./hooks/achaemenidState/useCloudflareInit";

export {
  validateRuleActionList,
  validateAnalogRangeRuleList,
} from "./hooks/achaemenidState/core/segmentOperations";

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

export { validateEsp32Pin } from "./utils/pinValidation";

export {
  buildVoskGrammarHints,
  type ConversationalStateClause,
  extractConversationalStateClauses,
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
  isHumanAddressedSpeech,
  isVoicePhraseNegated,
  isVoiceStatusQuestion,
  normalizeSemanticVoicePhrase,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
  type VoskGrammarHintInput,
} from "./utils/voiceIntentMatching";

export * from "./services/cloudflareService";

export * from "./services/mqttService";

export { getLocalWs } from "./services/localWs/client";

export { default as DashboardStyles } from "./components/DashboardStyles";

export { default as WorkspaceSkeleton } from "./components/workspace/components/WorkspaceSkeleton";

export {
  ActionConditionsEditor,
  RuleGuardConditionsEditor,
} from "./components/conditions/ActionConditionsEditor";

export { RuleEffectActionFields } from "./components/conditions/RuleEffectActionFields";
