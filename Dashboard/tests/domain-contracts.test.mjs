import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
  getSafeVoiceGroupNames,
  getSimilarity,
  matchWakeWord,
  normalizePhonetics,
} from "../components/MasterHeader/VoiceCommandButton/utils.ts";
import { buildVoiceGrammarHints } from "../features/iot/utils/voiceIntentMatching.ts";
import {
  buildValidatedAutomationDraft,
  inferAutomationEditType,
} from "../features/iot/components/AutomationsDrawer/hooks/useAutomationForm.ts";
import {
  canConnectWorkflowPorts,
  collectGroupMemberSegmentIds,
  createEmptyWorkflow,
  createWorkflowNode,
  evaluateWorkflowGraph,
  isTriggerWorkflowNodeKind,
} from "../features/iot/components/workflows/workflowEngine.ts";
import { buildEspConfig } from "../features/iot/hooks/achaemenidState/core/buildEspConfig.ts";
import {
  createHardwareSegmentId,
  planAddSegment,
} from "../features/iot/hooks/achaemenidState/core/segmentOperations.ts";
import {
  deserializeFromCloudflare,
  normalizeSegmentRule,
  resolveSegmentGroup,
  serializeToCloudflare,
} from "../features/iot/services/cloudflare/mappers.ts";
import { InMemoryDeviceSyncAdapter } from "../features/iot/services/deviceGatewayAdapter.ts";
import {
  evaluateMacroCondition,
  evaluateMacroExecution,
  normalizeMacroRecord,
  validateMacroDraft,
} from "../features/iot/utils/macroEngine.ts";
import { validateEsp32Pin } from "../features/iot/utils/pinValidation.ts";

describe("ESP32-S3 N16R8 Hardware Pin Validation Contracts", () => {
  it("accepts valid general-purpose output pins including GPIO 6..11 and 38..39", () => {
    for (const pin of ["2", "8", "38", "39"]) {
      const res = validateEsp32Pin(pin, "relay");
      assert.equal(res.isValid, true, `Expected GPIO ${pin} to be valid`);
      assert.equal(res.isWarning, undefined);
    }
  });

  it("rejects out-of-range, empty, or non-integer pins and preserves monomorphic shape", () => {
    const expectedKeys = ["isValid", "message", "isWarning"];
    for (const invalid of ["-1", "40", "abc", "", " ", "02"]) {
      const res = validateEsp32Pin(invalid, "relay");
      assert.equal(res.isValid, false);
      assert.deepEqual(Object.keys(res), expectedKeys);
    }
    assert.deepEqual(Object.keys(validateEsp32Pin("2", "relay")), expectedKeys);
    assert.deepEqual(Object.keys(validateEsp32Pin("8", "relay")), expectedKeys);
    assert.deepEqual(Object.keys(validateEsp32Pin("19", "relay")), expectedKeys);
  });

  it("rejects non-existent (GPIO 22..25) and internal Flash / Octal PSRAM (GPIO 26..37) pins", () => {
    for (let pin = 22; pin <= 37; pin++) {
      const res = validateEsp32Pin(String(pin), "relay");
      assert.equal(res.isValid, false, `Expected GPIO ${pin} to be rejected on ESP32-S3 N16R8`);
    }
  });

  it("warns without blocking on boot strapping (0, 3) and native USB (19, 20) pins", () => {
    for (const pin of ["0", "3", "19", "20"]) {
      const pwmRes = validateEsp32Pin(pin, "analog_output");
      assert.equal(pwmRes.isValid, true);
      assert.equal(pwmRes.isWarning, true);
    }
    for (const pin of ["19", "20"]) {
      const digitalRes = validateEsp32Pin(pin, "input");
      assert.equal(digitalRes.isValid, true);
      assert.equal(digitalRes.isWarning, true);
    }
  });

  it("enforces ESP32-S3 ADC1-only constraints (GPIO 1..10) for analog_input", () => {
    const expectedKeys = ["isValid", "message", "isWarning"];

    for (let pin = 1; pin <= 10; pin++) {
      const res = validateEsp32Pin(String(pin), "analog_input");
      assert.equal(res.isValid, true, `Expected ADC1 GPIO ${pin} to be valid`);
      assert.equal(res.isWarning, undefined);
      assert.deepEqual(Object.keys(res), expectedKeys);
    }

    for (const badPin of [
      "0",
      "11",
      "12",
      "13",
      "14",
      "15",
      "18",
      "21",
      "26",
      "32",
      "34",
      "38",
      "39",
    ]) {
      const res = validateEsp32Pin(badPin, "analog_input");
      assert.equal(res.isValid, false, `Expected non-ADC1 GPIO ${badPin} to be rejected`);
      assert.deepEqual(Object.keys(res), expectedKeys);
    }
  });
});

