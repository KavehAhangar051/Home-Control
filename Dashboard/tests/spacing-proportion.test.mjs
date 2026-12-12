import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);
const readSource = (file) => fs.readFileSync(path.join(workspaceRoot, file), "utf8");
const globals = readSource("app/globals.css");

function readToken(name) {
  const match = globals.match(new RegExp(`--${name}:\\s*([\\s\\S]*?);`));
  return match?.[1]?.trim() ?? null;
}

function clampPixels(value) {
  const match = value?.match(/clamp\(([^,]+)/);
  if (!match) return null;
  const size = match[1].trim().replace(/rem$/, "");

  return Number(size) * 16;
}

describe("spacing and padding proportions", () => {
  it("keeps card insets at or below the page gutter", () => {
    const surface = clampPixels(readToken("surface-padding"));
    const surfaceLarge = clampPixels(readToken("surface-padding-lg"));
    const pageInset = clampPixels(readToken("page-inset"));

    assert.ok(surface >= 12 && surface <= 14, `surface padding ${surface}px outside 12–14px`);
    assert.ok(
      surfaceLarge >= 16 && surfaceLarge <= 20,
      `large padding ${surfaceLarge}px outside 16–20px`,
    );
    assert.ok(pageInset >= 16 && pageInset <= 20, `page inset ${pageInset}px outside 16–20px`);
    assert.ok(pageInset >= surfaceLarge, "page gutter must not be smaller than a card inset");
  });

  it("orders the nested rhythm group → segment gap → tile inset", () => {
    const segmentGap = clampPixels(readToken("segment-gap"));
    const surface = clampPixels(readToken("surface-padding"));

    assert.ok(segmentGap >= surface, "segment gap must be at least the tile inset");
    assert.ok(
      segmentGap < clampPixels(readToken("surface-padding-lg")),
      "segment gap must stay below the group inset",
    );
  });

  it("derives the mobile dock clearance from the dock height plus a 16px margin", () => {
    const dockHeight = readToken("mobile-dock-height");
    const clearance = readToken("workspace-dock-clearance");

    assert.match(dockHeight, /3\.5rem/);
    assert.match(clearance, /var\(--mobile-dock-height\)/);
    assert.match(clearance, /1\.5rem/, "dock bottom offset missing");
    assert.match(clearance, /1rem/, "16px safe margin missing");
    assert.match(clearance, /env\(safe-area-inset-bottom/);
  });

  it("widens the mobile gutter beyond the previous fluid-sm inset", () => {
    const gutter = globals.match(/@utility workspace-gutter\s*\{([\s\S]*?)\n\}/);
    const body = gutter?.[1] ?? "";

    assert.match(body, /--workspace-inset:\s*1rem;/);
    assert.ok(!body.includes("space-fluid-sm"), "legacy narrow gutter must not return");
  });

  it("removes negative-margin compensation around dynamic-height panels", () => {
    const files = [
      "features/dashboard/components/layout/WorkspaceSection.tsx",
      "features/iot/components/AutomationsDrawer/components/AutomationForm/index.tsx",
      "features/iot/components/modules-drawer/components/AddSegmentForm.tsx",
      "features/iot/components/modules-drawer/components/AddSegmentHardwareStep.tsx",
      "features/settings/components/colors-section/SliderStyleSection.tsx",
      "features/settings/components/macros-section/MacrosSection.tsx",
      "features/settings/components/wifi-section/WifiAccessPointCard.tsx",
      "features/settings/components/wifi-section/WifiNetworksSection.tsx",
      "features/settings/components/ota-section/OtaSection.tsx",
    ];

    for (const file of files) {
      assert.ok(!readSource(file).includes("-mx-"), `${file} still uses a negative margin`);
    }
  });
});
