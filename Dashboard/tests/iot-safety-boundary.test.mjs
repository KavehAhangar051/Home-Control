import assert from "node:assert/strict";
import { test } from "node:test";
import { createMirrorIotContract } from "../lib/iot/safety-boundary/fire-iot-contract.ts";
import { BoundedTelemetryRing } from "../lib/iot/safety-boundary/telemetry-ring.ts";
import {
  HardwareActionBoundary,
  consumeAuthorizedEnvelope,
  SecurityBoundaryError,
} from "../lib/iot/safety-boundary/hardware-action-guard.ts";
import {
  issueConfirmationChallenge,
  authorizeChallengeFromUI,
} from "../lib/iot/safety-boundary/confirmation-challenges.ts";

const input = (category, extra = {}) => ({
  deviceId: "gpio:1",
  transport: "mqtt",
  category,
  origin: "ui",
  nowMs: 1000,
  deviceState: { reachable: true, lastSeenMs: 1000 },
  ...extra,
});
function approved(command) {
  const challenge = issueConfirmationChallenge(command);
  return {
    ...command,
    approvalProof: authorizeChallengeFromUI(challenge.challengeId, challenge.commandDigest),
  };
}
test("cooldown commits only allowed commands and rejects clock rollback", () => {
  const guard = new HardwareActionBoundary();
  assert.equal(guard.evaluateAndCommit(approved(input("relay", { state: "on" }))).allowed, true);
  const early = guard.evaluateAndCommit(approved(input("relay", { state: "off", nowMs: 1100 })));
  assert.equal(early.reason, "cooldown_active");
  assert.equal(early.cooldownRemainingMs, 250);
  assert.equal(
    guard.evaluateAndCommit(
      approved(
        input("relay", {
          state: "off",
          nowMs: 999,
          deviceState: { reachable: true, lastSeenMs: 999 },
        }),
      ),
    ).reason,
    "clock_moved_backwards",
  );
  assert.equal(
    guard.evaluateAndCommit(approved(input("relay", { state: "off", nowMs: 1350 }))).allowed,
    true,
  );
  assert.deepEqual(
    guard.getAuditLog().map((item) => item.slot),
    [0, 1, 2, 3],
  );
});
test("all origins reject fake confirmation and consume approval once", () => {
  for (const origin of ["ui", "voice", "ai_agent", "automation"]) {
    const guard = new HardwareActionBoundary();
    const cmd = input("lock", {
      state: "lock",
      origin,
      userConfirmed: true,
      approvalProof: { challengeId: "fake" },
    });
    assert.equal(guard.evaluateAndCommit(cmd).reason, "requires_explicit_user_confirmation");
    const valid = approved(input("lock", { state: "lock", origin }));
    assert.equal(guard.evaluateAndCommit(valid).allowed, true);
    guard.resetDeviceCooldown();
    assert.equal(guard.evaluateAndCommit(valid).reason, "requires_explicit_user_confirmation");
  }
});
test("proof cannot be reused for a substituted command or expired challenge", () => {
  const guard = new HardwareActionBoundary();
  const cmd = approved(input("dimmer", { brightnessPercent: 20, origin: "voice" }));
  assert.equal(
    guard.evaluateAndCommit({ ...cmd, brightnessPercent: 80 }).reason,
    "requires_explicit_user_confirmation",
  );
  assert.equal(guard.evaluateAndCommit(cmd).reason, "requires_explicit_user_confirmation");
  const challenge = issueConfirmationChallenge(input("relay", { state: "on", origin: "voice" }));
  assert.equal(
    authorizeChallengeFromUI(
      challenge.challengeId,
      challenge.commandDigest,
      challenge.expiresAtMs + 1,
    ),
    null,
  );
});
test("diagnostic snapshots do not authorize or block except for explicit faults", () => {
  for (const state of [
    undefined,
    { reachable: false },
    { reachable: true, lastSeenMs: 0 },
    { reachable: true, lastSeenMs: 70001 },
  ]) {
    const guard = new HardwareActionBoundary();
    assert.equal(
      guard.evaluateAndCommit(input("relay", { state: "on", nowMs: 70000, deviceState: state }))
        .allowed,
      true,
    );
  }
  const guard = new HardwareActionBoundary();
  assert.equal(
    guard.evaluateAndCommit(
      input("relay", { state: "on", deviceState: { reachable: true, inFault: true } }),
    ).reason,
    "device_in_fault",
  );
});
test("bounds validate thermostat and dimmer before committing", () => {
  const guard = new HardwareActionBoundary();
  for (const value of [99, 5])
    assert.equal(
      guard.evaluateAndCommit(input("thermostat", { targetTempC: value })).allowed,
      false,
    );
  for (const value of [NaN, Infinity])
    assert.throws(() => approved(input("thermostat", { targetTempC: value })), RangeError);
  assert.equal(
    guard.evaluateAndCommit(approved(input("thermostat", { targetTempC: 22.5 }))).sanitized
      .targetDeciC,
    225,
  );
  const dimmer = new HardwareActionBoundary();
  for (const value of [-1, 101])
    assert.equal(
      dimmer.evaluateAndCommit(approved(input("dimmer", { brightnessPercent: value }))).allowed,
      false,
    );
  assert.equal(
    dimmer.evaluateAndCommit(
      approved(input("dimmer", { brightnessPercent: 50, policy: { invertPwm: true } })),
    ).sanitized.pwmByte,
    128,
  );
});
test("BLE payload and ring enforce bounds", () => {
  const guard = new HardwareActionBoundary();
  for (const bytes of [[256], [-1], [12.5]])
    assert.equal(
      guard.evaluateAndCommit(input("ble_raw", { bleBytes: bytes })).reason,
      "invalid_ble_payload",
    );
  assert.equal(
    guard.evaluateAndCommit(approved(input("ble_raw", { bleBytes: [] }))).reason,
    "invalid_ble_payload",
  );
  assert.deepEqual(
    Array.from(
      guard.evaluateAndCommit(approved(input("ble_raw", { bleBytes: [0, 128, 255] }))).sanitized
        .bleBytes,
    ),
    [0, 128, 255],
  );
  const ring = new BoundedTelemetryRing(8);
  for (let i = 0; i < 20; i++) ring.push(i);
  assert.equal(ring.size(), 8);
  assert.deepEqual(ring.toOrderedArray(), [12, 13, 14, 15, 16, 17, 18, 19]);
});
test("envelopes reject forgeries, mismatch and replay; bytes are copied", () => {
  assert.throws(() => consumeAuthorizedEnvelope({}, "mqtt", "gpio:1"), SecurityBoundaryError);
  const guard = new HardwareActionBoundary();
  const result = guard.evaluateAndAuthorize(
    approved(input("ble_raw", { bleBytes: [0, 128, 255] })),
  );
  assert.equal(result.verdict.allowed, true);
  result.verdict.sanitized.bleBytes[0] = 255;
  assert.deepEqual(
    Array.from(consumeAuthorizedEnvelope(result.envelope, "mqtt", "gpio:1").bleBytes),
    [0, 128, 255],
  );
  assert.throws(
    () => consumeAuthorizedEnvelope(result.envelope, "mqtt", "gpio:1"),
    SecurityBoundaryError,
  );
  const next = guard.evaluateAndAuthorize(
    approved(input("relay", { deviceId: "gpio:2", state: "on" })),
  );
  assert.throws(
    () => consumeAuthorizedEnvelope(next.envelope, "ble", "gpio:2"),
    SecurityBoundaryError,
  );
  assert.throws(
    () => consumeAuthorizedEnvelope(next.envelope, "mqtt", "gpio:2"),
    SecurityBoundaryError,
  );
});
test("scalar preconditions and contract faults fail closed", () => {
  const contract = createMirrorIotContract();
  assert.throws(() => contract.nextTelemetrySlot(8n, 8n), RangeError);
  assert.throws(() => contract.invertPwmByte(256n), RangeError);
  assert.throws(() => contract.assertCooldownReady(2n, 1n, 0n), RangeError);
  const faulty = {
    ...contract,
    nextTelemetrySlot: () => {
      throw new RangeError("trap");
    },
  };
  const guard = new HardwareActionBoundary({ contract: faulty });
  assert.equal(
    guard.evaluateAndCommit(approved(input("relay", { state: "on" }))).reason,
    "contract_violation",
  );
});

