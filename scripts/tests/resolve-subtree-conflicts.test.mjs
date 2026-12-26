import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeJsonText, mergeChangelogText } from '../resolve-subtree-conflicts.mjs';

test('merges disjoint package fields and keeps the highest package version', () => {
  const base = JSON.stringify({ version: '1.0.0', dependencies: { a: '1', b: '1' } });
  const parent = JSON.stringify({ version: '1.2.0', dependencies: { a: '2', b: '1' } });
  const child = JSON.stringify({ version: '1.1.0', dependencies: { a: '1', b: '2' } });
  assert.deepEqual(JSON.parse(mergeJsonText(base, parent, child)), {
    version: '1.2.0',
    dependencies: { a: '2', b: '2' },
  });
});

test('keeps highest product versions and Android version code', () => {
  const base = { dashboard: '1.0.0', native: '1.0.0', androidVersionCode: 10 };
  const parent = { ...base, dashboard: '1.2.0', androidVersionCode: 12 };
  const child = { ...base, dashboard: '1.1.0', native: '1.1.0', androidVersionCode: 11 };
  const result = JSON.parse(mergeJsonText(JSON.stringify(base), JSON.stringify(parent), JSON.stringify(child)));
  assert.equal(result.dashboard, '1.2.0');
  assert.equal(result.native, '1.1.0');
  assert.equal(result.androidVersionCode, 12);
});

test('fails closed when both sides change the same JSON field differently', () => {
  const base = { dependencies: { package: '1.0.0' } };
  const parent = { dependencies: { package: '2.0.0' } };
  const child = { dependencies: { package: '3.0.0' } };
  assert.throws(() => mergeJsonText(JSON.stringify(base), JSON.stringify(parent), JSON.stringify(child)), /Conflicting JSON value/);
});

test('retains both changelog entries and orders them within the release track', () => {
  const base = '## Dashboard 1.0.0 — Base\n\n- Base\n';
  const parent = '## Dashboard 1.2.0 — Parent\n\n- Parent change\n\n## Dashboard 1.0.0 — Base\n\n- Base\n';
  const child = '## Dashboard 1.1.0 — Child\n\n- Child change\n\n## Dashboard 1.0.0 — Base\n\n- Base\n';
  const result = mergeChangelogText(base, parent, child);
  assert.ok(result.indexOf('Dashboard 1.2.0') < result.indexOf('Dashboard 1.1.0'));
  assert.ok(result.indexOf('Dashboard 1.1.0') < result.indexOf('Dashboard 1.0.0'));
  assert.match(result, /Parent change/);
  assert.match(result, /Child change/);
  assert.equal((result.match(/Dashboard 1\.0\.0/g) ?? []).length, 1);
});

test('fails closed when both sides rewrite the same changelog section', () => {
  const base = '## Dashboard 1.0.0 — Base\n\n- Base\n';
  const parent = '## Dashboard 1.0.0 — Base\n\n- Parent rewrite\n';
  const child = '## Dashboard 1.0.0 — Base\n\n- Child rewrite\n';
  assert.throws(() => mergeChangelogText(base, parent, child), /rewrote changelog section/);
});

test('fails closed if either side changes the immutable legacy baseline', () => {
  const base = { dashboard: '1.0.0', legacyBaseline: { dashboard: '0.9.0' } };
  const parent = { ...base, dashboard: '1.1.0', legacyBaseline: { dashboard: '0.8.0' } };
  const child = { ...base, dashboard: '1.0.1' };
  assert.throws(() => mergeJsonText(JSON.stringify(base), JSON.stringify(parent), JSON.stringify(child)), /immutable legacy baseline/);
});
