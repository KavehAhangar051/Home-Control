import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeSensorAnalyticsSummary } from "../features/iot/components/analytics/sensorAnalyticsCompute.ts";
import { buildWireParticleTrack } from "../features/iot/components/canvas/wireParticleGeometry.ts";
import { renderWireParticleFrame } from "../features/iot/components/canvas/wireParticlesRenderer.ts";
import {
  fillMicroGrainRgba,
  generateSpatialNodeTextures,
  paintRoundedContactShadow,
  SPATIAL_CONTACT_SHADOW_SIZE,
  SPATIAL_MICRO_GRAIN_SIZE,
} from "../features/iot/components/spatial/spatialTextureGenerator.ts";
import {
  buildSensorCsvInWorker,
  computeSensorAnalyticsInWorker,
  generateSpatialTexturesInWorker,
  parseMqttStateInWorker,
  parseStoredSensorHistoryInWorker,
} from "../features/iot/workers/iotWorkerClient.ts";
import { encodeBlobToBase64 } from "../lib/offscreenImage.ts";

describe("Worker & OffscreenCanvas offload contracts", () => {
  it("renders batched wire particle frames cleanly via shared renderer", () => {
    const track = buildWireParticleTrack({
      startX: 0,
      startY: 0,
      control1X: 40,
      control1Y: 0,
      control2X: 60,
      control2Y: 80,
      endX: 100,
      endY: 80,
      path: "",
    });

    const ops = [];
    const mockCtx = {
      globalAlpha: 1,
      fillStyle: "#000000",
      setTransform: (...args) => ops.push(["setTransform", ...args]),
      clearRect: (...args) => ops.push(["clearRect", ...args]),
      beginPath: () => ops.push(["beginPath"]),
      moveTo: (...args) => ops.push(["moveTo", ...args]),
      arc: (...args) => ops.push(["arc", ...args]),
      fill: () => ops.push(["fill"]),
    };

    renderWireParticleFrame(
      mockCtx,
      [track],
      0.25,
      { left: -10, top: -10, width: 120, height: 100, dpr: 2 },
      "#22d3ee",
    );

    assert.deepEqual(ops[0], ["setTransform", 2, 0, 0, 2, 0, 0]);
    assert.deepEqual(ops[1], ["clearRect", 0, 0, 120, 100]);
    // 2 phase offsets * 2 fills (outer halo + inner core) = 4 fills total.
    assert.equal(ops.filter((op) => op[0] === "fill").length, 4);
    assert.equal(mockCtx.globalAlpha, 1);
  });

  it("generates deterministic spatial PBR grain and contact shadow pixel fallbacks without DOM", async () => {
    const grainA = fillMicroGrainRgba(SPATIAL_MICRO_GRAIN_SIZE, 196, 32);
    const grainB = fillMicroGrainRgba(SPATIAL_MICRO_GRAIN_SIZE, 196, 32);

    assert.equal(grainA.length, SPATIAL_MICRO_GRAIN_SIZE * SPATIAL_MICRO_GRAIN_SIZE * 4);
    assert.deepEqual(grainA, grainB);

    let fills = 0;
    const mockShadowCtx = {
      fillStyle: "",
      clearRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      closePath: () => {},
      fill: () => {
        fills += 1;
      },
    };
    paintRoundedContactShadow(mockShadowCtx, SPATIAL_CONTACT_SHADOW_SIZE);
    assert.equal(fills, 18);

    const generated = await generateSpatialNodeTextures();
    assert.equal(generated.kind, "pixels");
    assert.equal(generated.shadowSize, SPATIAL_CONTACT_SHADOW_SIZE);
    assert.equal(generated.grainSize, SPATIAL_MICRO_GRAIN_SIZE);
    assert.equal(
      generated.shadowRgba.length,
      SPATIAL_CONTACT_SHADOW_SIZE * SPATIAL_CONTACT_SHADOW_SIZE * 4,
    );

    const viaWorkerClient = await generateSpatialTexturesInWorker();
    assert.equal(viaWorkerClient.kind, "pixels");
  });

  it("computes sensor analytics summary, legacy parsing, and CSV via worker fallback cleanly", async () => {
    const now = 3_600_000 * 2;
    const history = {
      temp1: [
        { at: now - 3_600_000, value: 20 },
        { at: now - 1_800_000, value: 22 },
        { at: now, value: 24 },
      ],
      light1: [{ at: now - 60_000, value: 512 }],
    };

    const syncSummary = computeSensorAnalyticsSummary({
      history,
      sensorIds: ["temp1", "light1"],
      selectedSensorId: "temp1",
      rangeSeconds: 3600,
      nowMs: now,
    });
    const workerSummary = await computeSensorAnalyticsInWorker({
      history,
      sensorIds: ["temp1", "light1"],
      selectedSensorId: "temp1",
      rangeSeconds: 3600,
      nowMs: now,
    });

    assert.deepEqual(workerSummary, syncSummary);
    assert.equal(workerSummary.chartPoints.length, 3);
    assert.equal(workerSummary.statistics?.average, 22);
    assert.equal(workerSummary.trend?.direction, "rising");
    assert.equal(workerSummary.latestBySensorId.light1, 512);

    const parsedHistory = await parseStoredSensorHistoryInWorker(
      JSON.stringify({ s1: [{ at: Date.now() - 1000, value: 42 }] }),
    );
    assert.equal(parsedHistory.s1?.[0]?.value, 42);

    const csv = await buildSensorCsvInWorker({
      points: [{ at: 0, value: 23.5 }],
      unit: "°C",
      sensorId: "temp1",
      sensorName: "Living Room",
      gpio: 34,
    });
    assert.match(csv, /^timestamp_iso,timestamp_ms,sensor_id,sensor_name,gpio,value,unit\n/);
    assert.match(csv, /Living Room,34,23\.5,°C$/);
  });

  it("encodes binary blobs to base64 in bounded chunks", async () => {
    const blob = new Blob(["HomeControl-OffscreenCanvas"], { type: "text/plain" });
    const base64 = await encodeBlobToBase64(blob);
    assert.equal(Buffer.from(base64, "base64").toString("utf8"), "HomeControl-OffscreenCanvas");
  });

  it("ignores detached or out-of-bounds MQTT payloads without throwing RangeError", async () => {
    const broken = { buffer: new ArrayBuffer(4), byteOffset: 10, byteLength: 8 };
    const result = await parseMqttStateInWorker(broken);
    assert.deepEqual(result, { kind: "ignored" });
  });
});
