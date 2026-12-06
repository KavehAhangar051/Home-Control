import { Capacitor, registerPlugin } from "@capacitor/core";

export type IosVoicePermissionStatus = "granted" | "prompt" | "denied" | "unsupported";

export interface IosVoicePermissionSnapshot {
  microphone: IosVoicePermissionStatus;
  speechRecognition: IosVoicePermissionStatus;
}

export interface IosSpeechRecognitionPlugin {
  addListener(
    eventName: "speechRecognitionPartialResult" | "speechRecognitionResult",
    listenerFunc: (event: { transcript: string; sessionId: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "speechRecognitionError",
    listenerFunc: (event: { code: number; error: string; sessionId: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  checkVoicePermissions(): Promise<IosVoicePermissionSnapshot>;
  requestVoicePermissions(): Promise<IosVoicePermissionSnapshot>;
  openAppSettings(): Promise<{ opened: boolean }>;
  isSpeechRecognitionAvailable(options?: { language?: string }): Promise<{ available: boolean }>;
  startSpeechRecognition(options: {
    language: string;
    sessionId: number;
    contextualPhrases?: string[];
  }): Promise<{
    started: boolean;
    sessionId: number;
  }>;
  stopSpeechRecognition(): Promise<{ transcript: string }>;
  cancelSpeechRecognition(): Promise<{ cancelled: boolean }>;
}

export const IosSpeechRecognition = registerPlugin<IosSpeechRecognitionPlugin>(
  "IOSSpeechRecognition",
);

export function isIosNativeRuntime(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
}

export async function checkIosVoicePermissions(): Promise<IosVoicePermissionSnapshot | null> {
  if (!isIosNativeRuntime()) return null;

  try {
    return await IosSpeechRecognition.checkVoicePermissions();
  } catch {
    return { microphone: "unsupported", speechRecognition: "unsupported" };
  }
}

export async function requestIosVoicePermissions(): Promise<IosVoicePermissionSnapshot | null> {
  if (!isIosNativeRuntime()) return null;

  try {
    return await IosSpeechRecognition.requestVoicePermissions();
  } catch {
    return { microphone: "unsupported", speechRecognition: "unsupported" };
  }
}

export async function openIosAppSettings(): Promise<boolean> {
  if (!isIosNativeRuntime()) return false;

  try {
    const result = await IosSpeechRecognition.openAppSettings();

    return result.opened;
  } catch {

    return false;
  }
}
