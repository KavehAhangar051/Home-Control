import { isReadOnlyInputType } from "@/features/iot/utils/analogInput";
import { validateEsp32Pin } from "@/features/iot/utils/pinValidation";
import {
  areVoiceWordsEquivalent,
  buildConsonantSkeleton,
  extractVoiceCommandCorePhrase,
  foldPersianPhoneticFallback,
  normalizePersianVoiceText,
  normalizeSemanticVoicePhrase,
  splitGluedPersianTokens,
  stripPoliteVoiceSuffix,
} from "@/features/iot/utils/voiceIntentMatching";

/**
 * Normalizes Persian characters and numbers for voice recognition comparison.
 */
export function normalizePersianVoice(text: string): string {
  return normalizePersianVoiceText(text);
}

/**
 * Applies phonetic normalization for homophones in Persian speech recognition.
 */
export function normalizePhonetics(text: string): string {
  return text
    .replace(/غ/g, "ق")
    .replace(/[صث]/g, "س")
    .replace(/[ضظذ]/g, "ز")
    .replace(/ط/g, "ت")
    .replace(/ح/g, "ه");
}

function computeSimilarity(a: string, b: string, minThreshold = 0): number {
  if (a === b) return 1;

  const lenA = a.length;
  const lenB = b.length;

  if (lenA === 0 || lenB === 0) return 0;

  let shorter = a;
  let longer = b;

  if (lenA > lenB) {
    shorter = b;
    longer = a;
  }

  const shortLen = shorter.length;
  const longLen = longer.length;

  if (shortLen / longLen < minThreshold) return 0;

  const maxAllowedDist =
    minThreshold > 0 ? Math.floor(longLen * (1 - minThreshold) + 1e-9) : longLen;

  const row = new Int32Array(shortLen + 1);

  for (let j = 0; j <= shortLen; j++) {
    row[j] = j;
  }

  for (let i = 1; i <= longLen; i++) {
    let prevDiag = row[0];
    row[0] = i;
    let prevLeft = i;
    let rowMin = i;
    const chLong = longer.charCodeAt(i - 1);

    for (let j = 1; j <= shortLen; j++) {
      const temp = row[j];
      const cost = shorter.charCodeAt(j - 1) === chLong ? prevDiag : prevDiag + 1;
      const del = temp + 1;
      const ins = prevLeft + 1;
      let best = cost < del ? cost : del;

      if (ins < best) best = ins;

      row[j] = best;
      prevLeft = best;
      prevDiag = temp;

      if (best < rowMin) rowMin = best;
    }

    if (rowMin > maxAllowedDist) return 0;
  }

  return (longLen - row[shortLen]) / longLen;
}

/**
 * Calculates Levenshtein similarity score between two strings (0 to 1).
 */
export function getSimilarity(a: string, b: string): number {
  return computeSimilarity(a, b, 0);
}

export interface VoiceCommandExecutionContext {
  voiceCommands?: ReadonlyArray<{
    id: string;
    phrase: string;
    actions: ReadonlyArray<{ targetPin: string; actionOn: boolean }>;
    macroIds?: ReadonlyArray<string>;
  }>;
  macros?: ReadonlyArray<{
    id: string;
    title: string;
    actions: ReadonlyArray<{ targetPin: string; actionOn: boolean }>;
  }>;
  segments: ReadonlyArray<{
    id: string;
    pin: string;
    title: string;
    type?: string;
    group?: string;
  }>;
  safeGroupNames?: ReadonlyArray<string>;
  conversationalMode?: boolean;
  onSetPinState: (pin: string, targetState: boolean) => void;
  onBatchPinState?: (actions: Array<{ targetPin: string; actionOn: boolean }>) => void;
}

export interface VoiceCommandExecutionResult {
  matched: boolean;
  feedbackText?: string;
  feedbackType?: "success" | "error";
  matchedType?: "custom" | "segment" | "group";
  commandTitle?: string;
  executedCount?: number;
  skippedCount?: number;
}

