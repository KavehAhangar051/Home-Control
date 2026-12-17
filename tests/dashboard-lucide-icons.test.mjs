import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Book, Car, Cast, Clapperboard, HousePlug, Tv, Video } from "lucide-react";
import { LUCIDE_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-lucide-icons.ts";

const GROUP_FILES = [
  "../components/ui/hugeicons-groups/controls.tsx",
  "../components/ui/hugeicons-groups/media.tsx",
  "../components/ui/hugeicons-groups/navigation.tsx",
  "../components/ui/hugeicons-groups/shell.tsx",
  "../components/ui/hugeicons-groups/welcome.tsx",
];

test("every shared Hugeicons group glyph has a Lucide equivalent", async () => {
  const names = new Set();

  for (const path of GROUP_FILES) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");

    for (const [, name] of source.matchAll(/createHugeIcon\([^\n]*?,\s*"([^"]+)"\)/g)) {
      names.add(name);
    }
  }

  assert.ok(names.size >= 50, `Expected to audit the shared glyph catalog, found ${names.size}`);

  const missing = [...names].filter((name) => !LUCIDE_ICONS_BY_HUGEICON_NAME[name]);
  assert.deepEqual(missing, [], `Missing Lucide equivalents: ${missing.join(", ")}`);
});

test("device and media topics use their own semantic Lucide glyphs", () => {
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Book, Book);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.HousePlug, HousePlug);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Video, Video);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Tv, Tv);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Car, Car);

  assert.notEqual(LUCIDE_ICONS_BY_HUGEICON_NAME.Video, Clapperboard);
  assert.notEqual(LUCIDE_ICONS_BY_HUGEICON_NAME.Tv, Cast);
});
