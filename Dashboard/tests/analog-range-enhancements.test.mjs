import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampSliderValue,
  computeRangeTrackGeometry,
  panRangeWindow,
  trackRatioToValue,
  valueToTrackPercent,
} from "../features/settings/components/conditions-section/rangeSliderMath.ts";
import { normalizeAnalogRangeRuleActions } from "../features/iot/utils/analogRangeActions.ts";
import { ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT } from "../features/iot/services/mqtt/protocol.ts";

describe("Range slider graphical math", () => {
  it("maps negative and offset calibrated domains cleanly", () => {
    assert.equal(valueToTrackPercent(-20, -20, 80), 0);
    assert.equal(valueToTrackPercent(30, -20, 80), 50);
    assert.equal(valueToTrackPercent(80, -20, 80), 100);

    assert.equal(trackRatioToValue(0.25, -20, 80, 1), 5);
    assert.equal(trackRatioToValue(0.333, 0, 100, 1), 33.3);
    assert.equal(clampSliderValue(150, -20, 80, 0), 80);
  });

  it("pans range window while preserving span width and clamping bounds", () => {
    assert.deepEqual(panRangeWindow(20, 40, 15, 0, 100, 0), [35, 55]);
    assert.deepEqual(panRangeWindow(20, 40, 80, 0, 100, 0), [80, 100]);
    assert.deepEqual(panRangeWindow(20, 40, -50, 0, 100, 0), [0, 20]);
  });

  it("computes active band, hysteresis halos, and live inside flag", () => {
    const geom = computeRangeTrackGeometry({
      domainMin: 0,
      domainMax: 100,
      minValue: 30,
      maxValue: 60,
      hysteresis: 10,
      liveValue: 45,
    });

    assert.equal(geom.minPct, 30);
    assert.equal(geom.bandWidthPct, 30);
    assert.equal(geom.leftHystPct, 20);
    assert.equal(geom.leftHystWidthPct, 10);
    assert.equal(geom.rightHystStartPct, 60);
    assert.equal(geom.rightHystWidthPct, 10);
    assert.equal(geom.livePct, 45);
    assert.equal(geom.isLiveInside, true);
  });
});

describe("Analog range boot-in-range flag (triggerOnBoot)", () => {
  it("exports protocol bit 0x04 and preserves triggerOnBoot across action normalization", () => {
    assert.equal(ANALOG_RANGE_FLAG_TRIGGER_ON_BOOT, 0x04);

    const legacyNormalized = normalizeAnalogRangeRuleActions({
      minValue: 1024,
      maxValue: 4000,
      enabled: true,
      triggerOnBoot: true,
      onEnterActions: [{ targetPin: "2", actionState: true }],
      onExitActions: [],
    });

    assert.equal(legacyNormalized.triggerOnBoot, true);
  });
});
