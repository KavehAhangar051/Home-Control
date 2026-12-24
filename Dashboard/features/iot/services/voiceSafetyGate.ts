/**
 * Pure, fail-closed safety gate for voice-originated hardware proposals.
 *
 * Phase 9 contract: this module never transmits anything. Its strongest possible result while
 * `policy.liveDispatchUnlocked` is not `true` is `"simulated_only"`. It has no transport,
 * clock, or randomness of its own: the caller supplies `nowMs` and owns the mutable `state`.
 *
 * Limitation: this is a software guard only. It does not replace a physical ESP32 interlock,
 * the MQTT broker ACL, or device-side safeguards. Same-realm code can call it or skip it.
 */
import {
  isVoicePhraseNegated,
  isVoiceStatusQuestion,
  normalizeStrictVoicePhrase,
  shouldIgnoreConversationalSpeech,
} from "../utils/voiceIntentMatching";

export type VoiceProposalOrigin = "voice_always_on" | "voice_ptt";

export type VoiceRiskClass = "low" | "medium" | "high" | "critical";

export type VoiceTargetKind = "device" | "group" | "room" | "macro";

export interface VoiceCommandProposal {
  readonly text: string;
  readonly isFinal: boolean;
  readonly origin: string;
  readonly proposedAtMs: number;
  readonly targetId: string;
  readonly targetKind: string;
  readonly action: string;
  readonly riskClass: VoiceRiskClass;
}

export interface AuthorizedVoiceTarget {
  readonly targetId: string;
  readonly targetKind: VoiceTargetKind;
}

export interface VoiceSafetyPolicy {
  /** Explicit allowlist. An empty or missing list rejects everything (fail-closed). */
  readonly authorizedTargets: readonly AuthorizedVoiceTarget[];
  readonly requireConfirmationForClasses?: readonly VoiceRiskClass[];
  /** Defaults to `false`. Nothing dispatches live unless this is exactly `true`. */
  readonly liveDispatchUnlocked?: boolean;
  readonly maxProposalAgeMs?: number;
  readonly maxPayloadBytes?: number;
  readonly cooldownMs?: number;
  readonly confirmationTtlMs?: number;
}

export interface VoiceConfirmationRecord {
  readonly confirmationId: string;
  readonly commandDigest: string;
  readonly issuedAtMs: number;
  readonly ttlMs: number;
  readonly expiresAtMs: number;
  readonly confirmedAtMs: number | null;
}

export interface VoiceConfirmationApproval {
  readonly confirmationId: string;
  readonly commandDigest: string;
  readonly confirmedAtMs: number;
}

/** Mutable session state owned by the caller: pending confirmations, used ids, cooldowns. */
export interface VoiceSafetyState {
  readonly pendingConfirmations: Map<string, VoiceConfirmationRecord>;
  readonly consumedConfirmationIds: Set<string>;
  readonly cooldownUntilMs: Map<string, number>;
}

export type VoiceSafetyStep =
  | "origin_and_final_check"
  | "freshness_check"
  | "payload_bounds_check"
  | "persian_guard_check"
  | "authorization_acl_check"
  | "cooldown_check"
  | "confirmation_queue_gate"
  | "live_dispatch_lock";

export type VoiceSafetyDecision =
  | { readonly status: "rejected"; readonly step: VoiceSafetyStep; readonly reason: string }
  | {
      readonly status: "awaiting_confirmation";
      readonly confirmation: VoiceConfirmationRecord;
    }
  | { readonly status: "simulated_only"; readonly commandDigest: string }
  | { readonly status: "live_dispatch_allowed"; readonly commandDigest: string };

export type VoiceConfirmationResult =
  | { readonly ok: true; readonly record: VoiceConfirmationRecord }
  | { readonly ok: false; readonly reason: string };

const DEFAULT_MAX_PROPOSAL_AGE_MS = 10_000;
const DEFAULT_MAX_PAYLOAD_BYTES = 512;
const DEFAULT_COOLDOWN_MS = 2_500;
const DEFAULT_CONFIRMATION_TTL_MS = 15_000;

const DEFAULT_CONFIRMATION_CLASSES: readonly VoiceRiskClass[] = [
  "low",
  "medium",
  "high",
  "critical",
];

const MAX_CLOCK_SKEW_MS = 1_000;
const TARGET_KINDS: readonly string[] = ["device", "group", "room", "macro"];
const ORIGINS: readonly string[] = ["voice_always_on", "voice_ptt"];

