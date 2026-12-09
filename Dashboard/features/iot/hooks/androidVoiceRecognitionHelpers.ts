import {
  AndroidRuntimePermissions,
  warmupAndroidSpeechModel,
} from "@/lib/capacitor/android-permissions";
import { debugLog } from "@/lib/debug";
import type {
  VoiceRecognitionCompleteHandler,
  VoiceRecognitionStartOptions,
} from "./voiceRecognitionHelpers";

export interface AndroidSpeechRecognitionSessionDeps {
  setIsListening: (listening: boolean) => void;
  setTranscript: (text: string) => void;
  showToast: (message: string, type: "success" | "error") => void;
}

interface NativeSpeechListenerHandle {
  remove: () => Promise<void>;
}

export function createAndroidVoiceRecognitionSession(deps: AndroidSpeechRecognitionSessionDeps) {
  let sessionId = 0;
  let activeSessionId = 0;
  let finalTranscript = "";
  let finalAlternatives: string[] = [];
  let onCommandComplete: VoiceRecognitionCompleteHandler | null = null;
  let disposed = false;
  let initialized = false;
  let listenerHandles: NativeSpeechListenerHandle[] = [];
  let listenersPromise: Promise<void> = Promise.resolve();
  let startPromise: Promise<void> | null = null;
  let stopPromise: Promise<void> | null = null;
  let cleanupPromise: Promise<void> = Promise.resolve();

  const isActive = (id: number) => activeSessionId === id;

  const clearSession = () => {
    activeSessionId = 0;
    finalTranscript = "";
    finalAlternatives = [];
    onCommandComplete = null;
    deps.setIsListening(false);
    deps.setTranscript("");
  };

  const init = () => {
    if (initialized) return true;

    initialized = true;
    listenersPromise = Promise.all([
      AndroidRuntimePermissions.addListener("speechRecognitionPartialResult", (event) => {
        if (event.sessionId !== activeSessionId) return;

        const transcript = event.transcript?.trim();

        if (!transcript) return;
        deps.setTranscript(transcript);
      }),
      AndroidRuntimePermissions.addListener("speechRecognitionResult", (event) => {
        if (event.sessionId !== activeSessionId) return;

        const transcript = event.transcript?.trim();

        if (!transcript) return;

        finalTranscript = transcript;
        finalAlternatives = Array.isArray(event.alternatives)
          ? event.alternatives.filter(
              (item): item is string => typeof item === "string" && item.trim().length > 0,
            )
          : [transcript];
        deps.setTranscript(transcript);
      }),
      AndroidRuntimePermissions.addListener("speechRecognitionError", (event) => {
        if (event.sessionId !== activeSessionId) return;

        const message = event.error?.trim() || "تشخیص فرمان صوتی ناموفق بود.";

        clearSession();
        deps.showToast(message, "error");
      }),
    ])
      .then((handles) => {
        if (disposed) {
          return Promise.all(handles.map((handle) => handle.remove())).then(() => undefined);
        }

        listenerHandles = handles;
      })
      .catch((error) => {
        debugLog.warn(
          "VoiceCommand",
          "Could not register native speech recognition listeners.",
          error,
        );
        throw error;
      });

    void warmupAndroidSpeechModel();

    return true;
  };

  const start = (
    onComplete?: VoiceRecognitionCompleteHandler,
    options?: VoiceRecognitionStartOptions,
  ) => {
    if (activeSessionId) cancel();

    const nextSessionId = ++sessionId;
    const waitForCleanup = cleanupPromise;

    activeSessionId = nextSessionId;
    finalTranscript = "";
    finalAlternatives = [];
    stopPromise = null;
    onCommandComplete = onComplete ?? null;
    deps.setTranscript("");
    deps.setIsListening(true);

    startPromise = (async () => {
      await waitForCleanup;
      await listenersPromise;

      if (!isActive(nextSessionId)) return;

      const result = await AndroidRuntimePermissions.startSpeechRecognition({
        language: "fa-IR",
        sessionId: nextSessionId,
        contextualPhrases: options?.contextualPhrases?.slice(0, 100),
        grammarPhrases: options?.grammarPhrases?.slice(0, 240),
        useGrammarBias: options?.useGrammarBias,
      });

      if (result.sessionId !== nextSessionId) {
        throw new Error("Native speech recognition session mismatch.");
      }
    })().catch((error) => {
      if (!isActive(nextSessionId)) return;

      debugLog.warn("VoiceCommand", "Native speech recognition start failed.", error);
      clearSession();
      deps.showToast("دسترسی به میکروفون یا سرویس تشخیص گفتار در دسترس نیست.", "error");
    });

    return true;
  };

  const stop = () => {
    const currentSessionId = activeSessionId;

    if (!currentSessionId || stopPromise) return;

    stopPromise = (async () => {
      await startPromise;

      if (!isActive(currentSessionId)) return;

      const result = await AndroidRuntimePermissions.stopSpeechRecognition();

      if (!isActive(currentSessionId)) return;

      const transcript = result.transcript?.trim() || finalTranscript;

      const resultAlts = Array.isArray(result.alternatives)
        ? result.alternatives.filter(
            (item): item is string => typeof item === "string" && item.trim().length > 0,
          )
        : [];

      const candidates = resultAlts.length > 0 ? resultAlts : finalAlternatives;
      const callback = onCommandComplete;
      const shouldComplete = Boolean(transcript);

      clearSession();

      if (shouldComplete && callback) {
        callback(transcript, candidates.length > 0 ? candidates : [transcript]);
      }
    })().catch((error) => {
      if (!isActive(currentSessionId)) return;

      debugLog.warn("VoiceCommand", "Native speech recognition stop failed.", error);
      clearSession();
      deps.showToast("توقف ضبط صدا ناموفق بود. دوباره تلاش کنید.", "error");
    });
  };

  const cancel = () => {
    const previousStart = startPromise;
    const previousStop = stopPromise;

    sessionId += 1;
    clearSession();
    startPromise = null;
    stopPromise = null;

    const immediateCancel = AndroidRuntimePermissions.cancelSpeechRecognition().catch((error) => {
      debugLog.warn("VoiceCommand", "Native speech recognition cancellation failed.", error);
    });

    cleanupPromise = Promise.all([
      cleanupPromise,
      previousStart?.catch(() => undefined),
      previousStop?.catch(() => undefined),
      immediateCancel,
    ]).then(async () => {
      await AndroidRuntimePermissions.cancelSpeechRecognition().catch((error) => {
        debugLog.warn("VoiceCommand", "Native speech recognition cleanup failed.", error);
      });
    });
  };

  const dispose = () => {
    disposed = true;
    cancel();

    void listenersPromise
      .catch(() => undefined)
      .then(async () => {
        await Promise.all(listenerHandles.map((handle) => handle.remove()));
        listenerHandles = [];
      });
  };

  return { init, start, stop, cancel, dispose };
}
