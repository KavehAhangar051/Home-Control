import {
  extractBestVoiceCommandCandidate,
  extractConversationalStateClauses,
  extractVoiceStateIntent,
  isReadOnlyInputType,
  normalizePersianAsrConfusion,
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
const CODE_GHAIN = 0x063a; // غ -> ق
const CODE_QAF = 0x0642; // ق
const CODE_SAD = 0x0635; // ص -> س
const CODE_THEH = 0x062b; // ث -> س
const CODE_SEEN = 0x0633; // س
const CODE_ZAD = 0x0636; // ض -> ز
const CODE_ZAH = 0x0638; // ظ -> ز
const CODE_THAL = 0x0630; // ذ -> ز
const CODE_ZEH = 0x0632; // ز
const CODE_HEH = 0x0647; // ه -> ح
const CODE_HAH = 0x062d; // ح
const CODE_TAH = 0x0637; // ط -> ت
const CODE_TEH = 0x062a; // ت

/**
 * Normalizes phonetically identical Persian letters so minor ASR spelling variations
 * still match reliably (e.g., غ/ق, ص/ث/س, ض/ظ/ذ/ز, ه/ح, ط/ت).
 * Uses character code scanning + bounded LRU cache to avoid regex allocations in hot loops.
 */
const PHONETIC_CACHE_LIMIT = 256;
const phoneticCache = new Map<string, string>();

export function normalizePhonetics(text: string): string {
  if (text.length === 0) return "";

  const cached = phoneticCache.get(text);

  if (cached !== undefined) return cached;

  let result = "";
  let prevSpace = true;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);

    if (code <= CODE_SPACE) {
      if (!prevSpace) {
        result += " ";
        prevSpace = true;
      }

      continue;
    }

    prevSpace = false;

    if (code === CODE_GHAIN) {
      result += String.fromCharCode(CODE_QAF);
    } else if (code === CODE_SAD || code === CODE_THEH) {
      result += String.fromCharCode(CODE_SEEN);
    } else if (code === CODE_ZAD || code === CODE_ZAH || code === CODE_THAL) {
      result += String.fromCharCode(CODE_ZEH);
    } else if (code === CODE_HEH) {
      result += String.fromCharCode(CODE_HAH);
    } else if (code === CODE_TAH) {
      result += String.fromCharCode(CODE_TEH);
    } else {
      result += text[i];
    }
  }

  if (prevSpace && result.length > 0) {
    result = result.slice(0, -1);
  }

  if (text.length <= 96) {
    if (phoneticCache.size >= PHONETIC_CACHE_LIMIT) {
      phoneticCache.clear();
    }

    phoneticCache.set(text, result);
  }

  return result;
}

const VOICE_SIMILARITY_THRESHOLD = 0.78;
const SHORT_NAME_SIMILARITY_THRESHOLD = 0.86;
const FALLBACK_THRESHOLD_RELAXATION = 0.08;
const VOICE_MATCH_AMBIGUITY_MARGIN = 0.04;

// Pre-allocated flat Int32Array buffer for zero-allocation Levenshtein distance calculation
const MAX_LEVENSHTEIN_LEN = 256;
const levenshteinRow = new Int32Array(MAX_LEVENSHTEIN_LEN + 1);

/**
 * Bounded similarity calculation using Levenshtein distance with early threshold exit
 * and zero heap allocation (reuses module-level typed array buffer).
 * Returns normalized similarity score in [0, 1].
 */
