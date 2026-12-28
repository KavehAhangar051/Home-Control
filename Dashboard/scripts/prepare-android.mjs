import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareHomeControlMainActivity } from "./native/android-main-activity.mjs";
import {
  prepareOpenWakeWordKws,
  prepareOpenWakeWordKwsUnitTests,
} from "./native/openwakeword-kws.mjs";
import {
  prepareAudioFoundation,
  prepareAudioFoundationUnitTests,
} from "./native/audio-foundation.mjs";
import { prepareWakeWord, prepareWakeWordUnitTests } from "./native/wake-word.mjs";
import { prepareSileroVadRust, prepareSileroVadRustUnitTests } from "./native/silero-vad-rust.mjs";
import { prepareTinyAsrEngine, prepareTinyAsrEngineUnitTests } from "./native/tinyasr-engine.mjs";
import { prepareVoiceOrchestrator, prepareVoiceOrchestratorUnitTests } from "./native/voice-orchestrator.mjs";
import {
  prepareTinyAsrModelManager,
  prepareTinyAsrModelManagerUnitTests,
} from "./native/tinyasr-model-manager.mjs";
import { prepareTinyAsrPtt, prepareTinyAsrPttUnitTests } from "./native/tinyasr-ptt.mjs";
import { prepareDeviceComputeProfile, prepareDeviceComputeProfileUnitTests } from "./native/device-compute-profile.mjs";
import { prepareTinyAsrModelRegistry, prepareTinyAsrModelRegistryUnitTests } from "./native/tinyasr-model-registry.mjs";
import { prepareTinyAsrForegroundService } from "./native/tinyasr-foreground-service.mjs";
import {
  prepareTinyAsrBackgroundExecutor,
  prepareTinyAsrBackgroundExecutorUnitTests,
} from "./native/background-voice-executor.mjs";
import { prepareNativePermissionsPlugin } from "./native/android-runtime-permissions.mjs";
import { prepareAnimatedIconWidget } from "./native/animated-icon-widget.mjs";
import { prepareAppIconManifestAndAssets, prepareAppIconPlugin } from "./native/app-icon.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "./native/daily-icon-shortcuts.mjs";

const ANDROID_ROOT = path.resolve("android");
const ROOT_GRADLE = path.join(ANDROID_ROOT, "build.gradle");
const APP_GRADLE = path.join(ANDROID_ROOT, "app", "build.gradle");
const KOTLIN_VERSION = "2.2.20";
const WEBKIT_DEPENDENCY = "androidx.webkit:webkit:1.17.1";
const MANIFEST_PATH = path.join(ANDROID_ROOT, "app", "src", "main", "AndroidManifest.xml");
const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";
const DAILY_ICON_SHORTCUTS_PLUGIN_CLASS = "PersonalizedIconShortcutsPlugin";
const APP_ICON_PLUGIN_CLASS = "AppIconPlugin";

async function findMainActivities(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const matches = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      matches.push(...(await findMainActivities(entryPath)));
    } else if (entry.isFile() && entry.name === "MainActivity.java") {
      matches.push(entryPath);
    }
  }

  return matches;
}

