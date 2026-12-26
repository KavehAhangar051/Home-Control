import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getVisibleSettingsTabs,
  resolveSettingsTabId,
  SETTINGS_TABS,
} from "../features/dashboard/navigation-tabs.ts";

describe("platform settings navigation separation (Web vs Android)", () => {
  it("exposes clear Persian titles for audio/feedback and stability/backup tabs", () => {
    const audioTab = SETTINGS_TABS.find((tab) => tab.id === "audio");
    const stabilityTab = SETTINGS_TABS.find((tab) => tab.id === "stability");

    assert.equal(audioTab?.title, "صدا و بازخورد");
    assert.equal(stabilityTab?.title, "پایداری و پشتیبان‌گیری");
  });

  it("hides the android tab and keeps updates on Web for hardware editors", () => {
    const webTabs = getVisibleSettingsTabs({
      canEditHardware: true,
      isAndroidNative: false,
    });

    const ids = webTabs.map((t) => t.id);

    assert.equal(ids.includes("android"), false);
    assert.equal(ids.includes("updates"), true);
  });

  it("exposes unified android tab and hides updates on native Android", () => {
    const androidTabs = getVisibleSettingsTabs({
      canEditHardware: true,
      isAndroidNative: true,
    });

    const ids = androidTabs.map((t) => t.id);

    assert.equal(ids.includes("android"), true);
    assert.equal(ids.includes("updates"), false);
  });

  it("keeps android tab available to native Android standard users while hiding hardware-restricted tabs", () => {
    const memberAndroidTabs = getVisibleSettingsTabs({
      canEditHardware: false,
      canUseVoice: false,
      isAndroidNative: true,
    });

    const ids = memberAndroidTabs.map((t) => t.id);

    assert.equal(ids.includes("android"), true);
    assert.equal(ids.includes("mqtt"), false);
    assert.equal(ids.includes("wifi"), false);
    assert.equal(ids.includes("voice"), false);
  });

  it("hides both android and updates for non-hardware Web members", () => {
    const memberWebTabs = getVisibleSettingsTabs({
      canEditHardware: false,
      canUseVoice: false,
      isAndroidNative: false,
    });

    const ids = memberWebTabs.map((t) => t.id);

    assert.equal(ids.includes("android"), false);
    assert.equal(ids.includes("updates"), false);
  });

  it("maps android/updates and legacy settings aliases cleanly based on active platform", () => {
    assert.equal(resolveSettingsTabId("android", false), "updates");
    assert.equal(resolveSettingsTabId("android", true), "android");
    assert.equal(resolveSettingsTabId("updates", true), "android");
    assert.equal(resolveSettingsTabId("updates", false), "updates");
    assert.equal(resolveSettingsTabId("theme", false), "colors");
    assert.equal(resolveSettingsTabId("animations", false), "colors");
    assert.equal(resolveSettingsTabId("feedback", false), "audio");
    assert.equal(resolveSettingsTabId("notifications", false), "audio");
    assert.equal(resolveSettingsTabId("haptics", false), "audio");
    assert.equal(resolveSettingsTabId("backup", false), "stability");
    assert.equal(resolveSettingsTabId("sync", false), "stability");
    assert.equal(resolveSettingsTabId("wakelock", false), "layout");
  });
});

describe("Voice AI settings tab is Android-only", () => {
  it("exposes the voice tab only on native Android for users allowed to use voice", () => {
    const androidTabs = getVisibleSettingsTabs({
      canEditHardware: false,
      canUseVoice: true,
      isAndroidNative: true,
    });

    assert.equal(
      androidTabs.some((t) => t.id === "voice"),
      true,
    );
  });

  it("never exposes the voice tab on Web or iOS, even for voice-enabled users", () => {
    for (const canEditHardware of [true, false]) {
      const webTabs = getVisibleSettingsTabs({
        canEditHardware,
        canUseVoice: true,
        isAndroidNative: false,
      });

      assert.equal(
        webTabs.some((t) => t.id === "voice"),
        false,
      );
    }
  });

  it("hides the voice tab from Android users without voice permission", () => {
    const tabs = getVisibleSettingsTabs({
      canEditHardware: true,
      canUseVoice: false,
      isAndroidNative: true,
    });

    assert.equal(
      tabs.some((t) => t.id === "voice"),
      false,
    );
  });

  it("maps legacy voice aliases to the layout tab on Web and to voice on Android", () => {
    assert.equal(resolveSettingsTabId("voice", false), "layout");
    assert.equal(resolveSettingsTabId("voice-commands", false), "layout");
    assert.equal(resolveSettingsTabId("voice", true), "voice");
    assert.equal(resolveSettingsTabId("voice-commands", true), "voice");
  });
});
