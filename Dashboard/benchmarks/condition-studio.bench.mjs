/**
 * Hot-path budgets for the condition studio (board rules).
 *
 * Run with: node --import ./tests/ts-loader.mjs benchmarks/condition-studio.bench.mjs
 *
 * Three measurements decide where optimisation effort belongs:
 *  1. live telemetry subscriptions — how many re-renders a whole-map subscriber causes
 *     versus a subscriber that only watches the pins a canvas draws;
 *  2. pointer coalescing — how many React commits a drag costs when every pointer event
 *     commits versus one commit per animation frame;
 *  3. voice matching — the cost of one utterance, to confirm it is a per-utterance path
 *     and not a per-frame hot path.
 */
import { performance } from "node:perf_hooks";
import { shallow } from "zustand/shallow";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import {
  executeVoiceCommand,
  executeVoiceCommandFromCandidates,
} from "../components/MasterHeader/VoiceCommandButton/utils.ts";

const SEGMENT_COUNT = 24;
const ANALOG_EVERY = 5;
const CANVAS_PINS = 6;
const TELEMETRY_SECONDS = 60;
const ANALOG_HZ = 5;
const POINTER_HZ = 240;
const FRAME_HZ = 60;

const segments = Array.from({ length: SEGMENT_COUNT }, (_, index) => ({
  id: `seg-${index}`,
  title: `خروجی ${index}`,
  pin: String(2 + index),
  type:
    index % ANALOG_EVERY === 0 ? "analog_input" : index % ANALOG_EVERY === 1 ? "input" : "relay",
  group: index % 2 === 0 ? "حال" : "آشپزخانه",
  state: false,
  value: 0,
  mode: "switch",
}));

const analogPins = segments.filter((segment) => segment.type === "analog_input").map((s) => s.pin);
const undrawnPins = segments.slice(CANVAS_PINS + 2).map((segment) => segment.pin);
const canvasPins = segments.slice(0, CANVAS_PINS).map((segment) => segment.pin);

function resetStore() {
  useIoTStore.setState({
    segments,
    pinsState: Object.fromEntries(segments.map((segment) => [segment.pin, false])),
    pinsAnalogValue: Object.fromEntries(segments.map((segment) => [segment.pin, 0])),
  });
}

/** Emulates a `useShallow` subscriber: commits only when one of its pins changes. */
function trackPins(pins, source) {
  let commits = 0;
  let previous = pins.map((pin) => useIoTStore.getState()[source][pin] ?? null);
  const unsubscribe = useIoTStore.subscribe(
    (state) => state[source],
    (next) => {
      const snapshot = pins.map((pin) => next[pin] ?? null);

      if (!shallow(previous, snapshot)) {
        commits += 1;
        previous = snapshot;
      }
    },
  );

  return { commits: () => commits, unsubscribe };
}

function measureLiveTelemetry() {
  resetStore();

  const wholeMap = trackPins(
    segments.map((segment) => segment.pin),
    "pinsAnalogValue",
  );
  const drawnCanvas = trackPins(canvasPins, "pinsAnalogValue");
  const undrawnCanvas = trackPins(canvasPins, "pinsState");

  const analogFrames = TELEMETRY_SECONDS * ANALOG_HZ * analogPins.length;

  for (let frame = 0; frame < analogFrames; frame++) {
    const pin = analogPins[frame % analogPins.length];

    useIoTStore.setState((state) => ({
      pinsAnalogValue: { ...state.pinsAnalogValue, [pin]: (frame * 37) % 4095 },
    }));
  }

  const analogWhole = wholeMap.commits();
  const analogDrawn = drawnCanvas.commits();

  const digitalToggles = 200;

  for (let index = 0; index < digitalToggles; index++) {
    const pin = undrawnPins[index % undrawnPins.length];

    useIoTStore.setState((state) => ({
      pinsState: { ...state.pinsState, [pin]: !state.pinsState[pin] },
    }));
  }

  const digitalUndrawn = undrawnCanvas.commits();

  wholeMap.unsubscribe();
  drawnCanvas.unsubscribe();
  undrawnCanvas.unsubscribe();

  return {
    analogFrames,
    analogWhole,
    analogDrawn,
    digitalToggles,
    digitalUndrawn,
  };
}

/** Models `useRafValue`: many pointer events per frame collapse into one commit. */
function measurePointerCoalescing() {
  const eventsPerSecond = POINTER_HZ;
  const framesPerSecond = FRAME_HZ;
  const latest = { x: 0, y: 0 };
  let directCommits = 0;
  let coalescedCommits = 0;
  let pendingFrame = false;

  for (let index = 0; index < eventsPerSecond; index++) {
    latest.x = index * 3;
    latest.y = index * 2;
    directCommits += 1;

    if (!pendingFrame) {
      pendingFrame = true;
      coalescedCommits += 1;
    }

    if ((index + 1) % (eventsPerSecond / framesPerSecond) === 0) {
      pendingFrame = false;
    }
  }

  return { directCommits, coalescedCommits };
}