async function prepareMainActivity() {
  const sourceRoot = path.join(ANDROID_ROOT, "app", "src", "main", "java");
  const activities = await findMainActivities(sourceRoot);

  if (activities.length !== 1) {
    throw new Error(
      "Expected exactly one generated MainActivity.java, found " + activities.length + ".",
    );
  }

  const activityPath = activities[0];
  let source = await readFile(activityPath, "utf8");
  const packageMatch = source.match(/^package\s+([\w.]+);/m);

  if (!packageMatch) {
    throw new Error("Generated MainActivity is missing its Java package declaration.");
  }

  const packageName = packageMatch[1];
  await prepareAudioFoundation(path.dirname(activityPath), packageName);
  await prepareAudioFoundationUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareWakeWord(path.dirname(activityPath), packageName);
  await prepareWakeWordUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareOpenWakeWordKws(path.dirname(activityPath), packageName);
  await prepareOpenWakeWordKwsUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareSileroVadRust(path.dirname(activityPath), packageName);
  await prepareSileroVadRustUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareTinyAsrEngine(path.dirname(activityPath), packageName);
  await prepareTinyAsrEngineUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareVoiceOrchestrator(path.dirname(activityPath), packageName);
  await prepareVoiceOrchestratorUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareTinyAsrModelManager(path.dirname(activityPath), packageName);
  await prepareTinyAsrModelManagerUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareTinyAsrPtt(path.dirname(activityPath), packageName);
  await prepareTinyAsrPttUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareDeviceComputeProfile(path.dirname(activityPath), packageName);
  await prepareDeviceComputeProfileUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareTinyAsrModelRegistry(path.dirname(activityPath), packageName);
  await prepareTinyAsrForegroundService(path.dirname(activityPath), packageName);
  await prepareTinyAsrBackgroundExecutor(path.dirname(activityPath), packageName);
  await prepareTinyAsrBackgroundExecutorUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareTinyAsrModelRegistryUnitTests(
    path.join(ANDROID_ROOT, "app", "src", "test", "java", ...packageName.split(".")),
    packageName,
  );
  await prepareNativePermissionsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconShortcutsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconAlarmReceiver(path.dirname(activityPath), packageName);
  await prepareAppIconPlugin(path.dirname(activityPath), packageName);
  await prepareAnimatedIconWidget({
    sourceDirectory: path.dirname(activityPath),
    packageName,
    androidRoot: ANDROID_ROOT,
  });

  const preparedActivity = prepareHomeControlMainActivity(source);
  if (preparedActivity !== source) {
    console.info("[Android] Added asynchronous AndroidX WebView startup while preserving the Capacitor lifecycle.");
  }
  source = preparedActivity;
  const onCreateSignature = "protected void onCreate(Bundle savedInstanceState) {";
  if (!source.includes("registerPlugin(" + NATIVE_PLUGIN_CLASS + ".class)")) {
    const onCreateIndex = source.indexOf(onCreateSignature);

    if (onCreateIndex < 0) {
      throw new Error("MainActivity is missing the expected onCreate method.");
    }

    const bodyStart = source.indexOf("\n", onCreateIndex) + 1;
    source =
      source.slice(0, bodyStart) +
      "        registerPlugin(" +
      NATIVE_PLUGIN_CLASS +
      ".class);\n" +
      source.slice(bodyStart);
  }

  const dailyPluginRegistration =
    "        registerPlugin(" + DAILY_ICON_SHORTCUTS_PLUGIN_CLASS + ".class);";
  if (!source.includes(dailyPluginRegistration)) {
    const runtimePluginRegistration = "        registerPlugin(" + NATIVE_PLUGIN_CLASS + ".class);";
    if (!source.includes(runtimePluginRegistration)) {
      throw new Error("MainActivity is missing the runtime permissions plugin registration.");
    }
    source = source.replace(
      runtimePluginRegistration,
      runtimePluginRegistration + "\n" + dailyPluginRegistration,
    );
  }

  const animatedWidgetPluginRegistration =
    "        registerPlugin(AnimatedIconWidgetPlugin.class);";
  if (!source.includes(animatedWidgetPluginRegistration)) {
    if (!source.includes(dailyPluginRegistration)) {
      throw new Error("MainActivity is missing the personalized shortcut plugin registration.");
    }
    source = source.replace(
      dailyPluginRegistration,
      dailyPluginRegistration + "\n" + animatedWidgetPluginRegistration,
    );
  }

  const appIconPluginRegistration = "        registerPlugin(" + APP_ICON_PLUGIN_CLASS + ".class);";
  if (!source.includes(appIconPluginRegistration)) {
    if (!source.includes(animatedWidgetPluginRegistration)) {
      throw new Error("MainActivity is missing the animated widget plugin registration.");
    }
    source = source.replace(
      animatedWidgetPluginRegistration,
      animatedWidgetPluginRegistration + "\n" + appIconPluginRegistration,
    );
  }

  const tinyAsrSimulationPluginRegistration =
    "        registerPlugin(TinyAsrSimulationPlugin.class);";
  if (!source.includes(tinyAsrSimulationPluginRegistration)) {
    if (!source.includes(appIconPluginRegistration)) {
      throw new Error("MainActivity is missing the app icon plugin registration.");
    }
    source = source.replace(
      appIconPluginRegistration,
      appIconPluginRegistration + "\n" + tinyAsrSimulationPluginRegistration,
    );
  }

  await writeFile(activityPath, source);
  console.info(
    "[Android] Native runtime permissions and personalized daily shortcut plugins are registered in MainActivity.",
  );
}

