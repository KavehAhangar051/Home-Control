export type ActivityCategory = "device" | "automation";

export type ActivityOutcome = "sent" | "failed" | "saved" | "received";

type LegacyActivityOutcome = "confirmed" | "acknowledged" | "state-only" | "timeout" | "mismatch";

type StoredActivityOutcome = ActivityOutcome | LegacyActivityOutcome;

type StoredActivityEntry = Omit<ActivityHistoryEntry, "outcome"> & { outcome: StoredActivityOutcome };

export interface ActivityHistoryEntry {
  id: string;
  timestamp: number;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  title: string;
  description: string;
}

export interface ActivityEventInput {
  category: ActivityCategory;
  outcome: ActivityOutcome;
  title: string;
  description: string;
}

const STORAGE_KEY = "home-control-activity-history-v1";
const MAX_HISTORY_ENTRIES = 200;
const EMPTY_HISTORY: readonly ActivityHistoryEntry[] = [];

let historySnapshot: readonly ActivityHistoryEntry[] = EMPTY_HISTORY;
let hasLoadedHistory = false;
let nextEventId = 0;
const listeners = new Set<() => void>();
let storageListenerCount = 0;

function isActivityEntry(value: unknown): value is StoredActivityEntry {
  if (!value || typeof value !== "object") return false;

  // SAFETY: The object is accepted only after every required field is checked below.
  const entry = value as Partial<StoredActivityEntry>;

  const validOutcomes: StoredActivityOutcome[] = [
    "confirmed",
    "acknowledged",
    "state-only",
    "sent",
    "failed",
    "timeout",
    "mismatch",
    "saved",
    "received",
  ];

  return (
    typeof entry.id === "string" &&
    typeof entry.timestamp === "number" &&
    Number.isSafeInteger(entry.timestamp) &&
    entry.timestamp > 0 &&
    entry.timestamp <= 8_640_000_000_000_000 &&
    (entry.category === "device" || entry.category === "automation") &&
    validOutcomes.some((outcome) => outcome === entry.outcome) &&
    typeof entry.title === "string" &&
    typeof entry.description === "string"
  );
}

function parseHistory(raw: string | null): readonly ActivityHistoryEntry[] {
  if (!raw) return EMPTY_HISTORY;

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return EMPTY_HISTORY;

    return parsed.filter(isActivityEntry).slice(0, MAX_HISTORY_ENTRIES).map((entry) => {
      const legacyFeedback =
        entry.outcome === "confirmed" ||
        entry.outcome === "acknowledged" ||
        entry.outcome === "state-only" ||
        entry.outcome === "timeout" ||
        entry.outcome === "mismatch";

      const outcome: ActivityOutcome = legacyFeedback
        ? "sent"
        : entry.outcome === "failed"
          ? "failed"
          : entry.outcome === "saved"
            ? "saved"
            : entry.outcome === "received"
              ? "received"
              : "sent";

      return {
        ...entry,
        outcome,
        title: entry.title.slice(0, 120),
        description: legacyFeedback
          ? `فرمان برای «${entry.title.slice(0, 120)}» ارسال شد.`
          : entry.description.slice(0, 240),
      };
    });
  } catch {
    return EMPTY_HISTORY;
  }
}

function loadHistory(): void {
  if (hasLoadedHistory || typeof window === "undefined") return;

  hasLoadedHistory = true;

  try {
    historySnapshot = parseHistory(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    historySnapshot = EMPTY_HISTORY;
  }
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

function handleStorageChange(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY && event.key !== null) return;

  historySnapshot = parseHistory(event.newValue);
  hasLoadedHistory = true;
  notifyListeners();
}

export function getActivityHistorySnapshot(): readonly ActivityHistoryEntry[] {
  loadHistory();

  return historySnapshot;
}

export function getActivityHistoryServerSnapshot(): readonly ActivityHistoryEntry[] {
  return EMPTY_HISTORY;
}

export function subscribeActivityHistory(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window !== "undefined") {
    storageListenerCount += 1;

    if (storageListenerCount === 1) {
      window.addEventListener("storage", handleStorageChange);
    }
  }

  return () => {
    listeners.delete(listener);

    if (typeof window !== "undefined") {
      storageListenerCount = Math.max(0, storageListenerCount - 1);

      if (storageListenerCount === 0) {
        window.removeEventListener("storage", handleStorageChange);
      }
    }
  };
}

export function appendActivityEvent(input: ActivityEventInput): void {
  if (typeof window === "undefined") return;

  loadHistory();


  const timestamp = Date.now();

  const entry: ActivityHistoryEntry = {
    id: `${timestamp}-${++nextEventId}`,
    timestamp,
    category: input.category,
    outcome: input.outcome,
    title: input.title.slice(0, 120),
    description: input.description.slice(0, 240),
  };

  historySnapshot = [entry, ...historySnapshot].slice(0, MAX_HISTORY_ENTRIES);

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(historySnapshot));
  } catch {
    // History is best-effort and must never block device control.
  }

  notifyListeners();
}
