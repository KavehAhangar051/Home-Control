import {
  extractConversationalStateClauses,
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
  isReadOnlyInputType,
  normalizeSemanticVoicePhrase,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
  validateEsp32Pin,
} from "@/features/iot";
import {
  buildAnchoredSubjectSubphrases,
  computePersianPhoneticSimilarity,
  extractAfterWakeWord,
  scoreSemanticCustomCommand,
  type WakeWordMatchResult,
} from "./conversationalMatcher";

// Pre-computed character code constants for hot-path phonetic scanning
const CODE_SPACE = 32;
const CODE_NBSP = 0x00a0;
const CODE_ZWNJ = 0x200c;

// Reusable scratch row for single-row Levenshtein DP (avoids 2x Int32Array allocations per call)
let levenshteinScratchRow = new Int32Array(64);

// Pre-compiled module-scope regexes for voice intent parsing
const TRAILING_PUNCT_REGEX = /[.،!؟]+$/;
const VOICE_SIMILARITY_THRESHOLD = 0.8;
const SHORT_NAME_SIMILARITY_THRESHOLD = 0.72;
const VOICE_MATCH_AMBIGUITY_MARGIN = 0.08;

function isWhitespaceOrZwnj(code: number): boolean {
  return code <= CODE_SPACE || code === CODE_ZWNJ || code === CODE_NBSP;
}

function mapPhoneticCode(code: number): string | null {
  switch (code) {
    case 0x063a: // غ
      return "ق";
    case 0x0635: // ص
    case 0x062b: // ث
      return "س";
    case 0x0636: // ض
    case 0x0638: // ظ
    case 0x0630: // ذ
      return "ز";
    case 0x0647: // ه
      return "ح";
    case 0x0637: // ط
      return "ت";
    case 0x064a: // ي
      return "ی";
    case 0x0643: // ك
      return "ک";
    default:
      return null;
  }
}

/**
 * Single-pass phonetic normalizer using charCodeAt classification and range slicing.
 * Collapses whitespace/ZWNJ, trims boundaries, and folds homophones without regex callbacks.
 */
export function normalizePhonetics(text: string): string {
  const len = text.length;

  if (len === 0) return "";

  let start = 0;

  while (start < len && isWhitespaceOrZwnj(text.charCodeAt(start))) {
    start++;
  }

  if (start === len) return "";

  let end = len - 1;

  while (end > start && isWhitespaceOrZwnj(text.charCodeAt(end))) {
    end--;
  }

  let out = "";
  let chunkStart = start;
  let i = start;

  while (i <= end) {
    const code = text.charCodeAt(i);

    if (isWhitespaceOrZwnj(code)) {
      const nextIdx = i + 1;

      const isMultiOrNonAsciiSpace =
        code !== CODE_SPACE || (nextIdx <= end && isWhitespaceOrZwnj(text.charCodeAt(nextIdx)));

      if (isMultiOrNonAsciiSpace) {
        if (i > chunkStart) {
          out += text.slice(chunkStart, i);
        }

        out += " ";
        i = nextIdx;

        while (i <= end && isWhitespaceOrZwnj(text.charCodeAt(i))) {
          i++;
        }

        chunkStart = i;
        continue;
      }

      i++;
      continue;
    }

    const mapped = mapPhoneticCode(code);

    if (mapped !== null) {
      if (i > chunkStart) {
        out += text.slice(chunkStart, i);
      }

      out += mapped;
      chunkStart = i + 1;
    }

    i++;
  }

  if (chunkStart === start) {
    return start === 0 && end === len - 1 ? text : text.slice(start, end + 1);
  }

  return chunkStart <= end ? out + text.slice(chunkStart, end + 1) : out;
}

/**
 * Zero-allocation Levenshtein similarity engine.
 * Strips shared prefix/suffix in O(n) and reuses a single module-scoped Int32Array row.
 */