const MQTT_WILDCARD = /[+#]/;
const textEncoder = new TextEncoder();

/**
 * Default policy stays locked: no authorized targets and no live dispatch. Callers build an
 * effective policy by spreading their own explicit opt-in on top of this object.
 */
export const DEFAULT_VOICE_SAFETY_POLICY: VoiceSafetyPolicy = {
  authorizedTargets: [],
  liveDispatchUnlocked: false,
};

export function createVoiceSafetyState(): VoiceSafetyState {
  return {
    pendingConfirmations: new Map(),
    consumedConfirmationIds: new Set(),
    cooldownUntilMs: new Map(),
  };
}

function reject(step: VoiceSafetyStep, reason: string): VoiceSafetyDecision {
  return { status: "rejected", step, reason };
}

/**
 * Conservative question check layered on the shared guards. The shared status-question
 * detector misses yes/no questions such as "آیا چراغ آشپزخانه روشن است؟", so a question mark or
 * a leading interrogative "آیا"/"ایا" also rejects. This only rejects more, never less.
 */
function isYesNoQuestion(text: string): boolean {
  if (/[?؟]/.test(text)) return true;
  const first = normalizeStrictVoicePhrase(text).split(" ")[0];

  return first === "ایا";
}

function hasControlCharacter(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;

    if (code < 0x20 || code === 0x7f) return true;
  }

  return false;
}

function hasUnsafeToken(value: string): boolean {
  return hasControlCharacter(value) || MQTT_WILDCARD.test(value);
}

function commandDigestOf(proposal: VoiceCommandProposal): string {
  return JSON.stringify([
    String(proposal.targetId ?? "").trim(),
    String(proposal.targetKind ?? ""),
    String(proposal.action ?? "")
      .trim()
      .toLowerCase(),
    proposal.riskClass,
    proposal.origin,
    String(proposal.text ?? "").trim(),
  ]);
}

function cooldownKeyOf(proposal: VoiceCommandProposal): string {
  return `${String(proposal.targetId ?? "").trim()}:${String(proposal.action ?? "")
    .trim()
    .toLowerCase()}`;
}

function newConfirmationId(): string {
  return crypto.randomUUID();
}

/**
 * Consumes a confirmation exactly once. Expired, unknown, reused, or mismatched approvals fail.
 */
export function consumeConfirmation(
  state: VoiceSafetyState,
  approval: VoiceConfirmationApproval,
  nowMs: number,
): VoiceConfirmationResult {
  const record = state.pendingConfirmations.get(approval.confirmationId);

  if (state.consumedConfirmationIds.has(approval.confirmationId)) {
    return { ok: false, reason: "confirmation_replayed" };
  }

  if (!record) return { ok: false, reason: "confirmation_unknown" };

  // Remove before any further check so an expired or mismatched record can never be retried.
  state.pendingConfirmations.delete(approval.confirmationId);

  if (!Number.isFinite(nowMs) || nowMs > record.expiresAtMs) {
    return { ok: false, reason: "confirmation_expired" };
  }

  if (approval.commandDigest !== record.commandDigest) {
    return { ok: false, reason: "confirmation_digest_mismatch" };
  }

  if (
    !Number.isFinite(approval.confirmedAtMs) ||
    approval.confirmedAtMs < record.issuedAtMs ||
    approval.confirmedAtMs > nowMs
  ) {
    return { ok: false, reason: "confirmation_timestamp_invalid" };
  }

  state.consumedConfirmationIds.add(approval.confirmationId);

  return {
    ok: true,
    record: { ...record, confirmedAtMs: approval.confirmedAtMs },
  };
}

/**
 * Runs the eight fail-closed checks in order. Returns the first rejection, or the strongest
 * allowed outcome. `"live_dispatch_allowed"` requires `policy.liveDispatchUnlocked === true`.
 */
// Proposal authorization runs on every voice command. Indexing the caller-memoized
// allowlist array in a WeakMap turns the linear scan into an O(1) hash lookup.
// Arrays containing non-string fields fall back to the exact linear comparison,
// so malformed-entry semantics are unchanged.
const allowlistIndexes = new WeakMap<readonly AuthorizedVoiceTarget[], Set<string>>();

function isAuthorizedTargetEntry(value: unknown): value is AuthorizedVoiceTarget {
  return (
    value !== null &&
    typeof value === "object" &&
    "targetId" in value &&
    "targetKind" in value &&
    typeof value.targetId === "string" &&
    typeof value.targetKind === "string"
  );
}

function isTargetAuthorized(
  allowlist: readonly AuthorizedVoiceTarget[],
  targetId: string,
  targetKind: string,
): boolean {
  let index = allowlistIndexes.get(allowlist);

  if (!index) {
    index = new Set<string>();

    for (const entry of allowlist) {
      if (!isAuthorizedTargetEntry(entry)) {
        return allowlist.some(
          (candidate) => candidate.targetId === targetId && candidate.targetKind === targetKind,
        );
      }

      index.add(`${entry.targetKind}\u0000${entry.targetId}`);
    }

    allowlistIndexes.set(allowlist, index);
  }

  return index.has(`${targetKind}\u0000${targetId}`);
}

