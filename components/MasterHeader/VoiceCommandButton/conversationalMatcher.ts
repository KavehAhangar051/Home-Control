// Compatibility re-export shim: implementation moved to features/iot/services/voiceCommand/conversationalMatcher.ts
export {
  buildAnchoredSubjectSubphrases,
  compileCustomCommandDescriptor,
  computePrecomputedPhoneticSimilarity,
  extractAfterWakeWord,
  type PhoneticNormalizer,
  type PrecomputedCustomCommandDescriptor,
  type PreparedTranscriptMatchState,
  prepareTranscriptMatchState,
  scorePreparedCustomCommand,
  type SimilarityScorer,
  type VoiceStatePolarity,
  type WakeWordMatchResult,
} from "@/features/iot/services/voiceCommand/conversationalMatcher";