describe("Persian Voice Command Engine Contracts", () => {
  it("normalizes Persian homophones and ZWNJ/whitespace consistently", () => {
    assert.equal(normalizePhonetics("اتاق\u200cخواب   روشن"), "اتاق خواب روشن");
    assert.equal(normalizePhonetics("غرفه صبا"), normalizePhonetics("قرفه سبا"));
    assert.equal(normalizePhonetics("حیاط خلوت"), normalizePhonetics("هیات خلوت"));
  });

  it("computes Levenshtein similarity deterministically", () => {
    assert.equal(getSimilarity("روشن", "روشن"), 1);
    assert.equal(getSimilarity("", ""), 1);
    assert.equal(getSimilarity("روشن", ""), 0);
    assert.ok(getSimilarity("چراغ پذیرایی", "چراغ پزیرایی") >= 0.9);
  });

  it("prioritizes a macro over a stale pin field in legacy voice actions", async () => {
    const executed = [];
    const dispatched = [];

    const result = executeVoiceCommand("حالت شب!", {
      voiceCommands: [
        {
          phrase: "حالت شب",
          actions: [{ targetMacro: "macro-sleep", targetPin: "4", actionOn: true }],
        },
      ],
      macros: [{ id: "macro-sleep", title: "حالت خواب", actions: [{ targetPin: "12", actionOn: true }] }],
      segments: [
        { pin: "4", title: "چراغ اشتباه" },
        { pin: "12", title: "چراغ اصلی" },
      ],
      handleSetPinState: () => assert.fail("Should use macro execution"),
      handleBatchPinState: (actions) => {
        dispatched.push(...actions);
        return true;
      },
      handleExecuteMacro: async (macro) => {
        executed.push(macro.id);
        return { delivered: true };
      },
      showToast: () => {},
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(result.matched, true);
    assert.deepEqual(executed, ["macro-sleep"]);
    assert.deepEqual(dispatched, []);
  });

  it("unfolds macros and deduplicates conflicting pin actions in custom voice commands", () => {
    let dispatchedBatch = [];
    const toasts = [];

    executeVoiceCommand("حالت شب!", {
      voiceCommands: [
        {
          phrase: "حالت شب",
          actions: [{ targetPin: "4", actionOn: true }, { targetMacro: "macro-sleep" }],
        },
      ],
      macros: [
        {
          id: "macro-sleep",
          actions: [
            { targetPin: "4", actionOn: false },
            { targetPin: "12", actionOn: true },
          ],
        },
      ],
      segments: [],
      handleSetPinState: () => {
        assert.fail("Should dispatch via handleBatchPinState for custom commands");
      },
      handleBatchPinState: (actions) => {
        dispatchedBatch = actions;
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    });

    assert.deepEqual(dispatchedBatch, [
      { targetPin: "4", actionOn: false },
      { targetPin: "12", actionOn: true },
    ]);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "success");
  });

  it("matches prefix and suffix segment intents with polite Persian verb endings", () => {
    const singleCalls = [];
    const toasts = [];

    const context = {
      voiceCommands: [],
      macros: [],
      segments: [{ pin: "18", title: "چراغ مطالعه" }],
      handleSetPinState: (pin, state) => {
        singleCalls.push({ pin, state });
      },
      handleBatchPinState: () => {},
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    };

    executeVoiceCommand("چراغ مطالعه را روشن کن", context);
    executeVoiceCommand("خاموش کردن چراغ مطالعه", context);

    assert.deepEqual(singleCalls, [
      { pin: "18", state: true },
      { pin: "18", state: false },
    ]);
    assert.equal(toasts.length, 2);
  });

  it("dispatches natural on/off requests to a group only when every member is authorized output", () => {
    const allSegments = [
      { pin: "18", title: "سقف", type: "gpio_toggle", group: "چراغ سالن" },
      { pin: "19", title: "دیوار", type: "analog_output", group: "چراغ سالن" },
    ];
    const actions = [];
    const safeGroupNames = getSafeVoiceGroupNames(allSegments, allSegments);
    const context = {
      voiceCommands: [],
      macros: [],
      segments: allSegments,
      safeGroupNames,
      handleSetPinState: () => assert.fail("group should dispatch as one batch"),
      handleBatchPinState: (batch) => actions.push(batch),
      showToast: () => {},
    };

    const result = executeVoiceCommand("گروه چراغ سالن را روشن کن", context);

    assert.deepEqual(safeGroupNames, ["چراغ سالن"]);
    const groupGrammar = buildVoiceGrammarHints({
      segments: allSegments,
      groupNames: safeGroupNames,
    });
    assert.ok(groupGrammar.includes("چراغ سالن روشن"));
    assert.ok(groupGrammar.includes("چراغ سالن خاموش"));
    assert.equal(result.kind, "group");
    assert.equal(result.dispatchedCount, 2);
    const offResult = executeVoiceCommand("چراغ سالن را خاموش کن", context);

    assert.deepEqual(actions, [
      [
        { targetPin: "18", actionOn: true },
        { targetPin: "19", actionOn: true },
      ],
      [
        { targetPin: "18", actionOn: false },
        { targetPin: "19", actionOn: false },
      ],
    ]);
    assert.equal(offResult.kind, "group");

    const mixedGroup = [
      ...allSegments,
      { pin: "34", title: "ورودی", type: "input", group: "چراغ سالن" },
    ];
    const mixedCalls = [];
    const mixedSafeGroups = getSafeVoiceGroupNames(mixedGroup, allSegments);
    const mixedResult = executeVoiceCommand("چراغ سالن را خاموش کن", {
      ...context,
      safeGroupNames: mixedSafeGroups,
      handleBatchPinState: (batch) => mixedCalls.push(batch),
    });

    assert.deepEqual(mixedSafeGroups, []);
    assert.equal(mixedResult.matched, false);
    assert.deepEqual(mixedCalls, []);
  });

  it("blocks input-only/invalid pins and input/placeholder segments from voice actuation", () => {
    const singleCalls = [];
    const batchCalls = [];
    const toasts = [];

    const context = {
      voiceCommands: [
        {
          phrase: "تست پین نامعتبر",
          actions: [
            { targetPin: "34", actionOn: true },
            { targetPin: "26", actionOn: true },
            { targetPin: "12", actionOn: true },
          ],
        },
        {
          phrase: "فرمان خالی",
          actions: [{ targetPin: "34", actionOn: true }],
        },
      ],
      macros: [],
      segments: [
        { pin: "34", title: "سنسور حرکت", type: "input" },
        { pin: "12", title: "روشنایی", type: "relay" },
        { pin: "13", title: "جایگاه خالی", type: "placeholder" },
      ],
      handleSetPinState: (pin, state) => {
        singleCalls.push({ pin, state });
      },
      handleBatchPinState: (actions) => {
        batchCalls.push(actions);
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    };

    const partial = executeVoiceCommand("تست پین نامعتبر", context);
    assert.equal(partial.matched, true);
    assert.equal(partial.kind, "custom");
    assert.equal(partial.dispatchedCount, 1);
    assert.deepEqual(partial.skippedPins, ["34", "26"]);
    assert.deepEqual(batchCalls, [[{ targetPin: "12", actionOn: true }]]);

    const emptyCmd = executeVoiceCommand("فرمان خالی", context);
    assert.equal(emptyCmd.matched, true);
    assert.equal(emptyCmd.kind, "custom");
    assert.equal(emptyCmd.dispatchedCount, 0);
    assert.equal(toasts[toasts.length - 1].type, "error");

    const sensorRes = executeVoiceCommand("سنسور حرکت را روشن کن", context);
    assert.equal(sensorRes.matched, false);
    assert.equal(sensorRes.dispatchedCount, 0);

    const placeholderRes = executeVoiceCommand("جایگاه خالی را روشن کن", context);
    assert.equal(placeholderRes.matched, false);
    assert.equal(singleCalls.length, 0);

    const adcRes = executeVoiceCommand("سنسور نور را روشن کن", {
      ...context,
      segments: [{ pin: "4", title: "سنسور نور", type: "analog_input" }],
    });
    assert.equal(adcRes.matched, false);
    assert.equal(adcRes.dispatchedCount, 0);
  });

  it("withholds false success toast when async pin dispatch resolves to false", async () => {
    const toasts = [];

    executeVoiceCommand("چراغ تست را روشن کن", {
      voiceCommands: [],
      macros: [],
      segments: [{ pin: "18", title: "چراغ تست", type: "relay" }],
      handleSetPinState: async () => false,
      handleBatchPinState: async () => false,
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    });

    await Promise.resolve();
    assert.equal(toasts.length, 0);

    executeVoiceCommand("چراغ تست را خاموش کن", {
      voiceCommands: [],
      macros: [],
      segments: [{ pin: "18", title: "چراغ تست", type: "relay" }],
      handleSetPinState: async () => true,
      handleBatchPinState: async () => true,
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    });

    await Promise.resolve();
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "success");
  });

  it("extracts colloquial Persian commands embedded in casual home conversation", () => {
    const batchCalls = [];
    const singleCalls = [];
    const toasts = [];

    const context = {
      voiceCommands: [
        {
          phrase: "لامپ آشپزخانه روشن شود",
          matchingMode: "semantic",
          actions: [{ targetPin: "16", actionOn: true }],
        },
      ],
      macros: [],
      segments: [
        { pin: "16", title: "لامپ آشپزخانه", type: "relay" },
        { pin: "18", title: "کولر پذیرایی", type: "relay" },
      ],
      handleSetPinState: (pin, state) => {
        singleCalls.push({ pin, state });
      },
      handleBatchPinState: (actions) => {
        batchCalls.push(actions);
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    };

    const colloquialCustomVariants = [
      "لامپ آشپزخونه رو روشن کن",
      "لامپ اشپرخانه روشن شود",
      "لامپ آشپزخونه روشن بشه",
      "قبل از شام لامپ آشپزخونه رو روشن کن مرسی",
      "یه لحظه لامپ آشپزخونه رو روشن کن",
    ];

    for (const utterance of colloquialCustomVariants) {
      const res = executeVoiceCommand(utterance, context, { mode: "conversational" });
      assert.equal(res.matched, true, `Expected conversational match for: ${utterance}`);
      assert.equal(res.kind, "custom");
      assert.equal(res.dispatchedCount, 1);
    }

    assert.equal(batchCalls.length, colloquialCustomVariants.length);

    // Opposite polarity on custom command must NOT trigger the "on" custom command; instead it turns off the segment
    const offRes = executeVoiceCommand("یه لحظه لامپ اشپز خونه رو خاموشش کن", context, {
      mode: "conversational",
    });
    assert.equal(offRes.matched, true);
    assert.equal(offRes.kind, "segment");
    assert.deepEqual(singleCalls[0], { pin: "16", state: false });

    // Embedded segment command inside neutral casual sentence
    const acRes = executeVoiceCommand(
      "بیا دیگه خیلی گرمه کولر پذیرایی رو روشن میکنی مرسی",
      context,
      { mode: "conversational" },
    );
    assert.equal(acRes.matched, true);
    assert.equal(acRes.kind, "segment");
    assert.deepEqual(singleCalls[1], { pin: "18", state: true });
  });

  it("blocks false positives from emotional/human-addressed speech, past-tense stories, conditionals, negations, and status questions", () => {
    let triggered = 0;
    const toasts = [];
    const context = {
      voiceCommands: [
        {
          phrase: "لامپ آشپزخانه روشن شود",
          matchingMode: "semantic",
          actions: [{ targetPin: "16", actionOn: true }],
        },
      ],
      macros: [],
      segments: [{ pin: "16", title: "لامپ آشپزخانه", type: "relay" }],
      handleSetPinState: () => {
        triggered += 1;
      },
      handleBatchPinState: () => {
        triggered += 1;
      },
      showToast: (msg, type) => {
        toasts.push({ msg, type });
      },
    };

    const nonCommands = [
      // Emotional / affectionate / human-addressed speech must always be ignored
      "عزیزم لامپ آشپزخونه رو روشن کن",
      "لامپ آشپزخونه رو روشن عزیزیم",
      "سلام عزیزم قبل از شام لامپ آشپزخونه رو روشن کن",
      "مامان لامپ آشپزخونه رو روشن کن",
      "داداش لامپ آشپزخونه رو خاموش کن",
      // Past-tense storytelling & conditionals
      "دیروز لامپ آشپزخونه رو روشن کردم",
      "یادمه لامپ آشپزخونه روشن بود",
      "اگه لامپ آشپزخونه روشن شه خوبه",
      "میخواستم لامپ آشپزخونه رو روشن کنم",
      // Negations, status questions, and casual chat
      "لامپ آشپزخونه سوخته باید عوضش کنیم",
      "لامپ آشپزخونه رو روشن نکن",
      "چرا لامپ آشپزخونه روشنه",
      "دیروز رفتیم آشپزخونه غذا درست کردیم",
    ];

    for (const sentence of nonCommands) {
      const res = executeVoiceCommand(sentence, context, { mode: "conversational" });
      assert.equal(res.matched, false, `Expected non-command rejection for: ${sentence}`);
    }

    // Emotional speech must also be ignored in direct Push-to-Talk mode
    const directEmotional = executeVoiceCommand("عزیزم لامپ آشپزخونه رو روشن کن", context, {
      mode: "direct",
    });
    assert.equal(directEmotional.matched, false);

    assert.equal(triggered, 0);
    assert.equal(toasts.length, 0);
  });

  it("rescues misheard #1 Vosk transcript via N-best alternatives, supports fuzzy wake word, and builds grammar hints", () => {
    const calls = [];
    const res = executeVoiceCommandFromCandidates(
      ["لامپ اش پز خونه", "لامپ آشپزخونه رو روشن کن"],
      {
        voiceCommands: [],
        macros: [],
        segments: [{ pin: "16", title: "لامپ آشپزخانه", type: "relay" }],
        handleSetPinState: (pin, state) => {
          calls.push({ pin, state });
        },
        handleBatchPinState: () => {},
        showToast: () => {},
      },
      { mode: "conversational" },
    );

    assert.equal(res.matched, true);
    assert.deepEqual(calls, [{ pin: "16", state: true }]);

    const wakeMatch = matchWakeWord("سلام هی خونه لامپ آشپزخونه رو روشن کن", "هی خانه");
    assert.equal(wakeMatch.matched, true);
    assert.equal(wakeMatch.remainder, "لامپ اشپزخونه رو روشن کن");

    const grammar = buildVoiceGrammarHints({
      segments: [
        { title: "لامپ آشپزخانه", type: "relay" },
        { title: "سنسور دما", type: "analog_input" },
      ],
      voiceCommands: [{ phrase: "حالت شب" }],
      wakeWord: "هی خانه",
    });
    assert.equal(grammar[grammar.length - 1], "[unk]");
    assert.ok(grammar.includes("لامپ اشپزخونه"));
    assert.ok(grammar.includes("لامپ اشپزخانه"));
    assert.ok(grammar.includes("حالت شب"));
    assert.ok(!grammar.includes("سنسور دما"));
  });

  it("preserves Persian آ lexicon spellings and guard anchors in Vosk grammar, merges راه رو, and promotes higher-confidence N-best matches", () => {
    const grammar = buildVoiceGrammarHints({
      segments: [
        { title: "لامپ آشپزخانه", type: "relay" },
        { title: "پمپ آب", type: "relay" },
      ],
      voiceCommands: [{ phrase: "حالت آفتابی" }],
      wakeWord: "هی خانه",
    });

    assert.ok(grammar.includes("لامپ آشپزخانه"));
    assert.ok(grammar.includes("آشپزخانه"));
    assert.ok(grammar.includes("پمپ آب"));
    assert.ok(grammar.includes("لامپ آشپزخانه روشن"));
    assert.ok(grammar.includes("عزیزم"));
    assert.ok(grammar.includes("دیروز"));
    assert.ok(!grammar.includes("پارکینگ"));

    const calls = [];
    const ctx = {
      voiceCommands: [],
      macros: [],
      segments: [
        { pin: "12", title: "چراغ راهرو", type: "relay" },
        { pin: "13", title: "پمپ آب", type: "relay" },
        { pin: "14", title: "لامپ حال", type: "relay" },
        { pin: "15", title: "لامپ خال", type: "relay" },
      ],
      handleSetPinState: (pin, state) => {
        calls.push({ pin, state });
      },
      handleBatchPinState: () => {},
      showToast: () => {},
    };

    const splitCorridor = executeVoiceCommand("چراغ راه رو رو روشن کنین", ctx, {
      mode: "conversational",
    });
    assert.equal(splitCorridor.matched, true);
    assert.deepEqual(calls.at(-1), { pin: "12", state: true });

    const suffixed = executeVoiceCommand("پمپ آب روشنشو", ctx, { mode: "conversational" });
    assert.equal(suffixed.matched, true);
    assert.deepEqual(calls.at(-1), { pin: "13", state: true });

    const pastNarrative = executeVoiceCommand("پریشب پمپ آب روشن بود", ctx, {
      mode: "conversational",
    });
    assert.equal(pastNarrative.matched, false);

    // N-best confidence promotion: #1 is fuzzy ("لامپ بال" ~0.875 vs "لامپ حال"), #2 is exact ("پمپ آب")
    const beforeLen = calls.length;
    const promoted = executeVoiceCommandFromCandidates(
      ["لامپ گال روشن کن", "پمپ آب روشن کن"],
      {
        ...ctx,
        segments: [
          { pin: "14", title: "لامپ سالن", type: "relay" },
          { pin: "13", title: "پمپ آب", type: "relay" },
        ],
      },
      { mode: "conversational" },
    );
    assert.equal(promoted.matched, true);
    assert.equal(calls.length, beforeLen + 1);
    assert.deepEqual(calls.at(-1), { pin: "13", state: true });
  });
});

describe("Cloudflare & ESP32 Config Boundary Serialization Contracts", () => {
  it("preserves shared device configuration while keeping personal appearance browser-local", () => {
    const built = buildEspConfig({
      segments: [{ id: "seg-1", pin: "5", title: "نور مخفی", type: "relay", group: "LivingRoom" }],
      automations: [],
      macros: [{ id: "m1", title: "ورود", actions: [{ targetPin: "5", actionOn: true }] }],
      voiceCommands: [
        { id: "vc1", phrase: "نور مخفی", actions: [{ targetPin: "5", actionOn: true }] },
      ],
      wifiNetworks: [{ ssid: "HomeNet", password: "secret" }],
      wifiNetworksConfigured: true,
      wifiApConfig: null,
      mqttConfig: { broker_ws_url: "wss://broker.example/mqtt", base_topic: "home/esp32", qos: 1 },
    });

    const serialized = serializeToCloudflare(built);
    assert.equal(serialized.segments_definition.length, 1);
    assert.equal(serialized.segments_definition[0].id, "seg-1");
    assert.equal(serialized.preferences.header_animation, "fade");
    assert.equal(serialized.preferences.header_title, "Home-Control");
    assert.equal(serialized.preferences.header_position, "top");
    assert.equal(serialized.preferences.dashboard_bg_color, undefined);
    assert.equal(serialized.preferences.dashboard_bg_opacity, undefined);
    assert.equal(serialized.preferences.dark_blackness, 70);
    assert.equal(serialized.preferences.light_whiteness, 70);
    assert.deepEqual(serialized.macros, built.macros);
    assert.deepEqual(serialized.voiceCommands, built.voiceCommands);
    assert.deepEqual(serialized.mqtt, built.mqtt);
    assert.deepEqual(serialized.wifi, built.wifi);

    const deserialized = deserializeFromCloudflare(serialized);
    assert.equal(deserialized.segments.length, 1);
    assert.equal(deserialized.segments[0].id, "seg-1");
    assert.equal(deserialized.preferences.theme_mode, "dark");
    assert.equal(deserialized.preferences.manual_save_mode, false);
    assert.deepEqual(deserialized.mqtt, built.mqtt);
    assert.deepEqual(deserialized.macros, built.macros);
    assert.deepEqual(deserialized.voiceCommands, built.voiceCommands);
  });

  it("migrates legacy single-target automation schema during Cloudflare deserialization", () => {
    const deserialized = deserializeFromCloudflare({
      automations: [
        {
          id: "legacy-auto-1",
          title: "روشن شدن خودکار",
          enabled: true,
          triggerType: "time",
          executionTime: "08:00",
          targetPin: "23",
          actionOn: true,
        },
      ],
    });

    assert.equal(deserialized.automations?.length, 1);
    assert.deepEqual(deserialized.automations?.[0].actions, [{ targetPin: "23", actionOn: true }]);
  });

  it("normalizes segment groups and legacy single-target/dual-target segment rules at the boundary", () => {
    assert.equal(resolveSegmentGroup(""), "Test");
    assert.equal(resolveSegmentGroup("   "), "Test");
    assert.equal(resolveSegmentGroup(undefined), "Test");
    assert.equal(resolveSegmentGroup(null), "Test");
    assert.equal(resolveSegmentGroup("آشپزخانه"), "آشپزخانه");

    assert.deepEqual(
      normalizeSegmentRule({
        targetPinHigh: "12",
        reqHoldHigh: 2,
        actionOnHigh: false,
        targetPinLow: "14",
        actionOnLow: true,
      }),
      {
        highActions: [{ reqHold: 2, targetPin: "12", actionOn: false, actionType: 0, delay: 0 }],
        lowActions: [{ reqHold: 0, targetPin: "14", actionOn: true, actionType: 0, delay: 0 }],
      },
    );

    const deserialized = deserializeFromCloudflare({
      segments_definition: [
        {
          id: "s-legacy",
          pin: "34",
          title: "سنسور در",
          type: "input",
          group: "",
          rule: {
            triggerState: true,
            targetPin: "5",
            actionState: true,
          },
        },
      ],
    });

    assert.equal(deserialized.segments[0].group, "Test");
    assert.deepEqual(deserialized.segments[0].rule, {
      highActions: [{ reqHold: 0, targetPin: "5", actionOn: true, actionType: 0, delay: 0 }],
      lowActions: [],
    });
  });

  it("preserves analog PWM operation metadata on digital-input rule actions during Cloudflare normalization", () => {
    const normalized = normalizeSegmentRule({
      highActions: [
        {
          reqHold: 0,
          targetPin: "18",
          actionOn: true,
          actionType: 1,
          delay: 3,
          analogMode: "step",
          stepDelta: -10,
          stepUnit: "percent",
        },
        {
          reqHold: 0,
          targetPin: "19",
          actionOn: true,
          analogMode: "power",
          powerToggle: true,
        },
      ],
      lowActions: [
        {
          reqHold: 0,
          targetPin: "20",
          actionOn: false,
          analogMode: "step",
          stepDelta: 128,
          stepUnit: "raw",
        },
      ],
    });

    assert.deepEqual(normalized, {
      highActions: [
        {
          reqHold: 0,
          targetPin: "18",
          actionOn: true,
          actionType: 1,
          delay: 3,
          analogMode: "step",
          stepDelta: -10,
          stepUnit: "percent",
        },
        {
          reqHold: 0,
          targetPin: "19",
          actionOn: true,
          analogMode: "power",
          powerToggle: true,
        },
      ],
      lowActions: [
        {
          reqHold: 0,
          targetPin: "20",
          actionOn: false,
          analogMode: "step",
          stepDelta: 128,
          stepUnit: "raw",
        },
      ],
    });

    const normalizedRanges = normalizeSegmentRule({
      highActions: [],
      lowActions: [],
      analogRanges: [
        {
          minValue: 100,
          maxValue: 300,
          onEnterActions: [
            {
              targetPin: "18",
              actionState: true,
              analogMode: "step",
              stepDelta: 15,
              stepUnit: "raw",
            },
          ],
          onExitActions: [
            { targetPin: "19", actionState: false, analogMode: "power", powerToggle: false },
          ],
        },
        {
          minValue: 400,
          maxValue: 600,
          targetPin: "20",
          actionState: true,
          analogMode: "power",
          powerToggle: true,
        },
      ],
    });

    assert.deepEqual(normalizedRanges?.analogRanges?.[0].onEnterActions, [
      {
        targetPin: "18",
        actionState: true,
        targetValue: null,
        actionType: 0,
        delay: 0,
        analogMode: "step",
        stepDelta: 15,
        stepUnit: "raw",
      },
    ]);
    assert.deepEqual(normalizedRanges?.analogRanges?.[0].onExitActions, [
      {
        targetPin: "19",
        actionState: false,
        targetValue: null,
        actionType: 0,
        delay: 0,
        analogMode: "power",
        powerToggle: false,
      },
    ]);
    assert.equal(normalizedRanges?.analogRanges?.[1].analogMode, "power");
    assert.equal(normalizedRanges?.analogRanges?.[1].powerToggle, true);
  });
  it("round-trips and normalizes analog_input ADC1 fields across Cloudflare serialization", () => {
    const deserialized = deserializeFromCloudflare({
      segments_definition: [
        {
          id: "seg-adc-1",
          pin: "34",
          title: "سنسور نور LDR",
          type: "analog_input",
          group: "حیاط",
          adcResolution: 10,
          adcSampleIntervalMs: 250,
          adcDeltaThreshold: 20,
          adcHighThreshold: 800,
          adcLowThreshold: 900, // > ath, must clamp to ath (800)
          analogValue: 1500, // > maxVal (1023), must clamp to 1023
        },
      ],
    });

    const seg = deserialized.segments[0];
    assert.equal(seg.type, "analog_input");
    assert.equal(seg.adcResolution, 10);
    assert.equal(seg.adcSampleIntervalMs, 250);
    assert.equal(seg.adcDeltaThreshold, 20);
    assert.equal(seg.adcHighThreshold, 800);
    assert.equal(seg.adcLowThreshold, 800);
    assert.equal(seg.analogValue, 1023);
  });

  it("normalizes and round-trips V2 double-click (-1), analogRanges, and rule.active across Cloudflare", () => {
    const normalizedDoubleClick = normalizeSegmentRule({
      highActions: [{ requiredHoldTime: -1, targetPin: 2, actionState: true }],
      lowActions: [],
    });
    assert.deepEqual(normalizedDoubleClick, {
      highActions: [{ reqHold: -1, targetPin: "2", actionOn: true }],
      lowActions: [],
    });

    const deserialized = deserializeFromCloudflare({
      segments_definition: [
        {
          id: "seg-adc-v2",
          pin: "34",
          title: "سنسور نور V2",
          type: "analog_input",
          group: "حیاط",
          adcResolution: 10,
          rule: {
            highActions: [],
            lowActions: [],
            analogRanges: [
              {
                minValue: 600,
                maxValue: 200, // swapped -> normalized to 200..600
                hysteresis: 25,
                triggerMode: "exit",
                targetPin: 18,
                actionState: true,
                targetValue: 128,
                actionType: 1,
                delay: 5,
                enabled: true,
              },
            ],
          },
        },
        {
          id: "seg-adc-disabled",
          pin: "35",
          title: "سنسور غیرفعال",
          type: "analog_input",
          group: "حیاط",
          rule: {
            highActions: [],
            lowActions: [],
            analogRanges: [
              {
                minValue: 100,
                maxValue: 500,
                hysteresis: 10,
                triggerMode: 0,
                targetPin: "2",
                actionState: false,
                enabled: false,
              },
            ],
          },
        },
      ],
    });

    assert.equal(deserialized.segments[0].rule?.active, true);
    assert.deepEqual(deserialized.segments[0].rule?.analogRanges, [
      {
        minValue: 200,
        maxValue: 600,
        hysteresis: 25,
        triggerMode: 1,
        targetPin: "18",
        actionState: true,
        targetValue: 128,
        actionType: 1,
        delay: 5,
        enabled: true,
      },
    ]);
    assert.equal(deserialized.segments[1].rule?.active, false);

    const built = buildEspConfig({
      isDark: true,
      accent3: "#3B82F6",
      accent4: "#10B981",
      selectedFont: "kalameh",
      animationsEnabled: true,
      animationsFps: 60,
      headerTitle: "تست V2",
      manualSaveMode: false,
      groupsOrder: ["حیاط"],
      groupsCols: 2,
      groupConfigs: { حیاط: { maxCols: 2 } },
      segments: deserialized.segments,
      automations: [],
      macros: [],
      voiceCommands: [],
      wifiNetworks: [],
      wifiNetworksConfigured: false,
      wifiApConfig: null,
      mqttConfig: null,
    });
    const serialized = serializeToCloudflare(built);
    assert.equal(serialized.segments_definition[0].rule?.active, true);
    assert.equal(serialized.segments_definition[1].rule?.active, false);
    assert.equal(serialized.segments_definition[0].rule?.analogRanges?.[0].triggerMode, 1);
  });

  it("round-trips analog_output targetValue and client-side conditions on macros across Cloudflare", () => {
    const rawMacro = {
      id: "macro-smart-1",
      title: "حالت شب هوشمند",
      icon: "🌙",
      actions: [
        {
          targetPin: "18",
          actionOn: false, // normalized to true because targetValue > 0
          targetValue: 180,
          condition: {
            enabled: true,
            parameter: "analog_input",
            sourcePin: "34",
            operator: "between",
            unit: "percent",
            value: 60,
            maxValue: 20, // swapped -> normalized to 20..60
            failureMessage: "نور محیط در بازه مناسب نیست",
          },
        },
        {
          targetPin: "2",
          actionOn: true,
        },
      ],
    };

    const deserialized = deserializeFromCloudflare({ macros: [rawMacro] });
    assert.equal(deserialized.macros?.length, 1);
    assert.deepEqual(deserialized.macros?.[0].actions[0], {
      targetPin: "18",
      actionOn: true,
      targetValue: 180,
      condition: {
        enabled: true,
        parameter: "analog_input",
        failureMessage: "نور محیط در بازه مناسب نیست",
        sourcePin: "34",
        operator: "between",
        unit: "percent",
        value: 20,
        maxValue: 60,
      },
    });
    // Legacy boolean action remains minimal without extra keys
    assert.deepEqual(deserialized.macros?.[0].actions[1], {
      targetPin: "2",
      actionOn: true,
    });
  });
});

describe("Custom Button (Macro) Analog & Client-Side Condition Engine Contracts", () => {
  const segments = [
    { id: "in-door", pin: "4", title: "سنسور در", type: "input" },
    { id: "adc-ldr", pin: "34", title: "سنسور نور", type: "analog_input", adcResolution: 12 },
    { id: "rel-lamp", pin: "2", title: "چراغ حیاط", type: "output" },
    { id: "pwm-dimmer", pin: "18", title: "دیمر سالن", type: "analog_output", pwmResolution: 8 },
  ];

  it("evaluates overnight and same-day time_range conditions with optional weekdays", () => {
    const overnightCond = {
      enabled: true,
      parameter: "time_range",
      startTime: "22:00",
      endTime: "06:00",
      timeMode: "inside",
      failureMessage: "فقط شب‌ها مجاز است",
    };

    assert.equal(
      evaluateMacroCondition(overnightCond, {
        segments,
        pinsState: {},
        pinsAnalogValue: {},
        now: new Date(2026, 10, 22, 23, 30),
      }).passed,
      true,
    );
    assert.equal(
      evaluateMacroCondition(overnightCond, {
        segments,
        pinsState: {},
        pinsAnalogValue: {},
        now: new Date(2026, 10, 22, 2, 15),
      }).passed,
      true,
    );
    assert.equal(
      evaluateMacroCondition(overnightCond, {
        segments,
        pinsState: {},
        pinsAnalogValue: {},
        now: new Date(2026, 10, 22, 14, 0),
      }).passed,
      false,
    );

    const outsideCond = { ...overnightCond, timeMode: "outside" };
    assert.equal(
      evaluateMacroCondition(outsideCond, {
        segments,
        pinsState: {},
        pinsAnalogValue: {},
        now: new Date(2026, 10, 22, 14, 0),
      }).passed,
      true,
    );
  });

  it("evaluates digital_input, analog_input, digital_output, and analog_output conditions accurately", () => {
    const ctx = {
      segments,
      pinsState: { 4: true, 2: false, 18: true },
      pinsAnalogValue: { 34: 2048, 18: 128 }, // 34: ~50% of 4095, 18: ~50% of 255
      pinsPwmResolution: { 34: 12, 18: 8 },
    };

    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "digital_input",
          sourcePin: "4",
          expectedState: true,
          failureMessage: "",
        },
        ctx,
      ).passed,
      true,
    );
    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "digital_output",
          sourcePin: "2",
          expectedState: true,
          failureMessage: "",
        },
        ctx,
      ).passed,
      false,
    );
    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "analog_input",
          sourcePin: "34",
          operator: "gte",
          unit: "percent",
          value: 50,
          failureMessage: "",
        },
        ctx,
      ).passed,
      true,
    );
    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "analog_input",
          sourcePin: "34",
          operator: "lt",
          unit: "raw",
          value: 2000,
          failureMessage: "",
        },
        ctx,
      ).passed,
      false,
    );
    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "analog_output",
          sourcePin: "18",
          operator: "is_on",
          failureMessage: "",
        },
        ctx,
      ).passed,
      true,
    );
    assert.equal(
      evaluateMacroCondition(
        {
          enabled: true,
          parameter: "analog_output",
          sourcePin: "18",
          operator: "between",
          unit: "raw",
          value: 100,
          maxValue: 150,
          failureMessage: "",
        },
        ctx,
      ).passed,
      true,
    );
  });

  it("splits passing digital/analog actions and returns custom failure messages for blocked actions", () => {
    const macro = normalizeMacroRecord({
      id: "m-mixed",
      title: "ورود به خانه",
      actions: [
        {
          targetPin: "18",
          actionOn: true,
          targetValue: 200,
          condition: {
            enabled: true,
            parameter: "analog_input",
            sourcePin: "34",
            operator: "lt",
            unit: "raw",
            value: 1500,
            failureMessage: "هوا به اندازه کافی تاریک نیست",
          },
        },
        {
          targetPin: "2",
          actionOn: true,
          condition: {
            enabled: true,
            parameter: "digital_input",
            sourcePin: "4",
            expectedState: true,
            failureMessage: "در بسته است؛ چراغ حیاط روشن نشد",
          },
        },
      ],
    });

    const plan = evaluateMacroExecution(macro, {
      segments,
      pinsState: { 4: false, 2: false, 18: false },
      pinsAnalogValue: { 34: 800, 18: 0 },
      pinsPwmResolution: { 34: 12, 18: 8 },
    });

    assert.equal(plan.passedCount, 1);
    assert.equal(plan.blockedCount, 1);
    assert.deepEqual(plan.analogActions, [{ targetPin: "18", targetValue: 200, actionOn: true }]);
    assert.deepEqual(plan.digitalActions, []);
    assert.equal(plan.blockedActions[0].message, "در بسته است؛ چراغ حیاط روشن نشد");
  });

  it("validates macro drafts for PWM bounds and condition parameters", () => {
    assert.notEqual(
      validateMacroDraft(
        "دکمه تست",
        [{ targetPin: "18", actionOn: true, targetValue: 300 }],
        segments,
      ),
      null,
    );
    assert.notEqual(
      validateMacroDraft(
        "دکمه تست",
        [
          {
            targetPin: "2",
            actionOn: true,
            condition: {
              enabled: true,
              parameter: "analog_input",
              sourcePin: "34",
              operator: "between",
              unit: "percent",
              value: 80,
              maxValue: 20,
              failureMessage: "خطا",
            },
          },
        ],
        segments,
      ),
      null,
    );
    assert.equal(
      validateMacroDraft(
        "دکمه تست",
        [
          {
            targetPin: "18",
            actionOn: true,
            targetValue: 150,
            condition: {
              enabled: true,
              parameter: "time_range",
              startTime: "18:00",
              endTime: "06:00",
              timeMode: "inside",
              failureMessage: "خارج از ساعت مجاز",
            },
          },
        ],
        segments,
      ),
      null,
    );
  });
});

