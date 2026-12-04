import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getUtilityStyles } from "../features/iot/components/styles/utilityStyles.ts";

describe("optional fourth accent color cycle", () => {
  it("does not register or animate the cycle while the feature is disabled", () => {
    const css = getUtilityStyles({
      isDark: true,
      animationsEnabled: true,
      accent4CycleEnabled: false,
    });

    assert.doesNotMatch(css, /@property --accent4/);
    assert.doesNotMatch(css, /animation: accent4-color-cycle 12s/);
  });

  it("enables smooth color interpolation only when UI animations are allowed", () => {
    const css = getUtilityStyles({
      isDark: true,
      animationsEnabled: true,
      accent4CycleEnabled: true,
    });

    assert.match(css, /@property --accent4/);
    assert.match(css, /prefers-reduced-motion: no-preference/);
    assert.match(css, /animation: accent4-color-cycle 12s ease-in-out infinite/);
  });

  it("keeps the color cycle stopped when global UI animations are disabled", () => {
    const css = getUtilityStyles({
      isDark: true,
      animationsEnabled: false,
      accent4CycleEnabled: true,
    });

    assert.match(css, /@property --accent4/);
    assert.doesNotMatch(css, /animation: accent4-color-cycle 12s ease-in-out infinite/);
    assert.match(css, /animation: none !important/);
  });
});
