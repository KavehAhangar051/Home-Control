import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HardwareActionBoundary,
  consumeAuthorizedEnvelope,
} from "../lib/iot/safety-boundary/hardware-action-guard.ts";
import {
  issueConfirmationChallenge,
  authorizeChallengeFromUI,
} from "../lib/iot/safety-boundary/confirmation-challenges.ts";
import {
  approveConfirmation,
  enqueueConfirmationChallenge,
  getConfirmationQueueSnapshot,
  rejectConfirmation,
} from "../lib/iot/safety-boundary/confirmation-queue.ts";

const cmd = (extra = {}) => ({
  target: "Home/Test/Command",
  transport: "mqtt",
  category: "relay",
  origin: "voice",
  state: "on",
  ...extra,
});

test("queue approves FIFO once and retry uses a sealed one-shot payload", () => {
  const guard = new HardwareActionBoundary();
  const command = cmd();
  assert.equal(
    guard.evaluateAndAuthorize(command).verdict.reason,
    "requires_explicit_user_confirmation",
  );
  const challenge = issueConfirmationChallenge(command);
  const second = issueConfirmationChallenge(cmd({ state: "off" }));
  const sends = [];
  let proofUsed;
  assert.equal(
    enqueueConfirmationChallenge(
      challenge,
      (proof) => {
        proofUsed = proof;
        const result = guard.evaluateAndAuthorize({ ...command, approvalProof: proof });
        sends.push(consumeAuthorizedEnvelope(result.envelope, "mqtt", "mqtt:Home/Test/Command"));
        assert.throws(() =>
          consumeAuthorizedEnvelope(result.envelope, "mqtt", "mqtt:Home/Test/Command"),
        );
      },
      "diagnostic only",
    ),
    true,
  );
  assert.equal(
    enqueueConfirmationChallenge(second, () => sends.push("unexpected")),
    true,
  );
  assert.equal(
    enqueueConfirmationChallenge(challenge, () => {}),
    false,
  );
  assert.equal(approveConfirmation(second.challengeId), false);
  assert.equal(sends.length, 0);
  assert.equal(approveConfirmation(challenge.challengeId), true);
  assert.deepEqual(sends, [{ state: "on", bleBytes: undefined }]);
  assert.equal(approveConfirmation(challenge.challengeId), false);
  guard.resetDeviceCooldown();
  assert.equal(
    guard.evaluateAndCommit({ ...command, approvalProof: proofUsed }).reason,
    "requires_explicit_user_confirmation",
  );
  assert.equal(rejectConfirmation(second.challengeId), true);
  assert.equal(authorizeChallengeFromUI(second.challengeId, second.commandDigest), null);
  assert.equal(sends.length, 1);
});

test("expiration and rejection discard retries without sending", async () => {
  let sends = 0;
  const challenge = issueConfirmationChallenge(cmd(), 20);
  assert.equal(
    enqueueConfirmationChallenge(challenge, () => sends++),
    true,
  );
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(getConfirmationQueueSnapshot().pending.length, 0);
  assert.equal(approveConfirmation(challenge.challengeId), false);
  assert.equal(sends, 0);
});

test("manual controls, target cooldown, and non-finite bounds do not need telemetry", () => {
  const guard = new HardwareActionBoundary();
  const manual = cmd({ origin: "ui", nowMs: 1000 });
  assert.equal(guard.evaluateAndAuthorize(manual).verdict.allowed, true);
  assert.equal(guard.evaluateAndCommit({ ...manual, nowMs: 1050 }).reason, "cooldown_active");
  assert.equal(guard.evaluateAndCommit({ ...manual, nowMs: 999 }).reason, "clock_moved_backwards");
  assert.equal(guard.evaluateAndCommit({ ...manual, target: "Other", nowMs: 1000 }).allowed, true);
  for (const percent of [150, NaN, Infinity]) {
    assert.equal(
      new HardwareActionBoundary().evaluateAndCommit(
        cmd({ category: "dimmer", brightnessPercent: percent }),
      ).allowed,
      false,
    );
  }
});

test("an approval attempted during cooldown cannot be replayed after cooldown or a fault", () => {
  const guard = new HardwareActionBoundary();
  const base = cmd({ origin: "ui", nowMs: 1000 });
  assert.equal(guard.evaluateAndCommit(base).allowed, true);
  const voice = cmd({ nowMs: 1001 });
  const challenge = issueConfirmationChallenge(voice);
  let proof;
  enqueueConfirmationChallenge(challenge, (issued) => {
    proof = issued;
    assert.equal(
      guard.evaluateAndCommit({ ...voice, approvalProof: issued }).reason,
      "cooldown_active",
    );
  });
  assert.equal(approveConfirmation(challenge.challengeId), true);
  guard.resetDeviceCooldown();
  assert.equal(
    guard.evaluateAndCommit({ ...voice, approvalProof: proof }).reason,
    "requires_explicit_user_confirmation",
  );

  const challenge2 = issueConfirmationChallenge(voice);
  enqueueConfirmationChallenge(challenge2, (issued) => {
    assert.equal(
      guard.evaluateAndCommit({
        ...voice,
        approvalProof: issued,
        deviceState: { reachable: true, inFault: true },
      }).reason,
      "device_in_fault",
    );
    assert.equal(
      guard.evaluateAndCommit({ ...voice, approvalProof: issued }).reason,
      "requires_explicit_user_confirmation",
    );
  });
  assert.equal(approveConfirmation(challenge2.challengeId), true);
});
