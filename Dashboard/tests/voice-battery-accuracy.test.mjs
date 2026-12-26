import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { executeVoiceCommandFromCandidates } from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { buildVoiceGrammarHints } from "../features/iot/utils/voiceIntentMatching.ts";
import { AudioContextManager } from "../lib/audio/context.ts";

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

describe("Native voice battery & latency architecture contracts", () => {
  it("defaults new installs to balanced always-on sensitivity and pauses hidden sensor recorder", () => {
    const prefsSrc = readProjectFile("features/iot/hooks/usePreferencesStore.ts");
    const recorderSrc = readProjectFile(
      "features/iot/components/analytics/SensorAnalyticsRecorder.tsx",
    );

    assert.match(prefsSrc, /alwaysOnSensitivity:\s*"balanced"/);
    assert.match(recorderSrc, /visibilitychange/);
    assert.match(recorderSrc, /stopSamplingInterval\(\)/);
  });
});

describe("Persian voice grammar & N-best accuracy", () => {
  it("generates imperative Persian phrases, colloquial wake variants, and terminates with [unk]", () => {
    const hints = buildVoiceGrammarHints({
      wakeWord: "هی خانه",
      segments: [
        { id: "1", title: "لامپ پذیرایی", type: "switch", pin: 12 },
        { id: "2", title: "دما", type: "analog_input", pin: 34 },
      ],
      groupNames: ["آشپزخانه"],
      voiceCommands: [],
    });

    assert.equal(hints.at(-1), "[unk]");
    assert.ok(hints.includes("لامپ پذیرایی روشن کن"), "expected imperative ON form");
    assert.ok(hints.includes("لامپ پذیرایی خاموش کن"), "expected imperative OFF form");
    assert.ok(hints.includes("لامپ پذیرایی رو روشن کن"), "expected colloquial رو روشن کن form");
    assert.ok(hints.includes("ای خانه"), "expected colloquial ای wake variant");
    assert.ok(hints.includes("های خانه"), "expected colloquial های wake variant");
    assert.ok(hints.includes("ای خونه"), "expected colloquial خونه wake variant");
    assert.ok(!hints.includes("دما روشن کن"), "read-only analog sensors must stay excluded");
    assert.ok(hints.length <= 320, `expected <= 320 entries by default, got ${hints.length}`);
  });

  it("promotes a stronger N-best candidate cleanly without double dispatch and respects conversation guard", () => {
    const dispatched = [];
    const toasts = [];
    const context = {
      segments: [
        { id: "s1", title: "لامپ پذیرایی", type: "switch", pin: "12", state: false, groupId: "g1" },
        { id: "s2", title: "کولر اتاق", type: "switch", pin: "14", state: false, groupId: "g1" },
      ],
      groups: [{ id: "g1", name: "سالن" }],
      voiceCommands: [],
      handleSetPinState(pin, state) {
        dispatched.push({ pin, state });
        return { ok: true };
      },
      showToast(message, type) {
        toasts.push({ message, type });
      },
    };

    // Candidate 0 is noisy/unmatched, candidate 2 is an exact valid Persian command
    const res = executeVoiceCommandFromCandidates(
      ["نام پذیری", "لامپ پذیری", "لامپ پذیرایی روشن کن"],
      context,
      { mode: "conversational" },
    );

    assert.equal(res.matched, true);
    assert.equal(res.dispatchedCount, 1);
    assert.deepEqual(dispatched, [{ pin: "12", state: true }]);
    assert.equal(toasts.length, 1);

    // Conversation guard still blocks human-addressed speech & negations
    const guarded = executeVoiceCommandFromCandidates(["عزیزم لامپ پذیرایی رو روشن نکن"], context, {
      mode: "conversational",
    });

    assert.equal(guarded.matched, false);
    assert.equal(guarded.dispatchedCount, 0);
    assert.equal(dispatched.length, 1);
  });
});

describe("AudioContextManager idle power suspension", () => {
  it("auto-suspends after idle timeout when ambient audio is off and fires onSuspend hook", async () => {
    let suspendCalls = 0;
    let onSuspendFired = 0;
    let fakeCtxState = "running";

    const fakeCtx = {
      get state() {
        return fakeCtxState;
      },
      sampleRate: 48_000,
      currentTime: 0,
      destination: {},
      createBuffer: () => ({}),
      createBufferSource: () => ({
        buffer: null,
        connect() {},
        start() {},
        disconnect() {},
        onended: null,
      }),
      resume: async () => {
        fakeCtxState = "running";
      },
      suspend: async () => {
        suspendCalls += 1;
        fakeCtxState = "suspended";
      },
    };

    const originalWindow = globalThis.window;
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const scheduled = [];

    try {
      globalThis.window = {
        // A constructor that returns an object is what `new` hands back, so a plain function
        // stub behaves identically without tripping noConstructorReturn.
        AudioContext: function AudioContextStub() {
          return fakeCtx;
        },
      };
      globalThis.setTimeout = (fn, delay) => {
        const handle = { fn, delay, cleared: false };
        scheduled.push(handle);
        return handle;
      };
      globalThis.clearTimeout = (handle) => {
        if (handle) handle.cleared = true;
      };

      const mgr = new AudioContextManager();
      let ambientPlaying = false;
      mgr.setCanAutoSuspend(() => !ambientPlaying);
      mgr.setOnSuspend(() => {
        onSuspendFired += 1;
      });

      // Running context schedules 12s idle suspend
      mgr.unlock();
      assert.equal(scheduled.length, 1);
      assert.equal(scheduled[0].delay, 12_000);

      // While ambient music is active, timer firing must NOT suspend
      ambientPlaying = true;
      scheduled[0].fn();
      assert.equal(suspendCalls, 0);
      assert.equal(onSuspendFired, 0);

      // Once ambient is off and a click plays, firing the idle timer suspends and notifies listener
      ambientPlaying = false;
      mgr.runWithContext(() => {});
      const latest = scheduled.at(-1);
      assert.equal(latest.cleared, false);
      latest.fn();

      assert.equal(suspendCalls, 1);
      assert.equal(onSuspendFired, 1);
      assert.equal(fakeCtxState, "suspended");
    } finally {
      globalThis.window = originalWindow;
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });
});
