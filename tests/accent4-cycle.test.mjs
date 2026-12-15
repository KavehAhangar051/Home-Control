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
    assert.doesNotMatch(css, /animation: accent4-color-cycle 30s/);
  });

  it("animates one typed color token and derives alpha variants without extra animations", () => {
    const css = getUtilityStyles({
      isDark: true,
      animationsEnabled: true,
      accent4CycleEnabled: true,
    });

    assert.match(css, /@property --accent4/);
    assert.doesNotMatch(css, /@property --accent4-(?:foreground|transparent|medium|heavy)/);
    assert.match(css, /color-mix\(in srgb, var\(--accent4\) 8\.6%, transparent\)/);
    assert.match(
      css,
      /:root\[data-dashboard-motion="enabled"\]\[data-accent4-cycle-supported="true"\]/,
    );
    assert.match(css, /animation: accent4-color-cycle 30s linear infinite/);
    assert.match(css, /49\.1667%/);
    assert.match(css, /99\.1667%/);
    assert.match(css, /animation-play-state: paused !important/);
  });

  it("keeps the color cycle stopped when global UI animations are disabled", () => {
    const css = getUtilityStyles({
      isDark: true,
      animationsEnabled: false,
      accent4CycleEnabled: true,
    });

    assert.match(css, /@property --accent4/);
    assert.doesNotMatch(css, /animation: accent4-color-cycle/);
    assert.match(css, /animation: none !important/);
  });
});
