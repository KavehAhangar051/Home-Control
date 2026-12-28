import { isReadOnlyInputType } from "../../utils/analogInput";
import { validateEsp32Pin } from "../../utils/pinValidation";
import {
  areVoiceWordsEquivalent,
  buildConsonantSkeleton,
  extractConversationalStateClauses,
  extractOrderedSemanticTokens,
  extractVoiceStateIntent,
  foldPersianPhoneticFallback,
  normalizeSemanticVoicePhrase,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
  splitGluedPersianTokens,
} from "../../utils/voiceIntentMatching";
import type { Macro } from "../config/types";
import {
  buildAnchoredSubjectSubphrases,
  compileCustomCommandDescriptor,
  computePrecomputedPhoneticSimilarity,
  extractAfterWakeWord,
  type PrecomputedCustomCommandDescriptor,
  type PreparedTranscriptMatchState,
  prepareTranscriptMatchState,
  scorePreparedCustomCommand,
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
/** Minimum spoken-word coverage gap required to break an ambiguity tie deterministically. */
const AMBIGUITY_COVERAGE_MARGIN = 0.33;
const AMBIGUITY_MIN_COVERAGE = 0.5;
const NBEST_FAST_ACCEPT_SCORE = 0.94;
const NBEST_PROMOTION_MARGIN = 0.06;

function normalizeCoverageText(value: string): string {
  return normalizePhonetics(normalizeStrictVoicePhrase(value))
    .replaceAll("آ", "ا")
    .replaceAll("خونه", "خانه");
}

/**
 * Fraction of a candidate phrase's own words that appear in the spoken text. Used to break
 * near-tie ambiguity deterministically so the first utterance still executes instead of
 * being silently dropped, while true ties keep the existing safety behavior.
 */
function computeCandidateCoverage(candidatePhrase: string, spokenText: string): number {
  const candidateTokens = normalizeCoverageText(candidatePhrase).split(" ").filter(Boolean);

  if (candidateTokens.length === 0) return 0;

  const spokenTokens = new Set(normalizeCoverageText(spokenText).split(" ").filter(Boolean));
  let hits = 0;

  for (let i = 0; i < candidateTokens.length; i++) {
    if (spokenTokens.has(candidateTokens[i])) hits += 1;
  }

  return hits / candidateTokens.length;
}

type AmbiguityResolution = "best" | "second" | "unresolved";

function resolveAmbiguityByCoverage(
  bestPhrase: string,
  secondPhrase: string,
  spokenText: string,
): AmbiguityResolution {
  const bestCoverage = computeCandidateCoverage(bestPhrase, spokenText);
  const secondCoverage = computeCandidateCoverage(secondPhrase, spokenText);
  const diff = bestCoverage - secondCoverage;

  if (bestCoverage >= AMBIGUITY_MIN_COVERAGE && diff >= AMBIGUITY_COVERAGE_MARGIN) return "best";

  if (secondCoverage >= AMBIGUITY_MIN_COVERAGE && -diff >= AMBIGUITY_COVERAGE_MARGIN) {
    return "second";
  }

  return "unresolved";
}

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
 * Banded Ukkonen Levenshtein similarity for threshold-pruned candidate scans:
 * computes exact edit distance only inside the diagonal band `|i - j| <= maxDist`,
 * rejecting non-matches in integer arithmetic without allocations or inner-loop division.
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
  const maxDist = Math.floor(maxLen * (1 - minThreshold) + 1e-9);

  if (maxDist <= 0 || lenB - lenA > maxDist) {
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
    return trimB > maxDist ? 0 : (maxLen - trimB) / maxLen;
  }

  if (trimA + 2 > levenshteinScratchRow.length) {
    levenshteinScratchRow = new Int32Array(trimA + 2);
  }

  const row = levenshteinScratchRow;
  const inf = maxDist + 1;
  const initEnd = trimA < maxDist ? trimA : maxDist;

  for (let j = 0; j <= initEnd; j++) {
    row[j] = j;
  }

  if (initEnd < trimA) {
    row[initEnd + 1] = inf;
  }

  const offset = start - 1;

  for (let i = 1; i <= trimB; i++) {
    const jStart = i - maxDist > 1 ? i - maxDist : 1;
    const jEnd = i + maxDist < trimA ? i + maxDist : trimA;
    let prevDiag: number;
    let prevLeft: number;
    let rowMin: number;

    if (jStart === 1) {
      prevDiag = row[0];
      row[0] = i;
      prevLeft = i;
      rowMin = i;
    } else {
      prevDiag = row[jStart - 1];
      prevLeft = inf;
      rowMin = inf;
    }

    const bChar = strB.charCodeAt(offset + i);

    for (let j = jStart; j <= jEnd; j++) {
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

    if (jEnd < trimA) {
      row[jEnd + 1] = inf;
    }

    if (rowMin > maxDist) {
      return 0;
    }
  }

  const dist = row[trimA];

  return dist > maxDist ? 0 : (maxLen - dist) / maxLen;
}

function buildFallbackKey(phrase: string): string {
  const split = splitGluedPersianTokens(phrase);

  return foldPersianPhoneticFallback(split);
}

function computeFallbackPhraseScore(
  targetPhrase: string,
  spokenPhrase: string,
  minThreshold: number,
): number {
  const fallbackTarget = buildFallbackKey(targetPhrase);
  const fallbackSpoken = buildFallbackKey(spokenPhrase);

  if (!fallbackTarget || !fallbackSpoken) return 0;

  if (fallbackTarget === fallbackSpoken) return 1;

  const charScore = computeSimilarity(fallbackTarget, fallbackSpoken, minThreshold);
  const targetTokens = fallbackTarget.split(" ").filter(Boolean);
  const spokenTokens = fallbackSpoken.split(" ").filter(Boolean);

  if (targetTokens.length === 0 || targetTokens.length !== spokenTokens.length) {
    return charScore;
  }

  let tokenHits = 0;

  for (let i = 0; i < targetTokens.length; i++) {
    const wordA = targetTokens[i];
    const wordB = spokenTokens[i];

    if (wordA === wordB) {
      tokenHits += 1;
      continue;
    }

    if (
      Math.min(wordA.length, wordB.length) >= 3 &&
      Math.abs(wordA.length - wordB.length) <= 2 &&
      buildConsonantSkeleton(wordA) === buildConsonantSkeleton(wordB)
    ) {
      tokenHits += 1;
      continue;
    }

    if (areVoiceWordsEquivalent(wordA, wordB)) {
      tokenHits += 0.9;
    }
  }

  const tokenScore = tokenHits / targetTokens.length;

  return Math.max(charScore, tokenScore >= minThreshold ? tokenScore : 0);
}

export interface VoiceCommandExecutionContext {
  voiceCommands?: Array<{
    phrase: string;
    matchingMode?: "semantic" | "exact";
    actions?: Array<{ targetPin?: string; actionOn?: boolean; targetMacro?: string }>;
  }>;
  macros?: Macro[];
  handleExecuteMacro?: (macro: Macro, origin: "voice") => Promise<{ delivered: boolean }>;
  segments?: Array<{ pin: string; title: string; type?: string; group?: string }>;
  /** Group labels validated against every member and the caller's permissions. */
  safeGroupNames?: ReadonlyArray<string>;
  handleSetPinState: (
    pin: string,
    state: boolean,
    origin: "voice",
  ) => boolean | undefined | Promise<boolean | undefined>;
  handleBatchPinState: (
    actions: Array<{ targetPin: string; actionOn: boolean }>,
    origin: "voice",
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
   * Emotional/human-addressed speech is rejected regardless of this flag unless
   * `wakeTriggered` proves the speaker addressed the assistant directly.
   */
  strictConversationGuard?: boolean;
  /**
   * Set when the utterance was opened by an explicit wake word (or by native wake
   * verification forwarded to the bridge). Human-addressed markers such as
   * «عزیزم»/«مامان» then no longer veto an otherwise valid command; negation,
   * question, and past-tense guards remain active.
   */
  wakeTriggered?: boolean;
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
 * Returns only groups whose complete membership is present in the authorized segment list
 * and consists exclusively of writable ESP32 outputs. This makes group dispatch fail closed.
 */
export function getSafeVoiceGroupNames(
  allSegments: ReadonlyArray<VoiceSegmentItem>,
  authorizedSegments: ReadonlyArray<VoiceSegmentItem>,
): string[] {
  const authorizedMembers = new Set(authorizedSegments);
  const membersByGroup = new Map<string, VoiceSegmentItem[]>();

  for (const segment of allSegments) {
    const groupName = segment.group?.trim();

    if (!groupName) continue;
    const members = membersByGroup.get(groupName);

    if (members) members.push(segment);
    else membersByGroup.set(groupName, [segment]);
  }

  const safeGroups: string[] = [];

  for (const [groupName, members] of membersByGroup) {
    const seenPins = new Set<string>();

    const safe =
      members.length > 0 &&
      members.every((segment) => {
        const pin = segment.pin.trim();

        if (!pin || seenPins.has(pin)) return false;
        seenPins.add(pin);

        return Boolean(
          authorizedMembers.has(segment) &&
          segment.type !== "placeholder" &&
          !isReadOnlyInputType(segment.type) &&
          validateEsp32Pin(pin, "output").isValid,
        );
      });

    if (safe) safeGroups.push(groupName);
  }

  return safeGroups;
}

type CustomVoiceCommandItem = NonNullable<VoiceCommandExecutionContext["voiceCommands"]>[number];

type VoiceMacroItem = NonNullable<VoiceCommandExecutionContext["macros"]>[number];

interface PreparedOutputSegment {
  segment: VoiceSegmentItem;
  titleLen: number;
  phoneticTitle: string;
  compactTitle: string;
}

interface PreparedSegmentsIndex {
  sourceLength: number;
  rawTitles: string[];
  rawPins: string[];
  rawTypes: Array<string | undefined>;
  segmentsByPin: Map<string, VoiceSegmentItem>;
  outputSegments: PreparedOutputSegment[];
  exactByPhonetic: Map<string, PreparedOutputSegment[]>;
  exactByCompact: Map<string, PreparedOutputSegment[]>;
}

interface PreparedCustomCommandEntry {
  command: CustomVoiceCommandItem;
  isExact: boolean;
  strictPhrase: string;
  descriptor: PrecomputedCustomCommandDescriptor | null;
}

interface PreparedCustomCommandsIndex {
  sourceLength: number;
  rawPhrases: string[];
  rawModes: Array<string | undefined>;
  entries: PreparedCustomCommandEntry[];
  exactByStrict: Map<string, CustomVoiceCommandItem[]>;
}

const preparedSegmentsCache = new WeakMap<ReadonlyArray<VoiceSegmentItem>, PreparedSegmentsIndex>();

const preparedCommandsCache = new WeakMap<
  ReadonlyArray<CustomVoiceCommandItem>,
  PreparedCustomCommandsIndex
>();

/**
 * Content-signature fallback: the Always-On bridge filters `segments` into a fresh array
 * for every transcript, so a ref-keyed WeakMap alone would rebuild the phonetic index on
 * each utterance. This single-slot cache skips that work when the voice-relevant content
 * (`pin|title|type|group`) is unchanged.
 */
let lastSegmentsContentSignature: string | null = null;
let lastSegmentsContentIndex: PreparedSegmentsIndex | null = null;

function buildSegmentsContentSignature(segments: ReadonlyArray<VoiceSegmentItem>): string {
  let signature = "";

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    if (i > 0) signature += "\u0001";

    signature += `${seg.pin}\u0002${seg.title}\u0002${seg.type ?? ""}\u0002${seg.group ?? ""}`;
  }

  return signature;
}

function getPreparedSegmentsIndex(
  segments: ReadonlyArray<VoiceSegmentItem>,
): PreparedSegmentsIndex {
  const cached = preparedSegmentsCache.get(segments);

  if (cached && cached.sourceLength === segments.length) {
    let unchanged = true;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];

      if (
        seg.title !== cached.rawTitles[i] ||
        seg.pin !== cached.rawPins[i] ||
        seg.type !== cached.rawTypes[i]
      ) {
        unchanged = false;
        break;
      }
    }

    if (unchanged) return cached;
  }

  const contentSignature = buildSegmentsContentSignature(segments);

  if (
    lastSegmentsContentIndex &&
    lastSegmentsContentSignature === contentSignature &&
    lastSegmentsContentIndex.sourceLength === segments.length
  ) {
    preparedSegmentsCache.set(segments, lastSegmentsContentIndex);

    return lastSegmentsContentIndex;
  }

  const rawTitles: string[] = [];
  const rawPins: string[] = [];
  const rawTypes: Array<string | undefined> = [];
  const segmentsByPin = new Map<string, VoiceSegmentItem>();
  const outputSegments: PreparedOutputSegment[] = [];
  const exactByPhonetic = new Map<string, PreparedOutputSegment[]>();
  const exactByCompact = new Map<string, PreparedOutputSegment[]>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    rawTitles.push(seg.title);
    rawPins.push(seg.pin);
    rawTypes.push(seg.type);

    if (seg.pin) {
      segmentsByPin.set(seg.pin.trim(), seg);
    }

    if (!seg.pin || isReadOnlyInputType(seg.type) || seg.type === "placeholder") {
      continue;
    }

    const normalizedTitle = normalizeSemanticVoicePhrase(seg.title);

    if (!normalizedTitle) continue;

    const phoneticTitle = normalizePhonetics(normalizedTitle);

    if (!phoneticTitle) continue;

    const compactTitle = phoneticTitle.replaceAll(" ", "");

    const prepared: PreparedOutputSegment = {
      segment: seg,
      titleLen: normalizedTitle.length,
      phoneticTitle,
      compactTitle,
    };

    outputSegments.push(prepared);

    const byPhonetic = exactByPhonetic.get(phoneticTitle);

    if (byPhonetic) byPhonetic.push(prepared);
    else exactByPhonetic.set(phoneticTitle, [prepared]);

    const byCompact = exactByCompact.get(compactTitle);

    if (byCompact) byCompact.push(prepared);
    else exactByCompact.set(compactTitle, [prepared]);
  }

  const built: PreparedSegmentsIndex = {
    sourceLength: segments.length,
    rawTitles,
    rawPins,
    rawTypes,
    segmentsByPin,
    outputSegments,
    exactByPhonetic,
    exactByCompact,
  };

  preparedSegmentsCache.set(segments, built);
  lastSegmentsContentSignature = contentSignature;
  lastSegmentsContentIndex = built;

  return built;
}

