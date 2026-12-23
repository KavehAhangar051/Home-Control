import type {
  VoiceRecognitionCompleteHandler,
  VoiceRecognitionStartOptions,
} from "./voiceRecognitionHelpers";

export interface AndroidSpeechRecognitionSessionDeps {
  setIsListening: (listening: boolean) => void;
  setTranscript: (text: string) => void;
  showToast: (message: string, type: "success" | "error") => void;
}

/**
 * Legacy Android SpeechRecognizer/Vosk bridge (Phase 8A): native speech methods and listeners were removed.
 * The session keeps its public shape for the Web/iOS UIs (removed in Phase 8B) but never starts recognition.
 */
export function createAndroidVoiceRecognitionSession(_deps: AndroidSpeechRecognitionSessionDeps) {
  const init = (): boolean => false;

  const start = (
    _onComplete?: VoiceRecognitionCompleteHandler,
    _options?: VoiceRecognitionStartOptions,
  ): boolean => false;

  const stop = (): void => {};

  const cancel = (): void => {};

  const dispose = (): void => {};

  return { init, start, stop, cancel, dispose };
}
