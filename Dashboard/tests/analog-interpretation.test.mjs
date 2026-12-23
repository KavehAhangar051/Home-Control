import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adcValueToVoltage,
  analogInputDisplayDeltaToRawValue,
  analogInputDisplayToRawValue,
  analogInputRawDeltaToDisplayValue,
  analogInputRawToDisplayValue,
  applyLm35GaugeRange,
  computeSmartGaugeTickCount,
  convertLm35GaugeUnit,
  DEFAULT_ADC_RESOLUTION,
  DEFAULT_LM35_DELTA_C,
  DEFAULT_LM35_SAMPLE_INTERVAL_MS,
  getAnalogInputDisplayRange,
  getLm35VoltageInfo,
  fitLm35Calibration,
  normalizeAnalogInputInterpretation,
  normalizeLm35Unit,
  rescaleAnalogInputInterpretation,
} from "../features/iot/utils/analogInput.ts";
import { planAddSegment } from "../features/iot/hooks/achaemenidState/core/segmentOperations.ts";
import { evaluateMacroCondition } from "../features/iot/utils/macroEngine.ts";

const lm35 = {
  model: "lm35",
  displayMode: "text",
  gaugeTitle: "Cabin",
  gaugeUnit: "°C",
  gaugeDecimals: 1,
  gaugeStartAngle: 40,
  gaugeEndAngle: 320,
  gaugeTickCount: 60,
  gaugeRange: {
    min: 0,
    max: 100,
    cutoffs: [
      { id: "threshold-1", value: 18 },
      { id: "threshold-2", value: 28 },
      { id: "threshold-3", value: 35 },
    ],
  },
  lm35Calibration: {
    rawAt0C: 100,
    rawAt100C: 1100,
    points: [],
    applied: null,
  },
};

