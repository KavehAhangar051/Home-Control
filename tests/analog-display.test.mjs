import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildZoneLadder,
  resolveAnalogDisplay,
  resolveZoneColor,
} from "../features/iot/components/analog-display/resolveAnalogDisplay.ts";
import { buildAnalogAverageBuckets } from "../features/iot/components/analytics/sensorKind.ts";

const GAP = "none";

const baseSegment = {
  id: "s1",
  type: "analog_input",
  pin: "34",
  title: "اتاق",
  group: "آزمایشگاه",
  adcResolution: 12,
};

const lm35Segment = {
  ...baseSegment,
  analogInterpretation: {
    model: "lm35",
    displayMode: "gauge",
    gaugeTitle: "Salon",
    gaugeUnit: "°C",
    gaugeStartAngle: 50,
    gaugeEndAngle: 310,
    gaugeTickCount: 40,
    gaugeDecimals: 1,
    gaugeRange: { min: 0, max: 50, cutoffs: [] },
  },
  adcLowThreshold: 400,
  adcHighThreshold: 600,
  rule: {
    analogRanges: [
      { minValue: 460, maxValue: 620, hysteresis: 5, gaugeTone: "danger" },
      { minValue: 323, maxValue: 434, hysteresis: 5, gaugeTone: "warning" },
    ],
  },
};

