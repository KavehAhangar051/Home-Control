import assert from "node:assert/strict";
import { test } from "node:test";
import { createMirrorIotContract } from "../lib/iot/safety-boundary/fire-iot-contract.ts";
import {
  HardwareActionBoundary,
  consumeAuthorizedEnvelope,
} from "../lib/iot/safety-boundary/hardware-action-guard.ts";
import { issueConfirmationChallenge } from "../lib/iot/safety-boundary/confirmation-challenges.ts";
import {
  approveConfirmation,
  enqueueConfirmationChallenge,
} from "../lib/iot/safety-boundary/confirmation-queue.ts";

const base = { targetKey: "test-group", transport: "mqtt", origin: "ui", nowMs: 1000 };

test("12-bit and 8-bit contract bounds and precision", () => {
  const contract = createMirrorIotContract();
  assert.equal(contract.scaleDimmerU12(100n, 4095n), 4095n);
  assert.equal(contract.scaleDimmerU12(50n, 4095n), 2047n);
  assert.throws(() => contract.scaleDimmerU12(101n, 4095n), RangeError);
  assert.throws(() => contract.scaleDimmerU12(100n, 4096n), RangeError);
  assert.throws(() => contract.scaleDimmerU8(100n, 256n), RangeError);
  for (const [resolution, cap] of [
    [8, 255],
    [12, 4095],
  ]) {
    const guard = new HardwareActionBoundary();
    assert.equal(
      guard.evaluateAndCommit({
        ...base,
        category: "dimmer",
        pwmResolution: resolution,
        brightnessPercent: 100,
      }).sanitized.pwmDuty,
      cap,
    );
    for (const bad of [-1, cap + 1, Infinity, NaN, 1.5]) {
      assert.equal(
        new HardwareActionBoundary().evaluateAndCommit({
          ...base,
          category: "dimmer",
          pwmResolution: resolution,
          pwmDuty: bad,
        }).allowed,
        false,
      );
    }
  }
  const exact = new HardwareActionBoundary().evaluateAndCommit({
    ...base,
    category: "dimmer",
    pwmResolution: 12,
    pwmDuty: 2049,
  });
  assert.equal(exact.sanitized.pwmDuty, 2049);
  assert.equal(exact.sanitized.pwmByte, undefined);
});

test("group validation is atomic, bounded and copy-isolated", () => {
  const guard = new HardwareActionBoundary();
  const group = {
    ...base,
    category: "group",
    groupActions: [
      { target: "5", state: "on", timerSeconds: 10 },
      { target: "6", state: "off" },
    ],
  };
  for (const groupActions of [
    [],
    [
      { target: "5", state: "on" },
      { target: "5", state: "off" },
    ],
    [{ target: "5", state: "on", timerSeconds: Infinity }],
    Array.from({ length: 65 }, (_, i) => ({ target: String(i), state: "on" })),
  ]) {
    assert.equal(guard.evaluateAndAuthorize({ ...group, groupActions }).verdict.allowed, false);
  }
  const result = guard.evaluateAndAuthorize(group);
  assert.equal(result.verdict.allowed, true);
  group.groupActions[0].state = "off";
  result.verdict.sanitized.groupActions[1].state = "on";
  const payload = consumeAuthorizedEnvelope(result.envelope, "mqtt", "test-group");
  assert.equal(payload.groupActions[0].state, "on");
  assert.equal(payload.groupActions[1].state, "off");
  assert.throws(() => consumeAuthorizedEnvelope(result.envelope, "mqtt", "test-group"));
  assert.equal(guard.evaluateAndCommit({ ...group, nowMs: 1001 }).reason, "cooldown_active");
  assert.equal(guard.evaluateAndCommit({ ...group, nowMs: 999 }).reason, "clock_moved_backwards");
});

