import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";

const readSource = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("Add component wizard final step availability", () => {
  it("keeps the name-and-group step available without a second lazy chunk request", () => {
    const source = readSource(
      "features/iot/components/modules-drawer/components/AddSegmentForm.tsx",
    );

    assert.match(
      source,
      /import AddSegmentDetailsStep from ["']\.\/AddSegmentDetailsStep["'];/,
      "the final step should be part of the already-loaded add form module",
    );
    assert.match(source, /<AddSegmentDetailsStep\s/);
    assert.doesNotMatch(
      source,
      /loadDetailsStep|LazyDetailsStep/,
      "the final step must not depend on a separately preloaded lazy module",
    );
  });
});
