import { registerPlugin } from "@capacitor/core";

export interface IosSpeechRecognitionPlugin {
  addListener(
    eventName: "speechRecognitionPartialResult" | "speechRecognitionResult",
    listenerFunc: (event: { transcript: string; sessionId: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "speechRecognitionError",
    listenerFunc: (event: { code: number; error: string; sessionId: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  isSpeechRecognitionAvailable(options?: { language?: string }): Promise<{ available: boolean }>;
  startSpeechRecognition(options: { language: string; sessionId: number; contextualPhrases?: string[] }): Promise<{
    started: boolean;
    sessionId: number;
  }>;
  stopSpeechRecognition(): Promise<{ transcript: string }>;
  cancelSpeechRecognition(): Promise<{ cancelled: boolean }>;
}

export const IosSpeechRecognition = registerPlugin<IosSpeechRecognitionPlugin>(
  "IOSSpeechRecognition",
);
