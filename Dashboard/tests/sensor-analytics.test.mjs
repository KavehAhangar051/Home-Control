import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendSensorHistory,
  downsampleSensorPoints,
  getRangeSummary,
  getSensorFreshness,
  getSensorStatistics,
  getSensorTrend,
  normalizeSensorHistory,
  SENSOR_HISTORY_MAX_POINTS,
} from "../features/iot/components/analytics/sensorAnalytics.ts";
import { computeSensorAnalyticsSummary } from "../features/iot/components/analytics/sensorAnalyticsCompute.ts";
import {
  createSensorCsv,
  createSensorCsvRows,
  escapeCsvCell,
} from "../features/iot/components/analytics/sensorCsv.ts";
import {
  buildAnalogAverageBuckets,
  buildDigitalEventBuckets,
  computeDigitalAnalytics,
  convertRawToProfileValue,
  countTimelineGaps,
  isAnalyzableSensor,
  resolveSensorProfile,
} from "../features/iot/components/analytics/sensorKind.ts";
import {
  getThresholdState,
  normalizeSensorThreshold,
  normalizeSensorThresholdMap,
  parseStoredSensorThresholds,
  upsertSensorThreshold,
} from "../features/iot/components/analytics/sensorThresholds.ts";

describe("Sensor analytics history", () => {
  it("drops malformed, expired and future samples while sorting valid history", () => {
    const now = 10_000_000;
    const history = normalizeSensorHistory(
      {
        sensorA: [
          { at: now - 1000, value: 2 },
          { at: now - 2000, value: 1 },
          { at: now - 90_000_000, value: 9 },
          { at: now + 120_000, value: 7 },
          { at: now, value: Number.NaN },
          null,
        ],
        sensorB: "invalid",
      },
      now,
    );
    assert.deepEqual(history, {
      sensorA: [
        { at: now - 2000, value: 1 },
        { at: now - 1000, value: 2 },
      ],
    });
  });

  it("keeps samples ordered, ignores duplicate timestamps and caps retained points", () => {
    const first = appendSensorHistory({}, "sensorA", 10, 1000);
    const duplicate = appendSensorHistory(first, "sensorA", 99, 1000);
    assert.equal(duplicate, first);
    let history = first;
    for (let index = 1; index <= SENSOR_HISTORY_MAX_POINTS + 5; index += 1) {
      history = appendSensorHistory(history, "sensorA", index, 1000 + index);
    }
    assert.equal(history.sensorA.length, SENSOR_HISTORY_MAX_POINTS);
    assert.equal(history.sensorA[0].at, 1006);
    assert.equal(history.sensorA.at(-1).value, SENSOR_HISTORY_MAX_POINTS + 5);
  });

  it("does not append invalid readings or timestamps", () => {
    const history = {};
    assert.equal(appendSensorHistory(history, "sensorA", Number.NaN, 1), history);
    assert.equal(appendSensorHistory(history, " ", 10, 1), history);
    assert.equal(appendSensorHistory(history, "sensorA", 10, Infinity), history);
  });

  it("computes min, max, average and latest from valid readings", () => {
    assert.deepEqual(
      getSensorStatistics([
        { at: 1, value: 20 },
        { at: 2, value: 10 },
        { at: 3, value: 30 },
      ]),
      { count: 3, min: 10, max: 30, average: 20, latest: 30 },
    );
    assert.equal(getSensorStatistics([]), null);
  });
});

describe("Sensor analytics summary", () => {
  it("summarizes valid samples and freshness in a single selected-history scan", () => {
    const now = 100_000_000;
    const history = {
      sensorA: [
        { at: now - 30 * 60_000, value: 10 },
        { at: now - 10_000, value: 20 },
        { at: now - 20_000, value: Number.NaN },
        { at: Number.NaN, value: 99 },
      ],
    };

    const summary = computeSensorAnalyticsSummary({
      history,
      sensorIds: ["sensorA"],
      selectedSensorId: "sensorA",
      rangeSeconds: 60 * 60,
      nowMs: now,
    });

    assert.deepEqual(summary.statistics24h, {
      count: 2,
      min: 10,
      max: 20,
      average: 15,
      latest: 20,
    });
    assert.deepEqual(summary.freshness, {
      state: "live",
      ageMs: 10_000,
      lastAt: now - 10_000,
    });
    assert.deepEqual(summary.latestBySensorId, { sensorA: 20 });
  });
});

