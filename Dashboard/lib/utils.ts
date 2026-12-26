const DISPLAY_CLASSES = new Set([
  "block",
  "inline-block",
  "inline",
  "flex",
  "inline-flex",
  "grid",
  "inline-grid",
  "hidden",
]);

const FONT_WEIGHT_CLASSES = new Set([
  "font-thin",
  "font-extralight",
  "font-light",
  "font-normal",
  "font-medium",
  "font-semibold",
  "font-bold",
  "font-extrabold",
  "font-black",
]);

const FONT_FAMILY_CLASSES = new Set(["font-sans", "font-serif", "font-mono"]);

const TEXT_SIZE_CLASSES = new Set([
  "text-xs",
  "text-sm",
  "text-base",
  "text-lg",
  "text-xl",
  "text-2xl",
  "text-3xl",
  "text-4xl",
  "text-5xl",
  "text-fluid-xs",
  "text-fluid-sm",
  "text-fluid-base",
  "text-fluid-lg",
  "text-fluid-xl",
  "text-fluid-2xl",
  "text-fluid-3xl",
]);

const TEXT_ALIGN_CLASSES = new Set([
  "text-left",
  "text-center",
  "text-right",
  "text-justify",
  "text-start",
  "text-end",
]);

const BORDER_STYLE_CLASSES = new Set([
  "border-solid",
  "border-dashed",
  "border-dotted",
  "border-double",
  "border-hidden",
  "border-none",
]);

const BORDER_COLLAPSE_CLASSES = new Set(["border-collapse", "border-separate"]);

const ARBITRARY_TEXT_SIZE_REGEX = /^text-\[\d+(\.\d+)?(px|rem|em)\]/;
const ROUNDED_TOKEN_REGEX = /^rounded-(none|xs|sm|md|lg|xl|2xl|3xl|full|\[.+\])$/;
const BORDER_WIDTH_REGEX = /^border-[0248]$/;
const FLEX_DIR_REGEX = /^flex-(row|row-reverse|col|col-reverse)$/;
const BORDER_SIDE_PREFIX_REGEX = /^border-[trblxyse](-|$)/;
const RING_WIDTH_REGEX = /^ring(-[01248]|-inset|-\[\d+px\])?$/;

const PADDING_ALL_KEYS = ["p", "px", "py", "pt", "pb", "pl", "pr", "ps", "pe"] as const;
const PADDING_X_KEYS = ["px", "pl", "pr", "ps", "pe"] as const;
const PADDING_Y_KEYS = ["py", "pt", "pb"] as const;
const SIZE_CONFLICT_KEYS = ["size", "w", "h"] as const;

const CN_CACHE_MAX_SIZE = 768;
const cnMergeCache = new Map<string, string>();
const coreConflictGroupCache = new Map<string, string | null>();
const CORE_GROUP_CACHE_MAX_SIZE = 1024;

// Reusable synchronous scratch state for cn() merges (zero per-call Map/Array GC).
const scratchTokens: string[] = [];
const scratchGroupIndexMap = new Map<string, number>();

function isTextNonColorCore(core: string): boolean {
  return (
    core.startsWith("text-wrap") ||
    core.startsWith("text-balance") ||
    core.startsWith("text-pretty") ||
    core.startsWith("text-ellipsis") ||
    core.startsWith("text-clip")
  );
}