test("group approval binds every target, value and timer", () => {
  const guard = new HardwareActionBoundary();
  const command = {
    ...base,
    origin: "automation",
    category: "group",
    groupActions: [{ target: "5", state: "on", timerSeconds: 10 }],
  };
  assert.equal(
    guard.evaluateAndAuthorize(command).verdict.reason,
    "requires_explicit_user_confirmation",
  );
  const challenge = issueConfirmationChallenge(command);
  let payload;
  enqueueConfirmationChallenge(challenge, (proof) => {
    const result = guard.evaluateAndAuthorize({ ...command, approvalProof: proof });
    payload = consumeAuthorizedEnvelope(result.envelope, "mqtt", "test-group");
  });
  assert.equal(approveConfirmation(challenge.challengeId), true);
  assert.equal(payload.groupActions[0].timerSeconds, 10);
  guard.resetDeviceCooldown();
  const changed = issueConfirmationChallenge(command);
  enqueueConfirmationChallenge(changed, (proof) => {
    assert.equal(
      guard.evaluateAndCommit({
        ...command,
        groupActions: [{ target: "6", state: "on", timerSeconds: 10 }],
        approvalProof: proof,
      }).reason,
      "requires_explicit_user_confirmation",
    );
  });
  assert.equal(approveConfirmation(changed.challengeId), true);
});

test("mixed PWM and relay groups validate every member before any authorization", () => {
  const guard = new HardwareActionBoundary();
  const command = {
    ...base,
    category: "group",
    groupActions: [
      { target: "2", state: "on" },
      { kind: "dimmer", target: "3", pwmResolution: 12, pwmDuty: 2049 },
      { kind: "dimmer", target: "4", pwmResolution: 8, brightnessPercent: 100 },
    ],
  };
  for (const bad of [4096, -1, NaN, Infinity, 10.5]) {
    const changed = {
      ...command,
      groupActions: [command.groupActions[0], { ...command.groupActions[1], pwmDuty: bad }],
    };
    assert.equal(guard.evaluateAndAuthorize(changed).verdict.allowed, false);
  }
  const result = guard.evaluateAndAuthorize(command);
  assert.equal(result.verdict.allowed, true);
  command.groupActions[1].pwmDuty = 1;
  result.verdict.sanitized.groupActions[2].pwmDuty = 3;
  const sealed = consumeAuthorizedEnvelope(result.envelope, "mqtt", "test-group");
  assert.equal(sealed.groupActions[1].pwmDuty, 2049);
  assert.equal(sealed.groupActions[2].pwmDuty, 255);
});

test("missing or unknown origin fails closed even with a registered proof", () => {
  const guard = new HardwareActionBoundary();
  const command = { ...base, category: "relay", state: "on", origin: undefined };
  assert.equal(guard.evaluateAndCommit(command).reason, "invalid_origin");
  const challenge = issueConfirmationChallenge(command);
  enqueueConfirmationChallenge(challenge, (proof) => {
    assert.equal(
      guard.evaluateAndCommit({ ...command, approvalProof: proof }).reason,
      "invalid_origin",
    );
  });
  assert.equal(approveConfirmation(challenge.challengeId), true);
});

test("PWM group approval cannot be reused for changed duty or resolution", () => {
  const guard = new HardwareActionBoundary();
  const command = {
    ...base,
    origin: "voice",
    category: "group",
    groupActions: [{ kind: "dimmer", target: "3", pwmResolution: 12, pwmDuty: 2049 }],
  };
  const challenge = issueConfirmationChallenge(command);
  enqueueConfirmationChallenge(challenge, (proof) => {
    const changed = {
      ...command,
      groupActions: [{ ...command.groupActions[0], pwmDuty: 2050 }],
      approvalProof: proof,
    };
    assert.equal(guard.evaluateAndCommit(changed).reason, "requires_explicit_user_confirmation");
    assert.equal(
      guard.evaluateAndCommit({ ...command, approvalProof: proof }).reason,
      "requires_explicit_user_confirmation",
    );
  });
  assert.equal(approveConfirmation(challenge.challengeId), true);
});