describe("Extended Macro Actions (Analog Step/Power & HTTP)", () => {
  const pwmSegments = [
    { id: "seg-pwm", pin: "18", title: "دیمر نور", type: "analog_output", pwmResolution: 8 },
    { id: "seg-in", pin: "4", title: "سنسور در", type: "digital_input" },
  ];

  it("evaluates analog step (+/- percent and raw), analog power/toggle, and http actions", () => {
    const macro = normalizeMacroRecord({
      id: "m-ext",
      title: "کنترل دیمر و WLED",
      actions: [
        {
          targetPin: "18",
          actionOn: true,
          analogMode: "step",
          stepDelta: 10,
          stepUnit: "percent",
        },
        {
          actionKind: "http",
          targetPin: "",
          actionOn: true,
          httpRequest: {
            label: "WLED",
            method: "POST",
            url: "http://192.168.1.50/json/state",
            contentType: "application/json",
            body: '{"on":true}',
          },
        },
      ],
    });

    const plan = evaluateMacroExecution(macro, {
      segments: pwmSegments,
      pinsState: { 18: true },
      pinsAnalogValue: { 18: 128 },
      pinsPwmResolution: { 18: 8 },
    });

    assert.equal(plan.passedCount, 2);
    assert.equal(plan.analogActions.length, 1);
    assert.equal(plan.analogActions[0].targetValue, 153);
    assert.equal(plan.httpActions.length, 1);
    assert.equal(plan.httpActions[0].request.method, "POST");
  });

  it("routes analog power mode (and toggle) to digitalActions without overwriting duty", () => {
    const macro = normalizeMacroRecord({
      id: "m-pwr",
      title: "تغییر وضعیت دیمر",
      actions: [
        {
          targetPin: "18",
          actionOn: false,
          analogMode: "power",
          powerToggle: true,
        },
      ],
    });

    const plan = evaluateMacroExecution(macro, {
      segments: pwmSegments,
      pinsState: { 18: true },
      pinsAnalogValue: { 18: 128 },
      pinsPwmResolution: { 18: 8 },
    });

    assert.deepEqual(plan.analogActions, []);
    assert.deepEqual(plan.digitalActions, [{ targetPin: "18", actionOn: false }]);
  });

  it("validates HTTP URL, JSON body, and non-zero analog step deltas", () => {
    assert.notEqual(
      validateMacroDraft(
        "خطا",
        [
          {
            actionKind: "http",
            targetPin: "",
            actionOn: true,
            httpRequest: { method: "POST", url: "ftp://bad" },
          },
        ],
        pwmSegments,
      ),
      null,
    );
    assert.notEqual(
      validateMacroDraft(
        "خطا",
        [
          {
            targetPin: "18",
            actionOn: true,
            analogMode: "step",
            stepDelta: 0,
            stepUnit: "percent",
          },
        ],
        pwmSegments,
      ),
      null,
    );
    assert.equal(
      validateMacroDraft(
        "معتبر",
        [
          {
            actionKind: "http",
            targetPin: "",
            actionOn: true,
            httpRequest: {
              method: "POST",
              url: "https://example.com/hook",
              contentType: "application/json",
              body: '{"ok":true}',
            },
          },
        ],
        pwmSegments,
      ),
      null,
    );
  });
});

