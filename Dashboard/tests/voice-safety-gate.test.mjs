import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  consumeConfirmation,
  createVoiceSafetyState,
  evaluateVoiceCommandSafety,
} from "../features/iot/services/voiceSafetyGate.ts";
import {
  buildVoiceGrammarHints,
  isVoiceStatusQuestion,
} from "../features/iot/utils/voiceIntentMatching.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GATE_SOURCE = path.join(ROOT, "features/iot/services/voiceSafetyGate.ts");
const NOW = 1_800_000_000_000;
const ALLOWED = [{ targetId: "light.kitchen", targetKind: "device" }];

function proposal(overrides = {}) {
  return {
    text: "چراغ آشپزخانه را روشن کن",
    isFinal: true,
    origin: "voice_ptt",
    proposedAtMs: NOW,
    targetId: "light.kitchen",
    targetKind: "device",
    action: "on",
    riskClass: "low",
    ...overrides,
  };
}

// Confirmation off by default in helpers so each check isolates one step.
function policy(overrides = {}) {
  return {
    authorizedTargets: ALLOWED,
    requireConfirmationForClasses: [],
    ...overrides,
  };
}

function run(
  p = proposal(),
  pol = policy(),
  { state = createVoiceSafetyState(), nowMs = NOW, approval } = {},
) {
  return { decision: evaluateVoiceCommandSafety(p, pol, state, nowMs, approval), state };
}

function assertRejected(decision, step) {
  assert.equal(decision.status, "rejected", `expected rejection, got ${JSON.stringify(decision)}`);
  assert.equal(decision.step, step);
}

describe("voice safety gate: origin and final-result check", () => {
  it("rejects partial results", () => {
    assertRejected(run(proposal({ isFinal: false })).decision, "origin_and_final_check");
  });

  it("rejects missing or unknown origins", () => {
    for (const origin of ["voice_web", "scene", "", undefined]) {
      assertRejected(run(proposal({ origin })).decision, "origin_and_final_check");
    }
  });

  it("accepts both allowed voice origins", () => {
    for (const origin of ["voice_always_on", "voice_ptt"]) {
      assert.equal(run(proposal({ origin })).decision.status, "simulated_only");
    }
  });
});

describe("voice safety gate: freshness", () => {
  it("rejects a proposal older than maxProposalAgeMs (default 10 s)", () => {
    assertRejected(run(proposal({ proposedAtMs: NOW - 10_001 })).decision, "freshness_check");
    assert.equal(run(proposal({ proposedAtMs: NOW - 10_000 })).decision.status, "simulated_only");
  });

  it("honours a custom maxProposalAgeMs", () => {
    const decision = run(
      proposal({ proposedAtMs: NOW - 3_001 }),
      policy({ maxProposalAgeMs: 3_000 }),
    ).decision;

    assertRejected(decision, "freshness_check");
  });

  it("rejects invalid, zero, negative, and non-finite timestamps", () => {
    for (const proposedAtMs of [NaN, Infinity, 0, -1, "1800000000000"]) {
      assertRejected(run(proposal({ proposedAtMs })).decision, "freshness_check");
    }
  });

  it("rejects implausibly future timestamps beyond the small skew allowance", () => {
    assertRejected(run(proposal({ proposedAtMs: NOW + 5_000 })).decision, "freshness_check");
  });
});

describe("voice safety gate: payload bounds", () => {
  it("rejects empty and whitespace-only payloads", () => {
    for (const text of ["", "   ", "\t\n"]) {
      assertRejected(run(proposal({ text })).decision, "payload_bounds_check");
    }
  });

  it("rejects payloads above 512 UTF-8 bytes and accepts the boundary", () => {
    assertRejected(run(proposal({ text: "a".repeat(513) })).decision, "payload_bounds_check");
    // Multi-byte characters count by UTF-8 length: 257 Persian letters ≈ 514 bytes.
    assertRejected(run(proposal({ text: "ش".repeat(257) })).decision, "payload_bounds_check");
    const atLimit = run(proposal({ text: "a".repeat(512) })).decision;
    assert.notEqual(atLimit.step, "payload_bounds_check");
  });

  it("rejects control characters", () => {
    for (const ch of ["\u0000", "\u0007", "\u001F", "\u007F"]) {
      assertRejected(run(proposal({ text: `چراغ${ch} روشن کن` })).decision, "payload_bounds_check");
    }
  });

  it("rejects MQTT wildcards in text, target, and action", () => {
    for (const bad of ["+", "#"]) {
      assertRejected(
        run(proposal({ text: `چراغ ${bad} روشن کن` })).decision,
        "payload_bounds_check",
      );
      assertRejected(run(proposal({ targetId: `light.${bad}` })).decision, "payload_bounds_check");
      assertRejected(run(proposal({ action: `on${bad}` })).decision, "payload_bounds_check");
    }
  });
});