export function getSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0) return bLen === 0 ? 1 : 0;

  if (bLen === 0) return 0;

  let strA = a;
  let strB = b;
  let lenA = aLen;
  let lenB = bLen;

  if (lenA > lenB) {
    strA = b;
    strB = a;
    lenA = bLen;
    lenB = aLen;
  }

  const maxLen = lenB;

  // Trim common prefix
  let start = 0;

  while (start < lenA && strA.charCodeAt(start) === strB.charCodeAt(start)) {
    start++;
  }

  // Trim common suffix
  while (lenA > start && strA.charCodeAt(lenA - 1) === strB.charCodeAt(lenB - 1)) {
    lenA--;
    lenB--;
  }

  const trimA = lenA - start;
  const trimB = lenB - start;

  if (trimA === 0) {
    return (maxLen - trimB) / maxLen;
  }

  if (trimA + 1 > levenshteinScratchRow.length) {
    levenshteinScratchRow = new Int32Array(trimA + 1);
  }

  const row = levenshteinScratchRow;

  for (let j = 0; j <= trimA; j++) {
    row[j] = j;
  }

  const offset = start - 1;

  for (let i = 1; i <= trimB; i++) {
    let prevDiag = row[0];
    let prevLeft = i;
    row[0] = i;
    const bChar = strB.charCodeAt(offset + i);

    for (let j = 1; j <= trimA; j++) {
      const temp = row[j];
      const del = temp + 1;
      const ins = prevLeft + 1;
      const sub = strA.charCodeAt(offset + j) === bChar ? prevDiag : prevDiag + 1;

      let best = del < ins ? del : ins;

      if (sub < best) best = sub;

      row[j] = best;
      prevLeft = best;
      prevDiag = temp;
    }
  }

  return (maxLen - row[trimA]) / maxLen;
}

/**
 * Threshold-pruned Levenshtein similarity for candidate scans:
 * uses exact length-ratio and row-minimum lower bounds to reject non-matches early.
 */
function computeSimilarity(a: string, b: string, minThreshold: number): number {
  if (a === b) return 1;
  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0) return bLen === 0 ? 1 : 0;

  if (bLen === 0) return 0;

  let strA = a;
  let strB = b;
  let lenA = aLen;
  let lenB = bLen;

  if (lenA > lenB) {
    strA = b;
    strB = a;
    lenA = bLen;
    lenB = aLen;
  }

  const maxLen = lenB;

  // Exact length-ratio upper bound: Levenshtein distance >= (maxLen - lenA).
  if (lenA / maxLen < minThreshold) {
    return 0;
  }

  let start = 0;

  while (start < lenA && strA.charCodeAt(start) === strB.charCodeAt(start)) {
    start++;
  }

  while (lenA > start && strA.charCodeAt(lenA - 1) === strB.charCodeAt(lenB - 1)) {
    lenA--;
    lenB--;
  }

  const trimA = lenA - start;
  const trimB = lenB - start;

  if (trimA === 0) {
    return (maxLen - trimB) / maxLen;
  }

  if (trimA + 1 > levenshteinScratchRow.length) {
    levenshteinScratchRow = new Int32Array(trimA + 1);
  }

  const row = levenshteinScratchRow;

  for (let j = 0; j <= trimA; j++) {
    row[j] = j;
  }

  const offset = start - 1;

  for (let i = 1; i <= trimB; i++) {
    let prevDiag = row[0];
    let prevLeft = i;
    row[0] = i;
    let rowMin = i;
    const bChar = strB.charCodeAt(offset + i);

    for (let j = 1; j <= trimA; j++) {
      const temp = row[j];
      const del = temp + 1;
      const ins = prevLeft + 1;
      const sub = strA.charCodeAt(offset + j) === bChar ? prevDiag : prevDiag + 1;

      let best = del < ins ? del : ins;

      if (sub < best) best = sub;

      row[j] = best;
      prevLeft = best;
      prevDiag = temp;

      if (best < rowMin) rowMin = best;
    }

    if ((maxLen - rowMin) / maxLen < minThreshold) {
      return 0;
    }
  }

  return (maxLen - row[trimA]) / maxLen;
}

export interface VoiceCommandExecutionContext {
  voiceCommands?: Array<{
    phrase: string;
    matchingMode?: "semantic" | "exact";
    actions?: Array<{ targetPin?: string; actionOn?: boolean; targetMacro?: string }>;
  }>;
  macros?: Array<{ id: string; actions: Array<{ targetPin: string; actionOn: boolean }> }>;
  segments?: Array<{ pin: string; title: string; type?: string }>;
  handleSetPinState: (
    pin: string,
    state: boolean,
  ) => boolean | undefined | Promise<boolean | undefined>;
  handleBatchPinState: (
    actions: Array<{ targetPin: string; actionOn: boolean }>,
  ) => boolean | undefined | Promise<boolean | undefined>;
  showToast: (message: string, type: "success" | "error") => void;
}

