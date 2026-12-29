/**
 * Lightweight browser idle scheduling & coalesced IndexedDB + OPFS persistence helpers.
 * Moves non-urgent JSON serialization and durable async storage writes off interactive
 * 60 FPS animation/gesture frames while guaranteeing flush on page hide / tab close.
 */
import { writeKvSync } from "@/lib/localDb/indexedKv";

type IdleHandle =
  | { kind: "idle"; id: number }
  | { kind: "postTask"; controller: AbortController }
  | { kind: "timeout"; id: ReturnType<typeof setTimeout> };

interface PendingStorageWrite {
  serialize: () => string;
  cancelIdle: () => void;
  onError?: (cause: unknown) => void;
}

const pendingStorageWrites = new Map<string, PendingStorageWrite>();
let lifecycleFlushBound = false;

interface PrioritizedScheduler {
  yield?: () => Promise<void>;
  postTask?: <T>(
    callback: () => T,
    options?: { priority?: "user-blocking" | "user-visible" | "background"; signal?: AbortSignal },
  ) => Promise<T>;
}

/**
 * Cooperatively yields control back to the browser main thread so pending input,
 * paint, and compositor frames execute before heavy async serialization or work.
 * Uses native `scheduler.yield()` when supported, falling back to a macrotask turn.
 */
export function yieldToMain(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }

  // SAFETY: The optional Scheduler API is a browser global and each method is feature-detected before use.
  const schedulerApi = (globalThis as { scheduler?: PrioritizedScheduler }).scheduler;

  if (schedulerApi?.yield) {
    return schedulerApi.yield();
  }

  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Schedules a non-urgent task during browser idle time with Prioritized Task Scheduling
 * (`scheduler.postTask` at `"background"` priority) and bounded timeout fallbacks.
 * Returns a cancel function safe to call multiple times.
 */
export function scheduleIdleTask(callback: () => void, timeoutMs = 1500): () => void {
  if (typeof window === "undefined") {
    callback();

    return () => { };
  }

  let active = true;
  let handle: IdleHandle;

  const run = () => {
    if (!active) return;
    active = false;
    callback();
  };

  // SAFETY: The optional Scheduler API is a browser global and each method is feature-detected before use.
  const schedulerApi = (globalThis as { scheduler?: PrioritizedScheduler }).scheduler;

  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(run, { timeout: timeoutMs });
    handle = { kind: "idle", id };
  } else if (schedulerApi?.postTask) {
    const controller = new AbortController();
    handle = { kind: "postTask", controller };
    void schedulerApi
      .postTask(run, { priority: "background", signal: controller.signal })
      .catch(() => {
        // Expected AbortError when the scheduled background task is cancelled or coalesced.
      });
  } else {
    const id = setTimeout(run, 32);
    handle = { kind: "timeout", id };
  }

  return () => {
    if (!active) return;
    active = false;

    if (handle.kind === "idle" && window.cancelIdleCallback) {
      window.cancelIdleCallback(handle.id);
    } else if (handle.kind === "postTask") {
      handle.controller.abort();
    } else if (handle.kind === "timeout") {
      clearTimeout(handle.id);
    }
  };
}

function writeStorageKeyNow(
  key: string,
  serialize: () => string,
  onError?: (cause: unknown) => void,
): void {
  if (typeof window === "undefined") return;

  try {
    const serialized = serialize();
    void writeKvSync(key, serialized)
      .then((persisted) => {
        if (!persisted) {
          onError?.(new Error(`Failed to persist key "${key}" to IndexedDB/OPFS.`));
        }
      })
      .catch((error) => {
        onError?.(error);
      });
  } catch (error) {
    onError?.(error);
  }
}

/**
 * Immediately flushes all queued idle localStorage writes (invoked automatically on
 * `pagehide`, Page Lifecycle `freeze`, and `visibilitychange` hidden transitions).
 */
function flushIdleStorageWrites(): void {
  if (pendingStorageWrites.size === 0) return;

  const entries = Array.from(pendingStorageWrites.entries());
  pendingStorageWrites.clear();

  for (let i = 0; i < entries.length; i++) {
    const pair = entries[i];
    if (!pair) continue;
    const [key, entry] = pair;
    entry.cancelIdle();
    writeStorageKeyNow(key, entry.serialize, entry.onError);
  }
}

function ensureLifecycleFlushListeners(): void {
  if (lifecycleFlushBound || typeof window === "undefined") return;
  lifecycleFlushBound = true;

  window.addEventListener("pagehide", flushIdleStorageWrites, { passive: true });

  if (typeof document !== "undefined") {
    document.addEventListener("freeze", flushIdleStorageWrites, { passive: true });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") {
          flushIdleStorageWrites();
        }
      },
      { passive: true },
    );
  }
}

/**
 * Cancels any pending idle write for `key` (call before `localStorage.removeItem(key)`
 * so a queued write cannot resurrect a cleared entry).
 */
export function cancelIdleStorageWrite(key: string): void {
  const existing = pendingStorageWrites.get(key);

  if (!existing) return;

  existing.cancelIdle();
  pendingStorageWrites.delete(key);
}

/**
 * Coalesces `localStorage.setItem(key, serialize())` into a single browser idle slice.
 * Serialization (`JSON.stringify`) is deferred until the idle callback fires, keeping
 * 60 FPS pointer/slider/drag frames completely free of synchronous serialization stalls.
 */
export function scheduleIdleStorageWrite(
  key: string,
  serialize: () => string,
  options?: { timeoutMs?: number; onError?: (cause: unknown) => void },
): void {
  if (typeof window === "undefined") return;

  ensureLifecycleFlushListeners();

  const existing = pendingStorageWrites.get(key);

  if (existing) {
    existing.cancelIdle();
  }

  const cancelIdle = scheduleIdleTask(() => {
    const current = pendingStorageWrites.get(key);

    if (!current || current.cancelIdle !== cancelIdle) return;

    pendingStorageWrites.delete(key);
    writeStorageKeyNow(key, current.serialize, current.onError);
  }, options?.timeoutMs ?? 1500);

  pendingStorageWrites.set(key, {
    serialize,
    cancelIdle,
    ...(options?.onError ? { onError: options.onError } : {}),
  });
}