test("overlapping mixed groups and single targets preflight all cooldowns without partial commits", () => {
  const guard = new HardwareActionBoundary();
  const single = {
    transport: "mqtt",
    origin: "ui",
    category: "relay",
    state: "on",
    targetKey: "mqtt:pin:2",
    nowMs: 1000,
  };
  assert.equal(guard.evaluateAndCommit(single).allowed, true);
  const group = {
    ...base,
    category: "group",
    targetKey: "mqtt:group:1",
    nowMs: 1100,
    groupActions: [
      { target: "mqtt:pin:1", state: "on" },
      { target: "mqtt:pin:2", kind: "dimmer", pwmResolution: 12, pwmDuty: 100 },
    ],
  };
  assert.equal(guard.evaluateAndAuthorize(group).verdict.reason, "cooldown_active");
  // The failed group must not reserve its other member or group key.
  assert.equal(
    guard.evaluateAndCommit({ ...single, targetKey: "mqtt:pin:1", nowMs: 1100 }).allowed,
    true,
  );
  assert.equal(guard.evaluateAndAuthorize({ ...group, nowMs: 1450 }).verdict.allowed, true);
  const overlap = {
    ...group,
    targetKey: "mqtt:group:2",
    nowMs: 1451,
    groupActions: [
      { target: "mqtt:pin:3", state: "off" },
      { target: "mqtt:pin:2", kind: "dimmer", pwmResolution: 8, pwmDuty: 255 },
    ],
  };
  assert.equal(guard.evaluateAndAuthorize(overlap).verdict.reason, "cooldown_active");
  assert.equal(
    guard.evaluateAndCommit({ ...single, targetKey: "mqtt:pin:3", nowMs: 1451 }).allowed,
    true,
  );
  assert.equal(
    guard.evaluateAndCommit({ ...single, targetKey: "mqtt:pin:2", nowMs: 1449 }).reason,
    "clock_moved_backwards",
  );
});

test("single timer is validated, copied into envelopes and bound to approval", () => {
  const guard = new HardwareActionBoundary();
  const command = { ...base, category: "relay", state: "on", timerSeconds: 12 };
  for (const timerSeconds of [-2, 1.5, Infinity, 2147483648]) {
    assert.equal(guard.evaluateAndAuthorize({ ...command, timerSeconds }).verdict.allowed, false);
  }
  const result = guard.evaluateAndAuthorize(command);
  assert.equal(consumeAuthorizedEnvelope(result.envelope, "mqtt", "test-group").timerSeconds, 12);
  const autonomous = { ...command, origin: "voice", nowMs: 2000 };
  const challenge = issueConfirmationChallenge(autonomous);
  enqueueConfirmationChallenge(challenge, (proof) => {
    assert.equal(
      guard.evaluateAndAuthorize({ ...autonomous, timerSeconds: 13, approvalProof: proof }).verdict
        .reason,
      "requires_explicit_user_confirmation",
    );
  });
  assert.equal(approveConfirmation(challenge.challengeId), true);
});

test("cooldown registry checks batch capacity before committing any key", async () => {
  const { DeviceCooldownRegistry } = await import(
    "../lib/iot/safety-boundary/cooldown-registry.ts"
  );
  const registry = new DeviceCooldownRegistry();
  for (let i = 0; i < 4095; i++) registry.commit(`existing:${i}`, 1000);
  assert.equal(registry.checkMany(["new:1", "new:2"], 1000, 350).reason, "contract_violation");
  assert.throws(() => registry.commitMany(["new:1", "new:2"], 1000), RangeError);
  assert.equal(registry.check("new:1", 1000, 350).ready, true);
  assert.equal(registry.checkMany(["new:1"], 1000, 350).ready, true);
  registry.commitMany(["new:1"], 1000);
  assert.equal(registry.check("new:1", 1001, 350).reason, "cooldown_active");
  assert.equal(registry.check("new:2", 1001, 350).reason, "contract_violation");
  assert.throws(() => registry.commit("new:2", 1001), RangeError);
});
