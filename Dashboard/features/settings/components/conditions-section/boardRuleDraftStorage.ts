import { type SegmentRule, segmentRuleScope } from "@/features/iot";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { isJsonObject } from "@/lib/json";
import type { ConditionFlowGraph } from "./conditionFlowGraph";

export interface StoredBoardRuleDraft {
  rule: SegmentRule;
  graph?: ConditionFlowGraph;
}

const volatileDraftCopies = new Map<string, ReadonlyMap<string, StoredBoardRuleDraft>>();

function getDraftStorageKey(): string {
  return `${STORAGE_KEYS.BOARD_WORKFLOW_DRAFTS}:${segmentRuleScope()}`;
}

function isValidDraftEntry(value: unknown): value is StoredBoardRuleDraft {
  if (!isJsonObject(value) || !isJsonObject(value["rule"])) return false;

  if (value["graph"] !== undefined) {
    if (
      !isJsonObject(value["graph"]) ||
      !Array.isArray(value["graph"]["nodes"]) ||
      !Array.isArray(value["graph"]["edges"])
    ) {
      return false;
    }
  }

  return true;
}

export function readStoredBoardRuleDrafts(): Map<string, StoredBoardRuleDraft> {
  const key = getDraftStorageKey();
  const volatile = volatileDraftCopies.get(key);

  if (volatile) return new Map(volatile);

  if (typeof window === "undefined") return new Map();

  try {
    const raw = window.localStorage.getItem(key);

    if (!raw) return new Map();

    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed)) return new Map();

    const entries: Array<[string, StoredBoardRuleDraft]> = [];

    for (const [segmentId, entry] of Object.entries(parsed)) {
      if (segmentId && isValidDraftEntry(entry)) {
        entries.push([segmentId, entry]);
      }
    }

    return new Map(entries);
  } catch {
    return new Map();
  }
}

export function writeStoredBoardRuleDrafts(
  drafts: ReadonlyMap<string, StoredBoardRuleDraft>,
): void {
  const key = getDraftStorageKey();
  const hasEntries = drafts.size > 0;

  if (typeof window === "undefined") {
    if (hasEntries) volatileDraftCopies.set(key, new Map(drafts));
    else volatileDraftCopies.delete(key);

    return;
  }

  try {
    if (hasEntries) {
      window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(drafts)));
    } else {
      window.localStorage.removeItem(key);
    }

    volatileDraftCopies.delete(key);
  } catch {
    if (hasEntries) volatileDraftCopies.set(key, new Map(drafts));
    else volatileDraftCopies.delete(key);
  }
}