export interface VoiceCommandExecutionOptions {
  /** `"conversational"` applies stricter false-positive guards for Always-On listening. */
  mode?: "direct" | "conversational";
  /** Suppresses error toasts when no command matches (used for background conversation). */
  silentNoMatch?: boolean;
  /**
   * Blocks past-tense stories, conditionals, questions, and negations in conversational mode.
   * Emotional/human-addressed speech is always rejected regardless of this flag.
   */
  strictConversationGuard?: boolean;
}

export interface VoiceCommandExecutionResult {
  matched: boolean;
  kind: "custom" | "segment" | "none";
  dispatchedCount: number;
  skippedPins: string[];
  /** Stable key for deduplicating repeated Always-On triggers within a cooldown window. */
  dedupeKey?: string;
  /** Human-readable Persian summary of the executed command. */
  matchedLabel?: string;
}

type VoiceSegmentItem = NonNullable<VoiceCommandExecutionContext["segments"]>[number];

type CustomVoiceCommandItem = NonNullable<VoiceCommandExecutionContext["voiceCommands"]>[number];

type VoiceMacroItem = NonNullable<VoiceCommandExecutionContext["macros"]>[number];

interface ExtractedSegmentIntent {
  targetState: boolean | null;
  segmentName: string;
}

function buildSegmentsByPinIndex(
  segments: ReadonlyArray<VoiceSegmentItem>,
): Map<string, VoiceSegmentItem> {
  const index = new Map<string, VoiceSegmentItem>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (seg.pin) {
      index.set(seg.pin.trim(), seg);
    }
  }

  return index;
}

function isControllableOutputPin(
  pin: string,
  segmentsByPin: Map<string, VoiceSegmentItem>,
): boolean {
  const seg = segmentsByPin.get(pin);

  if (seg && (isReadOnlyInputType(seg.type) || seg.type === "placeholder")) {
    return false;
  }

  return validateEsp32Pin(pin, "output").isValid;
}

function finalizeDispatchToast(
  dispatchResult: boolean | undefined | Promise<boolean | undefined>,
  successMessage: string,
  showToast: (message: string, type: "success" | "error") => void,
): void {
  if (dispatchResult === false) return;

  if (dispatchResult instanceof Promise) {
    void dispatchResult.then(
      (resolved) => {
        if (resolved !== false) {
          showToast(successMessage, "success");
        }
      },
      () => {
        // Transport layer emits explicit error feedback on rejection.
      },
    );

    return;
  }

  showToast(successMessage, "success");
}

function extractSegmentIntent(cleanTranscript: string): ExtractedSegmentIntent {
  const intent = extractVoiceStateIntent(cleanTranscript);

  return { targetState: intent.targetState, segmentName: intent.subject };
}

interface CustomVoiceCommandMatch {
  command: CustomVoiceCommandItem | null;
  score: number;
  ambiguous: boolean;
  rejectedStrictMatch: boolean;
}

function findBestCustomVoiceCommand(
  voiceCommands: ReadonlyArray<CustomVoiceCommandItem> | undefined,
  transcript: string,
  conversationalMode: boolean,
): CustomVoiceCommandMatch {
  if (!voiceCommands?.length) {
    return { command: null, score: 0, ambiguous: false, rejectedStrictMatch: false };
  }

  let bestMatchCmd: CustomVoiceCommandItem | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  let rejectedStrictMatch = false;
  let strictTranscript: string | null = null;
  let semanticTranscriptTokens: string[] | null = null;

  for (let i = 0; i < voiceCommands.length; i++) {
    const command = voiceCommands[i];
    const isExact = command.matchingMode === "exact";

    let similarity = 0;

    if (isExact) {
      if (strictTranscript === null) {
        strictTranscript = normalizeStrictVoicePhrase(transcript);
      }

      const normalizedPhrase = normalizeStrictVoicePhrase(command.phrase);

      if (!normalizedPhrase || !strictTranscript) continue;

      if (normalizedPhrase === strictTranscript) {
        similarity = 1;
      } else if (!conversationalMode && !rejectedStrictMatch) {
        if (semanticTranscriptTokens === null) {
          semanticTranscriptTokens = extractOrderedSemanticTokens(transcript);
        }

        const semanticScore = scoreSemanticCustomCommand(
          command.phrase,
          transcript,
          VOICE_SIMILARITY_THRESHOLD,
          false,
          normalizePhonetics,
          computeSimilarity,
          semanticTranscriptTokens,
        );

        if (semanticScore >= VOICE_SIMILARITY_THRESHOLD) {
          rejectedStrictMatch = true;
        }
      }
    } else {
      const normalizedPhrase = normalizeSemanticVoicePhrase(command.phrase);

      if (!normalizedPhrase) continue;

      if (semanticTranscriptTokens === null) {
        semanticTranscriptTokens = extractOrderedSemanticTokens(transcript);
      }

      const threshold =
        normalizedPhrase.length <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;

      similarity = scoreSemanticCustomCommand(
        command.phrase,
        transcript,
        threshold,
        conversationalMode,
        normalizePhonetics,
        computeSimilarity,
        semanticTranscriptTokens,
      );
    }

    if (similarity <= 0) continue;

    if (similarity > highestSimilarity) {
      secondHighestSimilarity = highestSimilarity;
      highestSimilarity = similarity;
      bestMatchCmd = command;
    } else if (similarity > secondHighestSimilarity) {
      secondHighestSimilarity = similarity;
    }
  }

  return {
    command: bestMatchCmd,
    score: highestSimilarity,
    ambiguous:
      bestMatchCmd !== null &&
      secondHighestSimilarity > 0 &&
      highestSimilarity - secondHighestSimilarity < VOICE_MATCH_AMBIGUITY_MARGIN,
    rejectedStrictMatch,
  };
}