async function prepareAndroidManifestPermissions() {
  let manifest = await readFile(MANIFEST_PATH, "utf8");
  const permissions = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_WIFI_MULTICAST_STATE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.RECORD_AUDIO",
    "android.permission.VIBRATE",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.WAKE_LOCK",
    "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.BLUETOOTH_SCAN",
    "android.permission.BLUETOOTH_CONNECT",
    "android.permission.BLUETOOTH",
    "android.permission.BLUETOOTH_ADMIN",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.ACCESS_FINE_LOCATION",
  ];

  const applicationMatch = manifest.match(/<application\b[^>]*>/s);
  if (!applicationMatch) {
    throw new Error("Generated AndroidManifest.xml has no application element.");
  }

  if (/android:hardwareAccelerated\s*=\s*["']false["']/.test(manifest)) {
    throw new Error(
      "Android hardware acceleration is explicitly disabled; refusing a software-rendered WebView build.",
    );
  }

  let manifestChanged = false;

  const recognitionIntent = [
    "        <intent>",
    '            <action android:name="android.speech.RecognitionService" />',
    "        </intent>",
  ].join("\n");
  let manifestRootStart = manifest.indexOf("<manifest");
  if (manifestRootStart < 0) {
    throw new Error("AndroidManifest.xml does not contain a manifest root element.");
  }

  const misplacedQueryPattern =
    /<queries>\s*<intent>\s*<action android:name="android.speech.RecognitionService"\s*\/>\s*<\/intent>\s*<\/queries>/g;
  const manifestPrefix = manifest.slice(0, manifestRootStart);
  const normalizedPrefix = manifestPrefix.replace(misplacedQueryPattern, "");
  if (normalizedPrefix !== manifestPrefix) {
    manifest = normalizedPrefix + manifest.slice(manifestRootStart);
    manifestChanged = true;
    manifestRootStart = manifest.indexOf("<manifest");
  }

  const manifestRootOpenEnd = manifest.indexOf(">", manifestRootStart);
  if (manifestRootOpenEnd < 0) {
    throw new Error("AndroidManifest.xml contains an unclosed manifest root element.");
  }

  const queriesStart = manifest.indexOf("<queries", manifestRootStart);
  if (queriesStart >= 0) {
    const queriesEnd = manifest.indexOf("</queries>", queriesStart);
    if (queriesEnd < 0) {
      throw new Error("AndroidManifest.xml contains an unclosed queries element.");
    }

    const queriesContent = manifest.slice(queriesStart, queriesEnd);
    if (!queriesContent.includes("android.speech.RecognitionService")) {
      manifest =
        manifest.slice(0, queriesEnd) + recognitionIntent + "\n    " + manifest.slice(queriesEnd);
      manifestChanged = true;
    }
  } else {
    manifest =
      manifest.slice(0, manifestRootOpenEnd + 1) +
      "\n    <queries>\n" +
      recognitionIntent +
      "\n    </queries>\n" +
      manifest.slice(manifestRootOpenEnd + 1);
    manifestChanged = true;
  }
  if (!/android:hardwareAccelerated\s*=/.test(applicationMatch[0])) {
    const acceleratedApplicationTag = applicationMatch[0].replace(
      />$/,
      ' android:hardwareAccelerated="true">',
    );
    manifest = manifest.replace(applicationMatch[0], acceleratedApplicationTag);
    manifestChanged = true;
    console.info("[Android] Explicitly enabled hardware-accelerated rendering for the WebView.");
  }

  const additions = permissions
    .filter((permission) => !manifest.includes(`android:name="${permission}"`))
    .map((permission) => {
      const maxSdk =
        permission === "android.permission.BLUETOOTH" ||
          permission === "android.permission.BLUETOOTH_ADMIN" ||
          permission === "android.permission.ACCESS_COARSE_LOCATION" ||
          permission === "android.permission.ACCESS_FINE_LOCATION"
          ? ` android:maxSdkVersion="30"`
          : "";
      const scanFlags =
        permission === "android.permission.BLUETOOTH_SCAN"
          ? ` android:usesPermissionFlags="neverForLocation"`
          : "";
      return `    <uses-permission android:name="${permission}"${maxSdk}${scanFlags} />`;
    });

  // Capacitor BLE also contributes BLUETOOTH_SCAN; retain its no-location assertion.
  const scanPermissionPattern =
    /<uses-permission\b(?=[^>]*android:name="android\.permission\.BLUETOOTH_SCAN")[^>]*\/>/;
  const scanPermission = manifest.match(scanPermissionPattern)?.[0];
  if (scanPermission && !scanPermission.includes("android:usesPermissionFlags=")) {
    manifest = manifest.replace(
      scanPermission,
      scanPermission.replace(/\s*\/>$/, ` android:usesPermissionFlags="neverForLocation" />`),
    );
    manifestChanged = true;
  }

  if (!manifest.includes('android:name="android.hardware.microphone"')) {
    additions.push(
      '    <uses-feature android:name="android.hardware.microphone" android:required="false" />',
    );
  }

  if (additions.length > 0) {
    const applicationIndex = manifest.indexOf("<application");
    manifest =
      manifest.slice(0, applicationIndex) +
      additions.join("\n") +
      "\n    " +
      manifest.slice(applicationIndex);
    manifestChanged = true;
    console.info(
      "[Android] Declared notification, microphone, foreground-service, wake-lock and vibration permissions.",
    );
  }

  if (!manifest.includes('android:name=".TinyAsrForegroundService"')) {
    const closeApplicationIndex = manifest.lastIndexOf("</application>");

    if (closeApplicationIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }

    // Explicit, non-exported, no intent-filter: never started at boot or by any external app.
    const serviceElement = [
      "        <service",
      '            android:name=".TinyAsrForegroundService"',
      '            android:enabled="true"',
      '            android:exported="false"',
      '            android:foregroundServiceType="microphone" />',
    ].join("\n");

    manifest =
      manifest.slice(0, closeApplicationIndex) +
      serviceElement +
      "\n    " +
      manifest.slice(closeApplicationIndex);
    manifestChanged = true;
    console.info("[Android] Declared the TinyASR microphone foreground service (not exported, no boot trigger).");
  }

  if (!manifest.includes('android:name=".DailyIconAlarmReceiver"')) {
    const closeApplicationIndex = manifest.lastIndexOf("</application>");
    if (closeApplicationIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }
    const receiverElement = [
      "        <receiver",
      '            android:name=".DailyIconAlarmReceiver"',
      '            android:enabled="true"',
      '            android:exported="false">',
      "            <intent-filter>",
      '                <action android:name="android.intent.action.BOOT_COMPLETED" />',
      '                <action android:name="android.intent.action.TIME_SET" />',
      '                <action android:name="android.intent.action.TIMEZONE_CHANGED" />',
      '                <action android:name="android.intent.action.DATE_CHANGED" />',
      '                <action android:name="com.homecontrol.dashboard.DAILY_ICON_UPDATE" />',
      "            </intent-filter>",
      "        </receiver>",
    ].join("\n");
    manifest =
      manifest.slice(0, closeApplicationIndex) +
      receiverElement +
      "\n    " +
      manifest.slice(closeApplicationIndex);
    manifestChanged = true;
    console.info(
      "[Android] Registered daily icon shortcut refresh for local day changes and device restart.",
    );
  }

  if (manifestChanged) {
    await writeFile(MANIFEST_PATH, manifest);
  } else {
    console.info(
      "[Android] Hardware acceleration and required Android permissions are already configured.",
    );
  }
}

