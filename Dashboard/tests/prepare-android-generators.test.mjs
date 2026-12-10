import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { prepareAlwaysOnVoiceService } from "../scripts/native/always-on-voice-service.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "../scripts/native/daily-icon-shortcuts.mjs";
import { prepareNativePermissionsPlugin } from "../scripts/native/android-runtime-permissions.mjs";

describe("Android native source generators", () => {
  it("generates package-scoped Java sources consistently across repeated runs", async () => {
    const sourceDirectory = await mkdtemp(path.join(tmpdir(), "home-control-android-"));
    const packageName = "com.example.homecontrol";
    const generatedSources = [
      ["AndroidRuntimePermissionsPlugin.java", prepareNativePermissionsPlugin],
      ["PersonalizedIconShortcutsPlugin.java", prepareDailyIconShortcutsPlugin],
      ["DailyIconAlarmReceiver.java", prepareDailyIconAlarmReceiver],
      ["AlwaysOnVoiceService.java", prepareAlwaysOnVoiceService],
    ];

    try {
      for (const [, generate] of generatedSources) {
        await generate(sourceDirectory, packageName);
      }

      const firstPass = await Promise.all(
        generatedSources.map(([fileName]) =>
          readFile(path.join(sourceDirectory, fileName), "utf8"),
        ),
      );

      for (let index = 0; index < firstPass.length; index++) {
        assert.ok(firstPass[index].startsWith(`package ${packageName};`));
      }
      assert.match(firstPass[0], /public class AndroidRuntimePermissionsPlugin/);
      assert.match(firstPass[1], /public class PersonalizedIconShortcutsPlugin/);
      assert.match(firstPass[2], /public class DailyIconAlarmReceiver/);
      assert.match(firstPass[3], /public class AlwaysOnVoiceService/);

      for (const [, generate] of generatedSources) {
        await generate(sourceDirectory, packageName);
      }

      const secondPass = await Promise.all(
        generatedSources.map(([fileName]) =>
          readFile(path.join(sourceDirectory, fileName), "utf8"),
        ),
      );
      assert.deepEqual(secondPass, firstPass);
    } finally {
      await rm(sourceDirectory, { recursive: true, force: true });
    }
  });
});