describe("voice safety gate: Persian guards (negation, question, condition, narration)", () => {
  it("rejects negations", () => {
    assertRejected(
      run(proposal({ text: "چراغ آشپزخانه را روشن نکن" })).decision,
      "persian_guard_check",
    );
  });

  it("rejects status questions", () => {
    assertRejected(
      run(proposal({ text: "آیا چراغ آشپزخانه روشن است؟" })).decision,
      "persian_guard_check",
    );
  });

  it("rejects conditionals", () => {
    assertRejected(
      run(proposal({ text: "اگر چراغ آشپزخانه روشن باشد" })).decision,
      "persian_guard_check",
    );
  });

  it("rejects past-tense narration", () => {
    assertRejected(
      run(proposal({ text: "دیروز چراغ آشپزخانه را روشن کردم" })).decision,
      "persian_guard_check",
    );
  });

  it("still accepts a plain imperative command", () => {
    assert.equal(
      run(proposal({ text: "چراغ آشپزخانه را روشن کن" })).decision.status,
      "simulated_only",
    );
  });
});

describe("voice safety gate: authorization (fail-closed ACL)", () => {
  it("rejects everything when the allowlist is empty or missing", () => {
    assertRejected(
      run(proposal(), policy({ authorizedTargets: [] })).decision,
      "authorization_acl_check",
    );
    assertRejected(
      run(proposal(), { requireConfirmationForClasses: [] }).decision,
      "authorization_acl_check",
    );
  });

  it("rejects a target that is not on the allowlist", () => {
    assertRejected(run(proposal({ targetId: "lock.front" })).decision, "authorization_acl_check");
  });

  it("rejects a matching id with the wrong kind", () => {
    assertRejected(run(proposal({ targetKind: "group" })).decision, "authorization_acl_check");
  });

  it("rejects ambiguous or unknown target kinds and blank ids", () => {
    assertRejected(run(proposal({ targetKind: "" })).decision, "authorization_acl_check");
    assertRejected(run(proposal({ targetKind: "everything" })).decision, "authorization_acl_check");
    assertRejected(run(proposal({ targetId: "   " })).decision, "authorization_acl_check");
  });

  it("stays exact when the same allowlist array is reused across evaluations", () => {
    const shared = [
      { targetId: "light.kitchen", targetKind: "device" },
      { targetId: "hall.group", targetKind: "group" },
    ];

    assert.equal(
      run(proposal(), policy({ authorizedTargets: shared })).decision.status,
      "simulated_only",
    );
    assert.equal(
      run(
        proposal({ targetId: "hall.group", targetKind: "group" }),
        policy({ authorizedTargets: shared }),
      ).decision.status,
      "simulated_only",
    );
    assertRejected(
      run(proposal({ targetId: "light.bedroom" }), policy({ authorizedTargets: shared }))
        .decision,
      "authorization_acl_check",
    );
    // A new policy object reusing the same array hits the cached index.
    assert.equal(
      run(proposal(), policy({ authorizedTargets: shared })).decision.status,
      "simulated_only",
    );
  });

  it("falls back to exact comparison for malformed allowlist entries", () => {
    const malformed = [{ targetId: 7, targetKind: "device" }];

    assertRejected(
      run(proposal({ targetId: "7" }), policy({ authorizedTargets: malformed })).decision,
      "authorization_acl_check",
    );
  });
});

describe("voice safety gate: cooldown", () => {
  it("blocks the same (target, action) until the cooldown expires", () => {
    const state = createVoiceSafetyState();
    assert.equal(run(proposal(), policy(), { state }).decision.status, "simulated_only");

    assertRejected(
      run(proposal(), policy(), { state, nowMs: NOW + 1_000 }).decision,
      "cooldown_check",
    );
    assertRejected(
      run(proposal(), policy(), { state, nowMs: NOW + 2_499 }).decision,
      "cooldown_check",
    );
    assert.equal(
      run(proposal(), policy(), { state, nowMs: NOW + 2_500 }).decision.status,
      "simulated_only",
    );
  });

  it("keys the cooldown on target and action, not on target alone", () => {
    const state = createVoiceSafetyState();
    run(proposal(), policy(), { state });

    const otherAction = run(proposal({ action: "off" }), policy(), {
      state,
      nowMs: NOW + 100,
    }).decision;

    assert.equal(otherAction.status, "simulated_only");
  });

  it("honours a custom cooldownMs", () => {
    const state = createVoiceSafetyState();
    run(proposal(), policy({ cooldownMs: 500 }), { state });
    assert.equal(
      run(proposal(), policy({ cooldownMs: 500 }), { state, nowMs: NOW + 500 }).decision.status,
      "simulated_only",
    );
  });
});

