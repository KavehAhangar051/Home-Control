import {
  authorizeChallengeFromUI,
  revokeConfirmationChallenge,
  type ConfirmationChallenge,
} from "./confirmation-challenges";
import type { VerifiedApprovalProof } from "./types";

export interface PendingConfirmation {
  readonly challenge: ConfirmationChallenge;
  readonly advisoryWarning?: string;
}

export interface ConfirmationQueueSnapshot {
  readonly pending: readonly PendingConfirmation[];
  readonly lastSafetyNotice: string | null;
}

interface QueueEntry extends PendingConfirmation {
  readonly enqueuedAtMs: number;
  readonly retryExecutor: (proof: VerifiedApprovalProof) => void;
}

const MAX_PENDING = 32;
const entries: QueueEntry[] = [];
const listeners = new Set<() => void>();

const emptySnapshot: ConfirmationQueueSnapshot = Object.freeze({
  pending: [],
  lastSafetyNotice: null,
});

let snapshot: ConfirmationQueueSnapshot = emptySnapshot;
let timer: ReturnType<typeof setTimeout> | undefined;

function publish(notice = snapshot.lastSafetyNotice): void {
  snapshot = {
    pending: entries.map(({ challenge, advisoryWarning }) => ({ challenge, advisoryWarning })),
    lastSafetyNotice: notice,
  };

  for (const listener of listeners) listener();
}

function scheduleExpiry(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;

  if (!entries.length) return;
  const now = Date.now();
  const delay = Math.max(0, Math.min(...entries.map((entry) => entry.challenge.expiresAtMs - now)));
  timer = setTimeout(expireEntries, Math.min(delay + 1, 30_001));
}

function expireEntries(): void {
  const now = Date.now();
  let changed = false;

  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];

    if (now < entry.enqueuedAtMs || now > entry.challenge.expiresAtMs) {
      entries.splice(i, 1);
      revokeConfirmationChallenge(entry.challenge.challengeId);
      changed = true;
    }
  }

  if (changed) publish("درخواست تأیید منقضی شد یا ساعت دستگاه تغییر کرد.");
  scheduleExpiry();
}

export function enqueueConfirmationChallenge(
  challenge: ConfirmationChallenge,
  retryExecutor: (proof: VerifiedApprovalProof) => void,
  advisoryWarning?: string,
): boolean {
  expireEntries();
  const now = Date.now();

  if (entries.some((entry) => entry.challenge.challengeId === challenge.challengeId)) return false;

  if (
    entries.length >= MAX_PENDING ||
    !Number.isSafeInteger(challenge.expiresAtMs) ||
    challenge.expiresAtMs <= now ||
    challenge.expiresAtMs > now + 30_000
  ) {
    revokeConfirmationChallenge(challenge.challengeId);
    publish("امکان افزودن درخواست تأیید وجود ندارد.");

    return false;
  }

  entries.push({ challenge, retryExecutor, advisoryWarning, enqueuedAtMs: now });
  publish();
  scheduleExpiry();

  return true;
}

/** Intended for the modal's explicit confirm click, not proof of human intent. */
export function approveConfirmation(challengeId: string): boolean {
  expireEntries();

  // FIFO: an unseen later request cannot be approved ahead of the visible one.
  if (!entries.length || entries[0].challenge.challengeId !== challengeId) return false;
  const entry = entries.shift();

  if (!entry) return false;
  const proof = authorizeChallengeFromUI(challengeId, entry.challenge.commandDigest);
  publish();
  scheduleExpiry();

  if (!proof) return false;

  try {
    entry.retryExecutor(proof);

    return true;
  } catch {
    publish("ارسال درخواست تأییدشده ناموفق بود.");

    return false;
  }
}

export function rejectConfirmation(challengeId: string): boolean {
  const index = entries.findIndex((entry) => entry.challenge.challengeId === challengeId);

  if (index < 0) return false;
  entries.splice(index, 1);
  revokeConfirmationChallenge(challengeId);
  publish();
  scheduleExpiry();

  return true;
}

export function setSafetyNotice(notice: string | null): void {
  publish(notice);
}

export function subscribeConfirmationQueue(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function getConfirmationQueueSnapshot(): ConfirmationQueueSnapshot {
  return snapshot;
}

export function getServerConfirmationQueueSnapshot(): ConfirmationQueueSnapshot {
  return emptySnapshot;
}
