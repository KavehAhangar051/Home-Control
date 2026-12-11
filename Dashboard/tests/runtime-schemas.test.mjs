import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseWorkerAckPayload } from "../features/iot/services/cloudflare/api.ts";
import { parseDashboardBackupPayload } from "../features/iot/services/configBackupService.ts";

describe("Runtime Valibot boundary schemas (Dashboard)", () => {
  it("validates versioned dashboard backup envelopes and normalizes espConfig", () => {
    const bundle = parseDashboardBackupPayload({
      schema: "home-control-backup-v4",
      exportedAt: "2026-12-11T00:00:00.000Z",
      espConfig: {
        segments: [
          {
            id: "seg_1",
            type: "gpio_toggle",
            pin: 2,
            state: true,
          },
        ],
      },
      connection: {
        cloudflareWorkerUrl: "https://example.workers.dev/",
      },
    });

    assert.equal(bundle.schema, "home-control-backup-v4");
    assert.equal(bundle.espConfig.segments.length, 1);
    assert.equal(bundle.connection?.cloudflareWorkerUrl, "https://example.workers.dev");
  });

  it("supports standalone EspConfig root imports without envelope header", () => {
    const bundle = parseDashboardBackupPayload({
      segments_definition: [
        {
          id: "seg_2",
          type: "gpio_toggle",
          pin: 4,
          state: false,
        },
      ],
    });

    assert.equal(bundle.schema, "home-control-backup-v4");
    assert.equal(bundle.espConfig.segments.length, 1);
  });

  it("rejects non-object JSON, invalid schemas, and corrupted connection URLs", () => {
    assert.throws(() => parseDashboardBackupPayload(null));
    assert.throws(() => parseDashboardBackupPayload(["bad"]));
    assert.throws(() =>
      parseDashboardBackupPayload({
        schema: "home-control-backup-v99",
        espConfig: {},
      }),
    );
    assert.throws(() =>
      parseDashboardBackupPayload({
        schema: "home-control-backup-v4",
        espConfig: { segments: [] },
        connection: { cloudflareWorkerUrl: "javascript:alert(1)" },
      }),
    );
  });

  it("validates Cloudflare Worker ACK/error JSON envelopes safely", () => {
    assert.deepEqual(parseWorkerAckPayload({ ack: true, message: "OK" }), {
      ack: true,
      message: "OK",
    });
    assert.deepEqual(parseWorkerAckPayload({ ack: false, error: "Forbidden" }), {
      ack: false,
      error: "Forbidden",
    });
    assert.equal(parseWorkerAckPayload(null), null);
    assert.equal(parseWorkerAckPayload(["bad"]), null);
    assert.equal(parseWorkerAckPayload("raw-string"), null);
    assert.equal(parseWorkerAckPayload({ ack: "yes" }), null);
  });
});
