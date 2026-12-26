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
  SanitizedGroupAction,
} from "./types";

interface EnvelopeRecord {
  deviceId: string;
  transport: HardwareTransport;
  expiresAtMs: number;
  sanitized: SanitizedHardwarePayload;
}

const activeEnvelopes = new WeakMap<AuthorizedHardwareEnvelope, EnvelopeRecord>();

function copySanitized(value: SanitizedHardwarePayload): SanitizedHardwarePayload {
  const copy = { ...value, bleBytes: value.bleBytes?.slice() };

  if (value.groupActions) {
    copy.groupActions = value.groupActions.map((action) =>
      action.kind === "dimmer"
        ? {
            kind: "dimmer",
            target: action.target,
            pwmResolution: action.pwmResolution,
            pwmDuty: action.pwmDuty,
            timerSeconds: action.timerSeconds,
          }
        : { target: action.target, state: action.state, timerSeconds: action.timerSeconds },
    );
  }

  return copy;
}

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

  return copySanitized(record.sanitized);
}

function sanitizePwm(
  contract: FireIotSafetyContract,
  resolution: number,
  cap: number,
  percent: number | undefined,
  duty: number | undefined,
  invert: boolean,
): number | null {
  const max = resolution === 8 ? 255 : resolution === 12 ? 4095 : -1;

  if (
    max < 0 ||
    !Number.isInteger(cap) ||
    cap < 0 ||
    cap > max ||
    (percent === undefined) === (duty === undefined) ||
    (percent !== undefined && (!Number.isFinite(percent) || percent < 0 || percent > 100)) ||
    (duty !== undefined && (!Number.isInteger(duty) || duty < 0 || duty > cap))
  )
    return null;
  let pwm: bigint;

  if (percent !== undefined) {
    const p = BigInt(Math.round(percent));
    pwm =
      resolution === 8
        ? contract.scaleDimmerU8(p, BigInt(cap))
        : contract.scaleDimmerU12(p, BigInt(cap));

    if (pwm !== (p * BigInt(cap)) / 100n) throw new RangeError("Invalid PWM contract result");
  } else {
    pwm = BigInt(duty ?? 0);
  }

  if (invert) pwm = resolution === 8 ? contract.invertPwmByte(pwm) : BigInt(max) - pwm;

  return Number(pwm);
}

const DEFAULTS: Record<HardwareDeviceCategory, HardwareSafetyPolicy> = {
  relay: { cooldownMs: 350, confirmOnAutonomousOrigin: true },
  dimmer: { cooldownMs: 120, confirmOnAutonomousOrigin: true, maxPwmByte: 255 },
  thermostat: { cooldownMs: 2500, confirmOnAutonomousOrigin: true, minTempC: 16, maxTempC: 30 },
  lock: { cooldownMs: 2000, confirmOnAutonomousOrigin: true },
  cover: { cooldownMs: 800, confirmOnAutonomousOrigin: true },
  ble_raw: { cooldownMs: 150, confirmOnAutonomousOrigin: true },
  group: { cooldownMs: 350, confirmOnAutonomousOrigin: true },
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

    if (!["ui", "voice", "scene", "workflow", "ai_agent", "automation"].includes(input.origin))
      return respond(false, "invalid_origin");

    // Only a known, explicit local fault is a block. Diagnostic absence is not evidence.
    if (input.deviceState?.inFault || input.deviceState?.lockoutReason)
      return respond(false, "device_in_fault");

    if (!Number.isSafeInteger(policy.cooldownMs) || policy.cooldownMs < base.cooldownMs)
      return respond(false, "out_of_hardware_bounds");
    const check = this.cooldowns.check(targetKey, now, policy.cooldownMs);

    if (!check.ready) return respond(false, check.reason, check.remainingMs);
    const sanitized: SanitizedHardwarePayload = {};
    let cooldownKeys = [targetKey];

    if (input.state !== undefined) sanitized.state = input.state;

    if (input.timerSeconds !== undefined) {
      if (
        !Number.isSafeInteger(input.timerSeconds) ||
        input.timerSeconds < -1 ||
        input.timerSeconds > 2147483647
      )
        return respond(false, "out_of_hardware_bounds");
      sanitized.timerSeconds = input.timerSeconds;
    }

    try {
      if (input.category === "dimmer") {
        const resolution = input.pwmResolution ?? 8;
        const cap = resolution === 8 ? (policy.maxPwmByte ?? 255) : (policy.maxPwm12 ?? 4095);

        const pwm = sanitizePwm(
          this.contract,
          resolution,
          cap,
          input.brightnessPercent,
          input.pwmDuty,
          policy.invertPwm === true,
        );

        if (pwm === null) return respond(false, "out_of_hardware_bounds");
        sanitized.pwmDuty = pwm;

        if (resolution === 8) sanitized.pwmByte = pwm;
      } else if (input.category === "group") {
        const actions = input.groupActions;
        const targets = new Set<string>();
        const group: SanitizedGroupAction[] = [];

        if (!actions || actions.length === 0 || actions.length > 64)
          return respond(false, "out_of_hardware_bounds");

        for (const action of actions) {
          if (
            !action.target ||
            action.target.length > 128 ||
            action.target.trim() !== action.target ||
            targets.has(action.target) ||
            (action.timerSeconds !== undefined &&
              (!Number.isSafeInteger(action.timerSeconds) ||
                action.timerSeconds < -1 ||
                action.timerSeconds > 2147483647))
          )
            return respond(false, "out_of_hardware_bounds");
          targets.add(action.target);

          if (action.kind === "dimmer") {
            const cap = action.maxPwm ?? (action.pwmResolution === 8 ? 255 : 4095);

            const duty = sanitizePwm(
              this.contract,
              action.pwmResolution,
              cap,
              action.brightnessPercent,
              action.pwmDuty,
              false,
            );

            if (duty === null) return respond(false, "out_of_hardware_bounds");
            group.push({
              kind: "dimmer",
              target: action.target,
              pwmResolution: action.pwmResolution,
              pwmDuty: duty,
              timerSeconds: action.timerSeconds,
            });
          } else if (
            (action.kind === undefined || action.kind === "relay") &&
            (action.state === "on" || action.state === "off")
          ) {
            group.push({
              target: action.target,
              state: action.state,
              timerSeconds: action.timerSeconds,
            });
          } else {
            return respond(false, "out_of_hardware_bounds");
          }
        }

        // Member targets are canonical cooldown keys, shared with single commands.
        cooldownKeys = [targetKey, ...group.map((action) => action.target)];
        const memberCheck = this.cooldowns.checkMany(cooldownKeys, now, policy.cooldownMs);

        if (!memberCheck.ready) return respond(false, memberCheck.reason, memberCheck.remainingMs);
        sanitized.groupActions = group;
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

    if (verdict.allowed) this.cooldowns.commitMany(cooldownKeys, now);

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
      sanitized: copySanitized(verdict.sanitized),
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
