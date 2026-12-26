import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DASHBOARD_FONTS,
  DEFAULT_DASHBOARD_FONT,
  getDashboardFontFamilyCss,
  resolveDashboardBodyScale,
  resolveDashboardFontId,
  resolveDashboardHeadingScale,
} from "../lib/fonts.ts";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);
const fontAsset = (fontPath) => path.join(workspaceRoot, "public", fontPath.replace(/^\//, ""));

const EXPECTED_WEIGHTS = {
  kalameh: [300, 400, 500, 600, 700, 900],
  pinar: [300, 400, 500, 600, 700],
  shabnam: [100, 300, 400, 500, 700],
  vazir: [100, 300, 400, 500, 700],
};

describe("dashboard font registry", () => {
  it("offers exactly the five bundled families with Dana as the default", () => {
    assert.deepEqual(
      DASHBOARD_FONTS.map((font) => font.id),
      ["dana", "kalameh", "pinar", "shabnam", "vazir"],
    );
    assert.equal(DEFAULT_DASHBOARD_FONT, "dana");
    assert.equal(DASHBOARD_FONTS.find((font) => font.isDefault)?.id, "dana");
    assert.equal(resolveDashboardFontId("kalameh"), "kalameh");
    assert.equal(resolveDashboardFontId("unknown-font"), "dana");
  });

  it("validates persisted typography scales before applying them", () => {
    assert.equal(resolveDashboardHeadingScale(1.12), 1.12);
    assert.equal(resolveDashboardHeadingScale(2), 1.22);
    assert.equal(resolveDashboardHeadingScale(0.1), 0.88);
    assert.equal(resolveDashboardHeadingScale("1.1"), 1);
    assert.equal(resolveDashboardHeadingScale(null), 1);

    assert.equal(resolveDashboardBodyScale(1.08), 1.08);
    assert.equal(resolveDashboardBodyScale(0.2), 0.9);
    assert.equal(resolveDashboardBodyScale(2), 1.18);
    assert.equal(resolveDashboardBodyScale("1.1"), 1);
    assert.equal(resolveDashboardBodyScale(undefined), 1);
  });

  it("never references an external or Google-hosted font", () => {
    for (const font of DASHBOARD_FONTS) {
      assert.equal(font.googleFontsHref, undefined);
      assert.doesNotMatch(font.cssFamily, /fonts\.googleapis|https?:\/\//);
    }
  });

  it("registers every real weight of every non-default family", () => {
    for (const [id, weights] of Object.entries(EXPECTED_WEIGHTS)) {
      const font = DASHBOARD_FONTS.find((entry) => entry.id === id);
      const registered = [...new Set((font?.localFiles ?? []).map((file) => file.weight))].sort(
        (a, b) => a - b,
      );

      assert.deepEqual(
        registered,
        [...weights].sort((a, b) => a - b),
        `${id} weight coverage`,
      );
      assert.ok(font?.fontFaceFamily, `${id} needs a FontFace family name`);
      assert.ok(font?.cssFamily.startsWith('"'), `${id} needs a quoted CSS family`);
    }
  });

  it("ships every declared weight as a real asset", () => {
    for (const font of DASHBOARD_FONTS) {
      for (const file of font.localFiles ?? []) {
        assert.ok(fs.existsSync(fontAsset(file.path)), `${font.id} is missing ${file.path}`);
      }
    }
  });

  it("keeps Dana on the next/font bundle instead of the runtime loader", () => {
    const dana = DASHBOARD_FONTS.find((font) => font.id === "dana");

    assert.equal(dana?.localFiles, undefined);
    assert.equal(dana?.cssFamily, "var(--font-dana)");
  });

  it("pairs Pinar's Persian build with its Latin companion", () => {
    const pinar = DASHBOARD_FONTS.find((font) => font.id === "pinar");

    assert.ok(pinar);
    const persianFiles = (pinar.localFiles ?? []).filter((file) => !file.family);
    const latinFiles = (pinar.localFiles ?? []).filter((file) => file.family);

    assert.deepEqual(
      persianFiles.map((file) => file.weight),
      [500, 700],
      "Pinar's Persian build only ships 500 and 700",
    );
    assert.deepEqual(
      latinFiles.map((file) => file.weight),
      [300, 400, 500, 600, 700],
      "the Latin companion must cover every weight the interface uses (400-700) plus the family's light end; 800 and 900 are never asked for",
    );
    assert.match(pinar.cssFamily, /"Pinar FD"/);
    assert.match(pinar.cssFamily, /"Pinar"/);
  });

  it("keeps the mono and technical readouts out of the switchable stack", () => {
    for (const font of DASHBOARD_FONTS) {
      if (font.id === DEFAULT_DASHBOARD_FONT) continue;

      const stack = getDashboardFontFamilyCss(font.id);

      assert.match(stack, /^"/, `${font.id} must lead with its CSS family`);
      assert.match(stack, /var\(--font-dana\)/, `${font.id} must fall back to Dana`);
      assert.doesNotMatch(stack, /--font-mono/);
    }
  });
});