type VoiceSegmentItem = NonNullable<VoiceCommandExecutionContext["segments"]>[number];

type CustomVoiceCommandItem = NonNullable<VoiceCommandExecutionContext["voiceCommands"]>[number];

type VoiceMacroItem = NonNullable<VoiceCommandExecutionContext["macros"]>[number];

interface ExtractedSegmentIntent {
  targetState: boolean | null;
  segmentName: string;
}

const VOICE_SIMILARITY_THRESHOLD = 0.72;
const SHORT_NAME_SIMILARITY_THRESHOLD = 0.78;
const FALLBACK_SIMILARITY_THRESHOLD = 0.76;
const FALLBACK_SHORT_SIMILARITY_THRESHOLD = 0.82;
const FALLBACK_AMBIGUITY_MARGIN = 0.06;

const TURN_ON_KEYWORDS = [
  "روشن کن",
  "روشن کنید",
  "روشنش کن",
  "روشنش کنید",
  "روشن بشه",
  "روشن شود",
  "روشن",
  "باز کن",
  "باز کنید",
  "بازش کن",
  "باز بشه",
  "باز شود",
  "باز",
  "فعال کن",
  "فعال کنید",
  "فعالش کن",
  "فعال بشه",
  "فعال شود",
  "فعال",
  "بزن",
  "وصل کن",
  "وصل کنید",
  "وصلش کن",
  "وصل",
  "turn on",
  "switch on",
  "open",
  "enable",
];

const TURN_OFF_KEYWORDS = [
  "خاموش کن",
  "خاموش کنید",
  "خاموشش کن",
  "خاموشش کنید",
  "خاموش بشه",
  "خاموش شود",
  "خاموش",
  "ببند",
  "ببندش",
  "ببندید",
  "بسته بشه",
  "بسته شود",
  "بسته",
  "غیرفعال کن",
  "غیرفعال کنید",
  "غیرفعالش کن",
  "غیرفعال بشه",
  "غیرفعال",
  "قطع کن",
  "قطع کنید",
  "قطعش کن",
  "قطع",
  "turn off",
  "switch off",
  "close",
  "disable",
];

const ALL_ACTION_KEYWORDS: ReadonlyArray<{ keyword: string; state: boolean }> = [
  ...TURN_ON_KEYWORDS.map((keyword) => ({ keyword, state: true })),
  ...TURN_OFF_KEYWORDS.map((keyword) => ({ keyword, state: false })),
].sort((a, b) => b.keyword.length - a.keyword.length);

const SEGMENT_FILLER_WORDS = new Set([
  "لطفا",
  "لطفاً",
  "بی",
  "زحمت",
  "رو",
  "را",
  "و",
  "ی",
  "یه",
  "یک",
  "اون",
  "آن",
  "این",
  "هم",
  "دیگه",
  "دیگر",
  "میشه",
  "می",
  "شه",
  "شود",
  "میشود",
  "کن",
  "کنید",
  "کنی",
  "کنین",
  "بکن",
  "بکنید",
  "بکنی",
  "بکنین",
  "بشه",
  "بشود",
  "بده",
  "بدید",
  "بفرما",
  "بفرمایید",
  "دستگاه",
  "کلید",
  "دکمه",
  "پایه",
  "پین",
  "سگمنت",
  "قطعه",
  "ماژول",
  "please",
  "the",
  "a",
  "an",
  "to",
]);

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

function buildFallbackPhoneticKey(text: string): string {
  const split = splitGluedPersianTokens(text);

  return foldPersianPhoneticFallback(split);
}

