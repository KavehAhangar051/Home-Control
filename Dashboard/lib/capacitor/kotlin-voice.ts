import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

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

interface KotlinVoicePlugin {
  prewarmGrammar(options: KotlinVoicePrewarmOptions): Promise<KotlinVoicePrewarmResult>;
  getTelemetry(): Promise<KotlinVoiceTelemetry>;
}

const KotlinVoice = registerPlugin<KotlinVoicePlugin>("KotlinVoice");

export async function prewarmKotlinVoiceGrammar(
  options: KotlinVoicePrewarmOptions,
): Promise<KotlinVoicePrewarmResult | null> {
  if (!isAndroidNativePlatform()) return null;

  try {
    const grammarOptions: Parameters<typeof KotlinVoice.prewarmGrammar>[0] = {
      grammarBiasEnabled: options.grammarBiasEnabled ?? true,
      // Match the native MAX_GRAMMAR_ENTRIES (320) so the prewarm write and the
      // always-on config write store the identical grammar. The previous 240-entry
      // slice dropped up to 20 device phrases and could race the config write,
      // flipping the recognizer signature and forcing an unnecessary rebuild.
      grammarPhrases: options.grammarPhrases?.slice(0, 320) ?? [],
    };

    if (options.wakeFeedbackEnabled !== undefined) {
      grammarOptions.wakeFeedbackEnabled = options.wakeFeedbackEnabled;
    }

    return await KotlinVoice.prewarmGrammar(grammarOptions);
  } catch {
    return null;
  }
}

export async function getKotlinVoiceTelemetry(): Promise<KotlinVoiceTelemetry | null> {
  if (!isAndroidNativePlatform()) return null;

  try {
    return await KotlinVoice.getTelemetry();
  } catch {
    return null;
  }
}
