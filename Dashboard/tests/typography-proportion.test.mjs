import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { HEADING_CLASSES, HEADING_SCALE } from "./heading-scale.ts";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);
const readSource = (file) => fs.readFileSync(path.join(workspaceRoot, file), "utf8");
const globals = readSource("app/globals.css");

const LEADING_TOKENS = {
  "leading-none": 1,
  "leading-tight": 1.25,
  "leading-snug": 1.25,
  "leading-normal": 1.5,
  "leading-relaxed": 1.625,
};

function readUtility(name) {
  const match = globals.match(new RegExp(`@utility ${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
  return match?.[1] ?? "";
}

function readLeading(block) {
  const arbitrary = block.match(/leading-\[([0-9.]+)\]/);
  if (arbitrary) return Number(arbitrary[1]);

  const token = block.match(/\bleading-[a-z]+\b/);
  if (!token) return null;

  return LEADING_TOKENS[token[0]] ?? null;
}

describe("typographic proportion system", () => {
  it("declares the 1:2:3:4 vertical rhythm on the shared fluid unit", () => {
    const readMultiplier = (name) => {
      const match = globals.match(
        new RegExp(`--${name}: calc\\(([0-9]+) \\* var\\(--[a-z-]+\\)\\)`),
      );
      return match ? Number(match[1]) : null;
    };

    assert.equal(readMultiplier("rhythm-1"), 1);
    assert.equal(readMultiplier("rhythm-2"), 2);
    assert.equal(readMultiplier("rhythm-3"), 3);
    assert.equal(readMultiplier("rhythm-4"), 4);
    assert.match(globals, /--leading-body: 1\.6;/);
    assert.match(globals, /line-height: var\(--leading-body\);/);
  });

  it("keeps every heading inside the tight 1.25–1.35 band", () => {
    for (const entry of HEADING_SCALE) {
      const leading = readLeading(readUtility(entry.name));

      assert.ok(leading !== null, `${entry.name} must declare a line height`);
      assert.ok(
        leading >= 1.25 && leading <= 1.35,
        `${entry.name} line height ${leading} falls outside the heading band`,
      );
    }
  });

  it("declares the documented weight for every heading role", () => {
    for (const entry of HEADING_SCALE) {
      const block = readUtility(entry.name);
      const weightToken = entry.weight === 700 ? "font-bold" : "font-semibold";

      assert.ok(block.includes(weightToken), `${entry.name} must use ${weightToken}`);
      assert.ok(
        /\btext-(?:\[[^\]]+\]|[a-z0-9]+)\b/.test(block),
        `${entry.name} must declare a size`,
      );
    }
  });

  it("keeps the documented ladder inside the requested bands", () => {
    const bands = [
      [24, 32],
      [20, 24],
      [18, 20],
      [15, 16],
      [14, 15],
      [13, 13.5],
    ];

    HEADING_SCALE.forEach((entry, index) => {
      const [min, max] = bands[index];
      const [lower, upper] = entry.size.replace("px", "").split("–").map(Number);

      assert.ok(
        lower >= min && upper <= max,
        `${entry.name} (${entry.size}) must stay inside the ${min}–${max}px band`,
      );
    });
  });

  it("defines every heading role utility referenced by the contract", () => {
    for (const className of HEADING_CLASSES) {
      assert.ok(readUtility(className).length > 0, `missing ${className} utility body`);
    }
  });
});