describe("IDeviceSyncPort In-Memory Boundary Contract", () => {
  it("records single and batch pin synchronization without network side effects", async () => {
    const adapter = new InMemoryDeviceSyncAdapter();

    const singleOk = await adapter.syncSinglePin("14", true, "ui");
    assert.equal(singleOk, true);
    assert.equal(adapter.pinsState.get("14"), true);
    assert.equal(adapter.dispatchLog.length, 1);

    const batchOk = await adapter.syncBatchPins([
      { targetPin: "14", actionOn: false },
      { targetPin: "27", actionOn: true },
    ], "ui");

    assert.equal(batchOk, true);
    assert.equal(adapter.pinsState.get("14"), false);
    assert.equal(adapter.pinsState.get("27"), true);
    assert.equal(adapter.dispatchLog.length, 2);

    adapter.reset();
    assert.equal(adapter.pinsState.size, 0);
    assert.equal(adapter.dispatchLog.length, 0);

    const readOk = await adapter.readAnalogInput("34");
    assert.equal(readOk, true);

    const cfgOk = await adapter.updateAnalogInputConfig("34", {
      adcResolution: 12,
      adcSampleIntervalMs: 500,
      adcDeltaThreshold: 40,
      adcHighThreshold: 2800,
      adcLowThreshold: 2200,
    });
    assert.equal(cfgOk, true);
    assert.equal(adapter.dispatchLog.length, 2);
  });
});

