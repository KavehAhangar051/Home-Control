import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { DASHBOARD_THEME_PRESETS } from "../components/motion/theme-presets.ts";
import { computeThemeCssVariables } from "../features/iot/components/styles/themeStyles.ts";
import { getUtilityStyles } from "../features/iot/components/styles/utilityStyles.ts";

const DASHBOARD_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function relativeLuminance(hex) {
  const clean = hex.trim().replace(/^#/, "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);

  return (lighter + 0.05) / (darker + 0.05);
}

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
    assert.match(
      css,
      /animation: accent4-color-cycle var\(--motion-ambient-cycle, 30s\) linear infinite/,
    );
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

describe("accent4 contrast, caret-color, and high-contrast CSS tokens", () => {
  it("resolves WCAG AA (>= 4.5:1) accent4/foreground contrast in dark and light modes for all presets", () => {
    for (const preset of DASHBOARD_THEME_PRESETS) {
      for (const isDark of [true, false]) {
        const vars = computeThemeCssVariables({
          accent3: preset.accent3,
          accent4: preset.accent4,
          isDark,
          themePreset: preset.id,
        });

        const ratio = contrastRatio(vars["--accent4"], vars["--accent4-foreground"]);

        assert.ok(
          ratio >= 4.5,
          `Expected >= 4.5:1 for preset ${preset.id} (isDark=${isDark}), got ${ratio.toFixed(2)} (${vars["--accent4"]} / ${vars["--accent4-foreground"]})`,
        );
      }
    }

    const darkClassic = computeThemeCssVariables({
      accent3: "#E5E7EB",
      accent4: "#3B82F6",
      isDark: true,
      themePreset: "classic",
    });

    assert.equal(darkClassic["--accent4"], "#60a5fa");
    assert.equal(darkClassic["--accent4-foreground"], "#0f0f10");

    const lightClassic = computeThemeCssVariables({
      accent3: "#E5E7EB",
      accent4: "#3B82F6",
      isDark: false,
      themePreset: "classic",
    });

    assert.equal(lightClassic["--accent4"], "#2563eb");
    assert.equal(lightClassic["--accent4-foreground"], "#ffffff");
  });

  it("keeps globals.css caret-color aligned to --accent3, contrast-safe --accent4 defaults, and a single prefers-contrast block", () => {
    const globalsCss = readFileSync(resolve(DASHBOARD_ROOT, "app/globals.css"), "utf8");

    assert.match(globalsCss, /caret-color:\s*var\(--accent3\);/);
    assert.doesNotMatch(globalsCss, /caret-color:\s*var\(--accent4\);/);

    const contrastBlocks = globalsCss.match(/@media\s*\(prefers-contrast:\s*more\)/g) ?? [];

    assert.equal(contrastBlocks.length, 1);

    assert.match(globalsCss, /--accent4:\s*#60a5fa;\s*--accent4-foreground:\s*#0f0f10;/);
    assert.match(globalsCss, /--accent4:\s*#2563eb;\s*--accent4-foreground:\s*#ffffff;/);
  });

  it("separates mobile auxiliary-board action row, fixes Modules aria-label, and animates Modules & Automations tabs", () => {
    const workspaceSource = readFileSync(
      resolve(DASHBOARD_ROOT, "features/dashboard/components/layout/WorkspaceSection.tsx"),
      "utf8",
    );

    assert.match(workspaceSource, /ariaLabel="زیربخش‌های قطعات"/);
    assert.doesNotMatch(workspaceSource, /پالایه و ماژول‌ها/);
    assert.match(workspaceSource, /flex-col gap-fluid-xs md:flex-row md:items-center/);
    assert.match(workspaceSource, /min-h-11 w-full[\s\S]*?md:w-auto/);
    assert.match(workspaceSource, /<span>افزودن برد کمکی<\/span>/);
    assert.match(workspaceSource, /<AutoHeight deps=\{\[effectiveModulesTab\]\}/);
    assert.match(workspaceSource, /<AutoHeight deps=\{\[activeAutomationsTab\]\}/);
  });
});