function getPreparedCommandsIndex(
  voiceCommands: ReadonlyArray<CustomVoiceCommandItem>,
): PreparedCustomCommandsIndex {
  const cached = preparedCommandsCache.get(voiceCommands);

  if (cached && cached.sourceLength === voiceCommands.length) {
    let unchanged = true;

    for (let i = 0; i < voiceCommands.length; i++) {
      const cmd = voiceCommands[i];

      if (cmd.phrase !== cached.rawPhrases[i] || cmd.matchingMode !== cached.rawModes[i]) {
        unchanged = false;
        break;
      }
    }

    if (unchanged) return cached;
  }

  const rawPhrases: string[] = [];
  const rawModes: Array<string | undefined> = [];
  const entries: PreparedCustomCommandEntry[] = [];
  const exactByStrict = new Map<string, CustomVoiceCommandItem[]>();

  for (let i = 0; i < voiceCommands.length; i++) {
    const command = voiceCommands[i];
    rawPhrases.push(command.phrase);
    rawModes.push(command.matchingMode);

    const isExact = command.matchingMode === "exact";
    const strictPhrase = isExact ? normalizeStrictVoicePhrase(command.phrase) : "";

    const descriptor = compileCustomCommandDescriptor(
      command.phrase,
      SHORT_NAME_SIMILARITY_THRESHOLD,
      VOICE_SIMILARITY_THRESHOLD,
      normalizePhonetics,
    );

    entries.push({ command, isExact, strictPhrase, descriptor });

    if (isExact && strictPhrase) {
      const list = exactByStrict.get(strictPhrase);

      if (list) list.push(command);
      else exactByStrict.set(strictPhrase, [command]);
    }
  }

  const built: PreparedCustomCommandsIndex = {
    sourceLength: voiceCommands.length,
    rawPhrases,
    rawModes,
    entries,
    exactByStrict,
  };

  preparedCommandsCache.set(voiceCommands, built);

  return built;
}