describe("n8n Workflow Studio Evaluation & Wiring Contracts", () => {
  const sampleSegments = [
    { id: "seg-sensor", pin: "34", title: "سنسور حرکت", type: "input", group: "ورودی" },
    { id: "seg-lamp", pin: "2", title: "چراغ هال", type: "relay", group: "پذیرایی" },
    { id: "seg-fan", pin: "4", title: "پنکه", type: "relay", group: "پذیرایی" },
    { id: "seg-ph", pin: "", title: "جایگاه خالی", type: "placeholder", group: "پذیرایی" },
  ];

  it("creates empty custom groups and pre-filled module groups accurately", () => {
    const emptyGroup = createWorkflowNode({
      payload: { kind: "group", isCustomGroup: true },
      x: 40,
      y: 40,
      zIndex: 1,
      segments: sampleSegments,
    });
    assert.deepEqual(emptyGroup.memberSegmentIds, []);
    assert.equal(emptyGroup.isCustomGroup, true);

    const prefilledGroup = createWorkflowNode({
      payload: { kind: "group", groupName: "پذیرایی", isCustomGroup: false },
      x: 120,
      y: 80,
      zIndex: 2,
      segments: sampleSegments,
    });
    assert.deepEqual(prefilledGroup.memberSegmentIds, ["seg-lamp", "seg-fan"]);
    assert.equal(prefilledGroup.isCustomGroup, false);
  });

  it("rejects self-loops, duplicate wires, trigger targets, and directed cycles", () => {
    const wf = createEmptyWorkflow("تست اتصال");
    const trig = createWorkflowNode({
      payload: { kind: "trigger_manual" },
      x: 0,
      y: 0,
      zIndex: 1,
      segments: sampleSegments,
    });
    const gateAnd = createWorkflowNode({
      payload: { kind: "logic_and" },
      x: 300,
      y: 0,
      zIndex: 2,
      segments: sampleSegments,
    });
    const gateNot = createWorkflowNode({
      payload: { kind: "logic_not" },
      x: 600,
      y: 0,
      zIndex: 3,
      segments: sampleSegments,
    });
    const nodes = [trig, gateAnd, gateNot];
    const edges = [
      { id: "e1", sourceId: trig.id, targetId: gateAnd.id },
      { id: "e2", sourceId: gateAnd.id, targetId: gateNot.id },
    ];

    assert.equal(canConnectWorkflowPorts(edges, nodes, gateAnd.id, gateAnd.id), false);
    assert.equal(canConnectWorkflowPorts(edges, nodes, trig.id, gateAnd.id), false);
    assert.equal(canConnectWorkflowPorts(edges, nodes, gateAnd.id, trig.id), false);
    assert.equal(canConnectWorkflowPorts(edges, nodes, gateNot.id, gateAnd.id), false);
    assert.equal(canConnectWorkflowPorts(edges, nodes, trig.id, gateNot.id), true);
  });

  it("evaluates AND / OR / NOT logic, group modes, timers, and target pin actions deterministically", () => {
    const wf = createEmptyWorkflow("سناریوی کامل");
    const sensorNode = createWorkflowNode({
      payload: { kind: "segment", segmentId: "seg-sensor" },
      x: 0,
      y: 0,
      zIndex: 1,
      segments: sampleSegments,
    });
    const manualNode = createWorkflowNode({
      payload: { kind: "trigger_manual" },
      x: 0,
      y: 180,
      zIndex: 2,
      segments: sampleSegments,
    });
    const andNode = createWorkflowNode({
      payload: { kind: "logic_and" },
      x: 280,
      y: 80,
      zIndex: 3,
      segments: sampleSegments,
    });
    const notNode = createWorkflowNode({
      payload: { kind: "logic_not" },
      x: 280,
      y: 260,
      zIndex: 4,
      segments: sampleSegments,
    });
    const timerNode = createWorkflowNode({
      payload: { kind: "timer" },
      x: 520,
      y: 80,
      zIndex: 5,
      segments: sampleSegments,
    });
    const groupTarget = createWorkflowNode({
      payload: { kind: "group", groupName: "پذیرایی", isCustomGroup: false },
      x: 780,
      y: 80,
      zIndex: 6,
      segments: sampleSegments,
    });

    wf.nodes = [sensorNode, manualNode, andNode, notNode, timerNode, groupTarget];
    wf.edges = [
      { id: "e1", sourceId: sensorNode.id, targetId: andNode.id },
      { id: "e2", sourceId: manualNode.id, targetId: andNode.id },
      { id: "e3", sourceId: sensorNode.id, targetId: notNode.id },
      { id: "e4", sourceId: andNode.id, targetId: timerNode.id },
      { id: "e5", sourceId: timerNode.id, targetId: groupTarget.id },
    ];

    const step1 = evaluateWorkflowGraph({
      workflow: wf,
      segments: sampleSegments,
      pinsState: { 34: true, 2: false, 4: false },
      manualPulseNodeIds: new Set([manualNode.id]),
      timerOutputs: new Map(),
    });

    assert.equal(step1.nodeOutputs.get(andNode.id), true);
    assert.equal(step1.nodeOutputs.get(notNode.id), false);
    assert.deepEqual(step1.triggeredTimerIds, [timerNode.id]);
    assert.equal(step1.pendingActions.length, 0);

    const step2 = evaluateWorkflowGraph({
      workflow: wf,
      segments: sampleSegments,
      pinsState: { 34: true, 2: false, 4: false },
      manualPulseNodeIds: new Set([manualNode.id]),
      timerOutputs: new Map([[timerNode.id, true]]),
    });

    assert.equal(step2.nodeOutputs.get(groupTarget.id), true);
    assert.deepEqual(
      step2.pendingActions.map((a) => ({ targetPin: a.targetPin, actionOn: a.actionOn })),
      [
        { targetPin: "2", actionOn: true },
        { targetPin: "4", actionOn: true },
      ],
    );
  });

  it("treats analog_input as read-only source in workflow evaluation without dispatching writes", () => {
    const segmentsWithAdc = [
      ...sampleSegments,
      { id: "seg-adc", pin: "32", title: "سنسور نور", type: "analog_input", group: "پذیرایی" },
    ];
    const wf = createEmptyWorkflow("تست ورودی آنالوگ");
    const manualNode = createWorkflowNode({
      payload: { kind: "trigger_manual" },
      x: 0,
      y: 0,
      zIndex: 1,
      segments: segmentsWithAdc,
    });
    const adcNode = createWorkflowNode({
      payload: { kind: "segment", segmentId: "seg-adc" },
      x: 240,
      y: 0,
      zIndex: 2,
      segments: segmentsWithAdc,
    });
    const lampNode = createWorkflowNode({
      payload: { kind: "segment", segmentId: "seg-lamp" },
      x: 480,
      y: 0,
      zIndex: 3,
      segments: segmentsWithAdc,
    });

    wf.nodes = [manualNode, adcNode, lampNode];
    wf.edges = [
      { id: "e1", sourceId: manualNode.id, targetId: adcNode.id },
      { id: "e2", sourceId: adcNode.id, targetId: lampNode.id },
    ];

    const evalRes = evaluateWorkflowGraph({
      workflow: wf,
      segments: segmentsWithAdc,
      pinsState: { 32: true, 2: false },
      manualPulseNodeIds: new Set([manualNode.id]),
    });

    // adcNode outputs its live Schmitt-trigger boolean state (true), driving lampNode,
    // while never receiving a write dispatch itself.
    assert.equal(evalRes.nodeOutputs.get(adcNode.id), true);
    assert.deepEqual(
      evalRes.pendingActions.map((a) => ({ targetPin: a.targetPin, actionOn: a.actionOn })),
      [{ targetPin: "2", actionOn: true }],
    );
  });

  it("evaluates schedule triggers accurately with indexOf/slice parsing and rejects malformed times", () => {
    const wf = createEmptyWorkflow("تست زمان‌بندی");
    const schedNode = createWorkflowNode({
      payload: { kind: "trigger_schedule" },
      x: 0,
      y: 0,
      zIndex: 1,
      segments: sampleSegments,
    });
    schedNode.scheduleTime = "08:30";
    schedNode.scheduleDays = [1, 3];
    wf.nodes = [schedNode];

    // Monday (day 1) at 08:30 -> true
    const matchRes = evaluateWorkflowGraph({
      workflow: wf,
      segments: sampleSegments,
      pinsState: {},
      nowDate: new Date(2026, 10, 16, 8, 30, 0),
    });
    assert.equal(matchRes.nodeOutputs.get(schedNode.id), true);

    // Malformed times ("08:30:00", ":30", "08:") -> false
    for (const invalidTime of ["08:30:00", ":30", "08:", "invalid"]) {
      schedNode.scheduleTime = invalidTime;
      const badRes = evaluateWorkflowGraph({
        workflow: wf,
        segments: sampleSegments,
        pinsState: {},
        nowDate: new Date(2026, 10, 16, 8, 30, 0),
      });
      assert.equal(badRes.nodeOutputs.get(schedNode.id), false);
    }
  });

  it("validates automation form drafts and identifies trigger node kinds & group member segments", () => {
    const invalidSchedule = buildValidatedAutomationDraft({
      editingId: null,
      title: "روشنایی شب",
      autoType: "schedule",
      time: "",
      days: [],
      repeatCount: "",
      delayHours: "",
      delayMinutes: "",
      city: "",
      temperatureThreshold: "",
      temperatureCondition: "greater",
      intervalMinutes: "",
      hasWeatherCondition: false,
      actions: [{ targetPin: "2", actionOn: true }],
    });
    assert.equal(invalidSchedule.ok, false);

    const validSchedule = buildValidatedAutomationDraft({
      editingId: "auto_1",
      title: "روشنایی شب",
      autoType: "schedule",
      time: "21:00",
      days: [6, 0],
      repeatCount: 3,
      delayHours: "",
      delayMinutes: "",
      city: "",
      temperatureThreshold: "",
      temperatureCondition: "greater",
      intervalMinutes: "",
      hasWeatherCondition: false,
      actions: [{ targetPin: "2", actionOn: true }],
    });
    assert.equal(validSchedule.ok, true);
    if (validSchedule.ok) {
      assert.equal(validSchedule.automation.id, "auto_1");
      assert.equal(validSchedule.automation.conditionType, "time");
      assert.equal(validSchedule.automation.repeatCount, 3);
    }

    assert.equal(isTriggerWorkflowNodeKind("trigger_manual"), true);
    assert.equal(isTriggerWorkflowNodeKind("trigger_schedule"), true);
    assert.equal(isTriggerWorkflowNodeKind("logic_and"), false);
    assert.equal(isTriggerWorkflowNodeKind("segment"), false);

    assert.deepEqual(collectGroupMemberSegmentIds(sampleSegments, "پذیرایی"), [
      "seg-lamp",
      "seg-fan",
    ]);
    assert.deepEqual(collectGroupMemberSegmentIds(sampleSegments, undefined), []);

    assert.equal(inferAutomationEditType({ id: "1", title: "a", intervalMinutes: 15 }), "weather");
    assert.equal(inferAutomationEditType({ id: "2", title: "b", targetTimestamp: 1 }), "timer");
    assert.equal(inferAutomationEditType({ id: "3", title: "c", repeatCount: 1 }), "schedule");
  });
});

