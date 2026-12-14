import { splitGluedPersianTokens } from "@/features/iot/utils/voiceIntentMatching";
import { startWebVoiceAudioMonitor } from "@/lib/audio/voiceAudioWorklet";
import { debugLog } from "@/lib/debug";

export interface SpeechRecognitionResultEvent {
  results: {
    length: number;
    [index: number]: {
      isFinal?: boolean;
      [alternativeIndex: number]: {
        transcript: string;
      };
    };
  };
}

export interface SpeechRecognitionErrorEvent {
  error: string;
}

export interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "دسترسی به میکروفون مسدود است. مجوز میکروفون را بررسی کنید و داشبورد را با HTTPS باز کنید.";
    case "audio-capture":
      return "میکروفونی روی دستگاه یافت نشد یا در دسترس نیست.";
    case "no-speech":
      return "صدایی دریافت نشد. میکروفون را نزدیک‌تر کنید و دوباره امتحان کنید.";
    case "network":
      return "سرویس تشخیص گفتار در دسترس نیست؛ اتصال اینترنت را بررسی کنید.";
    case "language-not-supported":
    case "language-unavailable":
      return "تشخیص گفتار فارسی در سرویس این مرورگر در دسترس نیست.";
    default:
      return "شروع یا ادامه تشخیص فرمان صوتی ناموفق بود.";
  }
}

export function resolveSpeechRecognitionConstructor(
  win?: Partial<
    Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    }
  >,
): SpeechRecognitionConstructor | undefined {
  const target = win ?? (typeof window !== "undefined" ? window : undefined);

  if (!target) return undefined;

  // SAFETY: SpeechRecognition and webkitSpeechRecognition are optional browser speech API constructors
  return (
    (target as { SpeechRecognition?: SpeechRecognitionConstructor }).SpeechRecognition ||
    (target as { webkitSpeechRecognition?: SpeechRecognitionConstructor }).webkitSpeechRecognition
  );
}

export function extractTranscriptText(event: SpeechRecognitionResultEvent): string {
  const parts: string[] = [];

  for (let i = 0; i < event.results.length; ++i) {
    const segment = event.results[i][0]?.transcript?.trim();

    if (segment) parts.push(segment);
  }

  return parts.join(" ");
}

function extractFinalTranscriptText(event: SpeechRecognitionResultEvent): string {
  const parts: string[] = [];

  for (let i = 0; i < event.results.length; ++i) {
    const result = event.results[i];

    if (result.isFinal === false) continue;

    const segment = result[0]?.transcript?.trim();

    if (segment) parts.push(segment);
  }

  return parts.join(" ");
}

/**
 * Extracts deduplicated N-best final alternatives and appends glued-token split
 * fallback hypotheses when offline ASR merges Persian words together.
 */
export function buildSpeechRecognitionAlternatives(event: SpeechRecognitionResultEvent): string[] {
  const seen = new Set<string>();
  const primaryParts: string[] = [];
  const altParts: string[] = [];

  for (let i = 0; i < event.results.length; i++) {
    const result = event.results[i];

    if (result.isFinal === false) continue;

    const first = result[0]?.transcript?.trim();

    if (first) primaryParts.push(first);

    const second = result[1]?.transcript?.trim();

    if (second) altParts.push(second);
  }

  const out: string[] = [];

  const pushUnique = (value: string) => {
    const clean = value.replace(/\s+/g, " ").trim();

    if (!clean || seen.has(clean)) return;

    seen.add(clean);
    out.push(clean);

    const split = splitGluedPersianTokens(clean);

    if (split && split !== clean && !seen.has(split)) {
      seen.add(split);
      out.push(split);
    }
  };

  if (primaryParts.length > 0) pushUnique(primaryParts.join(" "));

  if (altParts.length > 0) pushUnique(altParts.join(" "));

  return out;
}

function safelyAbortRecognition(recognition: SpeechRecognitionInstance, phase: string): void {
  try {
    recognition.abort?.();
  } catch (error) {
    debugLog.warn("VoiceCommand", `SpeechRecognition abort skipped during ${phase}.`, error);
  }
}

export type VoiceRecognitionCompleteHandler = (text: string, alternatives?: string[]) => void;

export interface VoiceRecognitionStartOptions {
  contextualPhrases?: string[];
  grammarPhrases?: string[];
  useGrammarBias?: boolean;
}

export interface VoiceRecognitionSessionDeps {
  createRecognition: () => SpeechRecognitionInstance | null;
  getIsListening: () => boolean;
  setIsListening: (listening: boolean) => void;
  setTranscript: (text: string) => void;
  showToast: (msg: string, type: "success" | "error") => void;
}

/**
 * Owns one push-to-talk recognition lifecycle. Pointer release is deferred until the
 * browser confirms that microphone capture has actually started.
 */