interface ExtractedSegmentIntent {
  targetState: boolean | null;
  segmentName: string;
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

  if (intent.targetState !== null && intent.subject) {
    return { targetState: intent.targetState, segmentName: intent.subject };
  }

  const split = splitGluedPersianTokens(cleanTranscript);

  if (split && split !== cleanTranscript) {
    const recovered = extractVoiceStateIntent(split);

    if (recovered.targetState !== null && recovered.subject) {
      return { targetState: recovered.targetState, segmentName: recovered.subject };
    }
  }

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

  const prepared = getPreparedCommandsIndex(voiceCommands);
  let bestMatchCmd: CustomVoiceCommandItem | null = null;
  let bestEntry: PreparedCustomCommandEntry | null = null;
  let secondEntry: PreparedCustomCommandEntry | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  let rejectedStrictMatch = false;
  let strictTranscript: string | null = null;
  let preparedTranscript: PreparedTranscriptMatchState | null = null;

  const ensureTranscriptState = () => {
    if (preparedTranscript === null) {
      preparedTranscript = prepareTranscriptMatchState(
        transcript,
        normalizePhonetics,
        extractOrderedSemanticTokens(transcript),
      );
    }

    return preparedTranscript;
  };

  for (let i = 0; i < prepared.entries.length; i++) {
    const entry = prepared.entries[i];
    let similarity = 0;

    if (entry.isExact) {
      if (strictTranscript === null) {
        strictTranscript = normalizeStrictVoicePhrase(transcript);
      }

      if (!entry.strictPhrase || !strictTranscript) continue;

      if (entry.strictPhrase === strictTranscript) {
        similarity = 1;
      } else if (!conversationalMode && !rejectedStrictMatch && entry.descriptor) {
        const semanticScore = scorePreparedCustomCommand(
          entry.descriptor,
          ensureTranscriptState(),
          false,
          normalizePhonetics,
          computeSimilarity,
          VOICE_SIMILARITY_THRESHOLD,
        );

        if (semanticScore >= VOICE_SIMILARITY_THRESHOLD) {
          rejectedStrictMatch = true;
        }
      }
    } else if (entry.descriptor) {
      similarity = scorePreparedCustomCommand(
        entry.descriptor,
        ensureTranscriptState(),
        conversationalMode,
        normalizePhonetics,
        computeSimilarity,
      );
    }

    if (similarity <= 0) continue;

    if (similarity > highestSimilarity) {
      secondHighestSimilarity = highestSimilarity;
      secondEntry = bestEntry;
      highestSimilarity = similarity;
      bestMatchCmd = entry.command;
      bestEntry = entry;
    } else if (similarity > secondHighestSimilarity) {
      secondHighestSimilarity = similarity;
      secondEntry = entry;
    }
  }

