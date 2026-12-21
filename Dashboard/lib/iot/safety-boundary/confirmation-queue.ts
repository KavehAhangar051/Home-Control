import type { ConfirmationQueueSnapshot } from "./types";

const EMPTY_SNAPSHOT: ConfirmationQueueSnapshot = { pending: [], notice: null };
let snapshot: ConfirmationQueueSnapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getConfirmationQueueSnapshot(): ConfirmationQueueSnapshot {
  return snapshot;
}
export function getServerConfirmationQueueSnapshot(): ConfirmationQueueSnapshot {
  return EMPTY_SNAPSHOT;
}
export function subscribeConfirmationQueue(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function approveConfirmation(id: string): void {
  snapshot = { ...snapshot, pending: snapshot.pending.filter((item) => item.id !== id) };
  emit();
}
export function rejectConfirmation(id: string): void {
  snapshot = { ...snapshot, pending: snapshot.pending.filter((item) => item.id !== id) };
  emit();
}
export function setSafetyNotice(notice: string | null): void {
  snapshot = { ...snapshot, notice };
  emit();
}
