#!/usr/bin/env node
/**
 * Guards the dashboard's icon-pack contract.
 *
 * Every icon the dashboard renders goes through `createHugeIcon`, which routes
 * to whichever pack the user picked in preferences. A name that is missing from
 * a pack's registry silently falls back to the Hugeicons glyph, so the user sees
 * two drawing styles in one screen. This script fails the build when that gap
 * appears again, and when a component imports a pack directly instead of going
 * through the factory.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
/**
 * Two name universes render through this boundary: the dashboard chrome (factory
 * registrations) and the segment icon picker (its own per-pack registries).
 */
const DASHBOARD_PACKS = [
  {
    id: "lucide",
    file: "components/ui/dashboard-lucide-icons.ts",
    exportName: "LUCIDE_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "tabler",
    file: "components/ui/dashboard-tabler-icons.ts",
    exportName: "TABLER_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "phosphor",
    file: "components/ui/dashboard-phosphor-icons.ts",
    exportName: "PHOSPHOR_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "fontawesome",
    file: "components/ui/dashboard-fontawesome-icons.ts",
    exportName: "FONTAWESOME_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "pixelarticons",
    file: "components/ui/dashboard-pixelarticons-icons.ts",
    exportName: "PIXELARTICONS_ICONS_BY_HUGEICON_NAME",
  },
  { id: "inkbrush", file: "lib/koboyoInkbrushIcons.ts", exportName: "KOBYO_INKBRUSH_ICON_PATHS" },
  {
    id: "blockprint",
    file: "lib/koboyoBlockprintIcons.ts",
    exportName: "KOBYO_BLOCKPRINT_ICON_PATHS",
  },
  { id: "original", file: "lib/koboyoOriginalIcons.ts", exportName: "KOBYO_ORIGINAL_ICON_PATHS" },
  {
    id: "geometric",
    file: "lib/koboyoGeometricIcons.ts",
    exportName: "KOBYO_GEOMETRIC_ICON_PATHS",
  },
  { id: "stick", file: "lib/koboyoStickIcons.ts", exportName: "KOBYO_STICK_ICON_PATHS" },
  { id: "cartoon", file: "lib/koboyoCartoonIcons.ts", exportName: "KOBYO_CARTOON_ICON_PATHS" },
  { id: "solid", file: "lib/koboyoSolidIcons.ts", exportName: "KOBYO_SOLID_ICON_PATHS" },
  {
    id: "solar-linear",
    file: "components/ui/dashboard-solar-linear-icons.ts",
    exportName: "SOLAR_LINEAR_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-line-duotone",
    file: "components/ui/dashboard-solar-line-duotone-icons.ts",
    exportName: "SOLAR_LINE_DUOTONE_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-line-dual",
    file: "components/ui/dashboard-solar-line-dual-icons.ts",
    exportName: "SOLAR_LINE_DUAL_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-broken",
    file: "components/ui/dashboard-solar-broken-icons.ts",
    exportName: "SOLAR_BROKEN_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-outline",
    file: "components/ui/dashboard-solar-outline-icons.ts",
    exportName: "SOLAR_OUTLINE_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-bold",
    file: "components/ui/dashboard-solar-bold-icons.ts",
    exportName: "SOLAR_BOLD_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "solar-bold-duotone",
    file: "components/ui/dashboard-solar-bold-duotone-icons.ts",
    exportName: "SOLAR_BOLD_DUOTONE_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "sticker",
    file: "components/ui/dashboard-sticker-icons.ts",
    exportName: "STICKER_ICONS_BY_HUGEICON_NAME",
  },
  {
    id: "vadivam",
    file: "components/ui/dashboard-vadivam-icons.ts",
    exportName: "VADIVAM_ICONS_BY_HUGEICON_NAME",
  },
];