  if (bestMatchCmd === null && !rejectedStrictMatch) {
    // Secondary fallback recovery pass for broken/phonetically garbled semantic custom commands.
    let fbBest: CustomVoiceCommandItem | null = null;
    let fbBestEntry: PreparedCustomCommandEntry | null = null;
    let fbSecondEntry: PreparedCustomCommandEntry | null = null;
    let fbBestScore = 0;
    let fbSecondScore = 0;
    const threshold = conversationalMode ? 0.82 : 0.76;

    for (let i = 0; i < prepared.entries.length; i++) {
      const entry = prepared.entries[i];

      if (entry.isExact) continue;

      const score = computeFallbackPhraseScore(entry.command.phrase, transcript, threshold);

      if (score < threshold) continue;

      if (score > fbBestScore) {
        fbSecondScore = fbBestScore;
        fbSecondEntry = fbBestEntry;
        fbBestScore = score;
        fbBest = entry.command;
        fbBestEntry = entry;
      } else if (score > fbSecondScore) {
        fbSecondScore = score;
        fbSecondEntry = entry;
      }
    }

    if (fbBest !== null) {
      bestMatchCmd = fbBest;
      bestEntry = fbBestEntry;
      secondEntry = fbSecondEntry;
      highestSimilarity = fbBestScore;
      secondHighestSimilarity = fbSecondScore;
    }
  }

  let ambiguous =
    bestMatchCmd !== null &&
    secondHighestSimilarity > 0 &&
    highestSimilarity - secondHighestSimilarity < VOICE_MATCH_AMBIGUITY_MARGIN;

  // Break near-tie ambiguity with spoken-word coverage so the first utterance still
  // executes; only a genuine tie keeps the previous drop behavior.
  if (ambiguous && bestEntry && secondEntry) {
    const resolution = resolveAmbiguityByCoverage(
      bestEntry.command.phrase,
      secondEntry.command.phrase,
      transcript,
    );

    if (resolution === "best") {
      ambiguous = false;
    } else if (resolution === "second") {
      bestMatchCmd = secondEntry.command;
      highestSimilarity = secondHighestSimilarity;
      ambiguous = false;
    }
  }

  return {
    command: bestMatchCmd,
    score: highestSimilarity,
    ambiguous,
    rejectedStrictMatch,
  };
}

interface CollectedVoiceCommandActions {
  batchActions: Array<{ targetPin: string; actionOn: boolean }>;
  macrosToExecute: Macro[];
  skippedPins: string[];
}