describe("Sensor freshness", () => {
  const now = 100_000_000;

  it("reports empty when there is no valid sample", () => {
    assert.deepEqual(getSensorFreshness([], now), { state: "empty", ageMs: null, lastAt: null });
    assert.equal(getSensorFreshness([{ at: now, value: Number.NaN }], now).state, "empty");
  });

  it("classifies live, stale and frozen by the age of the newest sample", () => {
    assert.equal(getSensorFreshness([{ at: now - 60_000, value: 1 }], now).state, "live");
    assert.equal(getSensorFreshness([{ at: now - 4 * 60_000, value: 1 }], now).state, "stale");
    assert.equal(getSensorFreshness([{ at: now - 30 * 60_000, value: 1 }], now).state, "frozen");
  });

  it("uses the newest timestamp even when samples are unordered", () => {
    const freshness = getSensorFreshness(
      [
        { at: now - 30 * 60_000, value: 1 },
        { at: now - 10_000, value: 2 },
      ],
      now,
    );
    assert.equal(freshness.state, "live");
    assert.equal(freshness.lastAt, now - 10_000);
    assert.equal(freshness.ageMs, 10_000);
  });
});

describe("Sensor trend", () => {
  it("needs at least three samples across a positive time span", () => {
    assert.equal(
      getSensorTrend([
        { at: 1, value: 1 },
        { at: 2, value: 2 },
      ]),
      null,
    );
    assert.equal(
      getSensorTrend([
        { at: 5, value: 1 },
        { at: 5, value: 2 },
        { at: 5, value: 3 },
      ]),
      null,
    );
  });

  it("reports a rising trend with signed delta and hourly rate", () => {
    const trend = getSensorTrend([
      { at: 0, value: 20 },
      { at: 1_800_000, value: 21 },
      { at: 3_600_000, value: 23 },
    ]);
    assert.equal(trend.direction, "rising");
    assert.equal(trend.delta, 3);
    assert.equal(trend.perHour, 3);
    assert.equal(trend.firstValue, 20);
    assert.equal(trend.lastValue, 23);
  });

  it("reports a falling trend", () => {
    const trend = getSensorTrend([
      { at: 0, value: 30 },
      { at: 1000, value: 28 },
      { at: 7_200_000, value: 26 },
    ]);
    assert.equal(trend.direction, "falling");
    assert.equal(trend.delta, -4);
    assert.equal(trend.perHour, -2);
  });

  it("treats a return to the starting value as flat with zero rate", () => {
    const trend = getSensorTrend([
      { at: 0, value: 20 },
      { at: 1000, value: 30 },
      { at: 2000, value: 20 },
    ]);
    assert.equal(trend.direction, "flat");
    assert.equal(trend.perHour, 0);
  });

  it("bundles statistics, freshness and trend in one range summary", () => {
    const now = 3_600_000;
    const summary = getRangeSummary(
      [
        { at: 0, value: 1 },
        { at: 1_800_000, value: 2 },
        { at: now, value: 3 },
      ],
      now,
    );
    assert.equal(summary.statistics.count, 3);
    assert.equal(summary.freshness.state, "live");
    assert.equal(summary.trend.direction, "rising");
  });
});

describe("Sensor thresholds", () => {
  it("normalizes malformed values to null and swaps inverted bounds", () => {
    assert.deepEqual(normalizeSensorThreshold(null), { min: null, max: null });
    assert.deepEqual(normalizeSensorThreshold({ min: "5", max: Number.NaN }), {
      min: null,
      max: null,
    });
    assert.deepEqual(normalizeSensorThreshold({ min: 30, max: 18 }), { min: 18, max: 30 });
  });

  it("drops empty or unnamed entries from stored maps", () => {
    assert.deepEqual(
      normalizeSensorThresholdMap({
        a: { min: 1, max: null },
        b: { min: null, max: null },
        " ": { min: 1, max: 2 },
      }),
      { a: { min: 1, max: null } },
    );
    assert.deepEqual(parseStoredSensorThresholds("[1,2]"), {});
  });

  it("removes a sensor entry when both bounds are cleared", () => {
    const withThreshold = upsertSensorThreshold({}, "a", { min: 1, max: 5 });
    assert.deepEqual(withThreshold, { a: { min: 1, max: 5 } });
    assert.deepEqual(upsertSensorThreshold(withThreshold, "a", { min: null, max: null }), {});
  });

  it("evaluates below, above, normal and unset states", () => {
    const threshold = { min: 18, max: 30 };
    assert.equal(getThresholdState(10, threshold), "below");
    assert.equal(getThresholdState(35, threshold), "above");
    assert.equal(getThresholdState(18, threshold), "normal");
    assert.equal(getThresholdState(30, threshold), "normal");
    assert.equal(getThresholdState(null, threshold), "unset");
    assert.equal(getThresholdState(20, undefined), "unset");
    assert.equal(getThresholdState(100, { min: 18, max: null }), "normal");
  });
});

