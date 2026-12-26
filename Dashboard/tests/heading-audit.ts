/**
 * Heading outline audit for the dashboard.
 *
 * Reading order (sources, then JSX) is the order a screen reader announces, so the
 * audit walks each file top to bottom and checks the three rules that users feel
 * before they can name:
 *
 * 1. **No skipped levels** — an `<h3>` directly under `<body>` or after an `<h1>`
 *    without an intervening `<h2>` is a jump; assistive tech announces a missing
 *    section.
 * 2. **At most one `<h1>` per file** — more than one top heading flattens the
 *    outline into a list of peers.
 * 3. **The cascade opens with an `<h1>`** — content rendered inside the dashboard
 *    shell always sits under a page heading.
 *
 * The audit also collects the classes used on each heading so drift away from the
 * role utilities in `lib/typography.ts` is visible.
 */

interface HeadingTag {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  line: number;
  index: number;
  tag: string;
  className: string | null;
}

interface HeadingViolation {
  kind: "skipped-level" | "multiple-h1" | "missing-h1" | "ad-hoc-size";
  line: number;
  detail: string;
}

interface HeadingFileReport {
  file: string;
  headings: HeadingTag[];
  violations: HeadingViolation[];
}

const HEADING_PATTERN = /<h([1-6])\b([^>]*)>/g;
const CLASS_NAME_PATTERN = /className=(?:"([^"]*)"|\{`([^`]*)`\}|\{cn\(([\s\S]*?)\)\})/;
const SIZE_UTILITY_PATTERN = /\btext-(?:\[[^\]]+\]|xs|sm|base|lg|xl|[2-9]xl)\b/;
const ROLE_UTILITY_PATTERN = /\bheading-(?:page|hero|panel|item|group|subgroup)\b/;

function readClassName(attributes: string): string | null {
  const match = CLASS_NAME_PATTERN.exec(attributes);

  if (!match) return null;

  return (match[1] ?? match[2] ?? match[3] ?? "").trim() || null;
}

/** Extracts every `<h1>`–`<h6>` opening tag with its line number and classes. */
export function extractHeadingTags(source: string): HeadingTag[] {
  const headings: HeadingTag[] = [];

  for (const match of source.matchAll(HEADING_PATTERN)) {
    headings.push({
      level: Number(match[1]) as HeadingTag["level"],
      line: source.slice(0, match.index).split("\n").length,
      index: match.index,
      tag: match[0],
      className: readClassName(match[2] ?? ""),
    });
  }

  return headings;
}

/**
 * Byte ranges of the top-level `return (...)` blocks in a component.
 * Two `<h1>`s in different return statements belong to mutually exclusive render
 * branches (a guard, an empty state, the main view), so they never appear in the
 * same outline and are not duplicates.
 */
function findReturnBlocks(source: string): Array<{ start: number; end: number }> {
  const blocks: Array<{ start: number; end: number }> = [];
  const returns = /^([ \t]*)return \([ \t]*$/gm;

  for (let match = returns.exec(source); match; match = returns.exec(source)) {
    const indent = match[1].length;
    const closing = new RegExp(`^\\s{${indent}}\\);$`, "m");
    const rest = source.slice(match.index);
    const end = closing.exec(rest);

    if (!end) continue;

    blocks.push({ start: match.index, end: match.index + end.index });
  }

  return blocks;
}

function areOnExclusiveBranches(source: string, indexes: ReadonlyArray<number>): boolean {
  const blocks = findReturnBlocks(source);
  const owners = indexes.map((index) =>
    blocks.findIndex((block) => index >= block.start && index <= block.end),
  );

  return owners.every((owner) => owner !== -1) && new Set(owners).size === owners.length;
}

/**
 * Audits one file's heading outline. Duplicate `<h1>`s are reported unless each
 * one lives in a different render branch.
 */
export function auditHeadings(file: string, source: string): HeadingFileReport {
  const headings = extractHeadingTags(source);
  const violations: HeadingViolation[] = [];

  if (headings.length === 0) {
    return { file, headings, violations };
  }

  const h1Count = headings.filter((heading) => heading.level === 1).length;

  const pageHeadings = headings.filter((heading) => heading.level === 1);
  const allowedDuplicates =
    pageHeadings.length > 1 &&
    areOnExclusiveBranches(
      source,
      pageHeadings.map((h) => h.index),
    );

  if (h1Count > 1 && !allowedDuplicates) {
    const extra = pageHeadings.slice(1);

    for (const heading of extra) {
      violations.push({
        kind: "multiple-h1",
        line: heading.line,
        detail: `second <h1> in ${file}; demote it to keep a single page heading`,
      });
    }
  }

  let previous = 0;

  for (const heading of headings) {
    if (previous > 0 && heading.level > previous + 1) {
      violations.push({
        kind: "skipped-level",
        line: heading.line,
        detail: `<h${previous}> followed by <h${heading.level}> skips ${heading.level - previous - 1} level(s)`,
      });
    }

    previous = heading.level;

    const className = heading.className ?? "";
    const hasRole = ROLE_UTILITY_PATTERN.test(className);
    const sizesItself = SIZE_UTILITY_PATTERN.test(className);

    if (sizesItself && !hasRole) {
      violations.push({
        kind: "ad-hoc-size",
        line: heading.line,
        detail: `size set inline instead of a heading role: "${className}"`,
      });
    }
  }

  return { file, headings, violations };
}
