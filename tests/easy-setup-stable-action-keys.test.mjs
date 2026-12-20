import assert from "node:assert/strict";
import { it } from "node:test";
import { withStableActionEntries } from "../features/easy-setup/model/stableActionEntries.ts";

it("creates stable unique keys for distinct and duplicate actions without using array positions", () => {
  const actions = [
    { targetPin: "5", actionOn: true },
    { targetPin: "5", actionOn: true },
    { targetMacro: "macro-1", actionOn: false },
  ];

  const first = withStableActionEntries(actions);
  const second = withStableActionEntries(actions.map((action) => ({ ...action })));

  assert.equal(new Set(first.map((entry) => entry.key)).size, actions.length);
  assert.deepEqual(
    first.map((entry) => entry.key),
    second.map((entry) => entry.key),
  );
  assert.deepEqual(first.map((entry) => entry.index), [0, 1, 2]);
  assert.notEqual(
    first[0].key,
    withStableActionEntries([{ targetPin: "5", actionOn: false }])[0].key,
  );
});
