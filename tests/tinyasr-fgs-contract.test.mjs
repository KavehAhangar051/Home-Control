import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { prepareTinyAsrForegroundService } from "../scripts/native/tinyasr-foreground-service.mjs";

describe("Phase 10F: TinyAsrForegroundService contract", () => {
  it("uses START_NOT_STICKY, API 29 mic FGS type, AudioRecordingCallback and no media ducking", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-fgs-"));

    try {
      await prepareTinyAsrForegroundService(root, "com.homecontrol.dashboard");
      const service = await readFile(path.join(root, "TinyAsrForegroundService.java"), "utf8");
      assert.match(service, /START_NOT_STICKY/);
      assert.equal(service.includes("START_STICKY"), false);
      assert.match(service, /FOREGROUND_SERVICE_TYPE_MICROPHONE/);
      assert.match(service, /AudioRecordingCallback/);
      assert.match(service, /isClientSilenced\(\)/);
      assert.match(service, /FLAG_IMMUTABLE/);
      assert.equal(service.includes("requestAudioFocus"), false);
      assert.equal(service.includes("AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK"), false);
      assert.equal(service.includes("ForegroundServiceStartNotAllowedException "), false);
      assert.equal(/new\s+AudioRecord\s*\(/.test(service), false);
      assert.equal(service.includes("BOOT_COMPLETED"), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("surfaces LinkageError and external errors instead of failing silently", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-fgs-"));

    try {
      await prepareTinyAsrForegroundService(root, "com.homecontrol.dashboard");
      const service = await readFile(path.join(root, "TinyAsrForegroundService.java"), "utf8");
      assert.match(service, /reportExternalError\(/);
      assert.match(service, /catch \(LinkageError/);

      const manager = await readFile(
        new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
        "utf8",
      );
      assert.match(manager, /lastErrorMessage/);
      assert.match(manager, /reportExternalError/);
      assert.match(manager, /native_library_incompatible/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps the service after task removal unless continue-when-app-closed is disabled", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "tinyasr-fgs-"));

    try {
      await prepareTinyAsrForegroundService(root, "com.homecontrol.dashboard");
      const service = await readFile(path.join(root, "TinyAsrForegroundService.java"), "utf8");
      assert.match(service, /WakeWordConfigStore\.shouldContinueWhenAppClosed\(this\)/);
      assert.match(service, /if \(!hasMicrophone \|\| !keepAlive\)/);
      assert.equal(service.includes("Build.VERSION.SDK_INT >= Build.VERSION_CODES.S\n                || ContextCompat.checkSelfPermission"), false);

      const manager = await readFile(
        new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
        "utf8",
      );
      assert.match(manager, /public void setKeepAliveOnAppClosed\(PluginCall call\)/);
      assert.match(manager, /controller\.setKeepAliveOnAppClosed\(/);
      assert.match(manager, /obj\.put\("continueWhenAppClosed"/);
      assert.match(service, /serviceExecutor\.execute\(controller::stopSimulation\)/);
      assert.match(service, /serviceExecutor\.shutdown\(\);/);
      assert.equal(service.includes("serviceExecutor.shutdownNow();\n        super.onDestroy();"), false);

      const wakeWord = await readFile(
        new URL("../scripts/native/wake-word.mjs", import.meta.url),
        "utf8",
      );
      assert.match(wakeWord, /shouldContinueWhenAppClosed\(Context context\)/);
      assert.match(wakeWord, /setContinueWhenAppClosed\(Context context, boolean enabled\)/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("shares process-scoped TinyAsrRuntimeHolder and does not stop FGS on WebView destroy", async () => {
    const manager = await readFile(
      new URL("../scripts/native/tinyasr-model-manager.mjs", import.meta.url),
      "utf8",
    );

    const prepare = await readFile(
      new URL("../scripts/prepare-android.mjs", import.meta.url),
      "utf8",
    );

    assert.match(manager, /TinyAsrRuntimeHolder\.get\(/);
    assert.match(manager, /TinyAsrForegroundService\.buildStartIntent\(/);
    assert.match(prepare, /prepareTinyAsrForegroundService\(/);
    assert.match(prepare, /TinyAsrForegroundService/);
    assert.match(prepare, /FOREGROUND_SERVICE_MICROPHONE/);
    const destroyStart = manager.indexOf("protected void handleOnDestroy()");
    const destroyEnd = manager.indexOf("@PluginMethod", destroyStart);
    assert.equal(manager.slice(destroyStart, destroyEnd).includes("stopSimulation()"), false);
  });
});
