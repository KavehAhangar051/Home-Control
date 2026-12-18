import {
  computeCommandDigest,
  consumeVerifiedApprovalProof,
  discardVerifiedApprovalProof,
  resolveTargetKey,
} from "./confirmation-challenges";
import { DeviceCooldownRegistry } from "./cooldown-registry";
import { getSyncIotContract, type FireIotSafetyContract } from "./fire-iot-contract";
import { BoundedTelemetryRing } from "./telemetry-ring";
import type {
  AuthorizedHardwareEnvelope,
  HardwareAuthorizationResult,
  HardwareCommandInput,
  HardwareTransport,
  HardwareDeviceCategory,
  HardwareGuardVerdict,
  HardwareSafetyPolicy,
  SafetyAuditEntry,
  SafetyBlockReason,
  SanitizedHardwarePayload,
} from "./types";

interface EnvelopeRecord {
  deviceId: string;
  transport: HardwareTransport;
  expiresAtMs: number;
  sanitized: SanitizedHardwarePayload;
}

const activeEnvelopes = new WeakMap<AuthorizedHardwareEnvelope, EnvelopeRecord>();

export class SecurityBoundaryError extends Error {
  constructor() {
    super("Hardware authorization envelope is invalid, expired, or already consumed");
    this.name = "SecurityBoundaryError";
  }
}

/** Consume before the write; transport retries require a new authorization. */
export function consumeAuthorizedEnvelope(
  envelope: AuthorizedHardwareEnvelope,
  expectedTransport: HardwareTransport,
  expectedDeviceId: string,
): SanitizedHardwarePayload {
  const record = activeEnvelopes.get(envelope);

  if (!record) throw new SecurityBoundaryError();
  activeEnvelopes.delete(envelope);

  if (
    record.transport !== expectedTransport ||
    record.deviceId !== expectedDeviceId ||
    Date.now() > record.expiresAtMs
  ) {
    throw new SecurityBoundaryError();
  }

  return { ...record.sanitized, bleBytes: record.sanitized.bleBytes?.slice() };
}

const DEFAULTS: Record<HardwareDeviceCategory, HardwareSafetyPolicy> = {
  relay: { cooldownMs: 350, confirmOnAutonomousOrigin: true },
  dimmer: { cooldownMs: 120, confirmOnAutonomousOrigin: true, maxPwmByte: 255 },
  thermostat: { cooldownMs: 2500, confirmOnAutonomousOrigin: true, minTempC: 16, maxTempC: 30 },
  lock: { cooldownMs: 2000, confirmOnAutonomousOrigin: true },
  cover: { cooldownMs: 800, confirmOnAutonomousOrigin: true },
  ble_raw: { cooldownMs: 150, confirmOnAutonomousOrigin: true },
};

