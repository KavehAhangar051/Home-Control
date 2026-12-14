import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

const WAKE_FEEDBACK_STORAGE_KEY = "home-control-wake-feedback-enabled-v1";

export function getWakeFeedbackPreference(): boolean {
  if (typeof window === "undefined") return true;

  try {
    const raw = window.localStorage.getItem(WAKE_FEEDBACK_STORAGE_KEY);

    if (raw === "false" || raw === "0") return false;
    if (raw === "true" || raw === "1") return true;
  } catch {
    // Fall back to enabled default when storage is unavailable.
  }

  return true;
}

export function setWakeFeedbackPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(WAKE_FEEDBACK_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage quota errors on restricted WebViews.
  }
}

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
    return await KotlinVoice.prewarmGrammar({
      grammarBiasEnabled: options.grammarBiasEnabled ?? true,
      grammarPhrases: options.grammarPhrases?.slice(0, 240) ?? [],
      ...(options.wakeFeedbackEnabled !== undefined
        ? { wakeFeedbackEnabled: options.wakeFeedbackEnabled }
        : {}),
    });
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