function computeTokenSkeletonScore(first: string, second: string): number {
  const tokensA = first.split(/\s+/u).filter(Boolean);
  const tokensB = second.split(/\s+/u).filter(Boolean);

  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  if (tokensA.length !== tokensB.length) return 0;

  let matchedTokens = 0;

  for (let i = 0; i < tokensA.length; i++) {
    const wordA = tokensA[i];
    const wordB = tokensB[i];

    if (wordA === wordB) {
      matchedTokens += 1;
      continue;
    }

    if (
      Math.min(wordA.length, wordB.length) >= 3 &&
      Math.abs(wordA.length - wordB.length) <= 2 &&
      buildConsonantSkeleton(wordA) === buildConsonantSkeleton(wordB)
    ) {
      matchedTokens += 1;
      continue;
    }

    if (areVoiceWordsEquivalent(wordA, wordB)) {
      matchedTokens += 0.9;
    }
  }

  return matchedTokens / tokensA.length;
}

function scoreFallbackPhrase(
  targetPhrase: string,
  spokenPhrase: string,
  conversationalMode: boolean,
): { score: number; threshold: number } {
  const fallbackTarget = buildFallbackPhoneticKey(targetPhrase);
  const fallbackSpoken = buildFallbackPhoneticKey(spokenPhrase);

  if (!fallbackTarget || !fallbackSpoken) {
    return { score: 0, threshold: 1 };
  }

  const minLength = Math.min(fallbackTarget.length, fallbackSpoken.length);
  const baseThreshold =
    minLength <= 4 ? FALLBACK_SHORT_SIMILARITY_THRESHOLD : FALLBACK_SIMILARITY_THRESHOLD;
  const threshold = conversationalMode ? Math.max(baseThreshold, 0.82) : baseThreshold;

  const directSimilarity = computeSimilarity(fallbackTarget, fallbackSpoken, threshold);
  const skeletonSimilarity = computeTokenSkeletonScore(fallbackTarget, fallbackSpoken);
  const score = Math.max(
    directSimilarity,
    skeletonSimilarity >= threshold ? skeletonSimilarity : 0,
  );

  return { score, threshold };
}

function findBestCustomVoiceCommand(
  cleanTranscript: string,
  voiceCommands: ReadonlyArray<CustomVoiceCommandItem>,
  conversationalMode: boolean,
): CustomVoiceCommandItem | null {
  const coreTranscript = extractVoiceCommandCorePhrase(cleanTranscript);
  const semanticTranscript = normalizeSemanticVoicePhrase(coreTranscript || cleanTranscript);
  const normalizedTranscript = normalizePhonetics(semanticTranscript);

  if (!normalizedTranscript) return null;

  let bestMatchCmd: CustomVoiceCommandItem | null = null;
  let highestSimilarity = 0;

  for (let i = 0; i < voiceCommands.length; i++) {
    const cmd = voiceCommands[i];
    const cleanCmd = normalizePhonetics(
      normalizeSemanticVoicePhrase(extractVoiceCommandCorePhrase(cmd.phrase)),
    );

    if (!cleanCmd) continue;

    const minLength = Math.min(cleanCmd.length, normalizedTranscript.length);
    const baseThreshold =
      minLength <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;
    const threshold = conversationalMode ? Math.max(baseThreshold, 0.82) : baseThreshold;
    const similarity = computeSimilarity(cleanCmd, normalizedTranscript, threshold);

    if (similarity >= threshold && similarity > highestSimilarity) {
      highestSimilarity = similarity;
      bestMatchCmd = cmd;
    }
  }

  if (bestMatchCmd) return bestMatchCmd;

  // Secondary fallback recovery pass for broken/phonetically garbled Persian transcripts.
  let fallbackBest: CustomVoiceCommandItem | null = null;
  let fallbackBestScore = 0;
  let fallbackSecondScore = 0;

  for (let i = 0; i < voiceCommands.length; i++) {
    const cmd = voiceCommands[i];
    const corePhrase = extractVoiceCommandCorePhrase(cmd.phrase);
    const { score, threshold } = scoreFallbackPhrase(
      corePhrase,
      coreTranscript || cleanTranscript,
      conversationalMode,
    );

    if (score < threshold) continue;

    if (score > fallbackBestScore) {
      if (fallbackBest && fallbackBest.phrase !== cmd.phrase) {
        fallbackSecondScore = fallbackBestScore;
      }

      fallbackBestScore = score;
      fallbackBest = cmd;
    } else if (fallbackBest && fallbackBest.phrase !== cmd.phrase && score > fallbackSecondScore) {
      fallbackSecondScore = score;
    }
  }

  if (
    fallbackBest &&
    fallbackSecondScore > 0 &&
    fallbackBestScore - fallbackSecondScore < FALLBACK_AMBIGUITY_MARGIN
  ) {
    return null;
  }

  return fallbackBest;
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

  const enqueueAction = (targetPin: string, actionOn: boolean) => {
    if (!isControllableOutputPin(targetPin, segmentsByPin)) {
      skippedPins.push(targetPin);

      return;
    }

    dedupedActions.set(targetPin, actionOn);
  };

  for (let i = 0; i < command.actions.length; i++) {
    const act = command.actions[i];
    enqueueAction(act.targetPin, act.actionOn);
  }

  if (command.macroIds && command.macroIds.length > 0 && macros) {
    macroMap = new Map<string, VoiceMacroItem>();

    for (let i = 0; i < macros.length; i++) {
      macroMap.set(macros[i].id, macros[i]);
    }

    for (let i = 0; i < command.macroIds.length; i++) {
      const macro = macroMap.get(command.macroIds[i]);

      if (!macro) continue;

      for (let j = 0; j < macro.actions.length; j++) {
        const mAct = macro.actions[j];
        enqueueAction(mAct.targetPin, mAct.actionOn);
      }
    }
  }

  const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];

  for (const [targetPin, actionOn] of dedupedActions.entries()) {
    batchActions.push({ targetPin, actionOn });
  }

  return { batchActions, skippedPins };
}