const SEGMENT_PACKS = [
  {
    id: "tabler",
    file: "features/iot/utils/tablerSegmentIcons.ts",
    exportName: "TABLER_SEGMENT_ICONS",
  },
  {
    id: "phosphor",
    file: "features/iot/utils/phosphorSegmentIcons.ts",
    exportName: "PHOSPHOR_SEGMENT_ICONS",
  },
  {
    id: "fontawesome",
    file: "features/iot/utils/fontawesomeSegmentIcons.ts",
    exportName: "FONTAWESOME_SEGMENT_ICONS",
  },
  {
    id: "pixelarticons",
    file: "features/iot/utils/pixelarticonsSegmentIcons.ts",
    exportName: "PIXELARTICONS_SEGMENT_ICONS",
  },
  { id: "inkbrush", file: "lib/koboyoInkbrushIcons.ts", exportName: "KOBYO_INKBRUSH_ICON_PATHS" },
  {
    id: "blockprint",
    file: "lib/koboyoBlockprintIcons.ts",
    exportName: "KOBYO_BLOCKPRINT_ICON_PATHS",
  },
  { id: "original", file: "lib/koboyoOriginalIcons.ts", exportName: "KOBYO_ORIGINAL_ICON_PATHS" },
  {
    id: "geometric",
    file: "lib/koboyoGeometricIcons.ts",
    exportName: "KOBYO_GEOMETRIC_ICON_PATHS",
  },
  { id: "stick", file: "lib/koboyoStickIcons.ts", exportName: "KOBYO_STICK_ICON_PATHS" },
  { id: "cartoon", file: "lib/koboyoCartoonIcons.ts", exportName: "KOBYO_CARTOON_ICON_PATHS" },
  { id: "solid", file: "lib/koboyoSolidIcons.ts", exportName: "KOBYO_SOLID_ICON_PATHS" },
  {
    id: "solar-linear",
    file: "features/iot/utils/solarLinearSegmentIcons.ts",
    exportName: "SOLAR_LINEAR_SEGMENT_ICONS",
  },
  {
    id: "solar-line-duotone",
    file: "features/iot/utils/solarLineDuotoneSegmentIcons.ts",
    exportName: "SOLAR_LINE_DUOTONE_SEGMENT_ICONS",
  },
  {
    id: "solar-line-dual",
    file: "features/iot/utils/solarLineDualSegmentIcons.ts",
    exportName: "SOLAR_LINE_DUAL_SEGMENT_ICONS",
  },
  {
    id: "solar-broken",
    file: "features/iot/utils/solarBrokenSegmentIcons.ts",
    exportName: "SOLAR_BROKEN_SEGMENT_ICONS",
  },
  {
    id: "solar-outline",
    file: "features/iot/utils/solarOutlineSegmentIcons.ts",
    exportName: "SOLAR_OUTLINE_SEGMENT_ICONS",
  },
  {
    id: "solar-bold",
    file: "features/iot/utils/solarBoldSegmentIcons.ts",
    exportName: "SOLAR_BOLD_SEGMENT_ICONS",
  },
  {
    id: "solar-bold-duotone",
    file: "features/iot/utils/solarBoldDuotoneSegmentIcons.ts",
    exportName: "SOLAR_BOLD_DUOTONE_SEGMENT_ICONS",
  },
  {
    id: "sticker",
    file: "features/iot/utils/stickerSegmentIcons.ts",
    exportName: "STICKER_SEGMENT_ICONS",
  },
  {
    id: "vadivam",
    file: "features/iot/utils/vadivamSegmentIcons.ts",
    exportName: "VADIVAM_SEGMENT_ICONS",
  },
];

/** Direct imports are only legal inside the registries that the factory reads. */
const ALLOWED_DIRECT_IMPORTERS = new Set([
  ...DASHBOARD_PACKS.map((pack) => pack.file),
  ...SEGMENT_PACKS.map((pack) => pack.file),
  // Registries the factory reads from: the Lucide-backed base set and the three
  // per-pack icon pickers (each one lists the glyphs of its own pack only).
  "components/ui/dashboard-direct-icons.tsx",
  "components/ui/dashboard-d2-icons.ts",
  "features/iot/utils/lucideSegmentIcons.ts",
  "features/iot/utils/d2SegmentIcons.ts",
  "features/iot/utils/tablerSegmentIcons.ts",
  "features/iot/utils/phosphorSegmentIcons.ts",
]);
const DIRECT_IMPORT_PATTERNS = [
  { pack: "lucide", pattern: /from\s+"lucide-react"/ },
  { pack: "tabler", pattern: /from\s+"@tabler\/icons-react"/ },
  { pack: "phosphor", pattern: /from\s+"@phosphor-icons\/react"/ },
  {
    pack: "fontawesome",
    pattern: /from\s+"@fortawesome\/free-(solid|regular|brands)-svg-icons"/,
  },
  { pack: "pixelarticons", pattern: /from\s+"pixelarticons\/react"/ },
  { pack: "d2", pattern: /from\s+"@icons-d2\/react(?:\/[^"]*)?"/ },
];
const SCAN_ROOTS = ["app", "components", "features", "lib"];

