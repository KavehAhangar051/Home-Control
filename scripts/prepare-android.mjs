import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareAlwaysOnVoiceService } from "./native/always-on-voice-service.mjs";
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
import { prepareNativePermissionsPlugin } from "./native/android-runtime-permissions.mjs";
import { prepareAnimatedIconWidget } from "./native/animated-icon-widget.mjs";
import { prepareAppIconManifestAndAssets, prepareAppIconPlugin } from "./native/app-icon.mjs";
import {
  prepareDailyIconAlarmReceiver,
  prepareDailyIconShortcutsPlugin,
} from "./native/daily-icon-shortcuts.mjs";
import { prepareKotlinVoiceEngine } from "./native/kotlin-voice-engine.mjs";
import { prepareSherpaAsrEngine } from "./native/sherpa-asr-engine.mjs";
import { prepareSileroAsset, prepareSileroVadGate } from "./native/silero-vad-gate.mjs";

const ANDROID_ROOT = path.resolve("android");
const ROOT_GRADLE = path.join(ANDROID_ROOT, "build.gradle");
const APP_GRADLE = path.join(ANDROID_ROOT, "app", "build.gradle");
const KOTLIN_VERSION = "2.2.20";
const ACTIVITY_MARKER = "HomeControlWebViewStartup";
const WEBKIT_DEPENDENCY = "androidx.webkit:webkit:1.16.0";
const MANIFEST_PATH = path.join(ANDROID_ROOT, "app", "src", "main", "AndroidManifest.xml");
const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";
const DAILY_ICON_SHORTCUTS_PLUGIN_CLASS = "PersonalizedIconShortcutsPlugin";
const APP_ICON_PLUGIN_CLASS = "AppIconPlugin";
const KOTLIN_VOICE_PLUGIN_CLASS = "KotlinVoicePlugin";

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
  await prepareKotlinVoiceEngine(path.dirname(activityPath), packageName);
  await prepareSherpaAsrEngine(path.dirname(activityPath), packageName);
  await prepareSileroVadGate(path.dirname(activityPath), packageName);
  await prepareAlwaysOnVoiceService(path.dirname(activityPath), packageName);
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
  await prepareNativePermissionsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconShortcutsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconAlarmReceiver(path.dirname(activityPath), packageName);
  await prepareAppIconPlugin(path.dirname(activityPath), packageName);
  await prepareAnimatedIconWidget({
    sourceDirectory: path.dirname(activityPath),
    packageName,
    androidRoot: ANDROID_ROOT,
  });

  if (!source.includes(ACTIVITY_MARKER)) {
    if (!/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\b/.test(source)) {
      throw new Error(
        "Generated MainActivity does not match the expected Capacitor Java template.",
      );
    }

    if (/\bonCreate\s*\(/.test(source)) {
      throw new Error(
        "MainActivity already overrides onCreate; refusing to overwrite custom native lifecycle code.",
      );
    }

    const imports = [
      "import android.content.Context;",
      "import android.content.pm.ApplicationInfo;",
      "import android.os.Build;",
      "import android.os.Bundle;",
      "import android.util.Log;",
      "import android.webkit.WebView;",
      "import androidx.webkit.WebViewCompat;",
      "import androidx.webkit.WebViewOutcomeReceiver;",
      "import androidx.webkit.WebViewStartUpConfig;",
      "import androidx.webkit.WebViewStartUpResult;",
      "import androidx.webkit.WebViewStartupException;",
      "import java.util.concurrent.ExecutorService;",
      "import java.util.concurrent.Executors;",
    ].join("\n");

    const bridgeImport = "import com.getcapacitor.BridgeActivity;";
    if (!source.includes(bridgeImport)) {
      throw new Error("MainActivity is missing the expected Capacitor BridgeActivity import.");
    }

    source = source.replace(bridgeImport, imports + "\n" + bridgeImport);

    const classClose = source.lastIndexOf("}");
    if (classClose < 0) {
      throw new Error("MainActivity has no class closing brace.");
    }

    const nativeStartup = [
      '    private static final String HOME_CONTROL_WEBVIEW_STARTUP_TAG = "HomeControlWebViewStartup";',
      "",
      "    private static void startHomeControlWebViewStartup(Context context) {",
      "        ExecutorService backgroundExecutor = Executors.newSingleThreadExecutor(task -> {",
      '            Thread thread = new Thread(task, "HomeControl-WebView-Startup");',
      "            thread.setDaemon(true);",
      "            return thread;",
      "        });",
      "",
      "        WebViewStartUpConfig startupConfig =",
      "            new WebViewStartUpConfig.Builder(backgroundExecutor).build();",
      "",
      "        try {",
      "            WebViewCompat.startUpWebView(",
      "                context,",
      "                startupConfig,",
      "                new WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException>() {",
      "                    @Override",
      "                    public void onResult(WebViewStartUpResult result) {",
      '                        Log.i(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Android System WebView background startup completed.");',
      "                        backgroundExecutor.shutdown();",
      "                    }",
      "",
      "                    @Override",
      "                    public void onError(WebViewStartupException error) {",
      '                        Log.w(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Asynchronous WebView startup failed; continuing with Capacitor startup.", error);',
      "                        backgroundExecutor.shutdown();",
      "                    }",
      "                }",
      "            );",
      "        } catch (RuntimeException error) {",
      "            backgroundExecutor.shutdownNow();",
      '            Log.w(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Could not schedule asynchronous WebView startup; continuing with Capacitor startup.", error);',
      "        }",
      "    }",
      "",
      "    private void applyHomeControlWebViewPerformance() {",
      "        boolean isDebuggable =",
      "            (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;",
      "        if (!isDebuggable) {",
      "            WebView.setWebContentsDebuggingEnabled(false);",
      "        }",
      "        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getBridge() != null) {",
      "            WebView webView = getBridge().getWebView();",
      "            if (webView != null) {",
      "                webView.setRendererPriorityPolicy(",
      "                    WebView.RENDERER_PRIORITY_IMPORTANT,",
      "                    false",
      "                );",
      "            }",
      "        }",
      "    }",
      "",
      "    @Override",
      "    protected void onCreate(Bundle savedInstanceState) {",
      "        // Start background-capable WebView initialization before BridgeActivity inflates",
      "        // Capacitor's WebView layout. Do not access WebView APIs before this call.",
      "        startHomeControlWebViewStartup(getApplicationContext());",
      "        super.onCreate(savedInstanceState);",
      "        applyHomeControlWebViewPerformance();",
      "    }",
      "",
      "    @Override",
      "    public void onStart() {",
      "        super.onStart();",
      "        applyHomeControlWebViewPerformance();",
      "    }",
    ].join("\n");

    source = source.slice(0, classClose) + nativeStartup + "\n}\n";
    console.info("[Android] Added asynchronous AndroidX WebView startup to MainActivity.");
  }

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

  const kotlinVoicePluginRegistration =
    "        registerPlugin(" + KOTLIN_VOICE_PLUGIN_CLASS + ".class);";
  if (!source.includes(kotlinVoicePluginRegistration)) {
    if (!source.includes(appIconPluginRegistration)) {
      throw new Error("MainActivity is missing the app icon plugin registration.");
    }
    source = source.replace(
      appIconPluginRegistration,
      appIconPluginRegistration + "\n" + kotlinVoicePluginRegistration,
    );
  }

  const tinyAsrSimulationPluginRegistration =
    "        registerPlugin(TinyAsrSimulationPlugin.class);";
  if (!source.includes(tinyAsrSimulationPluginRegistration)) {
    if (!source.includes(kotlinVoicePluginRegistration)) {
      throw new Error("MainActivity is missing the Kotlin voice plugin registration.");
    }
    source = source.replace(
      kotlinVoicePluginRegistration,
      kotlinVoicePluginRegistration + "\n" + tinyAsrSimulationPluginRegistration,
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

  if (!manifest.includes('android:name=".AlwaysOnVoiceService"')) {
    const closeApplicationIndex = manifest.lastIndexOf("</application>");
    if (closeApplicationIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }
    const serviceElement = [
      "        <service",
      '            android:name=".AlwaysOnVoiceService"',
      '            android:exported="false"',
      '            android:stopWithTask="false"',
      '            android:foregroundServiceType="microphone" />',
    ].join("\n");
    manifest =
      manifest.slice(0, closeApplicationIndex) +
      serviceElement +
      "\n    " +
      manifest.slice(closeApplicationIndex);
    manifestChanged = true;
    console.info(
      "[Android] Declared AlwaysOnVoiceService microphone foreground service in AndroidManifest.xml.",
    );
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
      "[Android] Hardware acceleration, required Android permissions, and AlwaysOnVoiceService are already configured.",
    );
  }
}

// Upstream publishes the Android AAR as a release asset, not a JitPack module.
// The static variant embeds ONNX Runtime in the JNI library for all four existing ABI splits.
async function configureSherpaDependency() {
  const gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: official Sherpa ONNX Android AAR.";
  if (gradle.includes(marker)) return;
  const module = "sherpa-onnx-static-link-onnxruntime";
  const version = "1.12.34";
  const block = `
${marker}
repositories {
    exclusiveContent {
        forRepository {
            ivy {
                name = 'SherpaOnnxReleases'
                url = uri('https://github.com/k2-fsa/sherpa-onnx/releases/download')
                patternLayout { artifact 'v[revision]/[artifact]-[revision].[ext]' }
                metadataSources { artifact() }
            }
        }
        filter { includeModule 'com.k2fsa.sherpa.onnx', '${module}' }
    }
}
dependencies {
    implementation 'com.k2fsa.sherpa.onnx:${module}:${version}@aar'
}
android {
    packaging {
        jniLibs { pickFirsts += ['**/libc++_shared.so'] }
    }
}
`;
  await writeFile(APP_GRADLE, gradle.trimEnd() + "\n" + block);
  console.info(`[Android] Configured Sherpa ONNX ${version} with statically linked ONNX Runtime.`);
}

async function configureVoskDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: offline Vosk speech recognition.";
  if (!gradle.includes("org.java-websocket:Java-WebSocket:")) {
    gradle += "\ndependencies { implementation 'org.java-websocket:Java-WebSocket:1.6.0' }\n";
    await writeFile(APP_GRADLE, gradle);
  }
  if (gradle.includes(marker)) return;
  gradle += [
    "",
    marker,
    "dependencies {",
    "    implementation 'net.java.dev.jna:jna:5.18.1@aar'",
    "    implementation 'com.alphacephei:vosk-android:0.3.75@aar'",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added Vosk Android and JNA native speech dependencies.");
}

async function prepareWebKitDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");

  if (gradle.includes("androidx.webkit:webkit:")) {
    console.info("[Android] AndroidX WebKit dependency already exists.");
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
  const voskRulesMarker = "# Home Control: Vosk and JNA reflection compatibility rules.";
  const logStripRulesMarker =
    "# Home Control: strip verbose/debug/info Android logs in release builds.";
  const voskRules = [
    voskRulesMarker,
    "-keep class org.vosk.** { *; }",
    "-keep class com.sun.jna.** { *; }",
    "-dontwarn com.sun.jna.**",
  ].join("\n");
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
  if (!rules.includes(voskRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + voskRules + "\n";
    rulesChanged = true;
  }
  // Sherpa JNI resolves these classes and their fields by their literal JVM names.
  const sherpaRules = [
    "-keep class com.k2fsa.sherpa.onnx.Vad { *; }",
    "-keep class com.k2fsa.sherpa.onnx.*VadModelConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.SpeechSegment { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineRecognizer { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineRecognizerConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineRecognizerResult { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineModelConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.FeatureConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.OfflineStream { *; }",
    // The JNI reader also inspects nested defaults for unused model families.
    "-keep class com.k2fsa.sherpa.onnx.Offline*ModelConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.HomophoneReplacerConfig { *; }",
    "-keep class com.k2fsa.sherpa.onnx.QnnConfig { *; }",
  ].filter((rule) => !rules.includes(rule));
  if (sherpaRules.length) {
    rules = rules.trimEnd() + "\n\n" + sherpaRules.join("\n") + "\n";
    rulesChanged = true;
  }
  if (!rules.includes(logStripRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + logStripRules + "\n";
    rulesChanged = true;
  }
  if (rulesChanged) {
    await writeFile(rulesPath, rules);
    console.info("[Android] Added Capgo, Vosk/JNA, Sherpa JNI, and release log-stripping R8 rules.");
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

async function main() {
  await prepareMainActivity();
  await prepareAndroidManifestPermissions();
  await prepareAppIconManifestAndAssets(ANDROID_ROOT);
  await configureKotlinSupport();
  await prepareWebKitDependency();
  await configureVoskDependency();
  await configureSherpaDependency();
  await configureUnitTestDependency();
  await prepareSileroAsset(path.join(ANDROID_ROOT, "app/src/main/assets"), [
    process.env.SILERO_VAD_MODEL,
    "silero_vad.onnx",
    ".cache/silero_vad.onnx",
  ]);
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