export function computeSimilarity(first: string, second: string, minThreshold = 0): number {
  if (first === second) return 1;

  let a = first;
  let b = second;
  let lenA = a.length;
  let lenB = b.length;

  if (lenA === 0 || lenB === 0) return 0;

  if (lenA > lenB) {
    const tmpStr = a;
    a = b;
    b = tmpStr;
    const tmpLen = lenA;
    lenA = lenB;
    lenB = tmpLen;
  }

  const maxLen = lenB;

  // Quick length-ratio bound: similarity cannot exceed lenA / lenB
  if (minThreshold > 0 && lenA / maxLen < minThreshold) {
    return 0;
  }

  // Fallback for exceptionally long phrases beyond pre-allocated buffer
  if (lenA > MAX_LEVENSHTEIN_LEN) {
    return computeSimilarityDynamic(a, b, lenA, lenB, minThreshold);
  }

  const maxDist = minThreshold > 0 ? Math.floor(maxLen * (1 - minThreshold) + 1e-9) : maxLen;

  for (let j = 0; j <= lenA; j++) {
    levenshteinRow[j] = j;
  }

  for (let i = 1; i <= lenB; i++) {
    let prevDiag = levenshteinRow[0];
    levenshteinRow[0] = i;
    let prevLeft = i;
    let rowMin = i;
    const charB = b.charCodeAt(i - 1);

    for (let j = 1; j <= lenA; j++) {
      const temp = levenshteinRow[j];
      const cost = a.charCodeAt(j - 1) === charB ? prevDiag : prevDiag + 1;
      const del = temp + 1;
      const ins = prevLeft + 1;
      const best = cost < del ? (cost < ins ? cost : ins) : del < ins ? del : ins;
      levenshteinRow[j] = best;
      prevLeft = best;
      prevDiag = temp;

      if (best < rowMin) rowMin = best;
    }

    if (rowMin > maxDist) {
      return 0;
    }
  }

  return (maxLen - levenshteinRow[lenA]) / maxLen;
}

function computeSimilarityDynamic(
  a: string,
  b: string,
  lenA: number,
  lenB: number,
  minThreshold: number,
): number {
  const maxLen = lenB;
  const maxDist = minThreshold > 0 ? Math.floor(maxLen * (1 - minThreshold) + 1e-9) : maxLen;
  const row = new Int32Array(lenA + 1);

  for (let j = 0; j <= lenA; j++) row[j] = j;

  for (let i = 1; i <= lenB; i++) {
    let prevDiag = row[0];
    row[0] = i;
    let prevLeft = i;
    let rowMin = i;
    const charB = b.charCodeAt(i - 1);

    for (let j = 1; j <= lenA; j++) {
      const temp = row[j];
      const cost = a.charCodeAt(j - 1) === charB ? prevDiag : prevDiag + 1;
      const del = temp + 1;
      const ins = prevLeft + 1;
      const best = cost < del ? (cost < ins ? cost : ins) : del < ins ? del : ins;
      row[j] = best;
      prevLeft = best;
      prevDiag = temp;

      if (best < rowMin) rowMin = best;
    }

    if (rowMin > maxDist) return 0;
  }

  return (maxLen - row[lenA]) / maxLen;
}

/**
 * Convenience wrapper normalizing phonetics before computing similarity.
 */
export function getSimilarity(first: string, second: string): number {
  const normA = normalizePhonetics(first);
  const normB = normalizePhonetics(second);

  if (!normA && !normB) return 1;

  if (!normA || !normB) return 0;

  return computeSimilarity(normA, normB);
}

/**
 * Checks whether a single pin or batch dispatch succeeded and surfaces a clear
 * status toast so the user never receives false "executed" confirmation when
 * MQTT/WebSocket transports are offline.
 */
function finalizeDispatchToast(
  dispatchResult: boolean | Promise<boolean> | undefined,
  successMessage: string,
  showToast: (message: string, type: "success" | "error") => void,
): void {
  const notifyOutcome = (succeeded: boolean) => {
    if (succeeded) {
      showToast(successMessage, "success");
    } else {
      showToast("فرمان صوتی شناسایی شد، اما ارسال به برد انجام نشد. اتصال را بررسی کنید.", "error");
    }
  };

  if (dispatchResult instanceof Promise) {
    void dispatchResult
      .then((ok) => notifyOutcome(ok))
      .catch(() => notifyOutcome(false));

    return;
  }

  notifyOutcome(dispatchResult !== false);
}