async function prepareWebKitDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");

  if (gradle.includes(WEBKIT_DEPENDENCY)) {
    console.info("[Android] AndroidX WebKit dependency already matches " + WEBKIT_DEPENDENCY + ".");
    return;
  }

  const existingWebkitPattern = /androidx\.webkit:webkit:[^"']+/;
  if (existingWebkitPattern.test(gradle)) {
    gradle = gradle.replace(existingWebkitPattern, WEBKIT_DEPENDENCY);
    await writeFile(APP_GRADLE, gradle);
    console.info("[Android] Updated AndroidX WebKit dependency to " + WEBKIT_DEPENDENCY + ".");
    return;
  }

  gradle +=
    '\n\n// Home Control: stable asynchronous WebView startup API.\ndependencies {\n    implementation "' +
    WEBKIT_DEPENDENCY +
    '"\n}\n';
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added " + WEBKIT_DEPENDENCY + ".");
}

async function configureAbiSplits() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const legacyMarker = "// Home Control: Vosk-compatible ABI APK variants.";
  const marker = "// Home Control: standalone ABI-filtered APK variants.";
  const legacyPattern =
    /\n\/\/ Home Control: Vosk-compatible ABI APK variants\.\nandroid \{\n    splits \{\n        abi \{\n[\s\S]*?            universalApk true\n        \}\n    \}\n\}\n?/;

  if (gradle.includes(legacyMarker)) {
    if (!legacyPattern.test(gradle)) {
      throw new Error("The legacy Android ABI split configuration is malformed; refusing to rewrite Gradle.");
    }
    gradle = gradle.replace(legacyPattern, "\n");
  }

  const requiredEntries = [
    marker,
    "def homeControlRequestedAbi = providers.gradleProperty('homeControlAbi').orNull",
    "abiFilters.addAll(homeControlSelectedAbis)",
    "enable false",
  ];
  if (gradle.includes(marker)) {
    if (!requiredEntries.every((entry) => gradle.includes(entry))) {
      throw new Error("The standalone Android ABI filter configuration is incomplete.");
    }
    console.info("[Android] Standalone ABI-filtered APK configuration is already current.");
    return;
  }

  const block = [
    "",
    marker,
    "def homeControlSupportedAbis = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64']",
    "def homeControlRequestedAbi = providers.gradleProperty('homeControlAbi').orNull",
    "if (homeControlRequestedAbi != null && !homeControlSupportedAbis.contains(homeControlRequestedAbi)) {",
    '    throw new GradleException("Unsupported Home Control Android ABI: ${homeControlRequestedAbi}")',
    "}",
    "def homeControlSelectedAbis = homeControlRequestedAbi == null ? homeControlSupportedAbis : [homeControlRequestedAbi]",
    "android {",
    "    defaultConfig {",
    "        ndk {",
    "            abiFilters.clear()",
    "            abiFilters.addAll(homeControlSelectedAbis)",
    "        }",
    "    }",
    "    splits {",
    "        abi {",
    "            enable false",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");

  gradle = gradle.trimEnd() + "\n" + block;
  if (!requiredEntries.every((entry) => gradle.includes(entry))) {
    throw new Error("Failed to apply the standalone Android ABI filter configuration.");
  }

  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Configured standalone, ABI-filtered APK builds without Gradle split-package metadata.");
}

