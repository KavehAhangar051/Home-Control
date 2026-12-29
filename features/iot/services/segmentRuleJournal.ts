import type { Segment, SegmentRule } from "@/features/iot/hooks/store/types";
import { getActiveAuthUserSnapshot } from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { isJsonObject } from "@/lib/json";
import { getCloudflareWorkerUrl } from "./cloudflare/config";
import { isSegmentRuleActive, normalizeSegmentRule } from "./cloudflare/segmentRules";

interface SegmentRuleJournal {
  rules: Record<string, SegmentRule>;
}

export interface SegmentRuleEditInput {
  segmentId: string;
  rule: SegmentRule;
  adcResolution?: number | null;
}

function workerScope(localOnly = getActiveAuthUserSnapshot()?.localOnly === true): string {
  const endpointScope = localOnly ? "device-local" : encodeURIComponent(getCloudflareWorkerUrl());

  return `${STORAGE_KEYS.SEGMENT_RULES}:${endpointScope}:`;
}

/**
 * Returns the storage scope key for locally saved board segment rules,
 * isolated per Worker endpoint and authenticated user.
 */
export function segmentRuleScope(): string {
  const user = getActiveAuthUserSnapshot();

  return workerScope(user?.localOnly === true) + (user ? encodeURIComponent(user.id) : ":local");
}

// Storage failures must not let a refresh replace saved rules, even during auth hydration.
const volatileCopies = new Map<string, SegmentRuleJournal>();

function emptyNormalizedRule(): SegmentRule {
  return {
    highActions: [],
    lowActions: [],
    analogRanges: [],
    active: false,
  };
}

function canonicalizeRule(
  rule: SegmentRule | undefined | null,
  adcResolution?: number | null,
): SegmentRule {
  if (!rule) return emptyNormalizedRule();

  const normalized = normalizeSegmentRule(rule, adcResolution) ?? emptyNormalizedRule();

  return {
    highActions: normalized.highActions ?? [],
    lowActions: normalized.lowActions ?? [],
    analogRanges: normalized.analogRanges ?? [],
    active: isSegmentRuleActive(normalized),
  };
}

function areCanonicalRulesEqual(
  a: SegmentRule | undefined | null,
  b: SegmentRule | undefined | null,
  adcResolution?: number | null,
): boolean {
  const normA = canonicalizeRule(a, adcResolution);
  const normB = canonicalizeRule(b, adcResolution);

  return (
    JSON.stringify({
      highActions: normA.highActions,
      lowActions: normA.lowActions,
      analogRanges: normA.analogRanges,
    }) ===
    JSON.stringify({
      highActions: normB.highActions,
      lowActions: normB.lowActions,
      analogRanges: normB.analogRanges,
    })
  );
}

function parseJournalPayload(raw: string): SegmentRuleJournal | null {
  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed) || !isJsonObject(parsed["rules"])) return null;

    const rules: Record<string, SegmentRule> = {};

    for (const [segmentId, rawRule] of Object.entries(parsed["rules"])) {
      if (!segmentId || !isJsonObject(rawRule)) continue;

      // SAFETY: rawRule was checked as a plain JSON object; canonicalizeRule validates all nested fields.
      rules[segmentId] = canonicalizeRule(rawRule as SegmentRule);
    }

    return { rules };
  } catch {
    return null;
  }
}

function readScope(key: string): SegmentRuleJournal | null {
  const copy = volatileCopies.get(key);

  if (copy) return copy;

  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(key);

    if (!raw) return null;

    return parseJournalPayload(raw);
  } catch {
    return null;
  }
}

function writeJournal(journal: SegmentRuleJournal): boolean {
  const key = segmentRuleScope();
  const hasPending = Object.keys(journal.rules).length > 0;

  if (typeof window === "undefined") {
    if (hasPending) volatileCopies.set(key, journal);
    else volatileCopies.delete(key);

    return false;
  }

  try {
    if (hasPending) {
      window.localStorage.setItem(key, JSON.stringify(journal));
    } else {
      window.localStorage.removeItem(key);
    }

    volatileCopies.delete(key);

    return true;
  } catch {
    if (hasPending) volatileCopies.set(key, journal);
    else volatileCopies.delete(key);

    return false;
  }
}

/** Reads pending locally saved segment rules for the current auth/Worker scope. */
export function readSegmentRuleJournal(): SegmentRuleJournal | null {
  return readScope(segmentRuleScope());
}

/**
 * Synchronously persists saved segment rule edits into local storage so they survive
 * tab switches, reloads, offline periods, and eventually consistent Cloudflare KV reads.
 */
export function saveSegmentRuleEdits(edits: readonly SegmentRuleEditInput[]): boolean {
  if (edits.length === 0) return true;

  const existing = readSegmentRuleJournal();
  const nextRules: Record<string, SegmentRule> = existing ? { ...existing.rules } : {};

  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i];

    if (!edit || !edit.segmentId) continue;

    nextRules[edit.segmentId] = canonicalizeRule(edit.rule, edit.adcResolution);
  }

  return writeJournal({ rules: nextRules });
}

/**
 * Overlays pending local rule edits onto a cached segment list without retiring
 * pending entries (only an authoritative remote read may retire a pending edit).
 */
export function applyPendingSegmentRules(incoming: Segment[] | undefined): Segment[] {
  if (!Array.isArray(incoming)) return [];

  const journal = readSegmentRuleJournal();

  if (!journal || Object.keys(journal.rules).length === 0) return incoming;

  let changed = false;

  const next = incoming.map((segment) => {
    const pendingRule = journal.rules[segment.id];

    if (!pendingRule) return segment;

    changed = true;

    return {
      ...segment,
      rule: canonicalizeRule(pendingRule, segment.adcResolution),
    };
  });

  return changed ? next : incoming;
}

/**
 * Reconciles an incoming remote Worker segment list against locally persisted rule edits.
 * Only retires a pending rule when the remote response already matches the saved rule;
 * otherwise preserves the local rule so stale KV reads cannot revert user edits.
 */
export function reconcileSegmentRules(incoming: Segment[] | undefined): Segment[] {
  if (!Array.isArray(incoming)) return [];

  const journal = readSegmentRuleJournal();

  if (!journal || Object.keys(journal.rules).length === 0) return incoming;

  const incomingById = new Map(incoming.map((seg) => [seg.id, seg]));
  const remainingRules: Record<string, SegmentRule> = {};

  for (const [segmentId, editedRule] of Object.entries(journal.rules)) {
    const remoteSeg = incomingById.get(segmentId);

    if (!remoteSeg) continue;

    if (areCanonicalRulesEqual(remoteSeg.rule, editedRule, remoteSeg.adcResolution)) {
      continue;
    }

    remainingRules[segmentId] = editedRule;
  }

  const next = incoming.map((segment) => {
    const pendingRule = remainingRules[segment.id];

    if (!pendingRule) return segment;

    return {
      ...segment,
      rule: canonicalizeRule(pendingRule, segment.adcResolution),
    };
  });

  writeJournal({ rules: remainingRules });

  return next;
}
