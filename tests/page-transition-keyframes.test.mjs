import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  PAGE_TRANSITION_EFFECTS,
  buildPageTransitionEntranceKeyframes,
  getPageTransitionEntranceEasing,
  mapViewportOriginToContainer,
} from "../components/animate-ui/primitives/effects/page-transition-keyframes.ts";
import { CSS_EASE_DRAWER, CSS_EASE_OUT } from "../lib/ease.ts";

describe("Page transition WAAPI presets", () => {
  it("scopes snapshot capture to the workspace without affecting the theme reveal", () => {
    const css = readFileSync(new URL("../styles/view-transitions.css", import.meta.url), "utf8");

    assert.match(
      css,
      /html\[data-page-transition-scope="workspace-page"\]:not\(\[data-beui-vt\]\)\s*\{\s*view-transition-name:\s*none;/,
    );
    assert.match(
      css,
      /html\[data-page-transition="flow"\]::view-transition-old\(workspace-page\)[^{]*\{[^}]*animation-name:\s*pt-flow-out;/,
    );
    assert.match(
      css,
      /html\[data-page-transition="flow"\]::view-transition-new\(workspace-page\)[^{]*\{[^}]*animation-name:\s*pt-flow-in;/,
    );
  });

  it("provides an entrance animation for every configured preset", () => {
    assert.equal(PAGE_TRANSITION_EFFECTS.length, 10);

    for (const effect of PAGE_TRANSITION_EFFECTS) {
      const frames = buildPageTransitionEntranceKeyframes(effect, "forward", false);
      assert.ok(frames.length >= 2, effect);
      assert.ok(frames[0] && frames[frames.length - 1], effect);
    }
  });

  it("keeps flow direction consistent with RTL and back navigation", () => {
    const ltrForward = buildPageTransitionEntranceKeyframes("flow", "forward", false);
    const rtlForward = buildPageTransitionEntranceKeyframes("flow", "forward", true);
    const ltrBack = buildPageTransitionEntranceKeyframes("flow", "back", false);

    assert.match(String(ltrForward[0].transform), /26px/);
    assert.match(String(rtlForward[0].transform), /-26px/);
    assert.match(String(ltrBack[0].transform), /-26px/);
  });

  it("preserves the selected clip-path and easing presets", () => {
    const iris = buildPageTransitionEntranceKeyframes("iris", "forward", false, { x: 24, y: 70 });
    const bands = buildPageTransitionEntranceKeyframes("bands", "forward", false);
    const slide = getPageTransitionEntranceEasing("slide");
    const flow = getPageTransitionEntranceEasing("flow");

    assert.match(String(iris[0].clipPath), /24% 70%/);
    assert.equal(bands.length, 3);
    assert.equal(bands[1].offset, 0.5);
    assert.equal(slide, CSS_EASE_DRAWER);
    assert.equal(flow, CSS_EASE_OUT);
  });

  it("maps viewport pointer coordinates into the local transition container", () => {
    const localOrigin = mapViewportOriginToContainer(
      { x: 25, y: 60 },
      { width: 1200, height: 900 },
      { left: 100, top: 150, width: 800, height: 600 },
    );

    assert.deepEqual(localOrigin, { x: 25, y: 65 });

    const clampedOrigin = mapViewportOriginToContainer(
      { x: 100, y: 100 },
      { width: 1200, height: 900 },
      { left: 100, top: 150, width: 800, height: 600 },
    );

    assert.deepEqual(clampedOrigin, { x: 100, y: 100 });
  });

  it("uses the native stack preset easing in the WAAPI fallback", () => {
    assert.equal(getPageTransitionEntranceEasing("stack"), "cubic-bezier(0.32, 0.72, 0, 1)");
  });
});
