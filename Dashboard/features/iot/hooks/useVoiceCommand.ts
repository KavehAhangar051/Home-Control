import { useCallback, useEffect, useRef } from "react";
import { getCapacitorPlatform, isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { useIoTStore } from "./useIoTStore";
import {
  createVoiceRecognitionSession,
  resolveSpeechRecognitionConstructor,
  type VoiceRecognitionCompleteHandler,
  type VoiceRecognitionStartOptions,
} from "./voiceRecognitionHelpers";

interface VoiceRecognitionSession {
  init: () => void;
  start: (
    onComplete?: VoiceRecognitionCompleteHandler,
    options?: VoiceRecognitionStartOptions,
  ) => void;
  stop: () => void;
  cancel: () => void;
  dispose: () => void;
}

export const useVoiceCommand = () => {
  const isListening = useIoTStore((s) => s.isListening);
  const setIsListening = useIoTStore((s) => s.setIsListening);
  const transcript = useIoTStore((s) => s.voiceTranscript);
  const setTranscript = useIoTStore((s) => s.setVoiceTranscript);
  const showToast = useIoTStore((s) => s.showToast);

  const sessionRef = useRef<VoiceRecognitionSession | null>(null);

  useEffect(() => {
    let disposed = false;
    const platform = isCapacitorNativePlatform() ? getCapacitorPlatform() : "web";

    const mountSession = (session: VoiceRecognitionSession) => {
      if (disposed) {
        session.dispose();

        return;
      }

      session.init();
      sessionRef.current = session;
    };

    if (platform === "ios") {
      void import("./iosVoiceRecognitionHelpers").then(({ createIosVoiceRecognitionSession }) => {
        mountSession(
          createIosVoiceRecognitionSession({
            setIsListening,
            setTranscript,
            showToast,
          }),
        );
      });
    } else if (platform === "android") {
      void import("./androidVoiceRecognitionHelpers").then(
        ({ createAndroidVoiceRecognitionSession }) => {
          mountSession(
            createAndroidVoiceRecognitionSession({
              setIsListening,
              setTranscript,
              showToast,
            }),
          );
        },
      );
    } else {
      mountSession(
        createVoiceRecognitionSession({
          createRecognition: () => {
            const SpeechRecognition = resolveSpeechRecognitionConstructor();

            if (!SpeechRecognition) {
              return null;
            }

            return new SpeechRecognition();
          },
          getIsListening: () => useIoTStore.getState().isListening,
          setIsListening,
          setTranscript,
          showToast,
        }),
      );
    }

    return () => {
      disposed = true;
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
  }, [setIsListening, setTranscript, showToast]);

  const startListening = useCallback(
    (onComplete?: VoiceRecognitionCompleteHandler, options?: VoiceRecognitionStartOptions) => {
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