export function createVoiceRecognitionSession(deps: VoiceRecognitionSessionDeps) {
  let finalTranscriptBuffer = "";
  let finalAlternativesBuffer: string[] = [];
  let hasError = false;
  let sessionId = 0;
  let activeSessionId = 0;
  let onCommandComplete: VoiceRecognitionCompleteHandler | null = null;
  let recognition: SpeechRecognitionInstance | null = null;
  let recognitionActive = false;
  let hasStarted = false;
  let stopRequested = false;
  let audioMonitorSeq = 0;
  let stopAudioMonitor: (() => void) | null = null;

  const stopAudioMonitorSafely = () => {
    audioMonitorSeq += 1;

    if (stopAudioMonitor) {
      try {
        stopAudioMonitor();
      } catch {
        // Ignore teardown failures on browser audio nodes.
      }

      stopAudioMonitor = null;
    }
  };

  const beginAudioMonitorSafely = () => {
    stopAudioMonitorSafely();
    const seq = audioMonitorSeq;

    void startWebVoiceAudioMonitor()
      .then((stopFn) => {
        if (seq !== audioMonitorSeq) {
          stopFn();

          return;
        }

        stopAudioMonitor = stopFn;
      })
      .catch(() => undefined);
  };

  const stopActiveRecognition = () => {
    if (!recognition || !recognitionActive) return;

    if (!hasStarted) {
      stopRequested = true;

      return;
    }

    stopRequested = false;

    try {
      recognition.stop();
    } catch (error) {
      stopAudioMonitorSafely();
      hasError = true;
      onCommandComplete = null;
      deps.setIsListening(false);
      debugLog.warn(
        "VoiceCommand",
        "SpeechRecognition stop failed; aborting the active session.",
        error,
      );
      deps.showToast("توقف ضبط صدا ناموفق بود. دوباره تلاش کنید.", "error");
      safelyAbortRecognition(recognition, "stop");
    }
  };

  const init = () => {
    const instance = deps.createRecognition();

    if (!instance) return false;

    instance.continuous = true;
    instance.interimResults = true;
    instance.lang = "fa-IR";

    instance.onstart = () => {
      if (activeSessionId !== sessionId) return;

      hasStarted = true;
      recognitionActive = true;

      if (stopRequested) stopActiveRecognition();
    };

    instance.onresult = (event) => {
      if (activeSessionId !== sessionId) return;

      const fullTranscript = extractTranscriptText(event);
      const finalTranscript = extractFinalTranscriptText(event);

      if (finalTranscript) {
        finalTranscriptBuffer = finalTranscript;
        finalAlternativesBuffer = buildSpeechRecognitionAlternatives(event);
      }

      if (fullTranscript) {
        deps.setTranscript(fullTranscript);
      }
    };

    instance.onerror = (event) => {
      if (activeSessionId !== sessionId) return;

      debugLog.warn("VoiceCommand", "Speech recognition reported an error.", {
        error: event.error,
      });
      stopAudioMonitorSafely();
      hasError = true;
      finalTranscriptBuffer = "";
      finalAlternativesBuffer = [];
      onCommandComplete = null;
      deps.setTranscript("");
      deps.setIsListening(false);

      if (event.error !== "aborted") {
        deps.showToast(getSpeechRecognitionErrorMessage(event.error), "error");
      }
    };

    instance.onend = () => {
      if (activeSessionId !== sessionId) return;

      stopAudioMonitorSafely();
      recognitionActive = false;
      hasStarted = false;
      stopRequested = false;
      deps.setIsListening(false);

      const finalCallback = onCommandComplete;
      const finalTranscript = finalTranscriptBuffer;
      const finalAlternatives = finalAlternativesBuffer;
      const hadError = hasError;

      activeSessionId = 0;
      onCommandComplete = null;
      hasError = false;
      finalTranscriptBuffer = "";
      finalAlternativesBuffer = [];
      deps.setTranscript("");

      if (!hadError && finalTranscript && finalCallback) {
        finalCallback(
          finalTranscript,
          finalAlternatives.length > 0 ? finalAlternatives : undefined,
        );
      }
    };

    recognition = instance;

    return true;
  };

  const start = (onComplete?: VoiceRecognitionCompleteHandler, _options?: VoiceRecognitionStartOptions) => {
    if (!recognition) {
      deps.showToast("مرورگر شما از قابلیت تشخیص صدا پشتیبانی نمی‌کند.", "error");

      return false;
    }

    const nextSessionId = sessionId + 1;
    sessionId = nextSessionId;

    if (recognitionActive || deps.getIsListening()) {
      safelyAbortRecognition(recognition, "restart");
      stopAudioMonitorSafely();
      recognitionActive = false;
      hasStarted = false;
      stopRequested = false;
    }

    activeSessionId = nextSessionId;
    deps.setTranscript("");
    finalTranscriptBuffer = "";
    finalAlternativesBuffer = [];
    hasError = false;
    onCommandComplete = onComplete ?? null;
    recognitionActive = true;
    hasStarted = false;
    stopRequested = false;

    try {
      recognition.start();
      deps.setIsListening(true);
      beginAudioMonitorSafely();

      return true;
    } catch (error) {
      debugLog.warn("VoiceCommand", "SpeechRecognition start failed.", error);
      stopAudioMonitorSafely();
      recognitionActive = false;
      hasStarted = false;
      stopRequested = false;
      activeSessionId = 0;
      onCommandComplete = null;
      deps.setIsListening(false);
      deps.showToast(
        "شروع ضبط صدا ناموفق بود. مجوز میکروفون و دسترسی مرورگر را بررسی کنید.",
        "error",
      );

      return false;
    }
  };

  const stop = () => {
    stopActiveRecognition();
  };

  const cancel = () => {
    const shouldAbort = recognitionActive || deps.getIsListening();

    sessionId += 1;
    activeSessionId = 0;
    stopAudioMonitorSafely();
    recognitionActive = false;
    hasStarted = false;
    stopRequested = false;
    hasError = false;
    finalTranscriptBuffer = "";
    finalAlternativesBuffer = [];
    onCommandComplete = null;
    deps.setIsListening(false);
    deps.setTranscript("");

    if (recognition && shouldAbort) {
      safelyAbortRecognition(recognition, "cancel");
    }
  };

  const dispose = () => {
    cancel();

    if (recognition) {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition = null;
    }
  };

  return { init, start, stop, cancel, dispose };
}
