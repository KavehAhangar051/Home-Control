import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DASHBOARD_THEME_IDS,
  DASHBOARD_THEME_OPTIONS,
  DEFAULT_DASHBOARD_THEME,
  PERSONA_PLACE_OPTIONS,
  getDashboardThemeOption,
  getPersonaRecommendation,
  resolveDashboardThemeId,
  resolvePersonaPlace,
} from "../components/motion/dashboard-themes.ts";

describe("dashboard theme engine registry", () => {
  it("ships exactly the two structural themes with normal as the default", () => {
    assert.deepEqual(DASHBOARD_THEME_IDS, ["normal", "pixel"]);
    assert.equal(DEFAULT_DASHBOARD_THEME, "normal");
    assert.deepEqual(
      DASHBOARD_THEME_OPTIONS.map((theme) => theme.id),
      ["normal", "pixel"],
    );
    assert.equal(DASHBOARD_THEME_OPTIONS.find((theme) => theme.isDefault)?.id, "normal");
  });

  it("resolves only known theme ids, falling back to the default", () => {
    assert.equal(resolveDashboardThemeId("normal"), "normal");
    assert.equal(resolveDashboardThemeId("pixel"), "pixel");
    assert.equal(resolveDashboardThemeId(" PIXEL "), "pixel");
    assert.equal(resolveDashboardThemeId("unknown"), "normal");
    assert.equal(resolveDashboardThemeId(""), "normal");
    assert.equal(resolveDashboardThemeId(undefined), "normal");
    assert.equal(resolveDashboardThemeId(null), "normal");
  });

  it("resolves known persona places and clears anything unknown", () => {
    assert.equal(resolvePersonaPlace("home"), "home");
    assert.equal(resolvePersonaPlace("gaming-room"), "gaming-room");
    assert.equal(resolvePersonaPlace("game-net"), "game-net");
    assert.equal(resolvePersonaPlace("workshop"), "workshop");
    assert.equal(resolvePersonaPlace("greenhouse"), "greenhouse");
    assert.equal(resolvePersonaPlace("office"), "office");
    assert.equal(resolvePersonaPlace("other"), "other");
    assert.equal(resolvePersonaPlace("  HOME "), "home");
    assert.equal(resolvePersonaPlace("swim-pool"), "");
    assert.equal(resolvePersonaPlace(""), "");
    assert.equal(resolvePersonaPlace(undefined), "");
    assert.equal(resolvePersonaPlace(null), "");
  });

  it("maps every place to a known theme recommendation", () => {
    for (const place of PERSONA_PLACE_OPTIONS) {
      const recommended = getPersonaRecommendation(place.id);

      assert.ok(recommended, `place ${place.id} must have a recommendation`);
      assert.ok(
        DASHBOARD_THEME_IDS.includes(recommended),
        `recommendation ${recommended} for ${place.id} must be a known theme`,
      );
      assert.equal(getPersonaRecommendation(place.id), place.recommendedTheme);
    }
  });

  it("recommends the pixel theme for gaming-related places", () => {
    assert.equal(getPersonaRecommendation("gaming-room"), "pixel");
    assert.equal(getPersonaRecommendation("game-net"), "pixel");
  });

  it("recommends the normal theme for non-gaming places", () => {
    for (const id of ["home", "workshop", "greenhouse", "office", "other"]) {
      assert.equal(getPersonaRecommendation(id), "normal", `place ${id}`);
    }
  });

  it("returns null for empty or unknown personas", () => {
    assert.equal(getPersonaRecommendation(""), null);
    assert.equal(getPersonaRecommendation(undefined), null);
    assert.equal(getPersonaRecommendation("unknown-place"), null);
  });

  it("exposes the full theme metadata for every theme id", () => {
    for (const theme of DASHBOARD_THEME_OPTIONS) {
      const resolved = getDashboardThemeOption(theme.id);

      assert.equal(resolved.id, theme.id);
      assert.ok(resolved.title.length > 0);
      assert.ok(resolved.description.length > 0);
    }
  });
});