describe("Analog interpretation engine", () => {
  it("persists sensor model and display mode when an analog input segment is created", () => {
    const created = planAddSegment({
      input: {
        type: "analog_input",
        pin: "4",
        analogInputConfig: {
          source: "sensor",
          adcResolution: 12,
          interpretation: {
            ...lm35,
            displayMode: "gauge",
          },
        },
      },
      segments: [],
      targetPlaceholderId: null,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.deepEqual(created.newSegment.analogInterpretation, {
      ...lm35,
      displayMode: "gauge",
    });

    const resistor = planAddSegment({
      input: {
        type: "analog_input",
        pin: "5",
        analogInputConfig: {
          source: "resistor",
          adcResolution: 12,
          interpretation: { ...lm35, displayMode: "gauge" },
        },
      },
      segments: [],
      targetPlaceholderId: null,
    });
    assert.equal(resistor.ok, true);
    if (!resistor.ok) return;
    assert.equal(resistor.newSegment.analogInterpretation?.model, "raw");
    assert.equal(resistor.newSegment.analogInterpretation?.displayMode, "gauge");
  });

  it("fits a multi-point least-squares LM35 calibration and reports quality metrics", () => {
    const points = [
      { id: "p0", temperatureC: 0, rawAdc: 100 },
      { id: "p10", temperatureC: 10, rawAdc: 200 },
      { id: "p20", temperatureC: 20, rawAdc: 300 },
      { id: "p30", temperatureC: 30, rawAdc: 400 },
    ];
    const fitted = fitLm35Calibration(points, 12);
    assert.ok(fitted);
    if (!fitted) return;
    assert.equal(fitted.pointCount, 4);
    assert.ok(Math.abs(fitted.slope - 0.1) < 1e-10);
    assert.ok(Math.abs(fitted.offset + 10) < 1e-8);
    assert.ok(fitted.rmse < 1e-8);
    assert.ok(Math.abs(fitted.rSquared - 1) < 1e-10);
    assert.equal(fitLm35Calibration([{ id: "single", temperatureC: 20, rawAdc: 200 }], 12), null);
    assert.equal(
      fitLm35Calibration([
        { id: "p10", temperatureC: 10, rawAdc: 200 },
        { id: "p20", temperatureC: 20, rawAdc: 200 },
      ], 12),
      null,
    );
  });

  it("uses only the applied multi-point model until the user explicitly applies a new fit", () => {
    const points = [
      { id: "p0", temperatureC: 0, rawAdc: 100 },
      { id: "p10", temperatureC: 10, rawAdc: 200 },
      { id: "p20", temperatureC: 20, rawAdc: 300 },
    ];
    const fitted = fitLm35Calibration(points, 12);
    assert.ok(fitted);
    if (!fitted) return;
    const interpretation = normalizeAnalogInputInterpretation({
      ...lm35,
      lm35Calibration: { ...lm35.lm35Calibration, points, applied: fitted },
    }, "sensor", 12);
    assert.equal(analogInputRawToDisplayValue(250, interpretation, 12), 15);
    assert.equal(analogInputDisplayToRawValue(15, interpretation, 12), 250);
    assert.equal(interpretation.lm35Calibration.points.length, 3);
    assert.equal(interpretation.lm35Calibration.applied?.pointCount, 3);
  });

  it("converts LM35 raw ADC readings to Celsius and back with the same calibration", () => {
    assert.equal(analogInputRawToDisplayValue(600, lm35, 12), 50);
    assert.equal(analogInputDisplayToRawValue(50, lm35, 12), 600);
    assert.equal(analogInputDisplayToRawValue(25.5, lm35, 12), 355);
  });

  it("normalizes editable Gauge ranges without changing calibrated sensor values", () => {
    const interpretation = normalizeAnalogInputInterpretation(
      {
        ...lm35,
        gaugeRange: {
          min: -10,
          max: 200,
          cutoffs: [
            { id: "warm", value: 80 },
            { id: "cold", value: 20 },
            { id: "duplicate", value: 20 },
            { id: "outside", value: 180 },
          ],
        },
      },
      "sensor",
      12,
    );

    assert.deepEqual(interpretation.gaugeRange, {
      min: 0,
      max: 150,
      cutoffs: [
        { id: "cold", value: 20 },
        { id: "warm", value: 80 },
      ],
    });
    assert.equal(analogInputRawToDisplayValue(600, interpretation, 12), 50);

    const scaled = rescaleAnalogInputInterpretation(interpretation, "sensor", 12, 10);
    assert.deepEqual(scaled.gaugeRange, interpretation.gaugeRange);
    assert.equal(analogInputRawToDisplayValue(150, scaled, 10), 50);
  });

  it("clamps the supported single-supply LM35 display range", () => {
    assert.equal(analogInputRawToDisplayValue(4095, lm35, 12), 150);
    assert.equal(analogInputRawToDisplayValue(0, lm35, 12), 0);
    assert.deepEqual(getAnalogInputDisplayRange(lm35, 12), {
      min: 0,
      max: 150,
      unit: "°C",
      precision: 1,
    });
  });

  it("rejects invalid calibration points and disables sensor interpretation for resistor inputs", () => {
    const invalid = normalizeAnalogInputInterpretation({
      ...lm35,
      lm35Calibration: { rawAt0C: 1000, rawAt100C: 100 },
    }, "sensor", 12);
    assert.notEqual(invalid.lm35Calibration.rawAt100C, 100);
    assert.equal(normalizeAnalogInputInterpretation(lm35, "resistor", 12).model, "raw");
  });

  it("rescales calibration raw counts when ADC resolution changes", () => {
    const scaled = rescaleAnalogInputInterpretation(lm35, "sensor", 12, 10);
    assert.equal(scaled.lm35Calibration.rawAt0C, 25);
    assert.equal(scaled.lm35Calibration.rawAt100C, 275);
    assert.equal(analogInputRawToDisplayValue(150, scaled, 10), 50);
  });

  it("evaluates interpreted macro conditions using the applied multi-point model", () => {
    const result = evaluateMacroCondition(
      {
        enabled: true,
        parameter: "analog_input",
        sourcePin: "32",
        operator: "between",
        unit: "interpreted",
        value: 14,
        maxValue: 16,
      },
      {
        segments: [{
          id: "lm35-multipoint",
          pin: "32",
          title: "اتاق",
          type: "analog_input",
          adcResolution: 12,
          analogInterpretation: {
            ...lm35,
            lm35Calibration: {
              ...lm35.lm35Calibration,
              applied: { slope: 0.1, offset: -10, rmse: 0, rSquared: 1, pointCount: 3 },
            },
          },
        }],
        pinsState: {},
        pinsAnalogValue: { "32": 250 },
      },
    );
    assert.equal(result.passed, true);
  });

  it("evaluates dashboard macro conditions against interpreted temperature", () => {
    const result = evaluateMacroCondition(
      {
        enabled: true,
        parameter: "analog_input",
        sourcePin: "34",
        operator: "between",
        unit: "interpreted",
        value: 45,
        maxValue: 55,
      },
      {
        segments: [{
          id: "lm35-room",
          pin: "34",
          title: "دمای اتاق",
          type: "analog_input",
          adcResolution: 12,
          analogInterpretation: lm35,
        }],
        pinsState: {},
        pinsAnalogValue: { "34": 600 },
      },
    );
    assert.equal(result.passed, true);
  });

  it("defaults LM35 displayMode to gauge while preserving explicit text mode", () => {
    const omitted = normalizeAnalogInputInterpretation({ model: "lm35" }, "sensor", 12);
    assert.equal(omitted.displayMode, "gauge");
    assert.equal(omitted.gaugeUnit, "°C");
    assert.equal(omitted.gaugeTickCount, computeSmartGaugeTickCount(0, 100, "°C"));

    const explicitText = normalizeAnalogInputInterpretation(
      { model: "lm35", displayMode: "text" },
      "sensor",
      12,
    );
    assert.equal(explicitText.displayMode, "text");
  });

  it("strictly restricts LM35 unit to °C or °F and converts ranges/cutoffs atomically", () => {
    assert.equal(normalizeLm35Unit("K"), "°C");
    assert.equal(normalizeLm35Unit("custom"), "°C");
    assert.equal(normalizeLm35Unit("°F"), "°F");
    assert.equal(normalizeLm35Unit("f"), "°F");

    const invalidUnit = normalizeAnalogInputInterpretation(
      { ...lm35, gaugeUnit: "bar" },
      "sensor",
      12,
    );
    assert.equal(invalidUnit.gaugeUnit, "°C");

    const fahrenheit = convertLm35GaugeUnit(
      normalizeAnalogInputInterpretation(lm35, "sensor", 12),
      "°F",
    );
    assert.equal(fahrenheit.gaugeUnit, "°F");
    assert.equal(fahrenheit.gaugeRange.min, 32);
    assert.equal(fahrenheit.gaugeRange.max, 212);
    assert.ok(fahrenheit.gaugeRange.cutoffs.length === 3);
    assert.equal(fahrenheit.gaugeRange.cutoffs[0].value, 64.5);

    const normalizedF = normalizeAnalogInputInterpretation(
      { ...fahrenheit, gaugeRange: { min: 32, max: 302, cutoffs: [] } },
      "sensor",
      12,
    );
    assert.equal(normalizedF.gaugeRange.max, 302);
    assert.equal(normalizedF.gaugeTickCount, fahrenheit.gaugeTickCount);

    const updatedRange = applyLm35GaugeRange(
      normalizeAnalogInputInterpretation(lm35, "sensor", 12),
      0,
      150,
    );
    assert.equal(updatedRange.gaugeTickCount, 30);
  });

  it("keeps ESP32 ADC voltage display consistent with LM35 10mV/°C default scaling", () => {
    const defaults = normalizeAnalogInputInterpretation({ model: "lm35" }, "sensor", 12);
    const info = getLm35VoltageInfo(defaults, 12);
    assert.equal(info.mvPerC, 10);
    assert.equal(info.maxVoltageV, 1.5);
    assert.equal(info.adcFullScaleMv, 3100);
    assert.equal(adcValueToVoltage(info.rawAt150C, 12), "1.50");
    assert.equal(adcValueToVoltage(info.rawAt100C, 12), "1.00");
    assert.equal(Math.round(analogInputRawToDisplayValue(info.rawAt150C, defaults, 12)), 150);
  });

  it("uses 12-bit ADC, 1000ms sample interval, and 0.5°C delta defaults for LM35", () => {
    assert.equal(DEFAULT_ADC_RESOLUTION, 12);
    assert.equal(DEFAULT_LM35_SAMPLE_INTERVAL_MS, 1000);
    assert.equal(DEFAULT_LM35_DELTA_C, 0.5);

    const defaults = normalizeAnalogInputInterpretation({ model: "lm35" }, "sensor", 12);
    const deltaRaw = analogInputDisplayDeltaToRawValue(DEFAULT_LM35_DELTA_C, defaults, 12);
    assert.equal(deltaRaw, 7);
    assert.equal(analogInputRawDeltaToDisplayValue(deltaRaw, defaults, 12).toFixed(1), "0.5");
  });
});