describe("Deterministic Hardware Segment ID Generation Contracts", () => {
  it("generates gpio_<pin> IDs for new hardware segments while keeping placeholders random and honoring createId overrides", () => {
    assert.equal(createHardwareSegmentId("5"), "gpio_5");
    assert.equal(createHardwareSegmentId(18), "gpio_18");

    const fallbackRandom = createHardwareSegmentId("", () => 0.123456);
    assert.equal(fallbackRandom.startsWith("gpio_"), false);
    assert.ok(fallbackRandom.length > 0);

    const hwDecision = planAddSegment({
      input: { type: "relay", pin: "5", title: "رله ۵" },
      segments: [],
      targetPlaceholderId: null,
    });
    assert.equal(hwDecision.ok, true);
    if (hwDecision.ok) {
      assert.equal(hwDecision.newSegment.id, "gpio_5");
    }

    const phDecision = planAddSegment({
      input: { type: "placeholder", pin: "", title: "جایگاه خالی" },
      segments: [],
      targetPlaceholderId: null,
    });
    assert.equal(phDecision.ok, true);
    if (phDecision.ok) {
      assert.equal(phDecision.newSegment.id.startsWith("gpio_"), false);
      assert.ok(phDecision.newSegment.id.length > 0);
    }

    const customDecision = planAddSegment({
      input: { type: "relay", pin: "5", title: "رله سفارشی" },
      segments: [],
      targetPlaceholderId: null,
      createId: () => "custom_seg_id",
    });
    assert.equal(customDecision.ok, true);
    if (customDecision.ok) {
      assert.equal(customDecision.newSegment.id, "custom_seg_id");
    }
  });
});
