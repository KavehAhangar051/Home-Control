import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executeCloudflareInitSync } from "../features/iot/hooks/achaemenidState/core/cloudflareSyncCoordinator.ts";
import {
  applyPendingSegmentRules,
  readSegmentRuleJournal,
  reconcileSegmentRules,
  saveSegmentRuleEdits,
  segmentRuleScope,
} from "../features/iot/services/segmentRuleJournal.ts";
import {
  readStoredBoardRuleDrafts,
  writeStoredBoardRuleDrafts,
} from "../features/settings/components/conditions-section/boardRuleDraftStorage.ts";
import { setActiveAuthUserSnapshot } from "../lib/authSessionBridge.ts";

function installMockStorage(t) {
  const store = new Map();
  const previousWindow = globalThis.window;

  globalThis.window = {
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };

  t.after(() => {
    setActiveAuthUserSnapshot(null);
    globalThis.window = previousWindow;
  });

  return store;
}

const baseSegment = {
  id: "gpio_4",
  title: "کلید سالن",
  type: "input",
  pin: "4",
  group: "سالن",
  icon: "ToggleRight",
  rule: {
    highActions: [{ reqHold: 0, targetPin: "16", actionOn: false, actionType: 0, delay: 0 }],
    lowActions: [],
    analogRanges: [],
  },
};

const updatedRule = {
  highActions: [
    {
      reqHold: 0,
      targetPin: "16",
      actionOn: true,
      actionType: 1,
      delay: 3,
      targetValue: null,
      conditionLogic: "and",
      conditions: [
        {
          enabled: true,
          parameter: "digital_output",
          sourcePin: "17",
          expectedState: true,
        },
      ],
    },
  ],
  lowActions: [],
  analogRanges: [],
  active: true,
};

describe("Segment Rule Journal Durability", () => {
  it("preserves saved board rules across stale Worker reads, isolates accounts, and retires on match", (t) => {
    const store = installMockStorage(t);
    setActiveAuthUserSnapshot({ id: "owner-1", role: "owner" });

    store.set(segmentRuleScope(), "{corrupt-json");
    assert.equal(readSegmentRuleJournal(), null);

    assert.equal(
      saveSegmentRuleEdits([{ segmentId: baseSegment.id, rule: updatedRule }]),
      true,
    );
    assert.ok(readSegmentRuleJournal()?.rules[baseSegment.id]);

    // Cache overlay must preserve the saved rule without retiring the pending edit.
    const overlaid = applyPendingSegmentRules([baseSegment]);
    assert.equal(overlaid[0]?.rule?.highActions?.[0]?.actionOn, true);
    assert.equal(overlaid[0]?.rule?.highActions?.[0]?.delay, 3);
    assert.ok(readSegmentRuleJournal()?.rules[baseSegment.id]);

    // A stale remote KV read (returning the old rule) must not overwrite the saved edit.
    const afterStaleRemote = reconcileSegmentRules([baseSegment]);
    assert.equal(afterStaleRemote[0]?.rule?.highActions?.[0]?.actionOn, true);
    assert.equal(afterStaleRemote[0]?.rule?.highActions?.[0]?.delay, 3);
    assert.ok(readSegmentRuleJournal()?.rules[baseSegment.id]);

    // Different user scope must stay completely isolated.
    setActiveAuthUserSnapshot({ id: "owner-2", role: "owner" });
    assert.equal(readSegmentRuleJournal(), null);
    assert.equal(reconcileSegmentRules([baseSegment])[0]?.rule?.highActions?.[0]?.actionOn, false);

    // Switch back to owner-1 and confirm an authoritative matching Worker read retires the pending entry.
    setActiveAuthUserSnapshot({ id: "owner-1", role: "owner" });
    const normalizedRemoteMatch = {
      ...baseSegment,
      rule: {
        highActions: [
          {
            reqHold: 0,
            targetPin: "16",
            actionOn: true,
            actionType: 1,
            delay: 3,
            conditions: [
              {
                enabled: true,
                parameter: "digital_output",
                sourcePin: "17",
                expectedState: true,
              },
            ],
          },
        ],
        lowActions: [],
        analogRanges: [],
        active: true,
      },
    };
    const afterConfirmedRemote = reconcileSegmentRules([normalizedRemoteMatch]);
    assert.equal(afterConfirmedRemote[0]?.rule?.highActions?.[0]?.actionOn, true);
    assert.equal(readSegmentRuleJournal(), null);
    assert.equal(store.has(segmentRuleScope()), false);
  });

  it("retains pending rules in volatile memory if localStorage write throws", (t) => {
    installMockStorage(t);
    setActiveAuthUserSnapshot({ id: "owner-quota", role: "owner" });
    globalThis.window.localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };

    assert.equal(
      saveSegmentRuleEdits([{ segmentId: baseSegment.id, rule: updatedRule }]),
      false,
    );
    const reconciled = reconcileSegmentRules([baseSegment]);
    assert.equal(reconciled[0]?.rule?.highActions?.[0]?.actionOn, true);
  });

  it("protects saved board rules during executeCloudflareInitSync when Worker KV returns an older rule", async (t) => {
    installMockStorage(t);
    setActiveAuthUserSnapshot({ id: "owner-sync", role: "owner" });
    saveSegmentRuleEdits([{ segmentId: baseSegment.id, rule: updatedRule }]);

    const staleRemoteConfig = {
      version: "1.2.0",
      device: {
        name: "ESP32",
        chip: "ESP32-S3",
        firmware: "1",
        reboot_count: 0,
        last_boot: "",
      },
      preferences: {
        theme_mode: "dark",
        accent_color_3: "#fff",
        accent_color_4: "#000",
        font_family: "dana",
        animations_enabled: true,
        header_title: "Home",
      },
      layout: { groups_order: ["سالن"], groups_cols: 1, group_configs: {} },
      segments: [baseSegment],
    };

    let appliedConfig = null;

    const outcome = await executeCloudflareInitSync({
      maxAttempts: 1,
      configLocalCacheEnabled: true,
      isCloudflareEnabled: () => true,
      isOnline: () => true,
      isBypassed: () => false,
      reconcileRemote: (cfg) => ({
        ...cfg,
        segments: reconcileSegmentRules(cfg.segments),
      }),
      fetchConfig: async () => staleRemoteConfig,
      readLocalCache: () => null,
      writeLocalCache: () => true,
      clearLocalCache: () => {},
      applyConfig: (cfg) => {
        appliedConfig = cfg;
      },
      onWorkerUrlChange: () => {},
      onResetEmptyState: () => {},
      onSyncStatus: () => {},
      onBumpRemoteEpoch: () => {},
      onReady: () => {},
      sleep: async () => {},
    });

    assert.deepEqual(outcome, { kind: "remote_applied", attempts: 1 });
    assert.equal(appliedConfig.segments[0].rule.highActions[0].actionOn, true);
    assert.equal(appliedConfig.segments[0].rule.highActions[0].delay, 3);
  });

  it("persists and clears unsaved board-rule drafts per scope", (t) => {
    installMockStorage(t);
    setActiveAuthUserSnapshot({ id: "owner-draft", role: "owner" });

    writeStoredBoardRuleDrafts(
      new Map([
        [
          baseSegment.id,
          {
            rule: updatedRule,
            graph: { nodes: [], edges: [] },
          },
        ],
      ]),
    );

    const restored = readStoredBoardRuleDrafts();
    assert.equal(restored.get(baseSegment.id)?.rule.highActions?.[0]?.delay, 3);

    writeStoredBoardRuleDrafts(new Map());
    assert.equal(readStoredBoardRuleDrafts().size, 0);
  });
});
