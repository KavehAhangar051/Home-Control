import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getFooterMacros, getMacrosForGroup } from "../features/iot/utils/macroGroupUtils.ts";
import { normalizeMacroRecord } from "../features/iot/utils/macroEngine.normalize.ts";

const macros = [
  { id: "footer", title: "Footer button", actions: [] },
  { id: "living", title: "Living room", group: "پذیرایی", actions: [] },
  { id: "kitchen", title: "Kitchen", group: "آشپزخانه", actions: [] },
  { id: "blank", title: "Blank group", group: "   ", actions: [] },
];

describe("custom button workspace placement", () => {
  it("keeps only unassigned buttons in the legacy footer", () => {
    assert.deepEqual(getFooterMacros(macros).map((macro) => macro.id), ["footer", "blank"]);
  });

  it("returns only buttons assigned to the requested workspace group", () => {
    assert.deepEqual(getMacrosForGroup(macros, "پذیرایی").map((macro) => macro.id), ["living"]);
  });

  it("preserves group placement when a macro crosses the config normalization boundary", () => {
    const normalized = normalizeMacroRecord({
      id: "living",
      title: "Living room",
      group: "  پذیرایی  ",
      actions: [],
    });

    assert.equal(normalized.group, "پذیرایی");
  });
});
