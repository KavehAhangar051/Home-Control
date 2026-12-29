/** Search and ranking helpers for the emoji picker, isolated from the UI. */
export type EmojiPickerSearchItem = {
  id: string;
  emoji: string;
  label: string;
  tags: string[];
  shortcodes: string[];
  skins?: string[];
  src?: string;
};

type SearchIndex = {
  label: string;
  words: string[];
  tags: string[];
  shortcodes: string[];
};

/**
 * The narrowing state kept between keystrokes of one ASCII query.
 *
 * Matched *indices* are cached rather than matched items: the cache is keyed by the caller's
 * emoji array, and indices stay valid — and correctly typed — for whatever item type that array
 * holds (`searchEmojis` is generic over the picker's item shape).
 */
type SearchCursor = { terms: string[]; matchedIndices: number[] };

const SEARCH_SPLIT_RE = /[\s:,-]+/;
const QUERY_COLON_RE = /:/g;
const QUERY_SPACE_RE = /\s+/;
const VS16_RE = /\uFE0F/g;
const searchIndexCache = new WeakMap<EmojiPickerSearchItem, SearchIndex>();
const searchCursorCache = new WeakMap<EmojiPickerSearchItem[], SearchCursor>();
const BUCKET_SEARCH_THRESHOLD = 4096;

/* Accents drop, and hiragana reads as katakana, so ねこ finds ネコ. */
const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) + 0x60));

/** Ignore emoji variation selectors when comparing picked and searched values. */
export const bare = (text: string) => (text.includes("\uFE0F") ? text.replace(VS16_RE, "") : text);

export function getEmojiValue(emoji: EmojiPickerSearchItem, skinTone = 0): string {
  if (emoji.src) return `:${emoji.shortcodes[0] ?? emoji.id}:`;

  return (skinTone > 0 && emoji.skins?.[skinTone - 1]) || emoji.emoji;
}

function searchIndexOf(emoji: EmojiPickerSearchItem) {
  let index = searchIndexCache.get(emoji);

  if (!index) {
    const label = fold(emoji.label);
    index = {
      label,
      words: label.split(SEARCH_SPLIT_RE).filter(Boolean),
      tags: emoji.tags.map(fold),
      shortcodes: emoji.shortcodes.map(fold),
    };
    searchIndexCache.set(emoji, index);
  }

  return index;
}

/* Exact fields outrank prefixes; names and shortcodes outrank keywords. */
function scoreTerm(index: SearchIndex, term: string) {
  let best = index.label === term ? 100 : 0;

  for (let item = 0; item < index.shortcodes.length; item += 1) {
    const code = index.shortcodes[item];
    if (code === undefined) continue;

    if (code === term) return 100;

    if (code.startsWith(term)) {
      if (80 > best) best = 80;
    } else if (code.includes(term) && 30 > best) best = 30;
  }

  if (best < 75 && index.label.startsWith(term)) best = 75;

  if (best < 70) {
    for (let wordIndex = 0; wordIndex < index.words.length; wordIndex += 1) {
      if (index.words[wordIndex]?.startsWith(term)) {
        best = 70;
        break;
      }
    }
  }

  if (best < 60) {
    for (let tagIndex = 0; tagIndex < index.tags.length; tagIndex += 1) {
      const tag = index.tags[tagIndex];
      if (tag === undefined) continue;

      if (tag === term) {
        best = 60;
        break;
      }

      if (tag.startsWith(term)) best = Math.max(best, 50);
      else if (tag.includes(term)) best = Math.max(best, 20);
    }
  }

  if (best === 0 && index.label.includes(term)) best = 35;

  return best;
}

function hasNonAsciiChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 127) return true;
  }

  return false;
}

export function isEmojiBareMatch(emoji: EmojiPickerSearchItem, targetBare: string) {
  if (bare(getEmojiValue(emoji)) === targetBare) return true;

  for (const skin of emoji.skins ?? []) {
    if (bare(skin) === targetBare) return true;
  }

  return false;
}

