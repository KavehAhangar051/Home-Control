export interface KotlinVoicePrewarmOptions {
  grammarPhrases?: string[];
  grammarBiasEnabled?: boolean;
  wakeFeedbackEnabled?: boolean;
}

export interface KotlinVoicePrewarmResult {
  updated: boolean;
  warmGrammarReady: boolean;
  grammarLength: number;
  buildDurationMs: number;
  grammarSignature?: string;
}

export interface KotlinVoiceTelemetry {
  kotlinEngineActive: boolean;
  activeModelId: string;
  alwaysOnRunning: boolean;
  alwaysOnEngine?: "vosk";
  alwaysOnStatus: string;
  warmGrammarReady: boolean;
  grammarLength: number;
  lastGrammarBuildMs: number;
  lastRecognizeLatencyMs: number;
  /** VAD onset frame to first Vosk result, or -1 before an always-on result is measured. */
  lastAlwaysOnRecognitionLatencyMs?: number;
  /** Native main-thread queue delay after recognition, or -1 before any dispatch. */
  lastAlwaysOnDispatchQueueMs?: number;
  /** Closed-app route match through local WebSocket command send; not an actuation acknowledgement. */
  lastAlwaysOnClosedActionSendMs?: number;
  hardwareNsAvailable: boolean;
  hardwareAecAvailable: boolean;
}

// Legacy Kotlin voice engine (Phase 8A): removed natively. Prewarm and telemetry are inert.
export async function prewarmKotlinVoiceGrammar(
  _options: KotlinVoicePrewarmOptions,
): Promise<KotlinVoicePrewarmResult | null> {
  return null;
}

export async function getKotlinVoiceTelemetry(): Promise<KotlinVoiceTelemetry | null> {
  return null;
}
