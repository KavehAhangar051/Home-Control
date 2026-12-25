#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const runGit = (args, options = {}) => execFileSync('git', args, { encoding: 'utf8', ...options });

function equal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function compareSemver(left, right) {
  const parse = (value) => {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value);
    if (!match) return null;
    return { major: +match[1], minor: +match[2], patch: +match[3], prerelease: match[4] ?? null };
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) throw new Error(`Cannot safely compare non-SemVer values: ${left} / ${right}`);
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  return a.prerelease.localeCompare(b.prerelease, 'en', { numeric: true });
}

function mergeJsonValue(base, ours, theirs, keyPath = '') {
  if (keyPath === 'legacyBaseline' && (!equal(ours, base) || !equal(theirs, base))) {
    throw new Error('The immutable legacy baseline changed; refusing automatic reconciliation.');
  }
  if (equal(ours, theirs)) return ours;
  if (equal(ours, base)) return theirs;
  if (equal(theirs, base)) return ours;

  const key = keyPath.split('.').at(-1);
  if (['version', 'dashboard', 'native'].includes(key) && typeof ours === 'string' && typeof theirs === 'string') {
    return compareSemver(ours, theirs) >= 0 ? ours : theirs;
  }
  if (key === 'androidVersionCode' && Number.isSafeInteger(ours) && Number.isSafeInteger(theirs)) {
    return Math.max(ours, theirs);
  }

  const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (isRecord(base) && isRecord(ours) && isRecord(theirs)) {
    const result = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)]);
    for (const childKey of keys) {
      const merged = mergeJsonValue(base[childKey], ours[childKey], theirs[childKey], keyPath ? `${keyPath}.${childKey}` : childKey);
      if (merged !== undefined) result[childKey] = merged;
    }
    return result;
  }

  throw new Error(`Conflicting JSON value at ${keyPath || '<root>'}; refusing to discard either side.`);
}

export function mergeJsonText(baseText, oursText, theirsText) {
  const base = JSON.parse(baseText);
  const ours = JSON.parse(oursText);
  const theirs = JSON.parse(theirsText);
  return `${JSON.stringify(mergeJsonValue(base, ours, theirs), null, 2)}\n`;
}

function parseChangelog(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections = new Map();
  let currentHeading = null;
  let current = [];
  let preamble = [];
  const flush = () => {
    if (currentHeading !== null) sections.set(currentHeading, current.join('\n').trimEnd());
  };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush();
      currentHeading = line.slice(3).trim();
      current = [line];
    } else if (currentHeading === null) {
      preamble.push(line);
    } else {
      current.push(line);
    }
  }
  flush();
  return { preamble: preamble.join('\n').trim(), sections };
}

function headingVersion(heading) {
  const match = /(?:Dashboard|Native)\s+(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i.exec(heading);
  return match?.[1] ?? null;
}

export function mergeChangelogText(baseText, oursText, theirsText) {
  const base = parseChangelog(baseText);
  const ours = parseChangelog(oursText);
  const theirs = parseChangelog(theirsText);
  const merged = new Map(base.sections);

  for (const [heading, body] of ours.sections) {
    const baseBody = base.sections.get(heading);
    const theirsBody = theirs.sections.get(heading);
    if (theirsBody !== undefined && theirsBody !== baseBody && body !== baseBody && body !== theirsBody) {
      throw new Error(`Both sides rewrote changelog section "${heading}" differently.`);
    }
    merged.set(heading, body);
  }
  for (const [heading, body] of theirs.sections) {
    const existing = merged.get(heading);
    const baseBody = base.sections.get(heading);
    if (existing !== undefined && existing !== body && existing !== baseBody && body !== baseBody) {
      throw new Error(`Both sides rewrote changelog section "${heading}" differently.`);
    }
    if (existing === undefined || existing === baseBody) merged.set(heading, body);
  }

  const order = [...ours.sections.keys()];
  for (const heading of theirs.sections.keys()) {
    if (order.includes(heading)) continue;
    const version = headingVersion(heading);
    const track = /^(Dashboard|Native)\s/.exec(heading)?.[1];
    if (!version || !track) {
      order.push(heading);
      continue;
    }
    const sameTrack = order
      .map((candidate, index) => ({ candidate, index, candidateTrack: /^(Dashboard|Native)\s/.exec(candidate)?.[1], candidateVersion: headingVersion(candidate) }))
      .filter((entry) => entry.candidateTrack === track && entry.candidateVersion);
    const firstOlder = sameTrack.find((entry) => compareSemver(entry.candidateVersion, version) < 0);
    const lastSameTrack = sameTrack.at(-1);
    const insertion = firstOlder?.index ?? (lastSameTrack ? lastSameTrack.index + 1 : order.length);
    order.splice(insertion, 0, heading);
  }
  const preamble = ours.preamble || theirs.preamble || base.preamble;
  return `${preamble ? `${preamble}\n\n` : ''}${order.map((heading) => merged.get(heading)).join('\n\n')}\n`;
}

function readStage(stage, file) {
  return runGit(['show', `:${stage}:${file}`]);
}

export async function resolveConflicts(prefix) {
  const unresolved = runGit(['diff', '--name-only', '--diff-filter=U']).trim().split('\n').filter(Boolean);
  const allowed = new Set([`${prefix}/package.json`, `${prefix}/version.json`, `${prefix}/CHANGELOG.md`]);
  const unsupported = unresolved.filter((file) => !allowed.has(file));
  if (unsupported.length) throw new Error(`Unsupported conflicts require manual review: ${unsupported.join(', ')}`);
  if (!unresolved.length) throw new Error('No unresolved files were found after the failed subtree merge.');

  for (const file of unresolved) {
    const base = readStage(1, file);
    const ours = readStage(2, file);
    const theirs = readStage(3, file);
    const content = file.endsWith('/CHANGELOG.md')
      ? mergeChangelogText(base, ours, theirs)
      : mergeJsonText(base, ours, theirs);
    await writeFile(file, content, 'utf8');
    runGit(['add', '--', file]);
    console.log(`[sync] Safely reconciled ${file} using three-way metadata merge.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prefix = process.argv[2];
  if (!prefix || prefix.startsWith('/') || prefix.includes('..')) {
    console.error('Usage: node scripts/resolve-subtree-conflicts.mjs <subtree-prefix>');
    process.exitCode = 2;
  } else {
    resolveConflicts(prefix).catch((error) => {
      console.error(`[sync] Automatic conflict resolution stopped: ${error.message}`);
      process.exitCode = 1;
    });
  }
}