/**
 * Returns group names that can be controlled safely by voice without duplicate or read-only pins.
 */
export function getSafeVoiceGroupNames(
  allSegments: ReadonlyArray<VoiceSegmentItem>,
  permittedSegments: ReadonlyArray<VoiceSegmentItem>,
): string[] {
  const permittedIds = new Set<string>();

  for (const segment of permittedSegments) permittedIds.add(segment.id);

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

        return (
          permittedIds.has(segment.id) &&
          segment.type !== "placeholder" &&
          !isReadOnlyInputType(segment.type) &&
          validateEsp32Pin(pin, "output").isValid
        );
      });

    if (safe) safeGroups.push(groupName);
  }

  return safeGroups;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseIntentFromNormalized(cleanTranscript: string): ExtractedSegmentIntent {
  let targetState: boolean | null = null;
  let workingText = stripPoliteVoiceSuffix(extractVoiceCommandCorePhrase(cleanTranscript));

  for (let i = 0; i < ALL_ACTION_KEYWORDS.length; i++) {
    const { keyword, state } = ALL_ACTION_KEYWORDS[i];
    const pattern = new RegExp(`(?:^|\\s)${escapeRegex(keyword)}(?:\\s|$)`, "u");

    if (pattern.test(workingText)) {
      targetState = state;
      workingText = workingText.replace(pattern, " ");
      break;
    }
  }

  if (targetState === null) {
    const gluedOnMatch = workingText.match(/(?:^|\s)([\p{L}\p{N}]+?)(?:روشن|باز|فعال|وصل)(?:\s|$)/u);
    const gluedOffMatch = workingText.match(
      /(?:^|\s)([\p{L}\p{N}]+?)(?:خاموش|ببند|بسته|غیرفعال|قطع)(?:\s|$)/u,
    );

    if (gluedOnMatch?.[1]) {
      targetState = true;
      workingText = workingText.replace(gluedOnMatch[0], ` ${gluedOnMatch[1]} `);
    } else if (gluedOffMatch?.[1]) {
      targetState = false;
      workingText = workingText.replace(gluedOffMatch[0], ` ${gluedOffMatch[1]} `);
    }
  }

  const segmentTokens = workingText
    .split(/\s+/u)
    .map((word) => word.trim())
    .filter((word) => word.length > 0 && !SEGMENT_FILLER_WORDS.has(word));

  return {
    targetState,
    segmentName: segmentTokens.join(" ").trim(),
  };
}