function collectCustomCommandActions(
  command: CustomVoiceCommandItem,
  macros: ReadonlyArray<VoiceMacroItem> | undefined,
  segmentsByPin: Map<string, VoiceSegmentItem>,
  executeMacros = false,
): CollectedVoiceCommandActions {
  const dedupedActions = new Map<string, boolean>();
  const macrosToExecute: Macro[] = [];
  const executedMacroIds = new Set<string>();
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

    // A macro target takes precedence if malformed/legacy data contains both fields;
    // otherwise the macro's first pin could run instead of the requested macro.
    if (action.targetMacro?.trim()) {
      if (!macros?.length) continue;

      if (!macroMap) {
        macroMap = new Map();

        for (let m = 0; m < macros.length; m++) {
          macroMap.set(macros[m].id, macros[m]);
        }
      }

      const macro = macroMap.get(action.targetMacro);

      if (macro) {
        if (executeMacros) {
          if (!executedMacroIds.has(macro.id)) {
            executedMacroIds.add(macro.id);
            macrosToExecute.push(macro);
          }
        } else {
          for (let j = 0; j < macro.actions.length; j++) {
            recordPinCandidate(macro.actions[j].targetPin, macro.actions[j].actionOn);
          }
        }
      }
    } else if (action.targetPin?.trim()) {
      recordPinCandidate(action.targetPin, action.actionOn ?? true);
    }
  }

  const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];

  for (const [targetPin, actionOn] of dedupedActions) {
    batchActions.push({ targetPin, actionOn });
  }

  return { batchActions, macrosToExecute, skippedPins };
}

interface OutputSegmentMatch {
  segment: VoiceSegmentItem | null;
  score: number;
  ambiguous: boolean;
}

function findBestMatchingOutputSegment(
  segmentsIndex: PreparedSegmentsIndex,
  normalizedSegmentName: string,
  conversationalMode: boolean,
): OutputSegmentMatch {
  if (!normalizedSegmentName || segmentsIndex.outputSegments.length === 0) {
    return { segment: null, score: 0, ambiguous: false };
  }

  const phoneticName = normalizePhonetics(normalizedSegmentName);

  if (!phoneticName) {
    return { segment: null, score: 0, ambiguous: false };
  }

  const compactName = phoneticName.replaceAll(" ", "");

  // O(1) exact phonetic/spaceless lookup fast-path: skips full Levenshtein scan on exact hits.
  const exactMatches =
    segmentsIndex.exactByPhonetic.get(phoneticName) ??
    segmentsIndex.exactByCompact.get(compactName);

  if (exactMatches && exactMatches.length > 0) {
    return {
      segment: exactMatches[0].segment,
      score: 1,
      ambiguous: exactMatches.length > 1,
    };
  }

  let bestSegment: VoiceSegmentItem | null = null;
  let secondSegment: VoiceSegmentItem | null = null;
  let highestSimilarity = 0;
  let secondHighestSimilarity = 0;
  const nameLen = normalizedSegmentName.length;
  const outputSegments = segmentsIndex.outputSegments;

  for (let i = 0; i < outputSegments.length; i++) {
    const prepared = outputSegments[i];
    const minLen = prepared.titleLen < nameLen ? prepared.titleLen : nameLen;

    const baseThreshold =
      minLen <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;

    const threshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;

    const similarity = computePrecomputedPhoneticSimilarity(
      prepared.phoneticTitle,
      prepared.compactTitle,
      phoneticName,
      compactName,
      threshold,
      computeSimilarity,
    );

    if (similarity < threshold) continue;

    if (similarity > highestSimilarity) {
      secondHighestSimilarity = highestSimilarity;
      secondSegment = bestSegment;
      highestSimilarity = similarity;
      bestSegment = prepared.segment;
    } else if (similarity > secondHighestSimilarity) {
      secondHighestSimilarity = similarity;
      secondSegment = prepared.segment;
    }
  }

  if (bestSegment === null) {
    // Secondary fallback recovery pass for broken/phonetically garbled Persian segment titles.
    const threshold = conversationalMode ? 0.82 : 0.76;

    for (let i = 0; i < outputSegments.length; i++) {
      const prepared = outputSegments[i];

      const score = computeFallbackPhraseScore(
        prepared.segment.title,
        normalizedSegmentName,
        threshold,
      );

      if (score < threshold) continue;

      if (score > highestSimilarity) {
        secondHighestSimilarity = highestSimilarity;
        secondSegment = bestSegment;
        highestSimilarity = score;
        bestSegment = prepared.segment;
      } else if (score > secondHighestSimilarity) {
        secondHighestSimilarity = score;
        secondSegment = prepared.segment;
      }
    }
  }

  let ambiguous =
    bestSegment !== null &&
    secondHighestSimilarity > 0 &&
    highestSimilarity - secondHighestSimilarity < VOICE_MATCH_AMBIGUITY_MARGIN;

  // Deterministic coverage tie-break: execute the device whose name actually contains the
  // spoken words instead of silently dropping the first utterance on a near-tie.
  if (ambiguous && bestSegment && secondSegment) {
    const resolution = resolveAmbiguityByCoverage(
      bestSegment.title,
      secondSegment.title,
      normalizedSegmentName,
    );

    if (resolution === "best") {
      ambiguous = false;
    } else if (resolution === "second") {
      bestSegment = secondSegment;
      highestSimilarity = secondHighestSimilarity;
      ambiguous = false;
    }
  }

  return {
    segment: bestSegment,
    score: highestSimilarity,
    ambiguous,
  };
}

interface ResolvedSegmentCandidate {
  segment: VoiceSegmentItem;
  targetState: boolean;
  score: number;
  ambiguous: boolean;
}

