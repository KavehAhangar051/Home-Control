import { debugLog } from "@/lib/debug";

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechGrammarListLike {
  addFromString: (grammar: string, weight?: number) => void;
}

export interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  grammars?: SpeechGrammarListLike;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export type SpeechGrammarListConstructor = new () => SpeechGrammarListLike;

const MAX_RECOGNITION_ALTERNATIVES = 5;

function getSpeechGrammarListConstructor(): SpeechGrammarListConstructor | null {
  if (typeof window === "undefined") return null;

  const speechWindow = window as unknown as {
    SpeechGrammarList?: SpeechGrammarListConstructor;
    webkitSpeechGrammarList?: SpeechGrammarListConstructor;
  };

  return speechWindow.SpeechGrammarList ?? speechWindow.webkitSpeechGrammarList ?? null;
}

function escapeJsgfToken(phrase: string): string {
  return phrase.replace(/[\\;|<>()[\]{}*+?=/"]/g, " ").replace(/\s+/g, " ").trim();
}

function applyContextualGrammar(
  recognition: SpeechRecognitionInstance,
  contextualPhrases?: string[],
): void {
  if (!contextualPhrases || contextualPhrases.length === 0) return;

  const GrammarList = getSpeechGrammarListConstructor();

  if (!GrammarList) return;

  const validPhrases = Array.from(
    new Set(contextualPhrases.map(escapeJsgfToken).filter((phrase) => phrase.length >= 2)),
  ).slice(0, 80);

  if (validPhrases.length === 0) return;

  try {
    const grammarList = new GrammarList();
    const jsgf = `#JSGF V1.0 utf-8 fa; grammar homeControlCommands; public <command> = ${validPhrases.join(" | ")};`;
    grammarList.addFromString(jsgf, 1);
    recognition.grammars = grammarList;
  } catch (error) {
    debugLog.warn("VoiceCommand", "Could not apply contextual JSGF grammar.", error);
  }
}

export function resolveSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;

  const speechWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };

  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function collectResultAlternatives(result: SpeechRecognitionResultLike): string[] {
  const alternatives: string[] = [];
  const seen = new Set<string>();
  const altLimit = Math.min(result.length, MAX_RECOGNITION_ALTERNATIVES);

  for (let altIndex = 0; altIndex < altLimit; altIndex++) {
    const transcript = result[altIndex]?.transcript?.trim();

    if (transcript && !seen.has(transcript)) {
      seen.add(transcript);
      alternatives.push(transcript);
    }
  }

  return alternatives;
}

function mergeFinalAlternatives(existing: string[], nextSegmentAlternatives: string[]): string[] {
  if (nextSegmentAlternatives.length === 0) return existing;

  if (existing.length === 0) return nextSegmentAlternatives.slice(0, MAX_RECOGNITION_ALTERNATIVES);

  const primaryPrefix = existing[0];
  const merged: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < nextSegmentAlternatives.length; i++) {
    const combined = `${primaryPrefix} ${nextSegmentAlternatives[i]}`.trim();

    if (combined && !seen.has(combined)) {
      seen.add(combined);
      merged.push(combined);
    }
  }

  for (let i = 1; i < existing.length && merged.length < MAX_RECOGNITION_ALTERNATIVES; i++) {
    const combined = `${existing[i]} ${nextSegmentAlternatives[0]}`.trim();

    if (combined && !seen.has(combined)) {
      seen.add(combined);
      merged.push(combined);
    }
  }

  return merged.slice(0, MAX_RECOGNITION_ALTERNATIVES);
}

function extractSpeechRecognitionTranscripts(
  results: SpeechRecognitionResultListLike,
  startIndex: number,
): { finalTranscript: string; interimTranscript: string; finalAlternatives: string[] } {
  let finalTranscript = "";
  let interimTranscript = "";
  let finalAlternatives: string[] = [];

  for (let i = startIndex; i < results.length; i++) {
    const result = results[i];

    if (!result) continue;

    const transcript = result[0]?.transcript ?? "";

    if (!transcript) continue;

    if (result.isFinal) {
      finalTranscript += transcript;
      finalAlternatives = mergeFinalAlternatives(
        finalAlternatives,
        collectResultAlternatives(result),
      );
    } else {
      interimTranscript += transcript;
    }
  }

  return { finalTranscript, interimTranscript, finalAlternatives };
}