function extractSegmentIntent(cleanTranscript: string): ExtractedSegmentIntent {
  const primary = parseIntentFromNormalized(cleanTranscript);

  if (primary.targetState !== null && primary.segmentName) {
    return primary;
  }

  const splitTranscript = splitGluedPersianTokens(cleanTranscript);

  if (splitTranscript && splitTranscript !== cleanTranscript) {
    const recovered = parseIntentFromNormalized(splitTranscript);

    if (recovered.targetState !== null && recovered.segmentName) {
      return recovered;
    }
  }

  return primary;
}

function findBestMatchingOutputSegment(
  segments: ReadonlyArray<VoiceSegmentItem>,
  segmentName: string,
  conversationalMode = false,
): VoiceSegmentItem | null {
  const normalizedSegmentName = normalizePhonetics(normalizeSemanticVoicePhrase(segmentName));

  if (!normalizedSegmentName) return null;

  let bestSegment: VoiceSegmentItem | null = null;
  let highestSimilarity = 0;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment.pin || isReadOnlyInputType(segment.type) || segment.type === "placeholder") {
      continue;
    }

    const normalizedTitle = normalizePhonetics(normalizeSemanticVoicePhrase(segment.title));

    if (!normalizedTitle) continue;

    const minLength = Math.min(normalizedTitle.length, normalizedSegmentName.length);
    const baseThreshold =
      minLength <= 4 ? SHORT_NAME_SIMILARITY_THRESHOLD : VOICE_SIMILARITY_THRESHOLD;
    const threshold = conversationalMode ? Math.max(baseThreshold, 0.8) : baseThreshold;
    const similarity = computeSimilarity(normalizedTitle, normalizedSegmentName, threshold);

    if (similarity >= threshold && similarity > highestSimilarity) {
      highestSimilarity = similarity;
      bestSegment = segment;
    }
  }

  if (bestSegment) return bestSegment;

  // Secondary fallback recovery pass for broken/phonetically garbled segment names.
  let fallbackBest: VoiceSegmentItem | null = null;
  let fallbackBestScore = 0;
  let fallbackSecondScore = 0;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    if (!segment.pin || isReadOnlyInputType(segment.type) || segment.type === "placeholder") {
      continue;
    }

    const { score, threshold } = scoreFallbackPhrase(
      segment.title,
      segmentName,
      conversationalMode,
    );

    if (score < threshold) continue;

    if (score > fallbackBestScore) {
      if (fallbackBest && fallbackBest.pin !== segment.pin) {
        fallbackSecondScore = fallbackBestScore;
      }

      fallbackBestScore = score;
      fallbackBest = segment;
    } else if (fallbackBest && fallbackBest.pin !== segment.pin && score > fallbackSecondScore) {
      fallbackSecondScore = score;
    }
  }

  if (
    fallbackBest &&
    fallbackSecondScore > 0 &&
    fallbackBestScore - fallbackSecondScore < FALLBACK_AMBIGUITY_MARGIN
  ) {
    return null;
  }

  return fallbackBest;
}