describe("Sensor CSV export", () => {
  it("escapes commas, quotes and line breaks", () => {
    assert.equal(escapeCsvCell("plain"), "plain");
    assert.equal(escapeCsvCell("a,b"), '"a,b"');
    assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
    assert.equal(escapeCsvCell("line\nbreak"), '"line\nbreak"');
  });

  it("serializes a header and one row per finite sample", () => {
    const rows = createSensorCsvRows({
      points: [
        { at: 0, value: 21.5 },
        { at: 1000, value: Number.NaN },
      ],
      unit: "°C",
      sensorId: "s1",
      sensorName: "Living, room",
      gpio: 34,
    });
    assert.equal(rows.length, 1);
    const csv = createSensorCsv(rows).split("\n");
    assert.equal(csv[0], "timestamp_iso,timestamp_ms,sensor_id,sensor_name,gpio,value,unit");
    assert.equal(csv[1], '1970-01-01T00:00:00.000Z,0,s1,"Living, room",34,21.5,°C');
  });
});

describe("Sensor chart peak-preserving downsampling", () => {
  it("returns the original array untouched when length is within maxPoints", () => {
    const points = Array.from({ length: 50 }, (_, i) => ({ at: i * 1000, value: i }));
    assert.strictEqual(downsampleSensorPoints(points, 120), points);
  });

  it("caps dense 24h series within maxPoints while preserving exact endpoints, peaks, valleys, and chronological order", () => {
    const points = Array.from({ length: 2400 }, (_, i) => ({
      at: i * 30_000,
      value: 20 + Math.sin(i / 25) * 4,
    }));
    // Inject sharp transient peak and valley inside interior buckets
    points[713] = { at: 713 * 30_000, value: 99.5 };
    points[1489] = { at: 1489 * 30_000, value: -12.25 };

    const sampled = downsampleSensorPoints(points, 140);

    assert.ok(sampled.length <= 140, `expected <= 140 points, got ${sampled.length}`);
    assert.deepEqual(sampled[0], points[0]);
    assert.deepEqual(sampled[sampled.length - 1], points[points.length - 1]);
    assert.ok(
      sampled.some((p) => p.value === 99.5),
      "expected transient peak to be preserved",
    );
    assert.ok(
      sampled.some((p) => p.value === -12.25),
      "expected transient valley to be preserved",
    );

    for (let i = 1; i < sampled.length; i += 1) {
      assert.ok(sampled[i].at >= sampled[i - 1].at, `expected monotonic timestamps at index ${i}`);
    }
  });
});