export class HardwareActionBoundary {
  private readonly contract: FireIotSafetyContract;
  private readonly cooldowns: DeviceCooldownRegistry;
  private readonly audit: BoundedTelemetryRing<SafetyAuditEntry>;
  constructor(options: { contract?: FireIotSafetyContract; auditCapacity?: number } = {}) {
    this.contract = options.contract ?? getSyncIotContract();
    this.cooldowns = new DeviceCooldownRegistry(this.contract);
    this.audit = new BoundedTelemetryRing(options.auditCapacity ?? 256, this.contract);
  }
  evaluateAndCommit(input: HardwareCommandInput): HardwareGuardVerdict {
    const now = input.nowMs ?? Date.now();
    const targetKey = resolveTargetKey(input);
    const base = DEFAULTS[input.category];
    const policy = { ...base, ...input.policy };

    const respond = (
      allowed: boolean,
      reason: SafetyBlockReason,
      remaining = 0,
      sanitized: SanitizedHardwarePayload = {},
    ): HardwareGuardVerdict => {
      const entry: SafetyAuditEntry = {
        slot: 0,
        timestampMs: Number.isSafeInteger(now) && now >= 0 ? now : 0,
        deviceId: input.deviceId?.trim() || targetKey,
        targetKey,
        transport: input.transport,
        category: input.category,
        origin: input.origin,
        allowed,
        reason,
      };

      let slot = -1;

      try {
        slot = this.audit.push(entry);
        entry.slot = slot;
      } catch {
        return {
          allowed: false,
          reason: "contract_violation",
          requiresUserConfirmation: false,
          cooldownRemainingMs: 0,
          contractSource: this.contract.source,
          auditSlot: -1,
          sanitized: {},
        };
      }

      return {
        allowed,
        reason,
        requiresUserConfirmation: reason === "requires_explicit_user_confirmation",
        cooldownRemainingMs: remaining,
        contractSource: this.contract.source,
        auditSlot: slot,
        sanitized,
      };
    };

    // A presented proof is single-use even if a later cooldown or bounds check fails.
    let approvalValid = false;

    if (input.approvalProof) {
      try {
        approvalValid = consumeVerifiedApprovalProof(
          input.approvalProof,
          computeCommandDigest(input),
        );
      } catch {
        discardVerifiedApprovalProof(input.approvalProof);

        return respond(false, "contract_violation");
      }
    }

    if (!base || !targetKey || targetKey.length > 512 || !Number.isSafeInteger(now) || now < 0)
      return respond(false, "non_finite_input");

    // Only a known, explicit local fault is a block. Diagnostic absence is not evidence.
    if (input.deviceState?.inFault || input.deviceState?.lockoutReason)
      return respond(false, "device_in_fault");

    if (!Number.isSafeInteger(policy.cooldownMs) || policy.cooldownMs < base.cooldownMs)
      return respond(false, "out_of_hardware_bounds");
    const check = this.cooldowns.check(targetKey, now, policy.cooldownMs);

    if (!check.ready) return respond(false, check.reason, check.remainingMs);
    const sanitized: SanitizedHardwarePayload = {};

    if (input.state !== undefined) sanitized.state = input.state;

    try {
      if (input.category === "dimmer") {
        const pct = input.brightnessPercent;
        const cap = policy.maxPwmByte ?? 255;

        if (
          pct === undefined ||
          !Number.isFinite(pct) ||
          pct < 0 ||
          pct > 100 ||
          !Number.isInteger(cap) ||
          cap < 0 ||
          cap > 255
        )
          return respond(false, "out_of_hardware_bounds");
        let pwm = this.contract.scaleDimmerU8(BigInt(Math.round(pct)), BigInt(cap));

        const expected = (BigInt(Math.round(pct)) * BigInt(cap)) / 100n;

        if (pwm !== expected) throw new RangeError("Invalid PWM contract result");

        if (policy.invertPwm) {
          pwm = this.contract.invertPwmByte(pwm);

          if (pwm !== 255n - expected) throw new RangeError("Invalid inverted PWM result");
        }

        sanitized.pwmByte = Number(pwm);
      } else if (input.category === "thermostat") {
        const temp = input.targetTempC;
        const min = policy.minTempC ?? 16;
        const max = policy.maxTempC ?? 30;

        if (
          temp === undefined ||
          !Number.isFinite(temp) ||
          !Number.isFinite(min) ||
          !Number.isFinite(max)
        )
          return respond(false, "non_finite_input");

        if (min < 10 || max > 35 || min > max || temp < min || temp > max)
          return respond(false, "out_of_hardware_bounds");

        const deci = this.contract.validateThermostatDeciC(
          BigInt(Math.round(temp * 10)),
          BigInt(Math.ceil(min * 10)),
          BigInt(Math.floor(max * 10)),
        );

        if (deci !== BigInt(Math.round(temp * 10)))
          throw new RangeError("Invalid temperature result");
        sanitized.targetDeciC = Number(deci);
        sanitized.targetTempC = Number(deci) / 10;
      } else if (input.category === "ble_raw") {
        const bytes = input.bleBytes;

        if (
          !bytes ||
          !bytes.length ||
          bytes.length > 512 ||
          bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)
        )
          return respond(false, "invalid_ble_payload");
        sanitized.bleBytes = Uint8Array.from(bytes);
      } else {
        const valid =
          input.category === "relay"
            ? ["on", "off"]
            : input.category === "lock"
              ? ["lock", "unlock"]
              : ["open", "close", "stop"];

        if (!input.state || !valid.includes(input.state))
          return respond(false, "out_of_hardware_bounds");
      }
    } catch {
      return respond(false, "contract_violation");
    }

    // High-risk categories and all non-UI origins require command-bound approval.
    // confirmOnAutonomousOrigin cannot be disabled by callers.
    const needsConfirmation =
      input.origin !== "ui" ||
      input.category === "lock" ||
      input.category === "cover" ||
      input.category === "thermostat";

    if (needsConfirmation && !approvalValid)
      return respond(false, "requires_explicit_user_confirmation", 0, sanitized);

    // Record before committing; audit failure must not allow dispatch.
    const verdict = respond(true, "allowed", 0, sanitized);

    if (verdict.allowed) this.cooldowns.commit(targetKey, now);

    return verdict;
  }
  evaluateAndAuthorize(input: HardwareCommandInput): HardwareAuthorizationResult {
    const verdict = this.evaluateAndCommit(input);

    if (!verdict.allowed) return { verdict };
    const issuedAtMs = Date.now();
    const targetKey = resolveTargetKey(input);

    const envelope = Object.freeze({
      deviceId: targetKey,
      transport: input.transport,
      category: input.category,
      origin: input.origin,
      issuedAtMs,
      auditSlot: verdict.auditSlot,
    });

    activeEnvelopes.set(envelope, {
      deviceId: targetKey,
      transport: input.transport,
      expiresAtMs: issuedAtMs + 5_000,
      sanitized: { ...verdict.sanitized, bleBytes: verdict.sanitized.bleBytes?.slice() },
    });

    return { verdict, envelope };
  }

  getAuditLog(): SafetyAuditEntry[] {
    return this.audit.toOrderedArray();
  }
  resetDeviceCooldown(deviceId?: string): void {
    this.cooldowns.reset(deviceId);
  }
}

// This primitive is not an authorization mechanism. Callers must bind confirmation to
// a specific user, command and interlock state; no transport is guarded automatically.
export const sharedHardwareBoundary = new HardwareActionBoundary();