function findBestMatchingOutputGroup(
  segments: ReadonlyArray<VoiceSegmentItem>,
  safeGroupNames: ReadonlyArray<string>,
  segmentName: string,
  conversationalMode = false,
): { groupName: string; members: VoiceSegmentItem[] } | null {
  if (safeGroupNames.length === 0) return null;

  const semanticRequest = normalizeSemanticVoicePhrase(segmentName);
  const groupSubject = semanticRequest.replace(
    /^(?:گروه|دسته|بخش|همه|تمام|کل)\s+|\s+(?:گروه|دسته|بخش)$/u,
    "",
  );

  const normalizedRequest = normalizePhonetics(groupSubject);

  if (!normalizedRequest) return null;

  const normalizedRequestedWords = normalizedRequest.split(/\s+/u).filter(Boolean);
  const normalizedRequestedSet = new Set(normalizedRequestedWords);
  let bestName: string | null = null;
  let highestScore = 0;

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

    if (score >= threshold && score > highestScore) {
      highestScore = score;
      bestName = groupName;
    }
  }

  if (!bestName) {
    // Secondary fallback recovery pass for broken/phonetically garbled group names.
    let fallbackBestName: string | null = null;
    let fallbackBestScore = 0;
    let fallbackSecondScore = 0;

    for (const groupName of safeGroupNames) {
      const { score, threshold } = scoreFallbackPhrase(
        groupName,
        groupSubject,
        conversationalMode,
      );

      if (score < threshold) continue;

      if (score > fallbackBestScore) {
        if (fallbackBestName && fallbackBestName !== groupName) {
          fallbackSecondScore = fallbackBestScore;
        }

        fallbackBestScore = score;
        fallbackBestName = groupName;
      } else if (fallbackBestName && fallbackBestName !== groupName && score > fallbackSecondScore) {
        fallbackSecondScore = score;
      }
    }

    if (
      fallbackBestName &&
      !(
        fallbackSecondScore > 0 &&
        fallbackBestScore - fallbackSecondScore < FALLBACK_AMBIGUITY_MARGIN
      )
    ) {
      bestName = fallbackBestName;
    }
  }

  if (!bestName) return null;

  const members = segments.filter((segment) => segment.group?.trim() === bestName);

  if (members.length === 0) return null;

  return {
    groupName: bestName,
    members,
  };
}

type ResolvedVoicePlan =
  | {
      kind: "custom";
      command: CustomVoiceCommandItem;
      batchActions: Array<{ targetPin: string; actionOn: boolean }>;
      skippedPins: string[];
    }
  | {
      kind: "segment";
      segment: VoiceSegmentItem;
      targetState: boolean;
    }
  | {
      kind: "group";
      groupName: string;
      members: VoiceSegmentItem[];
      targetState: boolean;
    }
  | {
      kind: "unmatched";
      reasonText: string;
    };

function resolveVoiceCommandPlan(
  rawTranscript: string,
  context: VoiceCommandExecutionContext,
  segmentsByPin: Map<string, VoiceSegmentItem>,
): ResolvedVoicePlan {
  const { voiceCommands = [], macros = [], segments = [] } = context;
  const cleanTranscript = normalizePersianVoice(rawTranscript);

  if (!cleanTranscript) {
    return {
      kind: "unmatched",
      reasonText: "صدایی دریافت نشد. دوباره تلاش کنید.",
    };
  }

  const matchedCustomCmd = findBestCustomVoiceCommand(
    cleanTranscript,
    voiceCommands,
    Boolean(context.conversationalMode),
  );

  if (matchedCustomCmd) {
    const { batchActions, skippedPins } = collectCustomCommandActions(
      matchedCustomCmd,
      macros,
      segmentsByPin,
    );

    return {
      kind: "custom",
      command: matchedCustomCmd,
      batchActions,
      skippedPins,
    };
  }

  const intent = extractSegmentIntent(cleanTranscript);

  if (intent.targetState !== null && intent.segmentName && context.safeGroupNames?.length) {
    const groupCandidate = findBestMatchingOutputGroup(
      segments,
      context.safeGroupNames,
      intent.segmentName,
      Boolean(context.conversationalMode),
    );

    if (groupCandidate) {
      return {
        kind: "group",
        groupName: groupCandidate.groupName,
        members: groupCandidate.members,
        targetState: intent.targetState,
      };
    }
  }

  if (intent.targetState !== null && intent.segmentName) {
    const bestSegment = findBestMatchingOutputSegment(
      segments,
      intent.segmentName,
      Boolean(context.conversationalMode),
    );

    if (bestSegment) {
      return {
        kind: "segment",
        segment: bestSegment,
        targetState: intent.targetState,
      };
    }
  }

  return {
    kind: "unmatched",
    reasonText: `فرمان «${rawTranscript}» شناسایی نشد.`,
  };
}

