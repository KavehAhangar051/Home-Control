import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseWorkerAckPayload } from "../features/iot/services/cloudflare/api.ts";
import { parseDashboardBackupPayload } from "../features/iot/services/configBackupService.ts";

import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
} from "../features/iot/services/sharedPersonalizations.ts";

describe("Portable dashboard preferences", () => {
  it("rejects before writing either store, then applies only transferable fields", () => {
    const prefs = usePreferencesStore.getState();
    const live = useIoTStore.getState();
    try {
      prefs.setVoicePreference("alwaysOnWakeWord", "local only");
      const snapshot = buildSharedPersonalizationSnapshot();
      assert.equal("alwaysOnWakeWord" in snapshot, false);
      const before = usePreferencesStore.getState();
      const imported = {
        ...snapshot,
        headerTitle: "Imported",
        alwaysOnWakeWord: "foreign",
        userProfile: {},
      };
      assert.equal(applySharedPersonalizationSnapshot({ ...imported, extra: () => {} }), false);
      assert.equal(applySharedPersonalizationSnapshot({ ...imported, groupsCols: 9 }), false);
      assert.equal(usePreferencesStore.getState(), before);
      assert.equal(useIoTStore.getState(), live);
      assert.equal(applySharedPersonalizationSnapshot(imported), true);
      const after = usePreferencesStore.getState();
      assert.equal(after.headerTitle, "Imported");
      assert.equal(useIoTStore.getState().headerTitle, "Imported");
      assert.equal(after.alwaysOnWakeWord, "local only");
      assert.equal(after.userProfile, prefs.userProfile);
      assert.equal("version" in after, false);
      assert.equal("updatedAt" in after, false);
    } finally {
      usePreferencesStore.setState(prefs, true);
      useIoTStore.setState(live, true);
    }
  });
});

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

it("normalizes legacy bundles and drops malformed optional workflow graphs", () => {
  for (const version of [1, 2, 3, 4]) {
    const raw = {
      schema: `home-control-backup-v${version}`,
      exportedAt: "2026-12-11T00:00:00.000Z",
      espConfig: { segments: [] },
      workflows: { workflows: [], activeWorkflowId: null },
    };
    const bundle = parseDashboardBackupPayload(raw);
    assert.equal(bundle.schema, "home-control-backup-v4");
    assert.equal(bundle.exportedAt, raw.exportedAt);
    assert.deepEqual(bundle.workflows, raw.workflows);
    assert.equal(
      parseDashboardBackupPayload({ ...raw, workflows: { workflows: [null] } }).workflows,
      undefined,
    );
  }
});