interface CollectedVoiceCommandActions {
  batchActions: Array<{ targetPin: string; actionOn: boolean }>;
  skippedPins: string[];
}

function collectCustomCommandActions(
  command: CustomVoiceCommandItem,
  macros: ReadonlyArray<VoiceMacroItem> | undefined,
  segmentsByPin: Map<string, VoiceSegmentItem>,
): CollectedVoiceCommandActions {
  const dedupedActions = new Map<string, boolean>();
  const skippedPins: string[] = [];
  let macroMap: Map<string, VoiceMacroItem> | null = null;
  const actions = command.actions ?? [];

  const recordPinCandidate = (rawPin: string | undefined, actionOn: boolean) => {
    const pin = rawPin?.trim();

    if (!pin) return;

    if (isControllableOutputPin(pin, segmentsByPin)) {
      dedupedActions.set(pin, actionOn);
    } else {
      skippedPins.push(pin);
    }
  };

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];

    if (action.targetPin?.trim()) {
      recordPinCandidate(action.targetPin, action.actionOn ?? true);
      continue;
    }

    if (action.targetMacro && macros?.length) {
      if (!macroMap) {
        macroMap = new Map();

        for (let m = 0; m < macros.length; m++) {
          macroMap.set(macros[m].id, macros[m]);
        }
      }

      const macro = macroMap.get(action.targetMacro);

      if (macro) {
        for (let j = 0; j < macro.actions.length; j++) {
          recordPinCandidate(macro.actions[j].targetPin, macro.actions[j].actionOn);
        }
      }
    }
  }

  const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];

  for (const [targetPin, actionOn] of dedupedActions) {
    batchActions.push({ targetPin, actionOn });
  }

  return { batchActions, skippedPins };
}

interface OutputSegmentMatch {
  segment: VoiceSegmentItem | null;
  score: number;
  ambiguous: boolean;
}

function findBestMatchingOutputSegment(
  segments: ReadonlyArray<VoiceSegmentItem>,
  normalizedSegmentName: string,
  conversationalMode: boolean,
): OutputSegmentMatch {
  let bestSegment: VoiceSegmentItem | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  const nameLen = normalizedSegmentName.length;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment.pin || isReadOnlyInputType(segment.type) || segment.type === "placeholder") {
      continue;
    }

    const normalizedTitle = normalizeSemanticVoicePhrase(segment.title);

    if (!normalizedTitle) continue;

    const titleLen = normalizedTitle.length;
    const minLen = titleLen < nameLen ? titleLen : nameLen;

    const baseThreshold =
      minLen <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;

    const threshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;

    const similarity = computePersianPhoneticSimilarity(
      normalizedTitle,
      normalizedSegmentName,
      threshold,
      normalizePhonetics,
      computeSimilarity,
    );

    if (similarity < threshold) continue;

    if (similarity > highestSimilarity) {
      secondHighestSimilarity = highestSimilarity;
      highestSimilarity = similarity;
      bestSegment = segment;
    } else if (similarity > secondHighestSimilarity) {
      secondHighestSimilarity = similarity;
    }
  }

  return {
    segment: bestSegment,
    score: highestSimilarity,
    ambiguous:
      bestSegment !== null &&
      secondHighestSimilarity > 0 &&
      highestSimilarity - secondHighestSimilarity < VOICE_MATCH_AMBIGUITY_MARGIN,
  };
}