describe("analog display model", () => {
  it("keeps an uncovered stretch of the scale undrawn, including the tail", () => {
    const ladder = buildZoneLadder(0, 100, [{ min: 20, max: 40, tone: "warning" }]);

    assert.deepEqual(ladder, [
      { to: 20, color: GAP },
      { to: 40, color: "var(--warning)" },
      { to: 100, color: GAP },
    ]);
  });

  it("orders unsorted and overlapping rules into one monotonic ladder", () => {
    const ladder = buildZoneLadder(0, 100, [
      { min: 60, max: 80, tone: "danger" },
      { min: 10, max: 30, tone: "success" },
      { min: 20, max: 50, tone: "accent" },
    ]);

    assert.deepEqual(ladder, [
      { to: 10, color: GAP },
      { to: 30, color: "var(--success)" },
      { to: 50, color: "var(--accent3)" },
      { to: 60, color: GAP },
      { to: 80, color: "var(--destructive)" },
      { to: 100, color: GAP },
    ]);
  });

  it("clamps rules to the display range and ignores empty or inverted ones", () => {
    assert.deepEqual(
      buildZoneLadder(0, 100, [
        { min: -40, max: 10, tone: "warning" },
        { min: 95, max: 400, tone: "danger" },
        { min: 60, max: 60, tone: "success" },
      ]),
      [
        { to: 10, color: "var(--warning)" },
        { to: 95, color: GAP },
        { to: 100, color: "var(--destructive)" },
      ],
    );
    assert.deepEqual(buildZoneLadder(10, 10, [{ min: 0, max: 10, tone: "accent" }]), []);
  });

  it("reads a gap or a neutral rule as the product accent, never as grey track", () => {
    const ladder = buildZoneLadder(0, 100, [{ min: 50, max: 60, tone: "neutral" }]);

    assert.equal(resolveZoneColor(ladder, 10), "var(--accent3)");
    assert.equal(resolveZoneColor(ladder, 55), "var(--accent3)");
    assert.equal(resolveZoneColor(ladder, 80), "var(--accent3)");
    assert.equal(resolveZoneColor(ladder, null), "var(--accent3)");
    assert.equal(resolveZoneColor([{ to: 100, color: "var(--warning)" }], 40), "var(--warning)");
  });

  it("drives an LM35 display from the segment's own gauge parameters", () => {
    const display = resolveAnalogDisplay(lm35Segment);

    assert.equal(display.displayMode, "gauge");
    assert.equal(display.unit, "°C");
    assert.equal(display.min, 0);
    assert.equal(display.max, 50);
    assert.equal(display.decimals, 1);
    assert.equal(display.startAngle, 50);
    assert.equal(display.endAngle, 310);
    assert.equal(display.tickCount, 40);
    assert.equal(display.title, "Salon");
    assert.equal(display.format(25.7), display.format(25.7));
    // Latin digits are the app-wide rule (lib/localeFormat.ts pins fa-IR to numberingSystem latn).
    assert.match(display.format(25.7), /25\.7/);
    assert.equal(display.format(null), "—");
    assert.equal(display.toDisplay(undefined), null);
    assert.ok(Math.abs(display.toDisplay(340) - 25.74) < 0.1);
  });

  it("keeps the hardware rule zones gap-safe and colours the reading from them", () => {
    const display = resolveAnalogDisplay(lm35Segment);
    const ladder = display.zones;

    assert.equal(ladder.length, 5);
    assert.equal(ladder[0].color, GAP);
    assert.equal(ladder[1].color, "var(--warning)");
    assert.equal(ladder[2].color, GAP);
    assert.equal(ladder[3].color, "var(--destructive)");
    assert.equal(ladder[4].color, GAP);
    assert.equal(ladder[4].to, 50);
    assert.ok(Math.abs(ladder[0].to - 24.45) < 0.05);
    assert.ok(Math.abs(ladder[1].to - 32.85) < 0.05);
    assert.ok(Math.abs(ladder[2].to - 34.82) < 0.05);
    assert.equal(resolveZoneColor(ladder, 25.7), "var(--warning)");
    assert.equal(resolveZoneColor(ladder, 34), "var(--accent3)");
    assert.equal(resolveZoneColor(ladder, 40), "var(--destructive)");
    assert.equal(resolveZoneColor(ladder, 47), "var(--accent3)");
  });

  it("projects comparator thresholds onto the display scale as marks", () => {
    const display = resolveAnalogDisplay(lm35Segment);

    assert.equal(display.marks.length, 2);
    assert.ok(display.marks[0] < display.marks[1]);
    assert.ok(display.marks.every((mark) => mark > display.min && mark < display.max));
  });

  it("shows raw ADC for generic and resistor sources", () => {
    const rawDisplay = resolveAnalogDisplay({
      ...baseSegment,
      analogInterpretation: { model: "raw", displayMode: "text" },
    });

    assert.equal(rawDisplay.unit, "ADC");
    assert.equal(rawDisplay.min, 0);
    assert.equal(rawDisplay.max, 4095);
    assert.equal(rawDisplay.displayMode, "text");
    assert.deepEqual(rawDisplay.zones, []);
    assert.equal(rawDisplay.toDisplay(2048), 2048);

    const resistorDisplay = resolveAnalogDisplay({
      ...baseSegment,
      analogInputSource: "resistor",
      analogInterpretation: { model: "raw", displayMode: "gauge" },
    });

    assert.equal(resistorDisplay.unit, "ADC");
    assert.equal(resistorDisplay.kind, "resistor");
    assert.equal(resistorDisplay.toDisplay(1024), 1024);
    assert.equal(resistorDisplay.max, 4095);
    assert.equal(resistorDisplay.displayMode, "gauge");
  });

  it("falls back to raw ADC for an uncalibrated LDR", () => {
    const display = resolveAnalogDisplay({
      ...baseSegment,
      analogInterpretation: { model: "ldr", displayMode: "text" },
    });

    assert.equal(display.unit, "ADC");
    assert.equal(display.profile.isCalibratedLdr, false);
  });

  it("leaves an empty time bucket null so charts cannot invent a zero", () => {
    const buckets = buildAnalogAverageBuckets(
      [
        { at: 0, value: 20 },
        { at: 10, value: 24 },
      ],
      0,
      900,
      4,
    );

    assert.equal(buckets.length, 4);
    assert.equal(buckets[0].average, 22);
    assert.equal(buckets[1].average, null);
    assert.equal(buckets[3].count, 0);
  });

  it("converts LM35 display readings, thresholds, and voltage text cleanly for °F", () => {
    const fahrenheitDisplay = resolveAnalogDisplay({
      ...baseSegment,
      analogValue: 330,
      analogInterpretation: {
        model: "lm35",
        displayMode: "gauge",
        gaugeUnit: "°F",
        gaugeDecimals: 1,
        gaugeRange: { min: 32, max: 212, cutoffs: [] },
      },
    });

    assert.equal(fahrenheitDisplay.unit, "°F");
    assert.equal(fahrenheitDisplay.min, 32);
    assert.equal(fahrenheitDisplay.max, 212);
    assert.ok(Math.abs(fahrenheitDisplay.toDisplay(330) - 77) < 0.2);
    assert.equal(fahrenheitDisplay.voltageText, "0.25");
  });
});