function applyResolvedVoicePlan(
  plan: ResolvedVoicePlan,
  context: VoiceCommandExecutionContext,
): VoiceCommandExecutionResult {
  const { onSetPinState, onBatchPinState } = context;

  if (plan.kind === "custom") {
    const { command, batchActions, skippedPins } = plan;

    if (batchActions.length === 0) {
      return {
        matched: true,
        matchedType: "custom",
        commandTitle: command.phrase,
        executedCount: 0,
        skippedCount: skippedPins.length,
        feedbackText: `فرمان «${command.phrase}» عملیات خروجی معتبری ندارد.`,
        feedbackType: "error",
      };
    }

    if (onBatchPinState) {
      onBatchPinState(batchActions);
    } else {
      for (let i = 0; i < batchActions.length; i++) {
        onSetPinState(batchActions[i].targetPin, batchActions[i].actionOn);
      }
    }

    const skipNote = skippedPins.length > 0 ? ` (${skippedPins.length} پایه غیرمجاز نادیده گرفته شد)` : "";

    return {
      matched: true,
      matchedType: "custom",
      commandTitle: command.phrase,
      executedCount: batchActions.length,
      skippedCount: skippedPins.length,
      feedbackText: `فرمان «${command.phrase}» اجرا شد${skipNote}.`,
      feedbackType: "success",
    };
  }

  if (plan.kind === "segment") {
    const { segment, targetState } = plan;
    const actionLabel = targetState ? "روشن" : "خاموش";

    if (!validateEsp32Pin(segment.pin, "output").isValid) {
      return {
        matched: true,
        matchedType: "segment",
        commandTitle: `${segment.title} ${actionLabel}`,
        executedCount: 0,
        skippedCount: 1,
        feedbackText: `پایه ${segment.pin} (${segment.title}) مجاز به تغییر وضعیت نیست.`,
        feedbackType: "error",
      };
    }

    onSetPinState(segment.pin, targetState);

    return {
      matched: true,
      matchedType: "segment",
      commandTitle: `${segment.title} ${actionLabel}`,
      executedCount: 1,
      feedbackText: `«${segment.title}» ${actionLabel} شد.`,
      feedbackType: "success",
    };
  }

  if (plan.kind === "group") {
    const { groupName, members, targetState } = plan;
    const actionLabel = targetState ? "روشن" : "خاموش";
    const actions: Array<{ targetPin: string; actionOn: boolean }> = [];

    for (const member of members) {
      if (
        member.pin &&
        !isReadOnlyInputType(member.type) &&
        member.type !== "placeholder" &&
        validateEsp32Pin(member.pin, "output").isValid
      ) {
        actions.push({ targetPin: member.pin, actionOn: targetState });
      }
    }

    if (actions.length === 0) {
      return {
        matched: true,
        matchedType: "group",
        commandTitle: `${groupName} ${actionLabel}`,
        executedCount: 0,
        feedbackText: `گروه «${groupName}» خروجی مجاز ندارد.`,
        feedbackType: "error",
      };
    }

    if (onBatchPinState) {
      onBatchPinState(actions);
    } else {
      for (const action of actions) {
        onSetPinState(action.targetPin, action.actionOn);
      }
    }

    return {
      matched: true,
      matchedType: "group",
      commandTitle: `${groupName} ${actionLabel}`,
      executedCount: actions.length,
      feedbackText: `گروه «${groupName}» ${actionLabel} شد.`,
      feedbackType: "success",
    };
  }

  return {
    matched: false,
    feedbackText: plan.reasonText,
    feedbackType: "error",
  };
}

/**
 * Matches and executes a single spoken Persian transcript against custom commands, groups, or segments.
 */