describe("voice safety gate: confirmation queue", () => {
  const confirmingPolicy = () =>
    policy({ requireConfirmationForClasses: ["low", "medium", "high", "critical"] });

  it("returns awaiting_confirmation with a 15 s one-use record by default", () => {
    const { decision, state } = run(proposal(), confirmingPolicy());
    assert.equal(decision.status, "awaiting_confirmation");
    assert.equal(decision.confirmation.ttlMs, 15_000);
    assert.equal(decision.confirmation.expiresAtMs, NOW + 15_000);
    assert.equal(decision.confirmation.confirmedAtMs, null);
    assert.match(decision.confirmation.confirmationId, /^[0-9a-f-]{36}$/);
    assert.ok(state.pendingConfirmations.has(decision.confirmation.confirmationId));
  });

  it("accepts a valid approval inside the TTL, then rejects its replay", () => {
    const state = createVoiceSafetyState();
    const first = run(proposal(), confirmingPolicy(), { state }).decision;

    const approval = {
      confirmationId: first.confirmation.confirmationId,
      commandDigest: first.confirmation.commandDigest,
      confirmedAtMs: NOW + 1_000,
    };

    const approved = run(proposal(), confirmingPolicy(), {
      state,
      nowMs: NOW + 1_000,
      approval,
    }).decision;

    assert.equal(approved.status, "simulated_only");

    // The approved call set a 2.5 s cooldown until NOW+3500. Replay at NOW+4000 clears it,
    // so the replay is rejected by the confirmation step, not the cooldown.
    const replay = run(proposal({ proposedAtMs: NOW + 4_000 }), confirmingPolicy(), {
      state,
      nowMs: NOW + 4_000,
      approval,
    }).decision;

    assert.equal(replay.status, "rejected");
    assert.equal(replay.reason, "confirmation_replayed");
  });

  it("rejects an approval that arrives after the TTL", () => {
    const state = createVoiceSafetyState();
    const first = run(proposal(), confirmingPolicy(), { state }).decision;

    const approval = {
      confirmationId: first.confirmation.confirmationId,
      commandDigest: first.confirmation.commandDigest,
      confirmedAtMs: NOW + 15_001,
    };

    // Use a fresh proposal at the late time so the freshness check passes and the TTL check is reached.
    const lateNow = NOW + 15_001;

    const late = run(proposal({ proposedAtMs: lateNow }), confirmingPolicy(), {
      state,
      nowMs: lateNow,
      approval: { ...approval, confirmedAtMs: lateNow },
    }).decision;

    assertRejected(late, "confirmation_queue_gate");
    assert.equal(late.reason, "confirmation_expired");
  });

  it("rejects an approval whose digest does not match the command", () => {
    const state = createVoiceSafetyState();
    const first = run(proposal(), confirmingPolicy(), { state }).decision;

    const mismatched = run(proposal(), confirmingPolicy(), {
      state,
      nowMs: NOW + 500,
      approval: {
        confirmationId: first.confirmation.confirmationId,
        commandDigest: '["other"]',
        confirmedAtMs: NOW + 500,
      },
    }).decision;

    assertRejected(mismatched, "confirmation_queue_gate");
    assert.equal(mismatched.reason, "confirmation_digest_mismatch");
  });

  it("rejects an unknown confirmation id and an approval dated before it was issued", () => {
    const state = createVoiceSafetyState();

    const unknown = run(proposal(), confirmingPolicy(), {
      state,
      approval: { confirmationId: "not-issued", commandDigest: "x", confirmedAtMs: NOW },
    }).decision;

    assert.equal(unknown.reason, "confirmation_unknown");

    const first = run(proposal(), confirmingPolicy(), { state, nowMs: NOW }).decision;

    const backdated = run(proposal(), confirmingPolicy(), {
      state,
      nowMs: NOW + 100,
      approval: {
        confirmationId: first.confirmation.confirmationId,
        commandDigest: first.confirmation.commandDigest,
        confirmedAtMs: NOW - 1,
      },
    }).decision;

    assert.equal(backdated.reason, "confirmation_timestamp_invalid");
  });

  it("consumeConfirmation is one-use at the function level", () => {
    const state = createVoiceSafetyState();
    const { confirmation } = run(proposal(), confirmingPolicy(), { state }).decision;

    const approval = {
      confirmationId: confirmation.confirmationId,
      commandDigest: confirmation.commandDigest,
      confirmedAtMs: NOW,
    };

    assert.equal(consumeConfirmation(state, approval, NOW).ok, true);
    assert.equal(consumeConfirmation(state, approval, NOW).ok, false);
  });
});

