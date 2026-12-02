import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ANDROID_ROOT = path.resolve("android");
const APP_GRADLE = path.join(ANDROID_ROOT, "app", "build.gradle");
const ACTIVITY_MARKER = "HomeControlWebViewStartup";
const WEBKIT_DEPENDENCY = "androidx.webkit:webkit:1.16.0";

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

  if (source.includes(ACTIVITY_MARKER)) {
    console.info("[Android] Asynchronous WebView startup is already configured.");
    return;
  }

  if (!/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\b/.test(source)) {
    throw new Error("Generated MainActivity does not match the expected Capacitor Java template.");
  }

  if (/\bonCreate\s*\(/.test(source)) {
    throw new Error(
      "MainActivity already overrides onCreate; refusing to overwrite custom native lifecycle code.",
    );
  }

  const imports = [
    "import android.content.Context;",
    "import android.os.Bundle;",
    "import android.util.Log;",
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
    "    @Override",
    "    protected void onCreate(Bundle savedInstanceState) {",
    "        // Start background-capable WebView initialization before BridgeActivity inflates",
    "        // Capacitor's WebView layout. Do not access WebView APIs before this call.",
    "        startHomeControlWebViewStartup(getApplicationContext());",
    "        super.onCreate(savedInstanceState);",
    "    }",
  ].join("\n");

  source = source.slice(0, classClose) + nativeStartup + "\n}\n";
  await writeFile(activityPath, source);
  console.info("[Android] Added asynchronous AndroidX WebView startup to MainActivity.");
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

async function main() {
  await prepareMainActivity();
  await prepareWebKitDependency();
  await configureTemporaryReleaseSigning();
  console.info("[Android] Native Capacitor optimizations are ready.");
}

main().catch((error) => {
  console.error("[Android] Native preparation failed:", error);
  process.exitCode = 1;
});