test("single timers are bound to approval and copied into the one-use envelope", () => {
  const guard = new HardwareActionBoundary();
  const command = input("relay", { state: "on", timerSeconds: 12, origin: "voice" });
  const proof = approved(command).approvalProof;
  assert.equal(
    guard.evaluateAndAuthorize({ ...command, timerSeconds: 13, approvalProof: proof }).verdict
      .reason,
    "requires_explicit_user_confirmation",
  );
  const result = guard.evaluateAndAuthorize(approved(command));
  assert.equal(consumeAuthorizedEnvelope(result.envelope, "mqtt", "gpio:1").timerSeconds, 12);
  assert.throws(
    () => consumeAuthorizedEnvelope(result.envelope, "mqtt", "gpio:1"),
    SecurityBoundaryError,
  );
  guard.resetDeviceCooldown();
  assert.equal(
    guard.evaluateAndAuthorize({ ...command, origin: "ui", timerSeconds: Infinity }).verdict
      .allowed,
    false,
  );
});

test("mixed groups preflight member cooldowns and never commit a failed group", () => {
  const guard = new HardwareActionBoundary();
  const relay = input("relay", { deviceId: "pin:2", state: "on" });
  assert.equal(guard.evaluateAndCommit(relay).allowed, true);
  const group = input("group", {
    deviceId: "group:1",
    nowMs: 1100,
    groupActions: [
      { target: "pin:1", state: "on" },
      { kind: "dimmer", target: "pin:2", pwmResolution: 12, pwmDuty: 100 },
    ],
  });
  assert.equal(guard.evaluateAndAuthorize(group).verdict.reason, "cooldown_active");
  assert.equal(guard.evaluateAndCommit({ ...relay, deviceId: "pin:1", nowMs: 1100 }).allowed, true);
  assert.equal(guard.evaluateAndAuthorize({ ...group, nowMs: 1450 }).verdict.allowed, true);
  const other = {
    ...group,
    deviceId: "group:2",
    nowMs: 1451,
    groupActions: [
      { target: "pin:3", state: "off" },
      { kind: "dimmer", target: "pin:2", pwmResolution: 8, pwmDuty: 255 },
    ],
  };
  assert.equal(guard.evaluateAndAuthorize(other).verdict.reason, "cooldown_active");
  assert.equal(guard.evaluateAndCommit({ ...relay, deviceId: "pin:3", nowMs: 1451 }).allowed, true);
  assert.equal(guard.evaluateAndCommit({ ...relay, nowMs: 1449 }).reason, "clock_moved_backwards");
});

test("scene and workflow origins require confirmation in the isolated guard", () => {
  for (const origin of ["scene", "workflow"]) {
    assert.equal(
      new HardwareActionBoundary().evaluateAndCommit(input("relay", { state: "on", origin }))
        .reason,
      "requires_explicit_user_confirmation",
    );
  }
});