interface ResolvedSegmentCandidate {
  segment: VoiceSegmentItem;
  targetState: boolean;
  score: number;
  ambiguous: boolean;
}

function findConversationalSegmentCandidate(
  segments: ReadonlyArray<VoiceSegmentItem>,
  cleanTranscript: string,
  conversationalMode: boolean,
): ResolvedSegmentCandidate | null {
  // Fast path: full-utterance intent extraction
  const { targetState, segmentName } = extractSegmentIntent(cleanTranscript);

  if (targetState !== null && segmentName) {
    const directMatch = findBestMatchingOutputSegment(
      segments,
      normalizeSemanticVoicePhrase(segmentName),
      conversationalMode,
    );

    if (directMatch.segment) {
      return {
        segment: directMatch.segment,
        targetState,
        score: directMatch.score,
        ambiguous: directMatch.ambiguous,
      };
    }
  }

  // Conversational path: extract actionable state clauses embedded inside longer natural speech
  const clauses = extractConversationalStateClauses(cleanTranscript);
  let best: ResolvedSegmentCandidate | null = null;

  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    const subphrases = buildAnchoredSubjectSubphrases(clause.subjectTokens, "end");

    for (let j = 0; j < subphrases.length; j++) {
      const normalizedSub = normalizeSemanticVoicePhrase(subphrases[j]);

      if (!normalizedSub) continue;

      const match = findBestMatchingOutputSegment(segments, normalizedSub, conversationalMode);

      if (match.segment && (!best || match.score > best.score)) {
        best = {
          segment: match.segment,
          targetState: clause.targetState,
          score: match.score,
          ambiguous: match.ambiguous,
        };

        if (match.score >= 0.99) return best;
      }
    }
  }

  return best;
}

function stripTrailingPunctuation(trimmed: string): string {
  if (trimmed.length === 0) return "";
  const last = trimmed.charCodeAt(trimmed.length - 1);

  if (last === 46 || last === 0x060c || last === 33 || last === 0x061f) {
    return trimmed.replace(TRAILING_PUNCT_REGEX, "").trim();
  }

  return trimmed;
}

/**
 * Fuzzy Persian wake-word matcher for Always-On listening.
 */
export function matchWakeWord(transcript: string, wakeWord: string): WakeWordMatchResult {
  return extractAfterWakeWord(transcript, wakeWord, normalizePhonetics, computeSimilarity);
}

/**
 * Deep voice command resolution engine:
 * Encapsulates colloquial/phonetic Persian normalization, spaceless Levenshtein similarity,
 * sliding-window conversational extraction, macro action unfolding, hardware pin validation,
 * and dispatch-verified status notifications.
 */