describe("Sensor kind profiles & digital analytics", () => {
  it("resolves accurate domains for raw ADC, resistor, LM35, LDR, PIR, and switch inputs", () => {
    const rawAdc = { id: "s1", type: "analog_input", pin: "1", title: "ADC", group: "G" };
    assert.equal(isAnalyzableSensor(rawAdc), true);
    const rawProfile = resolveSensorProfile(rawAdc);
    assert.equal(rawProfile.kind, "analog_raw");
    assert.equal(rawProfile.max, 4095);
    assert.equal(rawProfile.unit, "ADC");
    assert.equal(convertRawToProfileValue(rawAdc, 2048), 2048);

    const resistor = {
      id: "s2",
      type: "analog_input",
      pin: "2",
      title: "Pot",
      group: "G",
      analogInputSource: "resistor",
    };
    const resProfile = resolveSensorProfile(resistor);
    assert.equal(resProfile.kind, "resistor");
    // Resistors stay on the raw ADC scale, like the firmware range rules.
    assert.equal(resProfile.unit, "ADC");
    assert.equal(resProfile.max, 4095);
    assert.equal(convertRawToProfileValue(resistor, 4095), 4095);
    assert.equal(convertRawToProfileValue(resistor, 1024), 1024);

    const pir = {
      id: "d1",
      type: "input",
      pin: "15",
      title: "PIR",
      group: "G",
      digitalInputSource: "sensor",
      digitalSensorModel: "pir",
    };
    const pirProfile = resolveSensorProfile(pir);
    assert.equal(pirProfile.category, "digital");
    assert.equal(pirProfile.kind, "pir");
    assert.equal(pirProfile.activeLabel, "حرکت");

    const sw = {
      id: "d2",
      type: "input",
      pin: "16",
      title: "Switch",
      group: "G",
      stateLabels: { active: "باز", inactive: "بسته" },
    };
    const swProfile = resolveSensorProfile(sw);
    assert.equal(swProfile.kind, "digital_switch");
    assert.equal(swProfile.activeLabel, "باز");
    assert.equal(swProfile.inactiveLabel, "بسته");

    assert.equal(isAnalyzableSensor({ ...rawAdc, isVirtual: true }), false);
    assert.equal(isAnalyzableSensor({ ...rawAdc, type: "gpio_toggle" }), false);
  });

  it("computes digital activations, duty cycle, and event buckets without fabricating future time", () => {
    const start = 0;
    const now = 60_000;
    const points = [
      { at: 0, value: 0 },
      { at: 10_000, value: 1 },
      { at: 25_000, value: 0 },
      { at: 40_000, value: 1 },
      { at: 55_000, value: 0 },
    ];

    const summary = computeDigitalAnalytics(points, start, now);
    assert.equal(summary.activationCount, 2);
    assert.equal(summary.transitionCount, 4);
    assert.equal(summary.activeDurationMs, 30_000);
    assert.equal(summary.dutyCyclePercent, 50);
    assert.equal(summary.lastActivationAt, 40_000);
    assert.equal(summary.latestState, false);

    const buckets = buildDigitalEventBuckets(points, start, 60, 6);
    assert.equal(buckets.length, 6);
    assert.equal(buckets.reduce((sum, b) => sum + b.count, 0), 2);
  });

  it("buckets analog averages and counts disconnected recording gaps accurately", () => {
    const analogPoints = [
      { at: 0, value: 20 },
      { at: 30_000, value: 24 },
      { at: 600_000, value: 30 },
    ];
    assert.equal(countTimelineGaps(analogPoints, 300_000), 1);
    const buckets = buildAnalogAverageBuckets(analogPoints, 0, 900, 3);
    assert.equal(buckets.length, 4);
    assert.equal(buckets[0].average, 22);
    assert.equal(buckets[0].count, 2);
  });

  it("mirrors segment displayMode, gauge geometry, comparator thresholds, analogRanges, and gap threshold", () => {
    const lm35Segment = {
      id: "t1",
      type: "analog_input",
      pin: "4",
      title: "دمای سالن",
      group: "سالن",
      analogInputSource: "sensor",
      adcResolution: 12,
      adcSampleIntervalMs: 60_000,
      adcDeltaThreshold: 20,
      adcHighThreshold: 1200,
      adcLowThreshold: 400,
      analogInterpretation: {
        model: "lm35",
        displayMode: "gauge",
        gaugeTitle: "Salon",
        gaugeUnit: "°C",
        gaugeDecimals: 1,
        gaugeStartAngle: 50,
        gaugeEndAngle: 310,
        gaugeTickCount: 40,
        gaugeRange: {
          min: 10,
          max: 50,
          cutoffs: [{ id: "c1", value: 22 }, { id: "c2", value: 30 }],
        },
        lm35Calibration: { rawAt0C: 0, rawAt100C: 1320, points: [], applied: null },
      },
      rule: {
        analogRanges: [
          { minValue: 264, maxValue: 396, hysteresis: 10, gaugeTone: "success", enabled: true },
        ],
      },
    };

    const profile = resolveSensorProfile(lm35Segment);
    assert.equal(profile.displayMode, "gauge");
    assert.equal(profile.gaugeTitle, "Salon");
    assert.equal(profile.gaugeStartAngle, 50);
    assert.equal(profile.gaugeEndAngle, 310);
    assert.equal(profile.gaugeTickCount, 40);
    assert.deepEqual(profile.gaugeCutoffs, [22, 30]);
    assert.equal(profile.gapThresholdMs, 300_000);
    assert.equal(profile.adcDeltaThreshold, 20);
    assert.ok(profile.highThreshold !== null && profile.highThreshold > profile.lowThreshold);
    assert.equal(profile.analogRanges.length, 1);
    assert.equal(profile.analogRanges[0].tone, "success");
  });
});