function computeConflictGroup(core: string): string | null {
  const firstCode = core.charCodeAt(0);

  // Fast first-character dispatch eliminates ~18 linear .startsWith() scans per class token.
  switch (firstCode) {
    case 98: {
      // 'b' -> block, bg-, border*
      if (core === "block") return "display";

      if (core.startsWith("bg-")) return "bg-color";

      if (core === "border" || (core.startsWith("border-") && BORDER_WIDTH_REGEX.test(core))) {
        return "border-w";
      }

      if (BORDER_STYLE_CLASSES.has(core)) return "border-style";

      if (BORDER_COLLAPSE_CLASSES.has(core)) return "border-collapse";

      if (
        core.startsWith("border-") &&
        !core.startsWith("border-spacing-") &&
        !BORDER_SIDE_PREFIX_REGEX.test(core)
      ) {
        return "border-color";
      }

      return null;
    }

    case 102: {
      // 'f' -> flex, flex-*, font-*
      if (core === "flex") return "display";

      if (FONT_WEIGHT_CLASSES.has(core)) return "font-weight";

      if (FONT_FAMILY_CLASSES.has(core)) return "font-family";

      if (core.startsWith("flex-") && FLEX_DIR_REGEX.test(core)) return "flex-dir";

      return null;
    }

    case 103: {
      // 'g' -> grid, gap-
      if (core === "grid") return "display";

      if (core.startsWith("gap-")) return "gap";

      return null;
    }

    case 104: {
      // 'h' -> hidden, h-
      if (core === "hidden") return "display";

      if (core.startsWith("h-")) return "h";

      return null;
    }

    case 105: {
      // 'i' -> inline*, items-
      if (DISPLAY_CLASSES.has(core)) return "display";

      if (core.startsWith("items-")) return "items";

      return null;
    }

    case 106: {
      // 'j' -> justify-
      return core.startsWith("justify-") ? "justify" : null;
    }

    case 108: {
      // 'l' -> leading-
      return core.startsWith("leading-") ? "leading" : null;
    }

    case 109: {
      // 'm' -> min-w-, max-w-, min-h-, max-h-
      if (core.startsWith("min-w-")) return "min-w";

      if (core.startsWith("max-w-")) return "max-w";

      if (core.startsWith("min-h-")) return "min-h";

      if (core.startsWith("max-h-")) return "max-h";

      return null;
    }

    case 112: {
      // 'p' -> ps-, pe-, pl-, pr-, pt-, pb-
      if (core.charCodeAt(2) !== 45) return null;

      const second = core.charCodeAt(1);

      if (second === 115) return "ps";

      if (second === 101) return "pe";

      if (second === 108) return "pl";

      if (second === 114) return "pr";

      if (second === 116) return "pt";

      if (second === 98) return "pb";

      return null;
    }

    case 114: {
      // 'r' -> rounded*, ring*
      if (core === "rounded" || (core.startsWith("rounded-") && ROUNDED_TOKEN_REGEX.test(core))) {
        return "rounded";
      }

      if (core === "ring" || (core.startsWith("ring-") && RING_WIDTH_REGEX.test(core))) {
        return "ring-w";
      }

      if (core.startsWith("ring-") && !core.startsWith("ring-offset-")) {
        return "ring-color";
      }

      return null;
    }

    case 115: {
      // 's' -> size-
      return core.startsWith("size-") ? "size" : null;
    }

    case 116: {
      // 't' -> text-*
      if (!core.startsWith("text-")) return null;

      if (
        TEXT_SIZE_CLASSES.has(core) ||
        (core.charCodeAt(5) === 91 && ARBITRARY_TEXT_SIZE_REGEX.test(core))
      ) {
        return "font-size";
      }

      if (TEXT_ALIGN_CLASSES.has(core)) return "text-align";

      if (!isTextNonColorCore(core)) return "text-color";

      return null;
    }

    case 119: {
      // 'w' -> w-, whitespace-
      if (core.startsWith("w-")) return "w";

      if (core.startsWith("whitespace-")) return "whitespace";

      return null;
    }

    default:
      return null;
  }
}

function getConflictGroup(core: string): string | null {
  const cached = coreConflictGroupCache.get(core);

  if (cached !== undefined) return cached;

  const group = computeConflictGroup(core);

  if (coreConflictGroupCache.size >= CORE_GROUP_CACHE_MAX_SIZE) {
    coreConflictGroupCache.clear();
  }

  coreConflictGroupCache.set(core, group);

  return group;
}

function clearConflictingGroups(
  result: string[],
  groupIndexMap: Map<string, number>,
  variantPrefix: string,
  keys: ReadonlyArray<string>,
  deleteFromMap = false,
): void {
  const hasPrefix = variantPrefix.length > 0;

  for (let k = 0; k < keys.length; k++) {
    const mapKey = hasPrefix ? `${variantPrefix}${keys[k]}` : keys[k];
    const prevIdx = groupIndexMap.get(mapKey);

    if (prevIdx !== undefined) {
      result[prevIdx] = "";

      if (deleteFromMap) {
        groupIndexMap.delete(mapKey);
      }
    }
  }
}