export function executeVoiceCommand(
  finalTranscript: string,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions = {},
): VoiceCommandExecutionResult {
  const cleanTranscript = stripTrailingPunctuation(finalTranscript.replaceAll("[unk]", " ").trim());
  const conversationalMode = options.mode === "conversational";
  const silentNoMatch = options.silentNoMatch ?? conversationalMode;
  const strictConversationGuard = options.strictConversationGuard ?? conversationalMode;

  if (!cleanTranscript) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  // Always ignore emotional/human-addressed speech (e.g. "عزیزم لامپ آشپزخونه رو روشن کن")
  // and, when strictConversationGuard is active, reject past-tense stories, conditionals,
  // negations, and status questions before scanning any devices or custom commands.
  if (shouldIgnoreConversationalSpeech(cleanTranscript, { strictConversationGuard })) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  const segments = context.segments ?? [];

  // 1. Try matching configured custom voice commands
  const customMatch = findBestCustomVoiceCommand(
    context.voiceCommands,
    cleanTranscript,
    conversationalMode,
  );

  if (customMatch.ambiguous) {
    if (!silentNoMatch) {
      context.showToast(
        "این عبارت با چند فرمان ثبت‌شده مطابقت دارد؛ نام فرمان‌ها را متمایز کنید.",
        "error",
      );
    }

    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  if (customMatch.rejectedStrictMatch) {
    if (!silentNoMatch) {
      context.showToast(
        "این فرمان روی حالت تطبیق دقیق است؛ عبارت ثبت‌شده را کامل و بدون تغییر بگویید.",
        "error",
      );
    }

    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  const bestMatchCmd = customMatch.command;

  if (bestMatchCmd) {
    const segmentsByPin = buildSegmentsByPinIndex(segments);

    const { batchActions, skippedPins } = collectCustomCommandActions(
      bestMatchCmd,
      context.macros,
      segmentsByPin,
    );

    if (batchActions.length > 0) {
      const dispatchResult = context.handleBatchPinState(batchActions);

      finalizeDispatchToast(
        dispatchResult,
        `فرمان صوتی اجرا شد: ${bestMatchCmd.phrase}`,
        context.showToast,
      );

      return {
        matched: true,
        kind: "custom",
        dispatchedCount: batchActions.length,
        skippedPins,
        dedupeKey: `custom:${normalizeStrictVoicePhrase(bestMatchCmd.phrase)}`,
        matchedLabel: bestMatchCmd.phrase,
      };
    }

    if (!silentNoMatch) {
      context.showToast(
        `فرمان صوتی «${cleanTranscript}» عملیات خروجی معتبری برای اجرا ندارد.`,
        "error",
      );
    }

    return { matched: true, kind: "custom", dispatchedCount: 0, skippedPins };
  }

  // 2. Try matching controllable output segment state commands (full phrase or conversational clause)
  const segmentCandidate = findConversationalSegmentCandidate(
    segments,
    cleanTranscript,
    conversationalMode,
  );

  if (segmentCandidate) {
    if (segmentCandidate.ambiguous) {
      if (!silentNoMatch) {
        context.showToast("نام تجهیز با چند خروجی مطابقت دارد؛ نام آن‌ها را متمایز کنید.", "error");
      }

      return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
    }

    const { segment: bestSegment, targetState } = segmentCandidate;
    const pinCheck = validateEsp32Pin(bestSegment.pin, "output");

    if (!pinCheck.isValid) {
      if (!silentNoMatch) {
        context.showToast(pinCheck.message, "error");
      }

      return {
        matched: true,
        kind: "segment",
        dispatchedCount: 0,
        skippedPins: [bestSegment.pin],
      };
    }

    const stateLabel = targetState ? "روشن شد" : "خاموش شد";
    const matchedLabel = `${bestSegment.title} ${stateLabel}`;
    const dispatchResult = context.handleSetPinState(bestSegment.pin, targetState);

    finalizeDispatchToast(dispatchResult, `فرمان صوتی اجرا شد: ${matchedLabel}`, context.showToast);

    return {
      matched: true,
      kind: "segment",
      dispatchedCount: 1,
      skippedPins: [],
      dedupeKey: `seg:${bestSegment.pin}:${targetState ? "1" : "0"}`,
      matchedLabel,
    };
  }

  if (!silentNoMatch) {
    const { targetState, segmentName } = extractSegmentIntent(cleanTranscript);

    if (targetState !== null && segmentName) {
      context.showToast(`سگمنتی با نام مشابه «${segmentName}» یافت نشد.`, "error");
    } else {
      context.showToast(`فرمان نامعتبر: ${cleanTranscript}`, "error");
    }
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}

/**
 * Evaluates N-best speech recognition hypotheses (e.g. Vosk top-3 alternatives) in order,
 * executing the first cleanly matched command and emitting at most one user feedback toast.
 */
export function executeVoiceCommandFromCandidates(
  candidates: ReadonlyArray<string>,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions = {},
): VoiceCommandExecutionResult {
  const uniqueCandidates: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < candidates.length; i++) {
    const cleaned = candidates[i]?.trim();

    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      uniqueCandidates.push(cleaned);
    }
  }

  if (uniqueCandidates.length === 0) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  // First try all candidates silently so an alternative hypothesis can rescue a misheard #1 transcript.
  for (let i = 0; i < uniqueCandidates.length; i++) {
    const result = executeVoiceCommand(uniqueCandidates[i], context, {
      ...options,
      silentNoMatch: true,
    });

    if (result.matched) {
      return result;
    }
  }

  // None matched: if direct interactive mode, show one error toast for the primary transcript.
  if (!(options.silentNoMatch ?? options.mode === "conversational")) {
    return executeVoiceCommand(uniqueCandidates[0], context, {
      ...options,
      silentNoMatch: false,
    });
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}
