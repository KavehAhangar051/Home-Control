/**
 * Canonical heading scale for the dashboard.
 *
 * Every `<h1>`–`<h5>` in the product picks exactly one role from this file, so the
 * semantic level and the visual prominence never drift apart. Each role owns a
 * font size, a line height and a weight, and the ladder descends monotonically
 * (24–32px → 18–22px → 15–18px → 14–15px → 12–13.5px → 12px) with a ~1.25–1.4×
 * step between neighbouring roles.
 *
 * | Role       | Levels   | Size        | Weight |
 * | ---------- | -------- | ----------- | ------ |
 * | page       | h1       | 24–32px     | 700    |
 * | hero       | h2       | 18–22px     | 700    |
 * | panel      | h2       | 15–18px     | 600    |
 * | item       | h3, h4   | 14–15px     | 600    |
 * | group      | h2, h3   | 12–13.5px   | 600    |
 * | subgroup   | h4, h5   | 12px        | 600    |
 *
 * Rules:
 * - One `<h1>` per rendered view, always `page`.
 * - Level never skips: a child heading is at most one level below its ancestor.
 * - A compact container header (canvas group, palette section) may take `group`
 *   on an `<h2>`/`<h3>`: the role names the size tier, the level keeps the outline.
 * - Never size a heading with an ad-hoc `text-*` utility.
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
  levels: ReadonlyArray<1 | 2 | 3 | 4 | 5>;
  size: string;
  weight: 600 | 700;
}

/**
 * Ordered from the most prominent role to the least. Kept next to the runtime
 * constants so tests and docs read from one source.
 *
 * @public
 */
export const HEADING_SCALE: ReadonlyArray<HeadingScaleEntry> = [
  { name: HEADING_ROLE.page, levels: [1], size: "24–32px", weight: 700 },
  { name: HEADING_ROLE.hero, levels: [2], size: "18–22px", weight: 700 },
  { name: HEADING_ROLE.panel, levels: [2], size: "15–18px", weight: 600 },
  { name: HEADING_ROLE.item, levels: [3, 4], size: "14–15px", weight: 600 },
  { name: HEADING_ROLE.group, levels: [2, 3], size: "12–13.5px", weight: 600 },
  { name: HEADING_ROLE.subgroup, levels: [4, 5], size: "12px", weight: 600 },
];

/** Every role utility the stylesheet must define. */
export const HEADING_CLASSES: ReadonlyArray<string> = Object.values(HEADING_ROLE);