async function configureReleaseOptimization() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const releaseBlock = gradle.match(/(\bbuildTypes\s*\{\s*\brelease\s*\{)([\s\S]*?)(\n\s*\}\s*\})/);

  if (!releaseBlock) {
    throw new Error("Generated app/build.gradle is missing the expected release build type.");
  }

  const minifySetting = releaseBlock[2].match(/^(\s*)minifyEnabled\s+(true|false)\s*$/m);
  if (!minifySetting) {
    throw new Error("Generated Android release build has no recognizable minifyEnabled setting.");
  }

  const proguardSetting = releaseBlock[2].match(
    /^(\s*)proguardFiles\s+getDefaultProguardFile\(['"]proguard-android(?:-optimize)?\.txt['"]\),\s*['"]proguard-rules\.pro['"]\s*$/m,
  );
  if (!proguardSetting) {
    throw new Error("Generated Android release build has an unsupported ProGuard configuration.");
  }

  let optimizedRelease = releaseBlock[2].replace(
    minifySetting[0],
    minifySetting[1] + "minifyEnabled true",
  );
  const shrinkSetting = optimizedRelease.match(/^(\s*)shrinkResources\s+(true|false)\s*$/m);
  const shrinkResourcesForBundle =
    "!gradle.startParameter.taskNames.any { it.toLowerCase().contains('assemble') }";
  if (shrinkSetting) {
    optimizedRelease = optimizedRelease.replace(
      shrinkSetting[0],
      shrinkSetting[1] + "shrinkResources " + shrinkResourcesForBundle,
    );
  } else if (!optimizedRelease.includes("shrinkResources " + shrinkResourcesForBundle)) {
    optimizedRelease = optimizedRelease.replace(
      /^([ \t]*)minifyEnabled\s+true[ \t]*$/m,
      "$1minifyEnabled true\n$1shrinkResources " + shrinkResourcesForBundle,
    );
  }
  optimizedRelease = optimizedRelease.replace(
    proguardSetting[0],
    proguardSetting[1] +
    "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
  );

  if (optimizedRelease !== releaseBlock[2]) {
    gradle = gradle.replace(releaseBlock[0], releaseBlock[1] + optimizedRelease + releaseBlock[3]);
    await writeFile(APP_GRADLE, gradle);
    console.info(
      "[Android] Enabled R8 minification; resource shrinking is task-aware for ABI APK and AAB builds.",
    );
  } else {
    console.info(
      "[Android] R8 minification and task-aware resource shrinking configuration are already current.",
    );
  }

  // Explicit resource-shrinking keep policy so Capacitor launcher icons, splash
  // drawables, adaptive-icon XML, file-provider paths and app config are never
  // stripped when accessed via reflective getIdentifier() lookups.
  const rawDir = path.join(ANDROID_ROOT, "app", "src", "main", "res", "raw");
  await mkdir(rawDir, { recursive: true });
  const keepXmlPath = path.join(rawDir, "keep.xml");
  const keepXmlContent = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources xmlns:tools="http://schemas.android.com/tools"',
    '    tools:shrinkMode="safe"',
    '    tools:keep="@mipmap/ic_launcher*,@drawable/splash*,@drawable/ic_launcher*,@xml/*,@string/app_name,@string/title_activity_main,@string/package_name,@string/custom_url_scheme" />',
    "",
  ].join("\n");
  let existingKeepXml = null;
  try {
    existingKeepXml = await readFile(keepXmlPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (existingKeepXml !== keepXmlContent) {
    await writeFile(keepXmlPath, keepXmlContent);
    console.info("[Android] Wrote safe R8 resource-shrinking keep rules to res/raw/keep.xml.");
  }

  const rulesPath = path.join(ANDROID_ROOT, "app", "proguard-rules.pro");
  const rulesMarker = "# Home Control: Capgo Updater R8 compatibility rules.";
  const onnxRulesMarker = "# Home Control: ONNX Runtime Android R8 compatibility rules.";
  const onnxRules = [
    onnxRulesMarker,
    "-keep class ai.onnxruntime.** { *; }",
    "-dontwarn ai.onnxruntime.**",
  ].join("\n");
  const logStripRulesMarker =
    "# Home Control: strip verbose/debug/info Android logs in release builds.";
  const logStripRules = [
    logStripRulesMarker,
    "-assumenosideeffects class android.util.Log {",
    "    public static int v(...);",
    "    public static int d(...);",
    "    public static int i(...);",
    "}",
  ].join("\n");
  const updaterRules = [
    rulesMarker,
    "-keepattributes *Annotation*, Signature",
    "-keep class ee.forgr.capacitor_updater.** { *; }",
    "-keep class com.getcapacitor.Bridge {",
    "    com.getcapacitor.MessageHandler msgHandler;",
    "}",
    "-keep class com.getcapacitor.MessageHandler { *; }",
    "-keep class com.getcapacitor.PluginCall {",
    "    <init>(com.getcapacitor.MessageHandler, java.lang.String, java.lang.String, java.lang.String, com.getcapacitor.JSObject);",
    "}",
    "-keep class * implements com.getcapacitor.PluginHandle {",
    "    public void invoke(java.lang.String, com.getcapacitor.PluginCall);",
    "}",
  ].join("\n");

  let rules = await readFile(rulesPath, "utf8");
  let rulesChanged = false;
  if (!rules.includes(rulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + updaterRules + "\n";
    rulesChanged = true;
  }
  if (!rules.includes(logStripRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + logStripRules + "\n";
    rulesChanged = true;
  }
  if (!rules.includes(onnxRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + onnxRules + "\n";
    rulesChanged = true;
  }
  if (rulesChanged) {
    await writeFile(rulesPath, rules);
    console.info("[Android] Added Capgo and release log-stripping R8 rules.");
  }
}

async function configurePackagingAndLocaleTrimming() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: locale trimming and APK/AAB packaging hygiene.";

  if (gradle.includes(marker)) {
    console.info("[Android] Locale trimming and packaging excludes are already configured.");
    return;
  }

  gradle += [
    "",
    marker,
    "android {",
    "    defaultConfig {",
    "        resourceConfigurations += ['fa', 'en']",
    "    }",
    "    packaging {",
    "        resources {",
    "            excludes += [",
    "                'META-INF/LICENSE*',",
    "                'META-INF/NOTICE*',",
    "                'META-INF/AL2.0',",
    "                'META-INF/LGPL2.1',",
    "                'META-INF/*.kotlin_module',",
    "                'DebugProbesKt.bin',",
    "            ]",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Configured fa/en locale trimming and packaging metadata excludes.");
}

async function configureTemporaryReleaseSigning() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: temporary CI release signing configuration.";

  if (gradle.includes(marker)) {
    console.info("[Android] Temporary release signing configuration is already present.");
    return;
  }

  gradle += [
    "",
    marker,
    "android {",
    "    signingConfigs {",
    "        release {",
    '            def keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")',
    "            if (keystorePath) {",
    "                storeFile file(keystorePath)",
    '                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
    '                keyAlias System.getenv("ANDROID_KEY_ALIAS")',
    '                keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
    "            }",
    "        }",
    "    }",
    "",
    "    buildTypes {",
    "        release {",
    '            if (System.getenv("ANDROID_KEYSTORE_PATH")) {',
    "                signingConfig signingConfigs.release",
    "            }",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Configured environment-backed temporary release signing.");
}

async function configureKotlinSupport() {
  const rootMarker = "// Home Control: Kotlin Gradle plugin for native voice DSP & plugin.";
  let rootGradle = await readFile(ROOT_GRADLE, "utf8");
  if (!rootGradle.includes("kotlin-gradle-plugin") && !rootGradle.includes(rootMarker)) {
    const buildscriptOpen = rootGradle.match(/\bbuildscript\s*\{/);
    if (buildscriptOpen) {
      rootGradle = rootGradle.replace(
        buildscriptOpen[0],
        `${buildscriptOpen[0]}\n    ext.kotlin_version = project.hasProperty('kotlin_version') ? rootProject.ext.kotlin_version : '${KOTLIN_VERSION}'`,
      );
    }
    const buildscriptDeps = rootGradle.match(/(\bbuildscript\s*\{[\s\S]*?\bdependencies\s*\{)/);
    if (buildscriptDeps) {
      rootGradle = rootGradle.replace(
        buildscriptDeps[1],
        `${buildscriptDeps[1]}\n        ${rootMarker}\n        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:${KOTLIN_VERSION}"`,
      );
      await writeFile(ROOT_GRADLE, rootGradle);
      console.info(
        `[Android] Enabled Kotlin Gradle plugin (${KOTLIN_VERSION}) in root build.gradle.`,
      );
    }
  }

  const appMarker = "// Home Control: Kotlin 2.2 + JVM 21 voice plugin configuration.";
  let appGradle = await readFile(APP_GRADLE, "utf8");
  let appChanged = false;

  if (!appGradle.includes("kotlin-android")) {
    const appPluginMatch = appGradle.match(/apply plugin:\s*['"]com\.android\.application['"]/);
    if (appPluginMatch) {
      appGradle = appGradle.replace(
        appPluginMatch[0],
        `${appPluginMatch[0]}\nif (project.extensions.findByName('kotlin') == null) {\n    apply plugin: 'kotlin-android'\n}`,
      );
      appChanged = true;
    }
  }

  if (!appGradle.includes(appMarker)) {
    appGradle += [
      "",
      appMarker,
      "kotlin {",
      "    compilerOptions {",
      "        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_21",
      "    }",
      "}",
      "dependencies {",
      `    def hcKotlinVersion = rootProject.ext.has('kotlin_version') ? rootProject.ext.kotlin_version : '${KOTLIN_VERSION}'`,
      '    implementation "org.jetbrains.kotlin:kotlin-stdlib:${hcKotlinVersion}"',
      "}",
      "",
    ].join("\n");
    appChanged = true;
  }

  if (appChanged) {
    await writeFile(APP_GRADLE, appGradle);
    console.info("[Android] Configured Kotlin compilation for :app native voice modules.");
  }
}

async function configureUnitTestDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  if (gradle.includes("junit:junit:")) return;
  gradle += [
    "",
    "// Home Control: JVM unit tests for pure audio foundation logic.",
    "dependencies {",
    "    testImplementation 'junit:junit:4.13.2'",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added JUnit unit-test dependency.");
}

async function prepareOpenWakeWordDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  if (gradle.includes("com.microsoft.onnxruntime:onnxruntime-android:")) {
    console.info("[Android] ONNX Runtime Android dependency already exists.");
    return;
  }
  gradle += [
    "",
    "// Home Control: optional openWakeWord dedicated KWS runtime (falls back cleanly if assets are absent).",
    "dependencies {",
    '    implementation "com.microsoft.onnxruntime:onnxruntime-android:1.22.0"',
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added ONNX Runtime Android 1.22.0 for openWakeWord KWS.");
}

async function fileExistsNonEmpty(filePath, minBytes = 1024) {
  try {
    const info = await stat(filePath);
    return info.isFile() && info.size >= minBytes;
  } catch {
    return false;
  }
}

async function prepareOpenWakeWordAssets() {
  const assetDir = path.join(ANDROID_ROOT, "app", "src", "main", "assets", "wakeword");
  const classifierSrc = path.resolve("tools", "voice", "hey_khane.onnx");
  const classifierDst = path.join(assetDir, "hey_khane.onnx");
  const expectedSha = "4ae1c950a815e2ffada9fc09975009ee7509f7d24f0a7b79f86b391c62cb957d";

  // INT8-quantized MicroDSTCNWakeNet is self-contained (~45 KB); still reject tiny stubs.
  if (!(await fileExistsNonEmpty(classifierSrc, 10_000))) {
    console.warn("[Android] Wake-word classifier tools/voice/hey_khane.onnx not found; KWS stays inactive.");
    return;
  }

  const bytes = await readFile(classifierSrc);
  const actualSha = createHash("sha256").update(bytes).digest("hex");
  if (actualSha !== expectedSha) {
    console.warn("[Android] hey_khane.onnx SHA-256 mismatch; skipping wake-word asset bundling.");
    return;
  }

  await mkdir(assetDir, { recursive: true });
  await copyFile(classifierSrc, classifierDst);

  const baseModels = [
    [
      "melspectrogram.onnx",
      "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/melspectrogram.onnx",
      200_000,
      "ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f",
    ],
    [
      "embedding_model.onnx",
      "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/embedding_model.onnx",
      200_000,
      "70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f",
    ],
  ];

    const cacheCandidates = [
      process.env.OPENWAKEWORD_CACHE_DIR,
      process.platform === "win32" ? "D:\\Tools\\Android\\wakeword-cache" : null,
      path.resolve("tools", "voice", "cache"),
    ].filter(Boolean);

    for (const [name, url, minBytes, modelSha] of baseModels) {
      const dst = path.join(assetDir, name);
      if (await fileExistsNonEmpty(dst, minBytes)) {
        continue;
      }
      let restoredFromCache = false;
      for (const cacheDir of cacheCandidates) {
        const cachedPath = path.join(cacheDir, name);
        if (!(await fileExistsNonEmpty(cachedPath, minBytes))) {
          continue;
        }
        const cachedBytes = await readFile(cachedPath);
        const cachedSha = createHash("sha256").update(cachedBytes).digest("hex");
        if (cachedSha !== modelSha) {
          console.warn(`[Android] Cached ${cachedPath} SHA-256 mismatch; ignoring.`);
          continue;
        }
        await copyFile(cachedPath, dst);
        console.info(`[Android] Restored openWakeWord asset from cache: ${name} (${cachedBytes.length} bytes).`);
        restoredFromCache = true;
        break;
      }
      if (restoredFromCache) {
        continue;
      }
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) {
          console.warn(`[Android] Could not download ${name} (HTTP ${response.status}); KWS will fall back to ASR.`);
          return;
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length < minBytes) {
          console.warn(`[Android] Downloaded ${name} is unexpectedly small; KWS will fall back to ASR.`);
          return;
        }
        const dlSha = createHash("sha256").update(buffer).digest("hex");
        if (dlSha !== modelSha) {
          console.warn(`[Android] Downloaded ${name} SHA-256 mismatch; KWS will fall back to ASR.`);
          return;
        }
        await writeFile(dst, buffer);
        console.info(`[Android] Bundled openWakeWord asset: ${name} (${buffer.length} bytes).`);
      } catch (error) {
        console.warn(
          `[Android] Offline or download error for ${name}; KWS will fall back to ASR (${error?.message ?? error}).`,
        );
        return;
      }
    }
    console.info("[Android] openWakeWord assets (melspectrogram, embedding, hey_khane) are ready.");
  }

  async function main() {
    await prepareMainActivity();
    await prepareAndroidManifestPermissions();
    await prepareAppIconManifestAndAssets(ANDROID_ROOT);
    await configureKotlinSupport();
    await prepareWebKitDependency();
    await prepareOpenWakeWordDependency();
    await prepareOpenWakeWordAssets();
    await configureUnitTestDependency();
    await configureAbiSplits();
    await configurePackagingAndLocaleTrimming();
    await configureReleaseOptimization();
    await configureTemporaryReleaseSigning();
    console.info("[Android] Native Capacitor optimizations are ready.");
  }

  main().catch((error) => {
    console.error("[Android] Native preparation failed:", error);
    process.exitCode = 1;
  });