export function evaluateVoiceCommandSafety(
  proposal: VoiceCommandProposal,
  policy: VoiceSafetyPolicy,
  state: VoiceSafetyState,
  nowMs: number,
  approval?: VoiceConfirmationApproval,
): VoiceSafetyDecision {
  // 1. Origin and final-result check: partial or unknown-origin speech never reaches the gate.
  if (!ORIGINS.includes(proposal.origin)) {
    return reject("origin_and_final_check", "origin_not_allowed");
  }

  if (proposal.isFinal !== true) {
    return reject("origin_and_final_check", "partial_result");
  }

  // 2. Freshness: stale, invalid, or implausibly future proposals are replay candidates.
  const proposedAt = proposal.proposedAtMs;

  if (!Number.isFinite(proposedAt) || proposedAt <= 0) {
    return reject("freshness_check", "invalid_timestamp");
  }

  if (
    !Number.isFinite(nowMs) ||
    nowMs - proposedAt > (policy.maxProposalAgeMs ?? DEFAULT_MAX_PROPOSAL_AGE_MS)
  ) {
    return reject("freshness_check", "stale_proposal");
  }

  if (proposedAt > nowMs + MAX_CLOCK_SKEW_MS) {
    return reject("freshness_check", "future_timestamp");
  }

  // 3. Payload bounds: non-empty, byte-limited, no control characters, no MQTT wildcards.
  // Coerce so malformed runtime input fails closed instead of throwing.
  const text = String(proposal.text ?? "");

  if (text.trim().length === 0) {
    return reject("payload_bounds_check", "empty_payload");
  }

  if (textEncoder.encode(text).byteLength > (policy.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES)) {
    return reject("payload_bounds_check", "payload_too_large");
  }

  if (
    hasUnsafeToken(text) ||
    hasUnsafeToken(String(proposal.targetId ?? "")) ||
    hasUnsafeToken(String(proposal.action ?? ""))
  ) {
    return reject("payload_bounds_check", "unsafe_characters");
  }

  // 4. Persian guard: negation, status questions, conditionals, and past-tense narration.
  if (
    shouldIgnoreConversationalSpeech(text, {
      strictConversationGuard: true,
      wakeTriggered: false,
    }) ||
    isVoicePhraseNegated(text) ||
    isVoiceStatusQuestion(text) ||
    isYesNoQuestion(text)
  ) {
    return reject("persian_guard_check", "non_command_speech");
  }

  // 5. Authorization: the exact target must be explicitly allowlisted. Otherwise reject.
  const allowlist = Array.isArray(policy.authorizedTargets) ? policy.authorizedTargets : [];

  const targetId = String(proposal.targetId ?? "");
  const targetKind = String(proposal.targetKind ?? "");

  if (
    allowlist.length === 0 ||
    !TARGET_KINDS.includes(targetKind) ||
    targetId.trim().length === 0
  ) {
    return reject("authorization_acl_check", "target_not_authorized");
  }

  const authorized = isTargetAuthorized(allowlist, targetId, targetKind);

  if (!authorized) return reject("authorization_acl_check", "target_not_authorized");

  // 6. Cooldown per (target, action).
  const cooldownKey = cooldownKeyOf(proposal);
  const cooldownUntil = state.cooldownUntilMs.get(cooldownKey);

  if (cooldownUntil !== undefined && nowMs < cooldownUntil) {
    return reject("cooldown_check", "cooldown_active");
  }

  const commandDigest = commandDigestOf(proposal);
  const confirmationClasses = policy.requireConfirmationForClasses ?? DEFAULT_CONFIRMATION_CLASSES;

  // 7. Confirmation queue gate: a short-lived one-use record must be approved first.
  if (confirmationClasses.includes(proposal.riskClass)) {
    if (!approval) {
      const ttlMs = policy.confirmationTtlMs ?? DEFAULT_CONFIRMATION_TTL_MS;

      const record: VoiceConfirmationRecord = {
        confirmationId: newConfirmationId(),
        commandDigest,
        issuedAtMs: nowMs,
        ttlMs,
        expiresAtMs: nowMs + ttlMs,
        confirmedAtMs: null,
      };

      state.pendingConfirmations.set(record.confirmationId, record);

      return { status: "awaiting_confirmation", confirmation: record };
    }

    const consumed = consumeConfirmation(state, approval, nowMs);

    if (!consumed.ok) return reject("confirmation_queue_gate", consumed.reason);
  }

  // 8. Live dispatch lock: default-locked. Only an explicit `true` unlocks.
  state.cooldownUntilMs.set(cooldownKey, nowMs + (policy.cooldownMs ?? DEFAULT_COOLDOWN_MS));

  if (policy.liveDispatchUnlocked !== true) {
    return { status: "simulated_only", commandDigest };
  }

  return { status: "live_dispatch_allowed", commandDigest };
}
