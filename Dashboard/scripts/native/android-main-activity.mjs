const HOME_CONTROL_MARKER = "HomeControlWebViewStartup";
const HOME_CONTROL_START_CALL = "startHomeControlWebViewStartup(getApplicationContext());";
const HOME_CONTROL_PERFORMANCE_CALL = "applyHomeControlWebViewPerformance();";

const REQUIRED_IMPORTS = [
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
];

function findMatchingBrace(source, openingBrace) {
  let depth = 0;
  let state = "code";

  for (let index = openingBrace; index < source.length; index += 1) {
    const current = source[index];
    const next = source[index + 1];

    if (state === "line-comment") {
      if (current === "\n") state = "code";
      continue;
    }

    if (state === "block-comment") {
      if (current === "*" && next === "/") {
        state = "code";
        index += 1;
      }
      continue;
    }

    if (state === "string" || state === "character") {
      if (current === "\\") {
        index += 1;
        continue;
      }
      if ((state === "string" && current === '"') || (state === "character" && current === "'")) {
        state = "code";
      }
      continue;
    }

    if (current === "/" && next === "/") {
      state = "line-comment";
      index += 1;
      continue;
    }
    if (current === "/" && next === "*") {
      state = "block-comment";
      index += 1;
      continue;
    }
    if (current === '"') {
      state = "string";
      continue;
    }
    if (current === "'") {
      state = "character";
      continue;
    }

    if (current === "{") depth += 1;
    if (current === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }

  throw new Error("MainActivity contains an unbalanced Java method or class body.");
}

function findMethod(source, expression, name) {
  const match = expression.exec(source);
  if (!match) return null;

  const openingBrace = match.index + match[0].lastIndexOf("{");
  if (openingBrace < match.index) {
    throw new Error("Could not locate the opening brace for MainActivity." + name + ".");
  }

  return {
    start: match.index,
    openingBrace,
    closingBrace: findMatchingBrace(source, openingBrace),
  };
}

function addImports(source) {
  const packageMatch = /^package\s+[\w.]+;\s*\n/m.exec(source);
  if (!packageMatch) {
    throw new Error("Generated MainActivity is missing its Java package declaration.");
  }

  const missing = REQUIRED_IMPORTS.filter((statement) => !source.includes(statement));
  if (missing.length === 0) return source;

  const insertionPoint = packageMatch.index + packageMatch[0].length;
  return (
    source.slice(0, insertionPoint) +
    "\n" +
    missing.join("\n") +
    "\n" +
    source.slice(insertionPoint)
  );
}

function appendBeforeMethodClose(source, method, statement) {
  const body = source.slice(method.openingBrace + 1, method.closingBrace);
  if (body.includes(statement)) return source;

  const prefix = source.slice(0, method.closingBrace).replace(/[ \t\r\n]*$/, "");
  return prefix + "\n        " + statement + "\n    " + source.slice(method.closingBrace);
}

function injectBeforeSuperOnCreate(source, method) {
  const body = source.slice(method.openingBrace + 1, method.closingBrace);
  if (body.includes(HOME_CONTROL_START_CALL)) return source;

  const superCall = /super\s*\.\s*onCreate\s*\(\s*savedInstanceState\s*\)\s*;/;
  const match = superCall.exec(body);
  if (!match) {
    throw new Error(
      "MainActivity overrides onCreate without calling super.onCreate(savedInstanceState); refusing to alter its lifecycle.",
    );
  }

  const absoluteIndex = method.openingBrace + 1 + match.index;
  const lineStart = source.lastIndexOf("\n", absoluteIndex) + 1;
  const indentation = source.slice(lineStart, absoluteIndex).match(/^[ \t]*/)?.[0] ?? "        ";
  return (
    source.slice(0, absoluteIndex) +
    HOME_CONTROL_START_CALL +
    "\n" +
    indentation +
    source.slice(absoluteIndex)
  );
}

function createOnCreateMethod() {
  return [
    "    @Override",
    "    protected void onCreate(Bundle savedInstanceState) {",
    "        " + HOME_CONTROL_START_CALL,
    "        super.onCreate(savedInstanceState);",
    "        " + HOME_CONTROL_PERFORMANCE_CALL,
    "    }",
  ].join("\n");
}

function createOnStartMethod() {
  return [
    "    @Override",
    "    public void onStart() {",
    "        super.onStart();",
    "        " + HOME_CONTROL_PERFORMANCE_CALL,
    "    }",
  ].join("\n");
}

function createNativeHelpers() {
  return [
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
  ].join("\n");
}

export function prepareHomeControlMainActivity(input) {
  if (typeof input !== "string" || !input.trim()) {
    throw new TypeError("MainActivity source must be a non-empty Java string.");
  }

  if (!/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\b/.test(input)) {
    throw new Error("Generated MainActivity does not match the expected Capacitor Java template.");
  }

  const hasMarker = input.includes("private static final String HOME_CONTROL_WEBVIEW_STARTUP_TAG");
  if (hasMarker) {
    const onCreate = findMethod(
      input,
      /(?:public|protected)\s+void\s+onCreate\s*\(\s*Bundle\s+savedInstanceState\s*\)\s*\{/,
      "onCreate",
    );
    const onStart = findMethod(input, /public\s+void\s+onStart\s*\(\s*\)\s*\{/, "onStart");
    if (
      !onCreate ||
      !onStart ||
      !input.slice(onCreate.openingBrace, onCreate.closingBrace).includes(HOME_CONTROL_START_CALL) ||
      !input.slice(onCreate.openingBrace, onCreate.closingBrace).includes(HOME_CONTROL_PERFORMANCE_CALL) ||
      !input.slice(onStart.openingBrace, onStart.closingBrace).includes(HOME_CONTROL_PERFORMANCE_CALL)
    ) {
      throw new Error("MainActivity contains a partial Home Control WebView lifecycle patch.");
    }
    return input;
  }

  let source = addImports(input);
  let onCreate = findMethod(
    source,
    /(?:public|protected)\s+void\s+onCreate\s*\(\s*Bundle\s+savedInstanceState\s*\)\s*\{/,
    "onCreate",
  );

  if (onCreate) {
    source = injectBeforeSuperOnCreate(source, onCreate);
    onCreate = findMethod(
      source,
      /(?:public|protected)\s+void\s+onCreate\s*\(\s*Bundle\s+savedInstanceState\s*\)\s*\{/,
      "onCreate",
    );
    source = appendBeforeMethodClose(source, onCreate, HOME_CONTROL_PERFORMANCE_CALL);
  } else {
    const classClose = source.lastIndexOf("}");
    if (classClose < 0) throw new Error("MainActivity has no class closing brace.");
    source = source.slice(0, classClose) + "\n" + createOnCreateMethod() + "\n" + source.slice(classClose);
  }

  let onStart = findMethod(source, /public\s+void\s+onStart\s*\(\s*\)\s*\{/, "onStart");
  if (onStart) {
    source = appendBeforeMethodClose(source, onStart, HOME_CONTROL_PERFORMANCE_CALL);
  } else {
    const classClose = source.lastIndexOf("}");
    if (classClose < 0) throw new Error("MainActivity has no class closing brace.");
    source = source.slice(0, classClose) + "\n" + createOnStartMethod() + "\n" + source.slice(classClose);
  }

  const classClose = source.lastIndexOf("}");
  if (classClose < 0) throw new Error("MainActivity has no class closing brace.");
  source =
    source.slice(0, classClose) +
    "\n" +
    createNativeHelpers() +
    "\n" +
    source.slice(classClose);

  return source;
}
