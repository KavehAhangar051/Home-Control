/**
 * Canonical heading scale for the dashboard.
 *
 * Every `<h1>`–`<h5>` in the product picks exactly one role from this file, so the
 * semantic level and the visual prominence never drift apart. Each role owns a
 * font size, a line height and a weight, and the ladder descends monotonically
 * (24–32px → 21–24px → 18–20px → 15–16px → 14–15px → 13–13.5px) across both
 * mobile and desktop viewports.
 *
 * | Role       | Levels        | Size        | Weight | Line height |
 * | ---------- | ------------- | ----------- | ------ | ----------- |
 * | page       | h1            | 24–32px     | 700    | 1.25        |
 * | hero       | h1, h2        | 21–24px     | 700    | 1.25        |
 * | panel      | h2            | 18–20px     | 600    | 1.3         |
 * | item       | h3, h4        | 15–16px     | 600    | 1.35        |
 * | group      | h2, h3        | 14–15px     | 600    | 1.35        |
 * | subgroup   | h4, h5, h6    | 13–13.5px   | 600    | 1.3         |
 *
 * Rules:
 * - One `<h1>` per rendered view (`page`, or `hero` on dialog-width guard/auth states).
 * - Level never skips: a child heading is at most one level below its ancestor.
 * - Home workspace group headers (Grid, Trellis, Canvas, Spatial) use `panel` on `<h2>`
 *   so group headings always remain larger than child card `<h3>` (`item`) headings.
 * - A compact internal cluster header (drawer/palette section) may take `group`
 *   on an `<h2>`/`<h3>`: the role names the size tier, the level keeps the outline.
 * - Never size a heading with an ad-hoc `text-*` utility.
 * - Line heights stay inside the 1.25–1.35 heading band; multi-line body copy uses
 *   the looser body leading instead of tightening headings.
 *
 * @public
 */
export const HEADING_ROLE = {
  page: "heading-page",
  hero: "heading-hero",
  panel: "heading-panel",
  item: "heading-item",
  group: "heading-group",
  subgroup: "heading-subgroup",
  eyebrow: "heading-eyebrow",
} as const;

/** Semantic level and visual prominence stay paired; the audit asserts the ladder. */
export interface HeadingScaleEntry {
  name: string;
  levels: ReadonlyArray<1 | 2 | 3 | 4 | 5 | 6>;
  size: string;
  weight: 600 | 700;
  leading: number;
}

/**
 * Ordered from the most prominent role to the least. Kept next to the runtime
 * constants so tests and docs read from one source.
 *
 * @public
 */
export const HEADING_SCALE: ReadonlyArray<HeadingScaleEntry> = [
  { name: HEADING_ROLE.page, levels: [1], size: "24–32px", weight: 700, leading: 1.25 },
  { name: HEADING_ROLE.hero, levels: [1, 2], size: "21–24px", weight: 700, leading: 1.25 },
  { name: HEADING_ROLE.panel, levels: [2], size: "18–20px", weight: 600, leading: 1.3 },
  { name: HEADING_ROLE.item, levels: [3, 4], size: "15–16px", weight: 600, leading: 1.35 },
  { name: HEADING_ROLE.group, levels: [2, 3], size: "14–15px", weight: 600, leading: 1.35 },
  { name: HEADING_ROLE.subgroup, levels: [4, 5, 6], size: "13–13.5px", weight: 600, leading: 1.3 },
];

/** Every role utility the stylesheet must define. */
export const HEADING_CLASSES: ReadonlyArray<string> = Object.values(HEADING_ROLE);
