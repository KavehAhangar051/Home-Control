import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prepareHomeControlMainActivity } from "../scripts/native/android-main-activity.mjs";

const CAPACITOR_9_MAIN_ACTIVITY = `package com.getcapacitor.myapp;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
`;

describe("Capacitor MainActivity preparation", () => {
  it("preserves the Capacitor 9 lifecycle while adding WebView startup", () => {
    const prepared = prepareHomeControlMainActivity(CAPACITOR_9_MAIN_ACTIVITY);
    const onCreate = prepared.slice(
      prepared.indexOf("protected void onCreate"),
      prepared.indexOf("\n    }", prepared.indexOf("protected void onCreate")),
    );

    assert.equal((prepared.match(/void onCreate\s*\(/g) ?? []).length, 1);
    assert.equal((prepared.match(/void onStart\s*\(/g) ?? []).length, 1);
    assert.ok(onCreate.indexOf("startHomeControlWebViewStartup(getApplicationContext());") < onCreate.indexOf("super.onCreate(savedInstanceState);"));
    assert.ok(onCreate.indexOf("super.onCreate(savedInstanceState);") < onCreate.indexOf("EdgeToEdge.enable(this);"));
    assert.ok(onCreate.indexOf("EdgeToEdge.enable(this);") < onCreate.indexOf("applyHomeControlWebViewPerformance();"));
    assert.ok(prepared.includes("import androidx.activity.EdgeToEdge;"));
    assert.ok(prepared.includes("private static void startHomeControlWebViewStartup(Context context)"));
    assert.ok(prepared.includes("private void applyHomeControlWebViewPerformance()"));
  });

  it("is idempotent", () => {
    const once = prepareHomeControlMainActivity(CAPACITOR_9_MAIN_ACTIVITY);
    assert.equal(prepareHomeControlMainActivity(once), once);
  });

  it("adds a lifecycle override for older Capacitor templates without replacing custom methods", () => {
    const olderTemplate = `package com.example.older;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private void keepExistingNativeBehavior() {
        // Preserve this method.
    }
}
`;
    const prepared = prepareHomeControlMainActivity(olderTemplate);

    assert.equal((prepared.match(/void onCreate\s*\(/g) ?? []).length, 1);
    assert.equal((prepared.match(/void onStart\s*\(/g) ?? []).length, 1);
    assert.ok(prepared.includes("keepExistingNativeBehavior()"));
    assert.ok(prepared.includes("super.onCreate(savedInstanceState);"));
    assert.ok(prepared.includes("super.onStart();"));
  });

  it("preserves an existing onStart implementation and appends performance handling", () => {
    const customOnStart = CAPACITOR_9_MAIN_ACTIVITY.replace(
      "\n}\n",
      "\n\n    @Override\n    public void onStart() {\n        super.onStart();\n        refreshNativeSession();\n    }\n}\n",
    );
    const prepared = prepareHomeControlMainActivity(customOnStart);
    const onStart = prepared.slice(prepared.indexOf("public void onStart"), prepared.indexOf("\n    }", prepared.indexOf("public void onStart")));

    assert.ok(onStart.includes("refreshNativeSession();"));
    assert.ok(onStart.includes("applyHomeControlWebViewPerformance();"));
    assert.equal((prepared.match(/void onStart\s*\(/g) ?? []).length, 1);
  });

  it("refuses to rewrite an onCreate override that does not delegate to Capacitor", () => {
    const customLifecycle = CAPACITOR_9_MAIN_ACTIVITY.replace(
      "super.onCreate(savedInstanceState);",
      "initializeIndependentNativeHost();",
    );
    assert.throws(
      () => prepareHomeControlMainActivity(customLifecycle),
      /refusing to alter its lifecycle/,
    );
  });
});
