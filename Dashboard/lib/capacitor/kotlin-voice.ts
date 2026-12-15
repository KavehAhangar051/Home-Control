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
  alwaysOnStatus: string;
  warmGrammarReady: boolean;
  grammarLength: number;
  lastGrammarBuildMs: number;
  lastRecognizeLatencyMs: number;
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
      grammarPhrases: options.grammarPhrases?.slice(0, 240) ?? [],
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
