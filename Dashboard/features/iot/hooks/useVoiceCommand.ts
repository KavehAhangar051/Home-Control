import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useRef } from "react";
import { useIoTStore } from "./useIoTStore";
import { createAndroidVoiceRecognitionSession } from "./androidVoiceRecognitionHelpers";
import { createIosVoiceRecognitionSession } from "./iosVoiceRecognitionHelpers";
import {
  createVoiceRecognitionSession,
  resolveSpeechRecognitionConstructor,
  type VoiceRecognitionStartOptions,
} from "./voiceRecognitionHelpers";

type VoiceRecognitionSession =
  | ReturnType<typeof createVoiceRecognitionSession>
  | ReturnType<typeof createAndroidVoiceRecognitionSession>
  | ReturnType<typeof createIosVoiceRecognitionSession>;

export const useVoiceCommand = () => {
  const isListening = useIoTStore((s) => s.isListening);
  const setIsListening = useIoTStore((s) => s.setIsListening);
  const transcript = useIoTStore((s) => s.voiceTranscript);
  const setTranscript = useIoTStore((s) => s.setVoiceTranscript);
  const showToast = useIoTStore((s) => s.showToast);

  const sessionRef = useRef<VoiceRecognitionSession | null>(null);

  useEffect(() => {
    const platform = Capacitor.isNativePlatform() ? Capacitor.getPlatform() : "web";

    const session =
      platform === "ios"
        ? createIosVoiceRecognitionSession({
            setIsListening,
            setTranscript,
            showToast,
          })
        : platform === "android"
          ? createAndroidVoiceRecognitionSession({
              setIsListening,
              setTranscript,
              showToast,
            })
          : createVoiceRecognitionSession({
              createRecognition: () => {
                const SpeechRecognition = resolveSpeechRecognitionConstructor();

                if (!SpeechRecognition) {
                  if (typeof window !== "undefined") {
                    console.warn("Speech recognition is not supported in this browser.");
                  }

                  return null;
                }

                return new SpeechRecognition();
              },
              getIsListening: () => useIoTStore.getState().isListening,
              setIsListening,
              setTranscript,
              showToast,
            });

    session.init();
    sessionRef.current = session;

    return () => {
      session.dispose();
      sessionRef.current = null;
    };
  }, [setIsListening, setTranscript, showToast]);

  const startListening = useCallback(
    (onComplete?: (text: string) => void, options?: VoiceRecognitionStartOptions) => {
      if (!sessionRef.current) {
        showToast("مرورگر شما از قابلیت تشخیص صدا پشتیبانی نمی‌کند.", "error");

        return;
      }

      sessionRef.current.start(onComplete, options);
    },
    [showToast],
  );

  const stopListening = useCallback(() => {
    sessionRef.current?.stop();
  }, []);

  const cancelListening = useCallback(() => {
    sessionRef.current?.cancel();
  }, []);

  return {
    isListening,
    transcript,
    startListening,
    stopListening,
    cancelListening,
  };
};