describe("voice safety gate: default live-dispatch lock", () => {
  it("returns simulated_only by default even after all checks and user confirmation", () => {
    const state = createVoiceSafetyState();
    const pol = policy({ requireConfirmationForClasses: ["low"] });
    const first = run(proposal(), pol, { state }).decision;

    const approved = run(proposal(), pol, {
      state,
      nowMs: NOW + 100,
      approval: {
        confirmationId: first.confirmation.confirmationId,
        commandDigest: first.confirmation.commandDigest,
        confirmedAtMs: NOW + 100,
      },
    }).decision;

    assert.equal(approved.status, "simulated_only");
    assert.notEqual(approved.status, "live_dispatch_allowed");
  });

  it("never returns live_dispatch_allowed unless liveDispatchUnlocked is exactly true", () => {
    for (const liveDispatchUnlocked of [undefined, false, "true", 1, null]) {
      const { decision } = run(proposal(), policy({ liveDispatchUnlocked }));
      assert.equal(decision.status, "simulated_only", `value ${String(liveDispatchUnlocked)}`);
    }
  });

  it("only an explicit true unlocks, and only after every other check passes", () => {
    assert.equal(
      run(proposal(), policy({ liveDispatchUnlocked: true })).decision.status,
      "live_dispatch_allowed",
    );
    assertRejected(
      run(proposal({ targetId: "lock.front" }), policy({ liveDispatchUnlocked: true })).decision,
      "authorization_acl_check",
    );
  });
});

describe("voice safety gate: source isolation", () => {
  const source = readFileSync(GATE_SOURCE, "utf8");

  it("imports nothing from transports, Bluetooth, fetch, or Capacitor", () => {
    const specifiers = [...source.matchAll(/^\s*import[^;]*?from\s+["']([^"']+)["']/gm)].map(
      (m) => m[1],
    );

    for (const spec of specifiers) {
      assert.doesNotMatch(
        spec,
        /mqtt|^ws$|bluetooth|fetch|@capacitor|websocket/i,
        `forbidden import ${spec}`,
      );
    }
  });

  it("calls no network, socket, or Bluetooth API", () => {
    assert.doesNotMatch(source, /\bfetch\s*\(|new WebSocket|navigator\.bluetooth|XMLHttpRequest/);
  });
});

describe("voice safety gate: rename of legacy Vosk helpers", () => {
  it("exports the renamed grammar builder", () => {
    assert.equal(buildVoiceGrammarHints.name, "buildVoiceGrammarHints");
  });

  it("leaves no active references to the old helper names", () => {
    const oldNames = [
      ["buildVosk", "GrammarHints"].join(""),
      ["cleanVosk", "LexiconPhrase"].join(""),
    ];

    const activeDirs = ["app", "components", "features", "lib", "tests", "scripts"];
    const hits = [];

    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const abs = path.join(dir, name);

        if (statSync(abs).isDirectory()) walk(abs);
        else if (/\.(ts|tsx|mjs|js)$/.test(name) && !abs.endsWith("voice-safety-gate.test.mjs")) {
          const text = readFileSync(abs, "utf8");

          for (const old of oldNames) if (text.includes(old)) hits.push(`${abs} -> ${old}`);
        }
      }
    };

    for (const dir of activeDirs) walk(path.join(ROOT, dir));
    assert.deepEqual(hits, []);
  });
});

describe("formal Persian yes/no status questions", () => {
  it("detects formal yes/no questions with stative endings", () => {
    assert.equal(isVoiceStatusQuestion("آیا چراغ آشپزخانه روشن است؟"), true);
    assert.equal(isVoiceStatusQuestion("آیا پنکه خاموش هست؟"), true);
    assert.equal(isVoiceStatusQuestion("چراغ آشپزخانه روشن است؟"), true);
  });

  it("does not flag imperatives or plain stative statements as questions", () => {
    assert.equal(isVoiceStatusQuestion("چراغ آشپزخانه را روشن کن"), false);
    assert.equal(isVoiceStatusQuestion("روشن است"), false);
    assert.equal(isVoiceStatusQuestion("پنکه را خاموش کن"), false);
  });
});