function safelyAbortRecognition(recognition: SpeechRecognitionInstance, phase: string): void {
  try {
    recognition.abort?.();
  } catch (error) {
    debugLog.warn("VoiceCommand", `SpeechRecognition abort failed during ${phase}.`, error);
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
  setIsListening: (listening: boolean) => void;
  setTranscript: (transcript: string) => void;
  showToast: (message: string, type: "success" | "error") => void;
}

export function createVoiceRecognitionSession(deps: VoiceRecognitionSessionDeps) {
  let recognition: SpeechRecognitionInstance | null = null;
  let finalTranscriptBuffer = "";
  let finalAlternativesBuffer: string[] = [];
  let onCommandComplete: VoiceRecognitionCompleteHandler | null = null;
  let hasError = false;
  let sessionCounter = 0;
  let activeSessionId = 0;

  const stop = () => {
    if (!recognition || activeSessionId === 0) return;

    try {
      recognition.stop();
    } catch (error) {
      activeSessionId = 0;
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

  const cancel = () => {
    activeSessionId = 0;
    onCommandComplete = null;
    finalTranscriptBuffer = "";
    finalAlternativesBuffer = [];
    deps.setIsListening(false);
    deps.setTranscript("");

    if (recognition) {
      safelyAbortRecognition(recognition, "cancel");
    }
  };

  const init = () => {
    if (recognition) return;

    const instance = deps.createRecognition();

    if (!instance) return;

    instance.lang = "fa-IR";
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = MAX_RECOGNITION_ALTERNATIVES;

    instance.onresult = (event) => {
      if (activeSessionId === 0) return;

      const startIndex = typeof event.resultIndex === "number" ? event.resultIndex : 0;
      const { finalTranscript, interimTranscript, finalAlternatives } =
        extractSpeechRecognitionTranscripts(event.results, startIndex);

      if (finalTranscript) {
        finalTranscriptBuffer = `${finalTranscriptBuffer} ${finalTranscript}`.trim();
        finalAlternativesBuffer = mergeFinalAlternatives(
          finalAlternativesBuffer,
          finalAlternatives,
        );
      }

      const fullDisplay = (finalTranscriptBuffer + " " + interimTranscript).trim();
      deps.setTranscript(fullDisplay);
    };

    instance.onerror = (event) => {
      if (activeSessionId === 0) return;

      debugLog.warn("VoiceCommand", "Speech recognition reported an error.", {
        error: event.error,
      });
      hasError = true;
      finalTranscriptBuffer = "";
      finalAlternativesBuffer = [];
      onCommandComplete = null;
      activeSessionId = 0;
      deps.setIsListening(false);
      deps.setTranscript("");

      if (event.error === "not-allowed") {
        deps.showToast("دسترسی به میکروفون مسدود است. لطفا مجوز را فعال کنید.", "error");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        deps.showToast("خطا در تشخیص صدا. لطفا دوباره تلاش کنید.", "error");
      }
    };

    instance.onend = () => {
      if (activeSessionId === 0) return;

      activeSessionId = 0;
      deps.setIsListening(false);
      const text = finalTranscriptBuffer.trim();
      const alternatives =
        finalAlternativesBuffer.length > 0 ? finalAlternativesBuffer : text ? [text] : [];
      const callback = onCommandComplete;

      finalTranscriptBuffer = "";
      finalAlternativesBuffer = [];
      onCommandComplete = null;
      deps.setTranscript("");

      if (!hasError && text && callback) {
        callback(text, alternatives);
      }
    };

    recognition = instance;
  };

  const start = (
    onComplete?: VoiceRecognitionCompleteHandler,
    options?: VoiceRecognitionStartOptions,
  ) => {
    if (!recognition) return false;

    if (activeSessionId !== 0) {
      cancel();
    }

    const sessionId = ++sessionCounter;
    activeSessionId = sessionId;
    finalTranscriptBuffer = "";
    finalAlternativesBuffer = [];
    hasError = false;
    onCommandComplete = onComplete ?? null;
    deps.setTranscript("");
    applyContextualGrammar(recognition, options?.contextualPhrases);

    try {
      recognition.start();
      deps.setIsListening(true);

      return true;
    } catch (error) {
      debugLog.warn("VoiceCommand", "Speech recognition start failed.", error);

      if (activeSessionId === sessionId) {
        activeSessionId = 0;
        onCommandComplete = null;
        deps.setIsListening(false);
        deps.showToast(
          "شروع ضبط صدا ناموفق بود. مجوز میکروفون و دسترسی مرورگر را بررسی کنید.",
          "error",
        );
      }

      return false;
    }
  };

  const dispose = () => {
    if (!recognition) return;

    activeSessionId = 0;
    onCommandComplete = null;
    finalTranscriptBuffer = "";
    finalAlternativesBuffer = [];
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    safelyAbortRecognition(recognition, "dispose");
    recognition = null;
  };

  return { init, start, stop, cancel, dispose };
}
