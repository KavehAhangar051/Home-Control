// Compatibility re-export shim: implementation moved to features/iot/services/voiceCommand/utils.ts
export {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
  getSafeVoiceGroupNames,
  getSimilarity,
  matchWakeWord,
  normalizePhonetics,
  type VoiceCommandExecutionContext,
  type VoiceCommandExecutionOptions,
  type VoiceCommandExecutionResult,
} from "@/features/iot/services/voiceCommand/utils";