export interface CustomVoiceCommandItem {
  phrase: string;
  matchingMode?: "semantic" | "exact";
  actions: ReadonlyArray<{ targetPin: string; actionOn: boolean }>;
}

export interface VoiceMacroItem {
  id: string;
  actions: ReadonlyArray<{ targetPin: string; actionOn: boolean }>;
}

export interface VoiceCommandExecutionContext {
  voiceCommands?: ReadonlyArray<CustomVoiceCommandItem>;
  macros?: ReadonlyArray<VoiceMacroItem>;
  segments?: ReadonlyArray<{ id?: string; pin: string; title: string; type?: string; group?: string }>;
  /** Group names whose member outputs are all visible, unique-pinned, and permitted for the active user. */
  safeGroupNames?: ReadonlyArray<string>;
  handleSetPinState: (pin: string, state: boolean) => boolean | Promise<boolean> | undefined;
  handleBatchPinState: (
    actions: Array<{ targetPin: string; actionOn: boolean }>,
  ) => boolean | Promise<boolean> | undefined;
  showToast: (message: string, type: "success" | "error") => void;
}

export interface VoiceCommandExecutionOptions {
  /** `"conversational"` applies stricter false-positive guards for Always-On listening. */
  mode?: "direct" | "conversational";
  /** Suppresses error toasts when no command matches (used for background conversation). */
  silentNoMatch?: boolean;
  /** Enforces past-tense/conditional narrative rejection even in direct/button mode. */
  strictConversationGuard?: boolean;
}

export interface VoiceCommandExecutionResult {
  matched: boolean;
  kind: "custom" | "segment" | "group" | "none";
  dispatchedCount: number;
  skippedPins: string[];
  /** Stable key for deduplicating repeated Always-On triggers within a cooldown window. */
  dedupeKey?: string;
  /** Human-readable Persian summary of the executed command. */
  matchedLabel?: string;
}

type VoiceSegmentItem = NonNullable<VoiceCommandExecutionContext["segments"]>[number];

/**
 * Returns only those group names from `allSegments` where every member segment is
 * present in `permittedSegments`, has a non-empty unique pin, and is a controllable
 * output — preventing cross-user leaks or partial-group execution.
 */
export function getSafeVoiceGroupNames(
  allSegments: ReadonlyArray<VoiceSegmentItem>,
  permittedSegments: ReadonlyArray<VoiceSegmentItem>,
): string[] {
  const permittedIds = new Set<string>();

  for (const segment of permittedSegments) {
    if (segment.id) permittedIds.add(segment.id);
  }

  const membersByGroup = new Map<string, VoiceSegmentItem[]>();

  for (const segment of allSegments) {
    const groupName = segment.group?.trim();

    if (!groupName) continue;
    const members = membersByGroup.get(groupName);

    if (members) members.push(segment);
    else membersByGroup.set(groupName, [segment]);
  }

  const safeNames: string[] = [];

  for (const [groupName, members] of membersByGroup) {
    const seenPins = new Set<string>();

    const safe =
      members.length > 0 &&
      members.every((segment) => {
        const pin = segment.pin.trim();

        if (!pin || seenPins.has(pin)) return false;
        seenPins.add(pin);

        return (
          (!segment.id || permittedIds.has(segment.id)) &&
          !isReadOnlyInputType(segment.type) &&
          segment.type !== "placeholder" &&
          validateEsp32Pin(pin, "output").isValid
        );
      });

    if (safe) safeNames.push(groupName);
  }

  return safeNames;
}