function read(relativePath) {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

/**
 * Collects the keys of an `{ ... }` object literal, handling both shorthand
 * entries (`Activity,`) and renamed ones (`Edit3: PenLine,`). Registry files are
 * machine-formatted with one entry per indented line, so a line walk is exact.
 */
function objectLiteralKeys(source, exportName) {
  const start = source.indexOf(exportName);
  if (start === -1) throw new Error(`export ${exportName} not found`);
  const lines = source.slice(source.indexOf("{", start)).split("\n");
  const keys = new Set();
  let depth = 0;
  for (const line of lines) {
    if (depth === 1) {
      const match = /^\s{2,4}([A-Za-z_$][\w$]*)\s*[,:]/.exec(line);
      if (match) keys.add(match[1]);
    }
    for (const char of line) {
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
    }
    if (depth <= 0) break;
  }
  return keys;
}

function segmentNames() {
  const source = read("features/iot/utils/lucideSegmentIcons.ts");
  const names = new Set();
  for (const match of source.matchAll(/^\s{2}([A-Za-z0-9_]+): wrapLucideSegmentIcon\(/gm)) {
    names.add(match[1]);
  }
  return names;
}

function registeredNames() {
  const groupDir = join(ROOT, "components/ui/hugeicons-groups");
  const names = new Set();
  const baseSource = read("components/ui/dashboard-direct-icons.tsx");
  for (const match of baseSource.matchAll(/wrap\(\s*[^,]+,\s*"([^"]+)"/g)) {
    names.add(match[1]);
  }
  for (const file of readdirSync(groupDir)) {
    if (!file.endsWith(".tsx")) continue;
    const source = readFileSync(join(groupDir, file), "utf8");
    for (const match of source.matchAll(/createHugeIcon\(\s*[^,]+,\s*"([^"]+)"/g)) {
      names.add(match[1]);
    }
    for (const match of source.matchAll(/"([^"]+)"\s*,\s*createHugeIcon\(/g)) {
      names.add(match[1]);
    }
  }
  return names;
}

function sourceFiles(dir, out = []) {
  for (const entry of readdirSync(join(ROOT, dir))) {
    const relative = `${dir}/${entry}`;
    const stats = statSync(join(ROOT, relative));
    if (stats.isDirectory()) sourceFiles(relative, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(relative);
  }
  return out;
}

const problems = [];
const universes = [
  {
    label: "dashboard",
    source: "createHugeIcon registrations",
    names: registeredNames(),
    packs: DASHBOARD_PACKS,
  },
  {
    label: "segment picker",
    source: "segment icon registries",
    names: segmentNames(),
    packs: SEGMENT_PACKS,
  },
];

for (const universe of universes) {
  if (universe.names.size === 0) {
    problems.push(`no ${universe.source} found — did the ${universe.label} icons move?`);
    continue;
  }

  for (const pack of universe.packs) {
    const keys = objectLiteralKeys(read(pack.file), pack.exportName);
    const missing = [...universe.names].filter((name) => !keys.has(name)).sort();
    if (missing.length > 0) {
      problems.push(
        `pack "${pack.id}" has no ${universe.label} glyph for: ${missing.join(", ")} (these would render in another pack)`,
      );
    }
  }
}

for (const dir of SCAN_ROOTS) {
  for (const file of sourceFiles(dir)) {
    if (ALLOWED_DIRECT_IMPORTERS.has(file)) continue;
    const source = read(file);
    for (const { pack, pattern } of DIRECT_IMPORT_PATTERNS) {
      if (pattern.test(source))
        problems.push(`${file} imports "${pack}" directly instead of the factory`);
    }
  }
}

if (problems.length > 0) {
  console.error("Icon-pack purity check failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  `Icon-pack purity OK: ${universes[0].names.size} dashboard icons and ${universes[1].names.size} segment icons resolve inside their packs, no direct pack imports.`,
);