function canNarrow(previous: SearchCursor | undefined, terms: string[]) {
  if (!previous || previous.terms.length === 0 || terms.length < previous.terms.length) {
    return false;
  }

  for (let index = 0; index < previous.terms.length; index += 1) {
    const previousTerm = previous.terms[index];
    const nextTerm = terms[index];

    if (previousTerm === undefined || nextTerm === undefined || !nextTerm.startsWith(previousTerm)) {
      return false;
    }

    if (index < previous.terms.length - 1 && nextTerm !== previousTerm) return false;
  }

  return true;
}

/**
 * Every query term must match a name, keyword, or shortcode. Prefix-extended
 * ASCII queries reuse the previous candidate set; ties still follow source order.
 */
export function searchEmojis<T extends EmojiPickerSearchItem>(
  emojis: T[],
  query: string,
  options: { limit?: number } = {},
): T[] {
  const rawTerms = fold(query).replace(QUERY_COLON_RE, " ").split(QUERY_SPACE_RE);
  const terms = rawTerms.filter(Boolean);

  if (terms.length === 0) {
    searchCursorCache.delete(emojis);

    return [];
  }

  const exact = query.trim();
  const asciiQuery = !hasNonAsciiChar(query);
  const checkExactEmoji = exact.length > 0 && !asciiQuery;
  const exactBare = checkExactEmoji ? bare(exact) : "";
  const previous = asciiQuery ? searchCursorCache.get(emojis) : undefined;
  const narrowed = canNarrow(previous, terms);
  const candidateIndices = narrowed && previous ? previous.matchedIndices : null;
  const sourceLength = candidateIndices ? candidateIndices.length : emojis.length;
  const useBuckets = sourceLength > BUCKET_SEARCH_THRESHOLD;
  const canCache = asciiQuery && options.limit === undefined;
  const matchedIndices: number[] | null = canCache ? [] : null;
  const scored: Array<{ emoji: T; score: number; at: number }> = [];
  const buckets = useBuckets ? new Map<number, T[]>() : null;
  let matchCount = 0;

  for (let at = 0; at < sourceLength; at += 1) {
    const emojiIndex = candidateIndices ? candidateIndices[at] : at;
    if (emojiIndex === undefined) continue;
    const emoji = emojis[emojiIndex];
    if (!emoji) continue;
    let score = 0;

    if (checkExactEmoji && isEmojiBareMatch(emoji, exactBare)) {
      score = 1000;
    } else {
      const index = searchIndexOf(emoji);
      let matchesAllTerms = true;

      for (let termIndex = 0; termIndex < terms.length; termIndex += 1) {
        const term = terms[termIndex];
        if (term === undefined) continue;
        const termScore = scoreTerm(index, term);

        if (termScore === 0) {
          matchesAllTerms = false;
          break;
        }

        score += termScore;
      }

      if (!matchesAllTerms) continue;
    }

    matchCount += 1;
    matchedIndices?.push(emojiIndex);

    if (buckets) {
      const bucket = buckets.get(score);

      if (bucket) bucket.push(emoji);
      else buckets.set(score, [emoji]);
    } else {
      scored.push({ emoji, score, at });
    }
  }

  if (matchedIndices) searchCursorCache.set(emojis, { terms, matchedIndices });

  const limit = options.limit === undefined ? matchCount : Math.min(options.limit, matchCount);

  if (limit <= 0 || Number.isNaN(limit)) return [];

  const ranked: T[] = [];

  if (!buckets) {
    scored.sort((a, b) => b.score - a.score || a.at - b.at);

    for (let index = 0; index < scored.length && ranked.length < limit; index += 1) {
      const entry = scored[index];
      if (entry) ranked.push(entry.emoji);
    }

    return ranked;
  }

  const scores = [...buckets.keys()].sort((a, b) => b - a);

  for (const score of scores) {
    const bucket = buckets.get(score);

    if (!bucket) continue;

    for (const emoji of bucket) {
      if (ranked.length >= limit) return ranked;
      ranked.push(emoji);
    }
  }

  return ranked;
}
