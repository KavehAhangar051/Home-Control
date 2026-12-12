import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DASHBOARD_FONTS,
  DEFAULT_DASHBOARD_FONT,
  getDashboardFontFamilyCss,
  resolveDashboardFontId,
} from "../lib/fonts.ts";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);

describe("dashboard font registry", () => {
  it("keeps Dana as the default and resolves the local Pinar variants", () => {
    assert.equal(DEFAULT_DASHBOARD_FONT, "dana");
    assert.equal(resolveDashboardFontId("pinar"), "pinar");
    assert.equal(resolveDashboardFontId("pinar-en"), "pinar-en");
    assert.equal(resolveDashboardFontId("missing-font"), "dana");
  });

  it("ships both Pinar weights and digit variants as local assets", () => {
    const localFonts = DASHBOARD_FONTS.filter((font) => font.localFiles?.length);

    assert.equal(localFonts.length, 2);
    assert.deepEqual(
      localFonts.map((font) => font.id),
      ["pinar", "pinar-en"],
    );

    for (const font of localFonts) {
      assert.ok(font.fontFaceFamily, `${font.id} needs a FontFace family name`);
      assert.ok(font.cssFamily.startsWith('"'), `${font.id} needs a quoted CSS family`);
      assert.deepEqual(
        font.localFiles?.map((file) => file.weight),
        [500, 700],
        `${font.id} must ship 500 and 700 weights`,
      );

      for (const file of font.localFiles ?? []) {
        const absolutePath = path.join(workspaceRoot, "public", file.path.replace(/^\//, ""));
        assert.ok(fs.existsSync(absolutePath), `${font.id} is missing ${file.path}`);
      }
    }
  });

  it("keeps the two Pinar digit variants on distinct font families", () => {
    const pinar = DASHBOARD_FONTS.find((font) => font.id === "pinar");
    const pinarEn = DASHBOARD_FONTS.find((font) => font.id === "pinar-en");

    assert.ok(pinar && pinarEn);
    assert.notEqual(pinar.cssFamily, pinarEn.cssFamily);
    assert.notEqual(pinar.fontFaceFamily, pinarEn.fontFaceFamily);
  });

  it("builds a Dana fallback stack for every non-default font", () => {
    for (const font of DASHBOARD_FONTS) {
      if (font.id === DEFAULT_DASHBOARD_FONT) continue;

      const stack = getDashboardFontFamilyCss(font.id);

      assert.match(stack, /^"/, `${font.id} must lead with its CSS family`);
      assert.match(stack, /var\(--font-dana\)/, `${font.id} must fall back to Dana`);
    }
  });
});