interface ExtractedSegmentIntent {
  targetState: boolean | null;
  segmentName: string;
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
  thresholdRelaxation = 0,
): CustomVoiceCommandMatch {
  if (!voiceCommands?.length) {
    return { command: null, score: 0, ambiguous: false, rejectedStrictMatch: false };
  }

  let bestMatchCmd: CustomVoiceCommandItem | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  let rejectedStrictMatch = false;
  let strictTranscript: string | null = null;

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
        const semanticScore = scoreSemanticCustomCommand(
          command.phrase,
          transcript,
          VOICE_SIMILARITY_THRESHOLD,
          false,
          normalizePhonetics,
          computeSimilarity,
        );

        if (semanticScore >= VOICE_SIMILARITY_THRESHOLD) {
          rejectedStrictMatch = true;
        }
      }
    } else {
      const normalizedPhrase = normalizeSemanticVoicePhrase(command.phrase);

      if (!normalizedPhrase) continue;

      const baseThreshold =
        normalizedPhrase.length <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;
      const threshold = Math.max(0.66, baseThreshold - thresholdRelaxation);

      similarity = scoreSemanticCustomCommand(
        command.phrase,
        transcript,
        threshold,
        conversationalMode,
        normalizePhonetics,
        computeSimilarity,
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

function collectCustomCommandActions(
  command: CustomVoiceCommandItem,
  macros: ReadonlyArray<VoiceMacroItem> | undefined,
  segments: ReadonlyArray<VoiceSegmentItem>,
): { batchActions: Array<{ targetPin: string; actionOn: boolean }>; skippedPins: string[] } {
  const segmentsByPin = new Map<string, VoiceSegmentItem>();

  for (let i = 0; i < segments.length; i++) {
    segmentsByPin.set(segments[i].pin, segments[i]);
  }

  const macrosById = new Map<string, VoiceMacroItem>();

  if (macros) {
    for (let i = 0; i < macros.length; i++) {
      macrosById.set(macros[i].id, macros[i]);
    }
  }

  const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];
  const skippedPins: string[] = [];

  for (let i = 0; i < command.actions.length; i++) {
    const action = command.actions[i];

    if (action.targetPin.startsWith("macro:")) {
      const macroId = action.targetPin.slice(6);
      const macro = macrosById.get(macroId);

      if (macro) {
        for (let j = 0; j < macro.actions.length; j++) {
          const macroAction = macro.actions[j];
          const seg = segmentsByPin.get(macroAction.targetPin);

          if (
            seg &&
            !isReadOnlyInputType(seg.type) &&
            seg.type !== "placeholder" &&
            validateEsp32Pin(macroAction.targetPin, "output").isValid
          ) {
            batchActions.push({
              targetPin: macroAction.targetPin,
              actionOn: macroAction.actionOn,
            });
          } else {
            skippedPins.push(macroAction.targetPin);
          }
        }
      } else {
        skippedPins.push(action.targetPin);
      }
    } else {
      const seg = segmentsByPin.get(action.targetPin);

      if (
        seg &&
        !isReadOnlyInputType(seg.type) &&
        seg.type !== "placeholder" &&
        validateEsp32Pin(action.targetPin, "output").isValid
      ) {
        batchActions.push({
          targetPin: action.targetPin,
          actionOn: action.actionOn,
        });
      } else {
        skippedPins.push(action.targetPin);
      }
    }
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
  thresholdRelaxation = 0,
  useAsrConfusion = false,
): OutputSegmentMatch {
  let bestSegment: VoiceSegmentItem | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  const effectiveQuery = useAsrConfusion
    ? normalizePersianAsrConfusion(normalizedSegmentName)
    : normalizedSegmentName;
  const nameLen = effectiveQuery.length;

  if (nameLen === 0) {
    return { segment: null, score: 0, ambiguous: false };
  }

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment.pin || isReadOnlyInputType(segment.type) || segment.type === "placeholder") {
      continue;
    }

    const semanticTitle = normalizeSemanticVoicePhrase(segment.title);
    const normalizedTitle = useAsrConfusion
      ? normalizePersianAsrConfusion(semanticTitle)
      : semanticTitle;

    if (!normalizedTitle) continue;

    const titleLen = normalizedTitle.length;
    const minLen = titleLen < nameLen ? titleLen : nameLen;
    const baseThreshold =
      minLen <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;
    const rawThreshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;
    const threshold = Math.max(0.66, rawThreshold - thresholdRelaxation);

    const similarity = computePersianPhoneticSimilarity(
      normalizedTitle,
      effectiveQuery,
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

interface OutputGroupMatch {
  groupName: string;
  members: VoiceSegmentItem[];
  score: number;
  ambiguous: boolean;
}

function findBestMatchingOutputGroup(
  segments: ReadonlyArray<VoiceSegmentItem>,
  safeGroupNames: ReadonlyArray<string>,
  rawSubject: string,
  conversationalMode: boolean,
  thresholdRelaxation = 0,
  useAsrConfusion = false,
): OutputGroupMatch | null {
  if (!safeGroupNames.length) return null;

  const semanticSubject = normalizeSemanticVoicePhrase(rawSubject);
  const cleanedSubject = useAsrConfusion
    ? normalizePersianAsrConfusion(semanticSubject)
    : semanticSubject;

  if (!cleanedSubject) return null;

  const groupSubject = cleanedSubject.replace(
    /^(?:گروه|دسته|بخش|همه|تمام|کل)\s+|\s+(?:گروه|دسته|بخش)$/u,
    "",
  );

  const normalizedRequest = normalizePhonetics(groupSubject);

  if (!normalizedRequest) return null;

  const normalizedRequestedWords = normalizedRequest.split(/\s+/u).filter(Boolean);
  const normalizedRequestedSet = new Set(normalizedRequestedWords);

  let bestName: string | null = null;
  let highestScore = 0;
  let secondHighestScore = 0;

  for (const groupName of safeGroupNames) {
    const semanticGroup = normalizeSemanticVoicePhrase(groupName);
    const effectiveGroup = useAsrConfusion
      ? normalizePersianAsrConfusion(semanticGroup)
      : semanticGroup;
    const normalizedGroup = normalizePhonetics(effectiveGroup);

    if (!normalizedGroup) continue;

    const normalizedGroupWords = normalizedGroup.split(/\s+/u).filter(Boolean);
    const normalizedGroupSet = new Set(normalizedGroupWords);

    const requestCoveredByGroup = normalizedRequestedWords.every((word) =>
      normalizedGroupSet.has(word),
    );

    const groupCoveredByRequest = normalizedGroupWords.every((word) =>
      normalizedRequestedSet.has(word),
    );

    const wordCoverageScore = requestCoveredByGroup
      ? normalizedRequestedWords.length / normalizedGroupWords.length
      : groupCoveredByRequest
        ? normalizedGroupWords.length / normalizedRequestedWords.length
        : 0;

    const minLength = Math.min(normalizedGroup.length, normalizedRequest.length);

    const baseThreshold =
      minLength <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;

    const rawThreshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;
    const threshold = Math.max(0.66, rawThreshold - thresholdRelaxation);

    const score = Math.max(
      computeSimilarity(normalizedGroup, normalizedRequest, threshold),
      wordCoverageScore >= threshold ? wordCoverageScore : 0,
    );

    if (score < threshold) continue;

    if (score > highestScore) {
      secondHighestScore = highestScore;
      highestScore = score;
      bestName = groupName;
    } else if (score > secondHighestScore) {
      secondHighestScore = score;
    }
  }

  if (!bestName) return null;

  const members = segments.filter((segment) => segment.group?.trim() === bestName);

  if (members.length === 0) return null;

  return {
    groupName: bestName,
    members,
    score: highestScore,
    ambiguous:
      secondHighestScore > 0 && highestScore - secondHighestScore < VOICE_MATCH_AMBIGUITY_MARGIN,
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
  thresholdRelaxation = 0,
  useAsrConfusion = false,
): ResolvedSegmentCandidate | null {
  const { targetState, segmentName } = extractSegmentIntent(cleanTranscript);

  if (targetState !== null && segmentName) {
    const directMatch = findBestMatchingOutputSegment(
      segments,
      normalizeSemanticVoicePhrase(segmentName),
      conversationalMode,
      thresholdRelaxation,
      useAsrConfusion,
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

  const clauses = extractConversationalStateClauses(cleanTranscript);
  let best: ResolvedSegmentCandidate | null = null;

  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    const subphrases = buildAnchoredSubjectSubphrases(clause.subjectTokens, "end");

    for (let j = 0; j < subphrases.length; j++) {
      const normalizedSub = normalizeSemanticVoicePhrase(subphrases[j]);

      if (!normalizedSub) continue;

      const match = findBestMatchingOutputSegment(
        segments,
        normalizedSub,
        conversationalMode,
        thresholdRelaxation,
        useAsrConfusion,
      );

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

  if (last === 46 || last === 33 || last === 63 || last === 0x061f || last === 0x060c) {
    return trimmed.slice(0, -1).trim();
  }

  return trimmed;
}

/**
 * Fuzzy Persian wake-word matcher for Always-On listening.
 */
export function matchWakeWord(transcript: string, wakeWord: string): WakeWordMatchResult {
  return extractAfterWakeWord(transcript, wakeWord, normalizePhonetics, computeSimilarity);
}

type ResolvedVoicePlan =
  | { kind: "none"; errorMessage?: string; score?: number }
  | {
      kind: "custom";
      command: CustomVoiceCommandItem;
      batchActions: Array<{ targetPin: string; actionOn: boolean }>;
      skippedPins: string[];
      score: number;
    }
  | {
      kind: "segment";
      segment: VoiceSegmentItem;
      targetState: boolean;
      pinErrorMessage?: string;
      score: number;
    }
  | {
      kind: "group";
      groupName: string;
      members: VoiceSegmentItem[];
      targetState: boolean;
      score: number;
    };

function resolveVoiceCommandPlan(
  cleanTranscript: string,
  context: VoiceCommandExecutionContext,
  conversationalMode: boolean,
  strictConversationGuard: boolean,
  thresholdRelaxation = 0,
  useAsrConfusion = false,
): ResolvedVoicePlan {
  if (shouldIgnoreConversationalSpeech(cleanTranscript, strictConversationGuard)) {
    return { kind: "none" };
  }

  const segments = context.segments ?? [];
  const effectiveTranscript = useAsrConfusion
    ? normalizePersianAsrConfusion(cleanTranscript)
    : cleanTranscript;

  if (!effectiveTranscript) {
    return { kind: "none" };
  }

  // 1. Try matching configured custom voice commands
  const customMatch = findBestCustomVoiceCommand(
    context.voiceCommands,
    effectiveTranscript,
    conversationalMode,
    thresholdRelaxation,
  );

  if (customMatch.ambiguous) {
    return {
      kind: "none",
      errorMessage: "این عبارت با چند فرمان ثبت‌شده مطابقت دارد؛ نام فرمان‌ها را متمایز کنید.",
    };
  }

  if (customMatch.rejectedStrictMatch) {
    return {
      kind: "none",
      errorMessage: "این فرمان روی حالت تطبیق دقیق است؛ عبارت ثبت‌شده را کامل و بدون تغییر بگویید.",
    };
  }

  if (customMatch.command) {
    const { batchActions, skippedPins } = collectCustomCommandActions(
      customMatch.command,
      context.macros,
      segments,
    );

    return {
      kind: "custom",
      command: customMatch.command,
      batchActions,
      skippedPins,
      score: customMatch.score,
    };
  }

  const intent = extractSegmentIntent(effectiveTranscript);

  if (intent.targetState !== null && intent.segmentName && context.safeGroupNames?.length) {
    const groupCandidate = findBestMatchingOutputGroup(
      segments,
      context.safeGroupNames,
      intent.segmentName,
      conversationalMode,
      thresholdRelaxation,
      useAsrConfusion,
    );

    if (groupCandidate) {
      if (groupCandidate.ambiguous) {
        return {
          kind: "none",
          errorMessage: "نام گروه با چند گروه خروجی مطابقت دارد؛ نام آن‌ها را متمایز کنید.",
        };
      }

      return {
        kind: "group",
        groupName: groupCandidate.groupName,
        members: groupCandidate.members,
        targetState: intent.targetState,
        score: groupCandidate.score,
      };
    }
  }

  // 2. Try matching controllable output segment state commands (full phrase or conversational clause)
  const segmentCandidate = findConversationalSegmentCandidate(
    segments,
    effectiveTranscript,
    conversationalMode,
    thresholdRelaxation,
    useAsrConfusion,
  );

  if (segmentCandidate) {
    if (segmentCandidate.ambiguous) {
      return {
        kind: "none",
        errorMessage: "نام تجهیز با چند خروجی مطابقت دارد؛ نام آن‌ها را متمایز کنید.",
      };
    }

    const { segment: bestSegment, targetState } = segmentCandidate;
    const pinCheck = validateEsp32Pin(bestSegment.pin, "output");

    return {
      kind: "segment",
      segment: bestSegment,
      targetState,
      pinErrorMessage: pinCheck.isValid ? undefined : pinCheck.message,
      score: segmentCandidate.score,
    };
  }

  if (intent.targetState !== null && intent.segmentName) {
    return {
      kind: "none",
      errorMessage: `سگمنتی با نام مشابه «${intent.segmentName}» یافت نشد.`,
    };
  }

  return {
    kind: "none",
    errorMessage: `فرمان نامعتبر: ${cleanTranscript}`,
  };
}

function executeResolvedVoicePlan(
  plan: Exclude<ResolvedVoicePlan, { kind: "none" }>,
  cleanTranscript: string,
  context: VoiceCommandExecutionContext,
  silentNoMatch: boolean,
): VoiceCommandExecutionResult {
  if (plan.kind === "custom") {
    const { command: bestMatchCmd, batchActions, skippedPins } = plan;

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

  if (plan.kind === "group") {
    const { groupName, members, targetState } = plan;
    const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];

    for (const member of members) {
      batchActions.push({ targetPin: member.pin, actionOn: targetState });
    }

    const stateLabel = targetState ? "روشن شد" : "خاموش شد";
    const matchedLabel = `گروه ${groupName} ${stateLabel}`;
    const dispatchResult = context.handleBatchPinState(batchActions);

    finalizeDispatchToast(dispatchResult, `فرمان صوتی اجرا شد: ${matchedLabel}`, context.showToast);

    return {
      matched: true,
      kind: "group",
      dispatchedCount: batchActions.length,
      skippedPins: [],
      dedupeKey: `group:${normalizeStrictVoicePhrase(groupName)}:${targetState ? "1" : "0"}`,
      matchedLabel,
    };
  }

  const { segment: bestSegment, targetState, pinErrorMessage } = plan;

  if (pinErrorMessage) {
    if (!silentNoMatch) {
      context.showToast(pinErrorMessage, "error");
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

/**
 * Deep voice command resolution engine:
 * Encapsulates colloquial/phonetic Persian normalization, spaceless Levenshtein similarity,
 * sliding-window conversational extraction, ASR confusion fallback recovery, macro action unfolding,
 * hardware pin validation, and dispatch-verified status notifications.
 */
export function executeVoiceCommand(
  finalTranscript: string,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions = {},
): VoiceCommandExecutionResult {
  const cleanTranscript = stripTrailingPunctuation(finalTranscript.trim());
  const conversationalMode = options.mode === "conversational";
  const strictConversationGuard = options.strictConversationGuard ?? conversationalMode;
  const silentNoMatch = options.silentNoMatch ?? conversationalMode;

  if (!cleanTranscript) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  const primaryPlan = resolveVoiceCommandPlan(
    cleanTranscript,
    context,
    conversationalMode,
    strictConversationGuard,
  );

  if (primaryPlan.kind !== "none") {
    return executeResolvedVoicePlan(primaryPlan, cleanTranscript, context, silentNoMatch);
  }

  // Fallback recovery pass for minor offline ASR phonetic/stop confusions (e.g. لامب/لامپ, چراق/چراغ)
  // only when the primary pass did not detect ambiguity or a strict-mode rejection.
  if (
    primaryPlan.errorMessage &&
    !primaryPlan.errorMessage.includes("مطابقت دارد") &&
    !primaryPlan.errorMessage.includes("تطبیق دقیق")
  ) {
    const fallbackPlan = resolveVoiceCommandPlan(
      cleanTranscript,
      context,
      conversationalMode,
      strictConversationGuard,
      FALLBACK_THRESHOLD_RELAXATION,
      true,
    );

    if (fallbackPlan.kind !== "none") {
      return executeResolvedVoicePlan(fallbackPlan, cleanTranscript, context, silentNoMatch);
    }
  }

  if (!silentNoMatch && primaryPlan.errorMessage) {
    context.showToast(primaryPlan.errorMessage, "error");
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}

/**
 * Evaluates N-best speech recognition hypotheses (e.g. Vosk top-3 alternatives or Web Speech N-best)
 * in order, prioritizing command-bearing candidates and running ASR confusion fallback recovery
 * before emitting at most one user feedback toast.
 */
export function executeVoiceCommandFromCandidates(
  candidates: ReadonlyArray<string>,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions = {},
): VoiceCommandExecutionResult {
  const orderedCandidates: string[] = [];
  const preferredPrimary = extractBestVoiceCommandCandidate(candidates);

  if (preferredPrimary) {
    orderedCandidates.push(preferredPrimary);
  }

  for (let i = 0; i < candidates.length; i++) {
    const raw = candidates[i]?.trim();

    if (raw) {
      orderedCandidates.push(raw);
    }
  }

  const uniqueCandidates: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < orderedCandidates.length; i++) {
    const cleaned = stripTrailingPunctuation(orderedCandidates[i]);

    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      uniqueCandidates.push(cleaned);
    }
  }

  if (uniqueCandidates.length === 0) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  const conversationalMode = options.mode === "conversational";
  const strictConversationGuard = options.strictConversationGuard ?? conversationalMode;
  const silentNoMatch = options.silentNoMatch ?? conversationalMode;

  let bestActionable: Extract<ResolvedVoicePlan, { kind: "custom" | "segment" | "group" }> | null =
    null;
  let bestActionableTranscript = uniqueCandidates[0];
  let primaryPlan: ResolvedVoicePlan | null = null;

  for (let i = 0; i < uniqueCandidates.length; i++) {
    const candidate = uniqueCandidates[i];

    const plan = resolveVoiceCommandPlan(
      candidate,
      context,
      conversationalMode,
      strictConversationGuard,
    );

    if (i === 0) primaryPlan = plan;

    if (plan.kind === "none") continue;

    if (!bestActionable || (plan.score ?? 0) > (bestActionable.score ?? 0)) {
      bestActionable = plan;
      bestActionableTranscript = candidate;
    }

    if ((plan.score ?? 0) >= 0.99) break;
  }

  if (bestActionable) {
    return executeResolvedVoicePlan(bestActionable, bestActionableTranscript, context, silentNoMatch);
  }

  // Secondary N-best fallback recovery pass with Persian ASR confusion normalization
  for (let i = 0; i < uniqueCandidates.length; i++) {
    const candidate = uniqueCandidates[i];

    const fallbackPlan = resolveVoiceCommandPlan(
      candidate,
      context,
      conversationalMode,
      strictConversationGuard,
      FALLBACK_THRESHOLD_RELAXATION,
      true,
    );

    if (fallbackPlan.kind === "none") continue;

    if (!bestActionable || (fallbackPlan.score ?? 0) > (bestActionable.score ?? 0)) {
      bestActionable = fallbackPlan;
      bestActionableTranscript = candidate;
    }

    if ((fallbackPlan.score ?? 0) >= 0.99) break;
  }

  if (bestActionable) {
    return executeResolvedVoicePlan(bestActionable, bestActionableTranscript, context, silentNoMatch);
  }

  if (!silentNoMatch && primaryPlan?.kind === "none" && primaryPlan.errorMessage) {
    context.showToast(primaryPlan.errorMessage, "error");
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}
