import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  describeNotificationMode,
  isNotificationDisplayMode,
  isNotificationVisible,
  shouldAnnounceHiddenNotification,
} from "../lib/notifications/policy.ts";

/** @typedef {"all" | "important" | "none"} NotificationDisplayMode */
/** @typedef {"default" | "neutral" | "info" | "success" | "warning" | "error"} NotificationTone */

/** @type {NotificationTone[]} */
const TONES = ["default", "neutral", "info", "success", "warning", "error"];

describe("notification visibility policy", () => {
  it("shows everything when notifications are on", () => {
    for (const tone of TONES) {
      assert.equal(isNotificationVisible({ mode: "all", tone, hasAction: false }), true, tone);
      assert.equal(isNotificationVisible({ mode: "all", tone, hasAction: true }), true, tone);
    }
  });

  it("hides every notification, including errors, when the user mutes them", () => {
    for (const tone of TONES) {
      assert.equal(isNotificationVisible({ mode: "none", tone, hasAction: false }), false, tone);
      assert.equal(isNotificationVisible({ mode: "none", tone, hasAction: true }), false, tone);
    }
  });

  it('keeps only consequential notifications in "important" mode', () => {
    assert.equal(
      isNotificationVisible({ mode: "important", tone: "success", hasAction: false }),
      false,
    );
    assert.equal(
      isNotificationVisible({ mode: "important", tone: "info", hasAction: false }),
      false,
    );
    assert.equal(
      isNotificationVisible({ mode: "important", tone: "default", hasAction: false }),
      false,
    );
    assert.equal(
      isNotificationVisible({ mode: "important", tone: "warning", hasAction: false }),
      true,
    );
    assert.equal(
      isNotificationVisible({ mode: "important", tone: "error", hasAction: false }),
      true,
    );
  });

  it("never swallows a notification the user has to answer", () => {
    for (const tone of TONES) {
      assert.equal(
        isNotificationVisible({ mode: "important", tone, hasAction: true }),
        true,
        `action toast with tone ${tone} must stay visible`,
      );
    }
  });

  it("only speaks hidden notifications that matter", () => {
    assert.equal(shouldAnnounceHiddenNotification({ tone: "success", hasAction: false }), false);
    assert.equal(shouldAnnounceHiddenNotification({ tone: "error", hasAction: false }), true);
    assert.equal(shouldAnnounceHiddenNotification({ tone: "success", hasAction: true }), true);
  });

  it("rejects unknown persisted modes instead of silently muting", () => {
    assert.equal(isNotificationDisplayMode("all"), true);
    assert.equal(isNotificationDisplayMode("important"), true);
    assert.equal(isNotificationDisplayMode("none"), true);
    assert.equal(isNotificationDisplayMode("off"), false);
    assert.equal(isNotificationDisplayMode(undefined), false);
    assert.equal(isNotificationDisplayMode(null), false);
  });

  it("describes every mode for the settings toggle", () => {
    /** @type {NotificationDisplayMode[]} */
    const modes = ["all", "important", "none"];

    for (const mode of modes) {
      const label = describeNotificationMode(mode);

      assert.equal(typeof label, "string");
      assert.ok(label.length > 0, mode);
    }

    assert.match(describeNotificationMode("none"), /هیچ اعلانی/);
    assert.match(describeNotificationMode("important"), /هشدارها و خطاها/);
    assert.match(describeNotificationMode("all"), /همه اعلان‌ها/);
  });
});