function findConversationalSegmentCandidate(
  segmentsIndex: PreparedSegmentsIndex,
  cleanTranscript: string,
  conversationalMode: boolean,
): ResolvedSegmentCandidate | null {
  // Fast path: full-utterance intent extraction
  const { targetState, segmentName } = extractSegmentIntent(cleanTranscript);

  if (targetState !== null && segmentName) {
    const directMatch = findBestMatchingOutputSegment(
      segmentsIndex,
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

      const match = findBestMatchingOutputSegment(segmentsIndex, normalizedSub, conversationalMode);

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

interface ResolvedGroupCandidate {
  groupName: string;
  segments: VoiceSegmentItem[];
  score: number;
  ambiguous: boolean;
}

function findBestMatchingOutputGroup(
  segments: ReadonlyArray<VoiceSegmentItem>,
  safeGroupNames: ReadonlyArray<string>,
  requestedName: string,
  conversationalMode: boolean,
): ResolvedGroupCandidate | null {
  const groupSubject = normalizeSemanticVoicePhrase(requestedName).replace(
    /^(?:گروه|دسته|بخش|همه|تمام|کل)\s+|\s+(?:گروه|دسته|بخش)$/u,
    "",
  );

  const normalizedRequest = normalizePhonetics(groupSubject);

  if (!normalizedRequest) return null;

  const normalizedRequestedWords = normalizedRequest.split(/\s+/u).filter(Boolean);
  const normalizedRequestedSet = new Set(normalizedRequestedWords);

  let bestName = "";
  let secondName = "";
  let bestScore = 0;
  let secondScore = 0;

  for (const groupName of safeGroupNames) {
    const normalizedGroup = normalizePhonetics(normalizeSemanticVoicePhrase(groupName));

    if (!normalizedGroup) continue;

    // Group labels may include a redundant category word, while callers naturally
    // omit it. Compare words in either direction and score the more specific match.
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

    const threshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;

    const score = Math.max(
      computeSimilarity(normalizedGroup, normalizedRequest, threshold),
      wordCoverageScore >= threshold ? wordCoverageScore : 0,
    );

    if (score > bestScore) {
      secondScore = bestScore;
      secondName = bestName;
      bestScore = score;
      bestName = groupName;
    } else if (score > secondScore) {
      secondScore = score;
      secondName = groupName;
    }
  }

  if (!bestName) {
    // Secondary fallback recovery pass for broken/phonetically garbled Persian group labels.
    const threshold = conversationalMode ? 0.82 : 0.76;

    for (const groupName of safeGroupNames) {
      const score = computeFallbackPhraseScore(groupName, groupSubject, threshold);

      if (score < threshold) continue;

      if (score > bestScore) {
        secondScore = bestScore;
        secondName = bestName;
        bestScore = score;
        bestName = groupName;
      } else if (score > secondScore) {
        secondScore = score;
        secondName = groupName;
      }
    }
  }

  if (!bestName) return null;

  let ambiguous = secondScore > 0 && bestScore - secondScore < VOICE_MATCH_AMBIGUITY_MARGIN;

  // Coverage tie-break for near-tied group labels (e.g. «اتاق» vs «اتاق خواب»).
  if (ambiguous && secondName) {
    const resolution = resolveAmbiguityByCoverage(bestName, secondName, groupSubject);

    if (resolution === "best") {
      ambiguous = false;
    } else if (resolution === "second") {
      bestName = secondName;
      bestScore = secondScore;
      ambiguous = false;
    }
  }

  const members = segments.filter((segment) => segment.group?.trim() === bestName);

  if (members.length === 0) return null;

  return {
    groupName: bestName,
    segments: members,
    score: bestScore,
    ambiguous,
  };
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
function normalizeWakeWordColloquialForm(value: string): string {
  return value.replaceAll("خونه", "خانه").replace(/(^|\s)هی(?=خانه)/g, "$1هی ");
}

/**
 * Fuzzy Persian wake-word matcher for Always-On listening.
 * Normalizes the common spoken "هیخونه" form before matching the configured "هی خانه" wake word.
 */
export function matchWakeWord(transcript: string, wakeWord: string): WakeWordMatchResult {
  const direct = extractAfterWakeWord(transcript, wakeWord, normalizePhonetics, computeSimilarity);

  if (direct.matched) return direct;

  const normalizedTranscript = normalizeWakeWordColloquialForm(transcript);
  const normalizedWakeWord = normalizeWakeWordColloquialForm(wakeWord);

  const normalized = extractAfterWakeWord(
    normalizedTranscript,
    normalizedWakeWord,
    normalizePhonetics,
    computeSimilarity,
  );

  if (normalized.matched) return normalized;

  const splitTranscript = splitGluedPersianTokens(normalizedTranscript);

  if (splitTranscript && splitTranscript !== normalizedTranscript) {
    return extractAfterWakeWord(
      splitTranscript,
      normalizedWakeWord,
      normalizePhonetics,
      computeSimilarity,
    );
  }

  return direct;
}

type ResolvedVoicePlan =
  | {
    kind: "custom";
    cleanTranscript: string;
    command: CustomVoiceCommandItem;
    score: number;
    segmentsIndex: PreparedSegmentsIndex;
  }
  | {
    kind: "segment";
    cleanTranscript: string;
    segment: VoiceSegmentItem;
    targetState: boolean;
    score: number;
  }
  | {
    kind: "group";
    cleanTranscript: string;
    groupName: string;
    segments: VoiceSegmentItem[];
    targetState: boolean;
    score: number;
  }
  | { kind: "ambiguous_custom"; cleanTranscript: string }
  | { kind: "rejected_strict"; cleanTranscript: string }
  | { kind: "ambiguous_segment"; cleanTranscript: string }
  | { kind: "ambiguous_group"; cleanTranscript: string }
  | { kind: "ignored"; cleanTranscript: string }
  | { kind: "none"; cleanTranscript: string };

/**
 * Pure side-effect-free resolution of a single Persian transcript against configured custom
 * commands and controllable output segments. Allows confidence-aware N-best ranking without
 * dispatching duplicate hardware commands or user notifications.
 */
function resolveVoiceCommandPlan(
  finalTranscript: string,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions,
): ResolvedVoicePlan {
  const cleanTranscript = stripTrailingPunctuation(finalTranscript.replaceAll("[unk]", " ").trim());
  const conversationalMode = options.mode === "conversational";
  const strictConversationGuard = options.strictConversationGuard ?? conversationalMode;

  if (!cleanTranscript) {
    return { kind: "none", cleanTranscript: "" };
  }

  // Always ignore emotional/human-addressed speech (e.g. "عزیزم لامپ آشپزخونه رو روشن کن")
  // — unless the utterance was opened by an explicit wake word — and, when
  // strictConversationGuard is active, reject past-tense stories, conditionals,
  // negations, and status questions before scanning any devices or custom commands.
  if (
    shouldIgnoreConversationalSpeech(cleanTranscript, {
      strictConversationGuard,
      wakeTriggered: options.wakeTriggered,
    })
  ) {
    return { kind: "ignored", cleanTranscript };
  }

  const segments = context.segments ?? [];
  const segmentsIndex = getPreparedSegmentsIndex(segments);

  // 1. Try matching configured custom voice commands
  const customMatch = findBestCustomVoiceCommand(
    context.voiceCommands,
    cleanTranscript,
    conversationalMode,
  );

  if (customMatch.ambiguous) {
    return { kind: "ambiguous_custom", cleanTranscript };
  }

  if (customMatch.rejectedStrictMatch) {
    return { kind: "rejected_strict", cleanTranscript };
  }

  if (customMatch.command) {
    return {
      kind: "custom",
      cleanTranscript,
      command: customMatch.command,
      score: customMatch.score,
      segmentsIndex,
    };
  }

  // 2. Try matching controllable output segment state commands (full phrase or conversational clause)
  const segmentCandidate = findConversationalSegmentCandidate(
    segmentsIndex,
    cleanTranscript,
    conversationalMode,
  );

  if (segmentCandidate) {
    if (segmentCandidate.ambiguous) {
      return { kind: "ambiguous_segment", cleanTranscript };
    }

    return {
      kind: "segment",
      cleanTranscript,
      segment: segmentCandidate.segment,
      targetState: segmentCandidate.targetState,
      score: segmentCandidate.score,
    };
  }

  const intent = extractSegmentIntent(cleanTranscript);

  if (intent.targetState !== null && intent.segmentName && context.safeGroupNames?.length) {
    const groupCandidate = findBestMatchingOutputGroup(
      segments,
      context.safeGroupNames,
      intent.segmentName,
      conversationalMode,
    );

    if (groupCandidate?.ambiguous) return { kind: "ambiguous_group", cleanTranscript };

    if (groupCandidate) {
      return {
        kind: "group",
        cleanTranscript,
        groupName: groupCandidate.groupName,
        segments: groupCandidate.segments,
        targetState: intent.targetState,
        score: groupCandidate.score,
      };
    }
  }

  return { kind: "none", cleanTranscript };
}

function dispatchResolvedVoicePlan(
  plan: ResolvedVoicePlan,
  context: VoiceCommandExecutionContext,
  silentNoMatch: boolean,
): VoiceCommandExecutionResult {
  if (plan.kind === "ignored") {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  if (plan.kind === "ambiguous_custom") {
    if (!silentNoMatch) {
      context.showToast(
        "این عبارت با چند فرمان ثبت‌شده مطابقت دارد؛ نام فرمان‌ها را متمایز کن.",
        "error",
      );
    }

    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  if (plan.kind === "rejected_strict") {
    if (!silentNoMatch) {
      context.showToast(
        "این فرمان در حالت تطبیق دقیق است؛ عبارت ثبت‌شده را کامل و بدون تغییر بگو.",
        "error",
      );
    }

    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  if (plan.kind === "ambiguous_segment" || plan.kind === "ambiguous_group") {
    if (!silentNoMatch) {
      context.showToast("نام تجهیز یا گروه با چند خروجی مطابقت دارد؛ نام دقیق‌تری بگو.", "error");
    }

    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  if (plan.kind === "custom") {
    const { batchActions, macrosToExecute, skippedPins } = collectCustomCommandActions(
      plan.command,
      context.macros,
      plan.segmentsIndex.segmentsByPin,
      Boolean(context.handleExecuteMacro),
    );

    if (batchActions.length > 0 || macrosToExecute.length > 0) {
      const dispatchResults: Array<boolean | undefined | Promise<boolean | undefined>> = [];

      if (batchActions.length > 0) {
        dispatchResults.push(context.handleBatchPinState(batchActions, "voice"));
      }

      if (context.handleExecuteMacro) {
        for (const macro of macrosToExecute) {
          dispatchResults.push(
            context.handleExecuteMacro(macro, "voice").then((result) => result.delivered),
          );
        }
      }

      const dispatchResult =
        dispatchResults.length === 1
          ? dispatchResults[0]
          : Promise.all(
            dispatchResults.map((result) =>
              result instanceof Promise ? result.catch(() => false) : Promise.resolve(result),
            ),
          ).then((results) => results.some((result) => result !== false));

      finalizeDispatchToast(
        dispatchResult,
        `فرمان صوتی اجرا شد: ${plan.command.phrase}`,
        context.showToast,
      );

      return {
        matched: true,
        kind: "custom",
        dispatchedCount:
          batchActions.length +
          macrosToExecute.reduce((count, macro) => count + macro.actions.length, 0),
        skippedPins,
        dedupeKey: `custom:${normalizeStrictVoicePhrase(plan.command.phrase)}`,
        matchedLabel: plan.command.phrase,
      };
    }

    if (!silentNoMatch) {
      context.showToast(
        `فرمان صوتی «${plan.cleanTranscript}» عملیات خروجی معتبری برای اجرا ندارد.`,
        "error",
      );
    }

    return { matched: true, kind: "custom", dispatchedCount: 0, skippedPins };
  }

  if (plan.kind === "group") {
    const actions = plan.segments.map((segment) => ({
      targetPin: segment.pin.trim(),
      actionOn: plan.targetState,
    }));

    if (
      actions.length === 0 ||
      plan.segments.some(
        (segment) =>
          !segment.pin.trim() ||
          segment.type === "placeholder" ||
          isReadOnlyInputType(segment.type) ||
          !validateEsp32Pin(segment.pin, "output").isValid,
      )
    ) {
      if (!silentNoMatch) {
        context.showToast("این گروه خروجی قابل‌کنترل ندارد یا اعضای آن مجاز نیستند.", "error");
      }

      return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
    }

    const dispatchResult = context.handleBatchPinState(actions, "voice");
    finalizeDispatchToast(
      dispatchResult,
      `فرمان صوتی اجرا شد: گروه ${plan.groupName} ${plan.targetState ? "روشن شد" : "خاموش شد"}`,
      context.showToast,
    );

    return {
      matched: true,
      kind: "group",
      dispatchedCount: actions.length,
      skippedPins: [],
      dedupeKey: `group:${normalizeStrictVoicePhrase(plan.groupName)}:${plan.targetState ? "1" : "0"}`,
      matchedLabel: `گروه ${plan.groupName} ${plan.targetState ? "روشن شد" : "خاموش شد"}`,
    };
  }

  if (plan.kind === "segment") {
    const { segment: bestSegment, targetState } = plan;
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
    const dispatchResult = context.handleSetPinState(bestSegment.pin, targetState, "voice");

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

  if (!silentNoMatch && plan.cleanTranscript) {
    const { targetState, segmentName } = extractSegmentIntent(plan.cleanTranscript);

    if (targetState !== null && segmentName) {
      context.showToast(`سگمنتی با نام مشابه «${segmentName}» یافت نشد.`, "error");
    } else {
      context.showToast(`فرمان نامعتبر: ${plan.cleanTranscript}`, "error");
    }
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}

/**
 * Deep voice command resolution engine:
 * Encapsulates colloquial/phonetic Persian normalization, banded spaceless Levenshtein
 * similarity, precompiled WeakMap indices, sliding-window conversational extraction,
 * macro action unfolding, hardware pin validation, and dispatch-verified notifications.
 */
export function executeVoiceCommand(
  finalTranscript: string,
  context: VoiceCommandExecutionContext,
  options: VoiceCommandExecutionOptions = {},
): VoiceCommandExecutionResult {
  const conversationalMode = options.mode === "conversational";
  const silentNoMatch = options.silentNoMatch ?? conversationalMode;
  const plan = resolveVoiceCommandPlan(finalTranscript, context, options);

  return dispatchResolvedVoicePlan(plan, context, silentNoMatch);
}

/**
 * Evaluates N-best speech recognition hypotheses (e.g. Vosk top-5 alternatives) using
 * confidence-aware ranking: executes the primary candidate immediately on high-confidence
 * matches (`>= 0.94`), or promotes a clearly stronger alternative (`>= +0.06` score) without
 * ever double-dispatching hardware actions or emitting duplicate toasts.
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

      const split = splitGluedPersianTokens(cleaned);

      if (split && split !== cleaned && !seen.has(split)) {
        seen.add(split);
        uniqueCandidates.push(split);
      }
    }
  }

  if (uniqueCandidates.length === 0) {
    return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
  }

  const conversationalMode = options.mode === "conversational";
  const silentNoMatch = options.silentNoMatch ?? conversationalMode;

  let bestActionable: Extract<ResolvedVoicePlan, { kind: "custom" | "segment" | "group" }> | null =
    null;

  let primaryPlan: ResolvedVoicePlan | null = null;

  for (let i = 0; i < uniqueCandidates.length; i++) {
    const plan = resolveVoiceCommandPlan(uniqueCandidates[i], context, options);

    if (i === 0) {
      primaryPlan = plan;
    }

    if (plan.kind === "custom" || plan.kind === "segment" || plan.kind === "group") {
      if (bestActionable === null) {
        bestActionable = plan;

        if (i === 0 && plan.score >= NBEST_FAST_ACCEPT_SCORE) {
          break;
        }
      } else if (plan.score >= bestActionable.score + NBEST_PROMOTION_MARGIN) {
        bestActionable = plan;

        if (plan.score >= 0.99) break;
      }
    }
  }

  if (bestActionable !== null) {
    return dispatchResolvedVoicePlan(bestActionable, context, silentNoMatch);
  }

  if (!silentNoMatch && primaryPlan) {
    return dispatchResolvedVoicePlan(primaryPlan, context, false);
  }

  return { matched: false, kind: "none", dispatchedCount: 0, skippedPins: [] };
}