const VOICE_PHRASES = [
  "چراغ حال را روشن کن",
  "چراغ حال را خاموش کن",
  "لامپ آشپزخانه روشن",
  "لامپ آشپزخانه خاموش",
  "پنکه اتاق را روشن کن",
  "پنکه اتاق را خاموش کن",
  "دکمه شب بخیر",
  "دکمه صبح بخیر",
  "همه چراغ‌ها خاموش",
  "نور حیاط روشن",
  "پرده را باز کن",
  "پرده را ببند",
  "تلویزیون را روشن کن",
  "تلویزیون را خاموش کن",
  "بخاری را روشن کن",
  "بخاری را خاموش کن",
  "کولر را روشن کن",
  "کولر را خاموش کن",
  "چراغ مطالعه روشن",
  "چراغ مطالعه خاموش",
];

const voiceContext = {
  voiceCommands: VOICE_PHRASES.map((phrase, index) => ({
    id: `voice-${index}`,
    phrase,
    matchingMode: index % 3 === 0 ? "exact" : "semantic",
    actions: [{ targetPin: String(2 + index), actionOn: index % 2 === 0 }],
  })),
  macros: Array.from({ length: 12 }, (_, index) => ({
    id: `macro-${index}`,
    title: `دکمه ${index}`,
    icon: "zap",
    actions: [],
  })),
  segments,
  safeGroupNames: ["حال", "آشپزخانه"],
  handleExecuteMacro: () => Promise.resolve({ delivered: true }),
  handleSetPinState: () => true,
  handleBatchPinState: () => true,
  showToast: () => {},
};

const voiceOptions = {
  mode: "conversational",
  silentNoMatch: true,
  strictConversationGuard: true,
  wakeTriggered: true,
};

function measure(label, iterations, fn) {
  for (let index = 0; index < Math.min(iterations, 200); index++) fn(index);

  const startedAt = performance.now();

  for (let index = 0; index < iterations; index++) fn(index);

  const perOp = ((performance.now() - startedAt) / iterations) * 1000;

  return { label, perOp };
}

function measureVoiceMatching() {
  return [
    measure("custom exact hit", 2000, () =>
      executeVoiceCommand("چراغ حال را روشن کن", voiceContext, voiceOptions),
    ),
    measure("custom semantic hit", 2000, () =>
      executeVoiceCommand("لامپ آشپزخونه رو خاموش کن", voiceContext, voiceOptions),
    ),
    measure("output segment hit", 2000, () =>
      executeVoiceCommand("خروجی 7 رو روشن کن", voiceContext, voiceOptions),
    ),
    measure("no match", 500, () =>
      executeVoiceCommand("امروز هوا خیلی خوب بود و رفتم بیرون", voiceContext, voiceOptions),
    ),
    measure("n-best (5 candidates)", 200, () =>
      executeVoiceCommandFromCandidates(
        [
          "چراغ حال را روشن کن",
          "چراغ حال رو روشن کن",
          "چراغ سالن را روشن کن",
          "چراغ حال را روشن",
          "چراغ حال را رو شن کن",
        ],
        voiceContext,
        voiceOptions,
      ),
    ),
  ];
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

const telemetry = measureLiveTelemetry();
const pointer = measurePointerCoalescing();
const voice = measureVoiceMatching();

console.log("Condition studio hot paths");
console.log("");
console.log(
  `live telemetry — ${formatNumber(telemetry.analogFrames)} analog frames (${analogPins.length} sensors @ ${ANALOG_HZ} Hz)`,
);
console.log(`  whole-map subscriber      ${formatNumber(telemetry.analogWhole)} commits`);
console.log(
  `  ${CANVAS_PINS}-pin canvas subscriber  ${formatNumber(telemetry.analogDrawn)} commits`,
);
console.log(
  `  digital toggles on undrawn pins (${telemetry.digitalToggles}) — whole-map ${formatNumber(
    telemetry.digitalToggles,
  )} vs narrowed ${formatNumber(telemetry.digitalUndrawn)} commits`,
);
console.log("");
console.log(`pointer drag @ ${POINTER_HZ} Hz — one second`);
console.log(`  commit per event          ${formatNumber(pointer.directCommits)} React commits`);
console.log(`  one commit per frame      ${formatNumber(pointer.coalescedCommits)} React commits`);
console.log("");
console.log("voice matching (per utterance, nothing here runs per frame)");
for (const result of voice) {
  console.log(`  ${result.label.padEnd(24)} ${result.perOp.toFixed(1).padStart(7)} µs`);
}
