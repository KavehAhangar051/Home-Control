import type { HardwareCommandInput, VerifiedApprovalProof } from "./types";

export interface ConfirmationChallenge {
  readonly challengeId: string;
  readonly commandDigest: string;
  readonly deviceId: string;
  readonly transport: HardwareCommandInput["transport"];
  readonly category: HardwareCommandInput["category"];
  readonly origin: HardwareCommandInput["origin"];
  readonly summary: string;
  readonly expiresAtMs: number;
}

export function resolveTargetKey(input: HardwareCommandInput): string {
  const explicit = input.targetKey?.trim();
  const device = input.deviceId?.trim();
  const target = input.target?.trim();

  return explicit || device || (target ? `${input.transport}:${target}` : "");
}

const pendingChallenges = new Map<string, ConfirmationChallenge>();
const verifiedProofs = new WeakSet<VerifiedApprovalProof>();
const MAX_PENDING = 256;

function finiteOrNull(value: number | undefined): number | null {
  if (value === undefined) return null;

  if (!Number.isFinite(value)) throw new RangeError("Non-finite command value");

  return value;
}

/** Exact tuple identity, not a cryptographic hash. Include every modeled wire-affecting field. */
export function computeCommandDigest(input: HardwareCommandInput): string {
  const bytes = input.bleBytes;

  if (
    bytes &&
    (bytes.length > 512 || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255))
  ) {
    throw new RangeError("Invalid BLE bytes");
  }

  const policy = input.policy;

  return JSON.stringify([
    resolveTargetKey(input),
    input.deviceId ?? null,
    input.target ?? null,
    input.transport,
    input.category,
    input.origin,
    input.state ?? null,
    finiteOrNull(input.brightnessPercent),
    finiteOrNull(input.timerSeconds),
    input.pwmResolution ?? null,
    finiteOrNull(input.pwmDuty),
    input.groupActions?.map((action) => [
      action.kind ?? "relay",
      action.target,
      action.kind === "dimmer" ? null : action.state,
      action.kind === "dimmer" ? action.pwmResolution : null,
      action.kind === "dimmer" ? finiteOrNull(action.brightnessPercent) : null,
      action.kind === "dimmer" ? finiteOrNull(action.pwmDuty) : null,
      action.kind === "dimmer" ? finiteOrNull(action.maxPwm) : null,
      finiteOrNull(action.timerSeconds),
    ]) ?? null,
    finiteOrNull(input.targetTempC),
    bytes ? Array.from(bytes) : null,
    policy
      ? [
          finiteOrNull(policy.cooldownMs),
          policy.confirmOnAutonomousOrigin ?? null,
          finiteOrNull(policy.maxPwmByte),
          finiteOrNull(policy.maxPwm12),
          policy.invertPwm ?? null,
          finiteOrNull(policy.minTempC),
          finiteOrNull(policy.maxTempC),
        ]
      : null,
  ]);
}

/** Creates a pending request, not an approval. This module is not an isolation boundary. */
export function issueConfirmationChallenge(
  input: HardwareCommandInput,
  ttlMs = 30_000,
): ConfirmationChallenge {
  const now = Date.now();

  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > 30_000 || !resolveTargetKey(input)) {
    throw new RangeError("Invalid challenge request");
  }

  for (const [id, entry] of pendingChallenges)
    if (entry.expiresAtMs < now) pendingChallenges.delete(id);

  if (pendingChallenges.size >= MAX_PENDING) throw new RangeError("Too many pending challenges");
  const challengeId = crypto.randomUUID();

  const challenge = Object.freeze({
    challengeId,
    commandDigest: computeCommandDigest(input),
    deviceId: resolveTargetKey(input),
    transport: input.transport,
    category: input.category,
    origin: input.origin,
    summary:
      input.category === "group"
        ? `group: ${input.groupActions?.map((action) => `${action.target} ${action.kind === "dimmer" ? `PWM ${action.pwmDuty ?? `${action.brightnessPercent}%`} / ${action.pwmResolution}bit` : action.state} (${action.timerSeconds ?? -1}s)`).join(", ") ?? ""}`
        : `${input.category}: ${input.state ?? input.brightnessPercent ?? input.pwmDuty ?? input.targetTempC ?? "bytes"}${input.timerSeconds === undefined ? "" : ` (${input.timerSeconds}s)`}`,
    expiresAtMs: now + ttlMs,
  });

  pendingChallenges.set(challengeId, challenge);

  return challenge;
}

/** Must only be called by trusted UI. Same-realm code can call this function too. */
export function authorizeChallengeFromUI(
  challengeId: string,
  expectedDigest: string,
  nowMs = Date.now(),
): VerifiedApprovalProof | null {
  const challenge = pendingChallenges.get(challengeId);

  if (!challenge) return null;
  pendingChallenges.delete(challengeId);
  const actualNow = Date.now();

  if (
    !Number.isSafeInteger(nowMs) ||
    nowMs > challenge.expiresAtMs ||
    actualNow > challenge.expiresAtMs ||
    nowMs > actualNow ||
    challenge.commandDigest !== expectedDigest
  )
    return null;

  const proof = Object.freeze({
    challengeId,
    commandDigest: expectedDigest,
    issuedAtMs: actualNow,
    expiresAtMs: challenge.expiresAtMs,
  });

  verifiedProofs.add(proof);

  return proof;
}

export function consumeVerifiedApprovalProof(
  proof: VerifiedApprovalProof | undefined,
  expectedDigest: string,
  nowMs = Date.now(),
): boolean {
  if (!proof || !verifiedProofs.has(proof)) return false;
  verifiedProofs.delete(proof);
  const actualNow = Date.now();

  return (
    Number.isSafeInteger(nowMs) &&
    nowMs >= proof.issuedAtMs &&
    nowMs <= actualNow &&
    actualNow <= proof.expiresAtMs &&
    proof.commandDigest === expectedDigest
  );
}

/** Revocation also prevents a removed queue entry from being approved later. */
export function revokeConfirmationChallenge(challengeId: string): void {
  pendingChallenges.delete(challengeId);
}

/** Discard a proof when evaluation itself cannot compute a command digest. */
export function discardVerifiedApprovalProof(proof: VerifiedApprovalProof): void {
  verifiedProofs.delete(proof);
}
