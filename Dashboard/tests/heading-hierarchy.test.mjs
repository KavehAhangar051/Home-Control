import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { auditHeadings, extractHeadingTags } from "./heading-audit.ts";
import { HEADING_CLASSES, HEADING_ROLE, HEADING_SCALE } from "./heading-scale.ts";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);
const SOURCE_ROOTS = ["app", "components", "features"];
const SKIP_DIRECTORIES = new Set(["node_modules", ".next", "components/gauge"]);

function collectTsxFiles(relativeRoot, collected = []) {
  const absoluteRoot = path.join(workspaceRoot, relativeRoot);
  const entries = fs.readdirSync(absoluteRoot, { withFileTypes: true });

  for (const entry of entries) {
    const relativePath = path.posix.join(relativeRoot, entry.name);

    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name) || SKIP_DIRECTORIES.has(relativePath)) continue;

      collectTsxFiles(relativePath, collected);

      continue;
    }

    if (entry.name.endsWith(".tsx")) collected.push(relativePath);
  }

  return collected;
}

const SOURCE_FILES = SOURCE_ROOTS.flatMap((root) => collectTsxFiles(root)).sort();

const readSource = (file) => fs.readFileSync(path.join(workspaceRoot, file), "utf8");

describe("heading hierarchy contract", () => {
  it("declares every heading role in the stylesheet", () => {
    const css = readSource("app/globals.css");

    for (const className of HEADING_CLASSES) {
      assert.match(css, new RegExp(`@utility ${className}\\s*\\{`), `missing ${className}`);
    }
  });

  it("keeps the role ladder strictly descending", () => {
    const rank = new Map(HEADING_SCALE.map((entry, index) => [entry.name, index]));

    assert.equal(rank.get(HEADING_ROLE.page), 0);
    assert.ok(rank.get(HEADING_ROLE.hero) > rank.get(HEADING_ROLE.page));
    assert.ok(rank.get(HEADING_ROLE.panel) > rank.get(HEADING_ROLE.hero));
    assert.ok(rank.get(HEADING_ROLE.item) > rank.get(HEADING_ROLE.panel));
    assert.ok(rank.get(HEADING_ROLE.group) > rank.get(HEADING_ROLE.item));
    assert.ok(rank.get(HEADING_ROLE.subgroup) > rank.get(HEADING_ROLE.group));

    const lowerBound = (size) => Number.parseFloat(size);

    const upperBound = (size) =>
      Number.parseFloat(size.includes("–") ? size.slice(size.indexOf("–") + 1) : size);

    for (let index = 0; index < HEADING_SCALE.length - 1; index += 1) {
      const currentMin = lowerBound(HEADING_SCALE[index].size);
      const nextMin = lowerBound(HEADING_SCALE[index + 1].size);
      const currentMax = upperBound(HEADING_SCALE[index].size);
      const nextMax = upperBound(HEADING_SCALE[index + 1].size);

      assert.ok(
        currentMin > nextMin,
        `${HEADING_SCALE[index].name} mobile size must exceed ${HEADING_SCALE[index + 1].name}`,
      );
      assert.ok(
        currentMax > nextMax,
        `${HEADING_SCALE[index].name} desktop size must exceed ${HEADING_SCALE[index + 1].name}`,
      );
    }

    const panelEntry = HEADING_SCALE.find((entry) => entry.name === HEADING_ROLE.panel);
    const itemEntry = HEADING_SCALE.find((entry) => entry.name === HEADING_ROLE.item);
    const groupEntry = HEADING_SCALE.find((entry) => entry.name === HEADING_ROLE.group);
    const subgroupEntry = HEADING_SCALE.find((entry) => entry.name === HEADING_ROLE.subgroup);

    assert.ok(
      lowerBound(panelEntry.size) - lowerBound(itemEntry.size) >= 3,
      "heading-panel must exceed heading-item by at least 3px on mobile",
    );
    assert.ok(
      lowerBound(groupEntry.size) >= 13 && lowerBound(subgroupEntry.size) >= 13,
      "group and subgroup headings must remain larger than 12px form/body copy",
    );
  });

  it("extracts heading levels in reading order", () => {
    const tags = extractHeadingTags(
      [
        '<h1 className="heading-page">a</h1>',
        "<h2>b</h2>",
        '<h3 className="heading-item">c</h3>',
      ].join("\n"),
    );

    assert.deepEqual(
      tags.map((tag) => [tag.level, tag.line]),
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
    );
  });

  it("flags skipped levels, duplicate h1s and ad-hoc heading sizes", () => {
    const skipped = auditHeadings("fixture.tsx", "<h1>a</h1>\n<h3>b</h3>");
    assert.equal(skipped.violations[0].kind, "skipped-level");

    const duplicated = auditHeadings("fixture.tsx", "<h1>a</h1>\n<h1>b</h1>");
    assert.equal(duplicated.violations[0].kind, "multiple-h1");

    const adHoc = auditHeadings("fixture.tsx", '<h2 className="text-base font-bold">b</h2>');
    assert.equal(adHoc.violations[0].kind, "ad-hoc-size");

    const clean = auditHeadings(
      "fixture.tsx",
      '<h2 className="heading-panel">b</h2>\n<h3 className="heading-group">c</h3>',
    );

    assert.deepEqual(clean.violations, []);
  });

  it("keeps group headers above child cards and wraps download FAQ under an H2", () => {
    const groupHeaderFiles = [
      "features/iot/components/sortable-group/components/GroupHeader.tsx",
      "features/iot/components/trellis/TrellisGroupView.tsx",
      "features/iot/components/canvas/CanvasGroupNode.tsx",
      "features/iot/components/spatial/SpatialNodeHtml.tsx",
    ];

    for (const file of groupHeaderFiles) {
      const headings = extractHeadingTags(readSource(file));
      const groupHeading = headings.find((h) => h.level === 2);

      assert.ok(groupHeading, `${file} must render a group <h2>`);

      assert.match(
        groupHeading.className ?? "",
        /\bheading-panel\b/,
        `${file} group <h2> must use heading-panel`,
      );
    }

    const downloadSource = readSource("app/download/page.tsx");

    assert.match(downloadSource, /<h2[^>]*className="[^"]*\bheading-panel\b/);

    assert.ok(
      downloadSource.indexOf("<h2") < downloadSource.indexOf("<FaqPanel"),
      "download page must place a parent <h2> before <FaqPanel>",
    );
  });

  it("keeps every dashboard heading on a role utility with no skipped levels", () => {
    const reports = SOURCE_FILES.map((file) => auditHeadings(file, readSource(file)));

    const allViolations = reports.flatMap((report) =>
      report.violations.map((violation) => `${report.file}:${violation.line} ${violation.detail}`),
    );

    assert.deepEqual(allViolations, [], `heading violations:\n${allViolations.join("\n")}`);
  });
});
