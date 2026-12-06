import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";

const readSource = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Dissolve progress steps hit-area containment", () => {
  it("keeps the bars variant's absolute step buttons inside its own host", () => {
    const source = readSource("components/dissolve/progress-steps.core.ts");
    const barsCss = source.match(/const BAR_CSS = `([\s\S]*?)`;/)?.[1];

    assert.ok(barsCss, "bars variant CSS must exist");

    const hostRule = barsCss.match(
      /:where\(\[data-dissolve="progress-steps"\]\[data-variant="bars"\]\)\s*\{([^}]*)\}/,
    )?.[1];

    assert.match(
      hostRule ?? "",
      /(?:^|;)\s*position:\s*relative\s*(?:;|$)/,
      "the bars host must establish a containing block for its absolute hit targets",
    );
    assert.match(
      barsCss,
      /:where\(\.dissolve-bars-hits\)\s*\{\s*position:\s*absolute;\s*inset:\s*0;/,
      "the test protects the full-host hit layer from escaping its progress-step host",
    );
  });
});