function mergeClassString(combined: string): string {
  scratchTokens.length = 0;
  scratchGroupIndexMap.clear();

  const len = combined.length;
  let i = 0;

  while (i < len) {
    while (i < len && combined.charCodeAt(i) <= 32) {
      i++;
    }

    if (i >= len) break;

    const tokenStart = i;

    while (i < len && combined.charCodeAt(i) > 32) {
      i++;
    }

    const token = combined.slice(tokenStart, i);
    const lastColon = token.lastIndexOf(":");
    const hasPrefix = lastColon >= 0;
    const variantPrefix = hasPrefix ? token.slice(0, lastColon + 1) : "";
    const core = hasPrefix ? token.slice(lastColon + 1) : token;
    const firstCode = core.charCodeAt(0);

    if (firstCode === 112) {
      // 'p' -> p-, px-, py-
      const coreLen = core.length;

      if (coreLen > 2 && core.charCodeAt(1) === 45) {
        clearConflictingGroups(
          scratchTokens,
          scratchGroupIndexMap,
          variantPrefix,
          PADDING_ALL_KEYS,
        );
        scratchGroupIndexMap.set(hasPrefix ? `${variantPrefix}p` : "p", scratchTokens.length);
        scratchTokens.push(token);
        continue;
      }

      if (coreLen > 3 && core.charCodeAt(2) === 45) {
        const secondCode = core.charCodeAt(1);

        if (secondCode === 120) {
          clearConflictingGroups(
            scratchTokens,
            scratchGroupIndexMap,
            variantPrefix,
            PADDING_X_KEYS,
          );
          scratchGroupIndexMap.set(hasPrefix ? `${variantPrefix}px` : "px", scratchTokens.length);
          scratchTokens.push(token);
          continue;
        }

        if (secondCode === 121) {
          clearConflictingGroups(
            scratchTokens,
            scratchGroupIndexMap,
            variantPrefix,
            PADDING_Y_KEYS,
          );
          scratchGroupIndexMap.set(hasPrefix ? `${variantPrefix}py` : "py", scratchTokens.length);
          scratchTokens.push(token);
          continue;
        }
      }
    } else if (firstCode === 115 && core.length > 5 && core.startsWith("size-")) {
      clearConflictingGroups(
        scratchTokens,
        scratchGroupIndexMap,
        variantPrefix,
        SIZE_CONFLICT_KEYS,
        true,
      );
      scratchGroupIndexMap.set(hasPrefix ? `${variantPrefix}size` : "size", scratchTokens.length);
      scratchTokens.push(token);
      continue;
    }

    const group = getConflictGroup(core);

    if (group !== null) {
      const key = hasPrefix ? `${variantPrefix}${group}` : group;
      const prevIdx = scratchGroupIndexMap.get(key);

      if (prevIdx !== undefined) {
        scratchTokens[prevIdx] = "";
      }

      scratchGroupIndexMap.set(key, scratchTokens.length);

      if (
        (group === "w" || group === "h") &&
        scratchGroupIndexMap.has(hasPrefix ? `${variantPrefix}w` : "w") &&
        scratchGroupIndexMap.has(hasPrefix ? `${variantPrefix}h` : "h")
      ) {
        const sizeKey = hasPrefix ? `${variantPrefix}size` : "size";
        const prevSizeIdx = scratchGroupIndexMap.get(sizeKey);

        if (prevSizeIdx !== undefined) {
          scratchTokens[prevSizeIdx] = "";
          scratchGroupIndexMap.delete(sizeKey);
        }
      }
    }

    scratchTokens.push(token);
  }

  let out = "";

  for (let t = 0; t < scratchTokens.length; t++) {
    const item = scratchTokens[t];

    if (item) {
      out = out ? `${out} ${item}` : item;
    }
  }

  return out;
}

export function cn(...inputs: Array<string | false | null | undefined>): string {
  const inputsLen = inputs.length;

  if (inputsLen === 0) return "";

  if (inputsLen === 1) {
    const single = inputs[0];

    if (!single) return "";

    if (single.indexOf(" ") === -1) return single;

    const cached = cnMergeCache.get(single);

    if (cached !== undefined) return cached;

    const merged = mergeClassString(single);

    if (cnMergeCache.size >= CN_CACHE_MAX_SIZE) {
      cnMergeCache.clear();
    }

    cnMergeCache.set(single, merged);

    return merged;
  }

  let combined = "";

  for (let a = 0; a < inputsLen; a++) {
    const input = inputs[a];

    if (input) {
      combined = combined ? `${combined} ${input}` : input;
    }
  }

  if (!combined) return "";

  if (combined.indexOf(" ") === -1) return combined;

  const cached = cnMergeCache.get(combined);

  if (cached !== undefined) return cached;

  const merged = mergeClassString(combined);

  if (cnMergeCache.size >= CN_CACHE_MAX_SIZE) {
    cnMergeCache.clear();
  }

  cnMergeCache.set(combined, merged);

  return merged;
}

/** Shared accessible keyboard focus ring classes backed by semantic design tokens. */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset";

/** Shared disabled interaction utility classes. */
export const disabled = "disabled:pointer-events-none disabled:opacity-50";

/**
 * Whether a caller-supplied class name declares a full-width control.
 *
 * Variant builders use this to relax the default `max-w-full`/nowrap constraints only for the
 * callers that asked for a full-width element, so the detection lives here once instead of in
 * every variant file.
 */
export function isFullWidthClassName(className: string | undefined): boolean {
  return className !== undefined && /\bw-full\b/.test(className);
}
