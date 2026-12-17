import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Book, Car, Cast, Clapperboard, HousePlug, Tv, Video } from "lucide-react";
import { LUCIDE_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-lucide-icons.ts";
import { TABLER_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-tabler-icons.ts";
import { TABLER_SEGMENT_ICONS } from "../features/iot/utils/tablerSegmentIcons.ts";
import { resolveDashboardIconStyle } from "../lib/dashboardIconStyles.ts";

const GROUP_FILES = [
  "../components/ui/hugeicons-groups/controls.tsx",
  "../components/ui/hugeicons-groups/media.tsx",
  "../components/ui/hugeicons-groups/navigation.tsx",
  "../components/ui/hugeicons-groups/shell.tsx",
  "../components/ui/hugeicons-groups/welcome.tsx",
];

test("every shared Hugeicons group glyph has Lucide and Tabler equivalents", async () => {
  const names = new Set();

  for (const path of GROUP_FILES) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");

    for (const [, name] of source.matchAll(/createHugeIcon\([^\n]*?,\s*"([^"]+)"\)/g)) {
      names.add(name);
    }
  }

  assert.ok(names.size >= 50, `Expected to audit the shared glyph catalog, found ${names.size}`);

  const missingLucide = [...names].filter((name) => !LUCIDE_ICONS_BY_HUGEICON_NAME[name]);
  const missingTabler = [...names].filter((name) => !TABLER_ICONS_BY_HUGEICON_NAME[name]);

  assert.deepEqual(missingLucide, [], `Missing Lucide equivalents: ${missingLucide.join(", ")}`);
  assert.deepEqual(missingTabler, [], `Missing Tabler equivalents: ${missingTabler.join(", ")}`);
});

test("every selectable IoT component glyph has a Tabler counterpart", async () => {
  const source = await readFile(
    new URL("../features/iot/utils/lucideSegmentIcons.ts", import.meta.url),
    "utf8",
  );
  const names = [...source.matchAll(/^\s{2}([A-Za-z0-9]+): wrapLucideSegmentIcon\(/gm)].map(
    ([, name]) => name,
  );
  const missing = names.filter((name) => !TABLER_SEGMENT_ICONS[name]);

  assert.ok(names.length >= 200, `Unexpected IoT icon catalog size: ${names.length}`);
  assert.deepEqual(missing, [], `Missing Tabler IoT icons: ${missing.join(", ")}`);
});

test("device and media topics use their own semantic Lucide glyphs", () => {
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Book, Book);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.HousePlug, HousePlug);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Video, Video);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Tv, Tv);
  assert.equal(LUCIDE_ICONS_BY_HUGEICON_NAME.Car, Car);

  assert.notEqual(LUCIDE_ICONS_BY_HUGEICON_NAME.Video, Clapperboard);
  assert.notEqual(LUCIDE_ICONS_BY_HUGEICON_NAME.Tv, Cast);

  assert.notEqual(TABLER_ICONS_BY_HUGEICON_NAME.Book, TABLER_ICONS_BY_HUGEICON_NAME.Video);
  assert.notEqual(TABLER_ICONS_BY_HUGEICON_NAME.Tv, TABLER_ICONS_BY_HUGEICON_NAME.Car);
});

test("dashboard icon styles persist safely and retired Blockprint migrates", () => {
  assert.equal(resolveDashboardIconStyle("tabler"), "tabler");
  assert.equal(resolveDashboardIconStyle("lucide"), "lucide");
  assert.equal(resolveDashboardIconStyle("phosphor"), "phosphor");
  assert.equal(resolveDashboardIconStyle("inkbrush"), "inkbrush");
  assert.equal(resolveDashboardIconStyle("blockprint"), "lucide");
  assert.equal(resolveDashboardIconStyle("unknown"), "hugeicons");
});
