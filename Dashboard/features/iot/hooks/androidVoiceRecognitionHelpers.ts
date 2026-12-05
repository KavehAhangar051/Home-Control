import { AndroidRuntimePermissions } from "@/lib/capacitor/android-permissions";
import { debugLog } from "@/lib/debug";

export interface AndroidSpeechRecognitionSessionDeps {
  setIsListening: (listening: boolean) => void;
  setTranscript: (text: string) => void;
  showToast: (message: string, type: "success" | "error") => void;
}

interface NativeSpeechListenerHandle {
  remove: () => Promise<void>;
}

function getNativeStartErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const normalized = message.toLowerCase();

  if (normalized.includes("permission")) {
    return "برای استفاده از فرمان صوتی، مجوز میکروفون را فعال کنید.";
  }

  if (normalized.includes("unavailable")) {
    return "سرویس تشخیص گفتار روی این دستگاه در دسترس نیست.";
  }

  return "شروع ضبط صدا ناموفق بود. مجوز میکروفون و سرویس گفتار دستگاه را بررسی کنید.";
}

function getNativeStopErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");

  return message.toLowerCase().includes("permission")
    ? "دسترسی به میکروفون داده نشده است."
    : "پایان ضبط صدا ناموفق بود. دوباره تلاش کنید.";
}

export function createAndroidVoiceRecognitionSession(deps: AndroidSpeechRecognitionSessionDeps) {
  let sessionId = 0;
  let activeSessionId = 0;
  let transcriptBuffer = "";
  let finalTranscript = "";
  let onCommandComplete: ((text: string) => void) | null = null;
  let hasError = false;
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
    transcriptBuffer = "";
    finalTranscript = "";
    onCommandComplete = null;
    hasError = false;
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

        transcriptBuffer = transcript;
        deps.setTranscript(transcript);
      }),
      AndroidRuntimePermissions.addListener("speechRecognitionResult", (event) => {
        if (event.sessionId !== activeSessionId) return;

        const transcript = event.transcript?.trim();
        if (!transcript) return;

        finalTranscript = transcript;
        transcriptBuffer = transcript;
        deps.setTranscript(transcript);
      }),
      AndroidRuntimePermissions.addListener("speechRecognitionError", (event) => {
        if (event.sessionId !== activeSessionId) return;

        const message = event.error?.trim() || "تشخیص فرمان صوتی ناموفق بود.";
        hasError = true;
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
        debugLog.warn("VoiceCommand", "Could not register native speech recognition listeners.", error);
        throw error;
      });

    return true;
  };

  const start = (onComplete?: (text: string) => void) => {
    if (activeSessionId) cancel();

    const nextSessionId = ++sessionId;
    const waitForCleanup = cleanupPromise;

    activeSessionId = nextSessionId;
    transcriptBuffer = "";
    finalTranscript = "";
    hasError = false;
    stopPromise = null;
    onCommandComplete = onComplete ?? null;
    deps.setTranscript("");
    deps.setIsListening(true);

    startPromise = (async () => {
      await waitForCleanup;
      await listenersPromise;

      if (!isActive(nextSessionId)) return;

      const availability = await AndroidRuntimePermissions.isSpeechRecognitionAvailable();
      if (!availability.available) {
        throw new Error("Android speech recognition service is unavailable.");
      }

      if (!isActive(nextSessionId)) return;

      const result = await AndroidRuntimePermissions.startSpeechRecognition({
        language: "fa-IR",
        sessionId: nextSessionId,
      });
      if (result.sessionId !== nextSessionId) {
        throw new Error("Native speech recognition session mismatch.");
      }
    })().catch((error) => {
      if (!isActive(nextSessionId)) return;

      debugLog.warn("VoiceCommand", "Native speech recognition start failed.", error);
      clearSession();
      deps.showToast(getNativeStartErrorMessage(error), "error");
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
      const callback = onCommandComplete;
      const shouldComplete = !hasError && Boolean(transcript);

      clearSession();

      if (shouldComplete && callback) {
        callback(transcript);
      }
    })().catch((error) => {
      if (!isActive(currentSessionId)) return;

      debugLog.warn("VoiceCommand", "Native speech recognition stop failed.", error);
      clearSession();
      deps.showToast(getNativeStopErrorMessage(error), "error");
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