export function executeVoiceCommand(
  rawTranscript: string,
  context: VoiceCommandExecutionContext,
): VoiceCommandExecutionResult {
  const segmentsByPin = new Map<string, VoiceSegmentItem>();

  for (let i = 0; i < context.segments.length; i++) {
    const seg = context.segments[i];

    if (seg.pin) segmentsByPin.set(seg.pin, seg);
  }

  const plan = resolveVoiceCommandPlan(rawTranscript, context, segmentsByPin);

  return applyResolvedVoicePlan(plan, context);
}

/**
 * Ranks N-best ASR hypotheses so actionable device matches outrank generic noise.
 */
export function sortVoiceCommandCandidates(
  candidates: ReadonlyArray<string>,
  context: Omit<VoiceCommandExecutionContext, "onSetPinState" | "onBatchPinState">,
): string[] {
  const uniqueCandidates: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < candidates.length; i++) {
    const trimmed = candidates[i].replace(/\s+/g, " ").trim();

    if (!trimmed) continue;

    const key = normalizePersianVoice(trimmed) || trimmed.toLowerCase();

    if (seen.has(key)) continue;

    seen.add(key);
    uniqueCandidates.push(trimmed);
  }

  if (uniqueCandidates.length <= 1) return uniqueCandidates;

  const segmentsByPin = new Map<string, VoiceSegmentItem>();

  for (let i = 0; i < context.segments.length; i++) {
    const seg = context.segments[i];

    if (seg.pin) segmentsByPin.set(seg.pin, seg);
  }

  const evalContext: VoiceCommandExecutionContext = {
    ...context,
    onSetPinState: () => {},
  };

  const actionable: string[] = [];
  const other: string[] = [];

  for (let i = 0; i < uniqueCandidates.length; i++) {
    const cand = uniqueCandidates[i];
    const plan = resolveVoiceCommandPlan(cand, evalContext, segmentsByPin);

    if (plan.kind === "custom" || plan.kind === "segment" || plan.kind === "group") {
      actionable.push(cand);
    } else {
      other.push(cand);
    }
  }

  return [...actionable, ...other];
}

/**
 * Evaluates multiple N-best ASR candidate transcripts in confidence order and executes the first actionable match.
 */
export function executeVoiceCommandFromCandidates(
  candidates: ReadonlyArray<string>,
  context: VoiceCommandExecutionContext,
): VoiceCommandExecutionResult {
  const uniqueCandidates: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < candidates.length; i++) {
    const trimmed = candidates[i].replace(/\s+/g, " ").trim();

    if (!trimmed) continue;

    const key = normalizePersianVoice(trimmed) || trimmed.toLowerCase();

    if (seen.has(key)) continue;

    seen.add(key);
    uniqueCandidates.push(trimmed);
  }

  if (uniqueCandidates.length === 0) {
    return {
      matched: false,
      feedbackText: "صدایی دریافت نشد. دوباره تلاش کنید.",
      feedbackType: "error",
    };
  }

  const segmentsByPin = new Map<string, VoiceSegmentItem>();

  for (let i = 0; i < context.segments.length; i++) {
    const seg = context.segments[i];

    if (seg.pin) segmentsByPin.set(seg.pin, seg);
  }

  let bestActionable: Extract<ResolvedVoicePlan, { kind: "custom" | "segment" | "group" }> | null =
    null;

  let primaryPlan: ResolvedVoicePlan | null = null;

  for (let i = 0; i < uniqueCandidates.length; i++) {
    const plan = resolveVoiceCommandPlan(uniqueCandidates[i], context, segmentsByPin);

    if (i === 0) primaryPlan = plan;

    if (plan.kind === "custom" || plan.kind === "segment" || plan.kind === "group") {
      bestActionable = plan;
      break;
    }
  }

  if (bestActionable) {
    return applyResolvedVoicePlan(bestActionable, context);
  }

  return applyResolvedVoicePlan(
    primaryPlan ?? {
      kind: "unmatched",
      reasonText: `فرمان «${uniqueCandidates[0]}» شناسایی نشد.`,
    },
    context,
  );
}
