import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Book, Car, Cast, Clapperboard, HousePlug, Tv, Video } from "lucide-react";
import { LUCIDE_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-lucide-icons.ts";
import { PHOSPHOR_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-phosphor-icons.ts";
import { TABLER_ICONS_BY_HUGEICON_NAME } from "../components/ui/dashboard-tabler-icons.ts";
import { HUGEICONS_SEGMENT_ICONS } from "../features/iot/utils/hugeiconsSegmentIcons.tsx";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import { TABLER_SEGMENT_ICONS } from "../features/iot/utils/tablerSegmentIcons.ts";
import {
  DASHBOARD_ICON_STYLE_OPTIONS,
  DEFAULT_DASHBOARD_ICON_STYLE,
  resolveDashboardIconStyle,
} from "../lib/dashboardIconStyles.ts";

const GROUP_FILES = [
  "../components/ui/hugeicons-groups/controls.tsx",
  "../components/ui/hugeicons-groups/media.tsx",
  "../components/ui/hugeicons-groups/navigation.tsx",
  "../components/ui/hugeicons-groups/shell.tsx",
  "../components/ui/hugeicons-groups/welcome.tsx",
];

const OTHER_DASHBOARD_ICON_FILES = [
  "../features/settings/components/colors-section/DashboardThemeSection.tsx",
  "../features/settings/components/conditions-section/ConditionSegmentFiltersBar.tsx",
  "../features/settings/components/mqtt-section/MqttFormFields.tsx",
  "../features/settings/components/wifi-section/WifiPasswordInput.tsx",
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

test("every dashboard and IoT glyph has a local Koboyo Inkbrush SVG", async () => {
  const dashboardNames = new Set();

  for (const path of GROUP_FILES) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    for (const [, name] of source.matchAll(/createHugeIcon\([^\n]*?,\s*"([^"]+)"\)/g)) {
      dashboardNames.add(name);
    }
  }

  for (const path of OTHER_DASHBOARD_ICON_FILES) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    for (const [, name] of source.matchAll(/createHugeIcon\([^\n]*?,\s*"([^"]+)"\)/g)) {
      dashboardNames.add(name);
    }
  }

  const segmentSource = await readFile(
    new URL("../features/iot/utils/lucideSegmentIcons.ts", import.meta.url),
    "utf8",
  );
  const segmentNames = [
    ...segmentSource.matchAll(/^\s{2}([A-Za-z0-9]+): wrapLucideSegmentIcon\(/gm),
  ].map(([, name]) => name);
  const iconPaths = JSON.parse(
    await readFile(new URL("../lib/koboyoInkbrushIcons.json", import.meta.url), "utf8"),
  );
  const sourcePaths = JSON.parse(
    await readFile(new URL("../lib/koboyoInkbrushIconSources.json", import.meta.url), "utf8"),
  );
  const blockprintPaths = JSON.parse(
    await readFile(new URL("../lib/koboyoBlockprintIcons.json", import.meta.url), "utf8"),
  );
  const blockprintSourcePaths = JSON.parse(
    await readFile(new URL("../lib/koboyoBlockprintIconSources.json", import.meta.url), "utf8"),
  );
  const allNames = new Set([...dashboardNames, ...segmentNames]);

  assert.ok(allNames.size >= 250, `Unexpected Inkbrush catalog size: ${allNames.size}`);
  assert.deepEqual(
    [...allNames].filter((name) => !iconPaths[name]),
    [],
    "Every dashboard and segment glyph must resolve to a local Inkbrush SVG",
  );
  assert.deepEqual(
    [...allNames].filter((name) => !sourcePaths[name]?.sourcePath),
    [],
    "Every local Inkbrush glyph must record its selected source collection path",
  );
  assert.deepEqual(
    [...allNames].filter((name) => !blockprintPaths[name]),
    [],
    "Every dashboard and segment glyph must resolve to a local Blockprint SVG",
  );
  assert.deepEqual(
    [...allNames].filter((name) => !blockprintSourcePaths[name]?.sourcePath),
    [],
    "Every Blockprint glyph must record its selected source collection path",
  );
  for (const [label, records] of [
    ["Inkbrush", sourcePaths],
    ["Blockprint", blockprintSourcePaths],
  ]) {
    assert.deepEqual(
      [...allNames].filter(
        (name) =>
          !["exact", "closest-semantic-match"].includes(records[name]?.match) ||
          (records[name]?.match === "closest-semantic-match" && !records[name]?.note),
      ),
      [],
      `${label} non-exact matches must be explicitly identified and explained`,
    );
  }

  for (const name of allNames) {
    for (const paths of [iconPaths, blockprintPaths]) {
      const svg = await readFile(new URL(`../public${paths[name]}`, import.meta.url), "utf8");
      assert.match(svg, /<svg\b[^>]*\bfill="currentColor"/, `${name} should inherit the UI color`);
      assert.match(svg, /\bviewBox="[^"]+"/, `${name} needs a viewBox`);
      assert.doesNotMatch(svg, /<script\b|\bon\w+=|(?:href|src)="(?:https?:|javascript:|data:)/i);
    }
  }
});

test("all direct dashboard icon imports resolve through every selectable icon pack", async () => {
  const source = await readFile(
    new URL("../components/ui/dashboard-direct-icons.tsx", import.meta.url),
    "utf8",
  );
  const names = [...source.matchAll(/^export const \w+ = wrap\(\w+, "([^"]+)"\);$/gm)].map(
    ([, name]) => name,
  );
  const inkbrushPaths = JSON.parse(
    await readFile(new URL("../lib/koboyoInkbrushIcons.json", import.meta.url), "utf8"),
  );
  const blockprintPaths = JSON.parse(
    await readFile(new URL("../lib/koboyoBlockprintIcons.json", import.meta.url), "utf8"),
  );
  const pickerCatalog = await readFile(
    new URL("../features/iot/utils/iconCatalog.ts", import.meta.url),
    "utf8",
  );
  const missing = {
    Tabler: names.filter((name) => !TABLER_ICONS_BY_HUGEICON_NAME[name]),
    Phosphor: names.filter((name) => !PHOSPHOR_ICONS_BY_HUGEICON_NAME[name]),
    Hugeicons: names.filter((name) => !HUGEICONS_SEGMENT_ICONS[name]),
    Inkbrush: names.filter((name) => !inkbrushPaths[name]),
    Blockprint: names.filter((name) => !blockprintPaths[name]),
  };

  assert.ok(names.length >= 110, `Expected to audit all direct imports, found ${names.length}`);
  assert.match(source, /from "lucide-react";/, "Each direct wrapper retains its Lucide fallback");
  assert.deepEqual(missing, {
    Tabler: [],
    Phosphor: [],
    Hugeicons: [],
    Inkbrush: [],
    Blockprint: [],
  });
  const requiredPickerNames = ["Key", "Unlock", "Eye", "Home"];
  assert.deepEqual(
    requiredPickerNames.filter((name) => !inkbrushPaths[name] || !blockprintPaths[name]),
    [],
    "Key, unlock, presence sensor and home picker glyphs must remain visible in both Koboyo styles",
  );
  assert.ok(
    DASHBOARD_ICON_STYLE_OPTIONS.some((option) => option.id === "blockprint"),
    "Blockprint must appear as a selectable dashboard icon pack",
  );
  assert.deepEqual(
    requiredPickerNames.filter(
      (name) => !new RegExp(`entry\\(\\"[^\\"]+\\", \\"${name}\\"`).test(pickerCatalog),
    ),
    [],
    "Key, unlock, presence sensor and home must remain selectable in the segment icon picker",
  );
});

test("local Inkbrush mask rendering supports SVG boxes and the GitHub Pages base path", async () => {
  const renderer = await readFile(
    new URL("../components/ui/inkbrush-icon.tsx", import.meta.url),
    "utf8",
  );
  const nextConfig = await readFile(new URL("../next.config.ts", import.meta.url), "utf8");

  assert.match(renderer, /<span\b/);
  assert.match(renderer, /maskImage/);
  assert.match(renderer, /KOBYO_BLOCKPRINT_ICON_PATHS/);
  assert.match(renderer, /const KOBYO_MASK_SIZE = "92% 92%"/);
  assert.match(renderer, /maskSize: KOBYO_MASK_SIZE/);
  assert.match(renderer, /WebkitMaskSize: KOBYO_MASK_SIZE/);
  assert.match(renderer, /hasWidthClass/);
  assert.match(renderer, /hasHeightClass/);
  assert.match(renderer, /NEXT_PUBLIC_DASHBOARD_BASE_PATH/);
  assert.match(
    nextConfig,
    /NEXT_PUBLIC_DASHBOARD_BASE_PATH:[\s\S]*?process\.env\.GITHUB_PAGES === "true"/,
  );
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

test("dashboard icon styles persist safely including Blockprint", () => {
  assert.equal(resolveDashboardIconStyle("tabler"), "tabler");
  assert.equal(resolveDashboardIconStyle("lucide"), "lucide");
  assert.equal(resolveDashboardIconStyle("phosphor"), "phosphor");
  assert.equal(resolveDashboardIconStyle("inkbrush"), "inkbrush");
  assert.equal(resolveDashboardIconStyle("blockprint"), "blockprint");
  assert.equal(resolveDashboardIconStyle("hugeicons"), "hugeicons");
  assert.equal(resolveDashboardIconStyle("unknown"), DEFAULT_DASHBOARD_ICON_STYLE);
  assert.equal(resolveDashboardIconStyle(undefined), DEFAULT_DASHBOARD_ICON_STYLE);
  assert.equal(resolveDashboardIconStyle(null), DEFAULT_DASHBOARD_ICON_STYLE);
});

test("the schema-18 migration converts only pre-18 hugeicons, and leaves every other pack alone", () => {
  const migrate = usePreferencesStore.persist.getOptions().migrate;

  // Before schema 18 the default written to storage was hugeicons, so those rows become Phosphor once.
  assert.equal(migrate({ dashboardIconStyle: "hugeicons" }, 17).dashboardIconStyle, "phosphor");
  // Once the schema is 18, hugeicons is an explicit choice and must survive.
  assert.equal(migrate({ dashboardIconStyle: "hugeicons" }, 18).dashboardIconStyle, "hugeicons");
  assert.equal(migrate({ dashboardIconStyle: "tabler" }, 3).dashboardIconStyle, "tabler");
  assert.equal(migrate({ dashboardIconStyle: "blockprint" }, 18).dashboardIconStyle, "blockprint");
  assert.equal(migrate({}, 18).dashboardIconStyle, "phosphor");
});

test("Phosphor is the dashboard icon default", () => {
  assert.equal(DEFAULT_DASHBOARD_ICON_STYLE, "phosphor");

  const defaults = DASHBOARD_ICON_STYLE_OPTIONS.filter((option) => option.isDefault);

  assert.deepEqual(
    defaults.map((option) => option.id),
    ["phosphor"],
    "exactly one icon style is marked as the default",
  );

  const distinctPhosphorGlyphs = new Set(Object.values(PHOSPHOR_ICONS_BY_HUGEICON_NAME)).size;

  assert.ok(distinctPhosphorGlyphs > 0, "the Phosphor registry is populated");
});
