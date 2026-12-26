import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PLUGIN_CLASS = "AppIconPlugin";
const MANIFEST_MARKER = "<!-- HOME_CONTROL_APP_ICON_ALIASES -->";

const ICONS = [
  { id: "default", suffix: "Default", icon: "@mipmap/ic_launcher", source: null },
  {
    id: "mandala",
    suffix: "Mandala",
    icon: "@drawable/home_control_icon_mandala",
    source: "mandala.webp",
  },
  {
    id: "lion-compass",
    suffix: "LionCompass",
    icon: "@drawable/home_control_icon_lion_compass",
    source: "lion-compass.webp",
  },
  {
    id: "lion-sun",
    suffix: "LionSun",
    icon: "@drawable/home_control_icon_lion_sun",
    source: "lion-sun.webp",
  },
  {
    id: "faravahar",
    suffix: "Faravahar",
    icon: "@drawable/home_control_icon_faravahar",
    source: "faravahar.webp",
  },
];

function createPluginSource(packageName) {
  return String.raw`package ${packageName};

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {
    private static final String PREFERENCES_NAME = "home-control-app-icon";
    private static final String SELECTED_ICON_KEY = "selected_icon";
    private static final String[] ICON_IDS = {
        "default", "mandala", "lion-compass", "lion-sun", "faravahar"
    };

    @PluginMethod
    public void getAppIcon(PluginCall call) {
        String selected = getPreferences().getString(SELECTED_ICON_KEY, "default");
        if (!isSupportedIcon(selected)) selected = "default";

        JSObject result = new JSObject();
        result.put("iconId", selected);
        call.resolve(result);
    }

    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String selected = call.getString("iconId");
        if (!isSupportedIcon(selected)) {
            call.reject("The requested app icon is not supported.");
            return;
        }

        String previous = getPreferences().getString(SELECTED_ICON_KEY, "default");
        if (!isSupportedIcon(previous)) previous = "default";

        try {
            applyIcon(selected);
            boolean saved = getPreferences().edit()
                .putString(SELECTED_ICON_KEY, selected)
                .commit();
            if (!saved) {
                applyIcon(previous);
                call.reject("Could not persist the selected app icon.");
                return;
            }

            JSObject result = new JSObject();
            result.put("success", true);
            call.resolve(result);
        } catch (Exception error) {
            try {
                applyIcon(previous);
            } catch (Exception rollbackError) {
                error.addSuppressed(rollbackError);
            }
            call.reject("Could not update the Android launcher icon.", error);
        }
    }

    private SharedPreferences getPreferences() {
        return getContext().getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE);
    }

    private void applyIcon(String selected) {
        PackageManager packageManager = getContext().getPackageManager();
        String packageName = getContext().getPackageName();

        for (String candidate : ICON_IDS) {
            String className = packageName + ".HomeControlIcon" + componentSuffix(candidate);
            int state = candidate.equals(selected)
                ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;

            packageManager.setComponentEnabledSetting(
                new ComponentName(packageName, className),
                state,
                PackageManager.DONT_KILL_APP
            );
        }
    }

    private static boolean isSupportedIcon(String iconId) {
        if (iconId == null) return false;
        for (String supported : ICON_IDS) {
            if (supported.equals(iconId)) return true;
        }
        return false;
    }

    private static String componentSuffix(String iconId) {
        switch (iconId) {
            case "default": return "Default";
            case "mandala": return "Mandala";
            case "lion-compass": return "LionCompass";
            case "lion-sun": return "LionSun";
            case "faravahar": return "Faravahar";
            default: throw new IllegalArgumentException("Unsupported app icon.");
        }
    }
}
`;
}

export async function prepareAppIconPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, `${PLUGIN_CLASS}.java`);
  const source = createPluginSource(packageName);
  let existing = null;

  try {
    existing = await readFile(pluginPath, "utf8");
  } catch {
    // The generated Android project does not contain this project-owned plugin yet.
  }

  if (existing !== source) {
    await writeFile(pluginPath, source);
    console.info("[Android] Generated the actual launcher app-icon plugin.");
  }
}

function createActivityAliases() {
  return ICONS.map((entry) => {
    const enabled = entry.id === "default" ? "true" : "false";
    return [
      "        <activity-alias",
      `            android:name=".HomeControlIcon${entry.suffix}"`,
      `            android:enabled="${enabled}"`,
      '            android:exported="true"',
      `            android:icon="${entry.icon}"`,
      `            android:roundIcon="${entry.icon}"`,
      '            android:label="@string/app_name"',
      '            android:targetActivity=".MainActivity">',
      "            <intent-filter>",
      '                <action android:name="android.intent.action.MAIN" />',
      '                <category android:name="android.intent.category.LAUNCHER" />',
      "            </intent-filter>",
      "        </activity-alias>",
    ].join("\n");
  }).join("\n");
}

export async function prepareAppIconManifestAndAssets(androidRoot) {
  const manifestPath = path.join(androidRoot, "app", "src", "main", "AndroidManifest.xml");
  let manifest = await readFile(manifestPath, "utf8");

  if (!manifest.includes(MANIFEST_MARKER)) {
    const mainActivityPattern =
      /<activity\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>[\s\S]*?<\/activity>/;
    const mainActivity = manifest.match(mainActivityPattern)?.[0];

    if (!mainActivity) {
      throw new Error("Generated AndroidManifest.xml has no MainActivity declaration.");
    }

    const launcherFilters = [...mainActivity.matchAll(
      /<intent-filter\b[^>]*>[\s\S]*?<\/intent-filter>/g,
    )]
      .map((match) => match[0])
      .filter((filter) => filter.includes("android.intent.category.LAUNCHER"));

    if (launcherFilters.length !== 1) {
      throw new Error(
        "Expected exactly one MainActivity launcher filter before configuring alternate app icons.",
      );
    }

    const updatedActivity = mainActivity.replace(launcherFilters[0], "");
    if (updatedActivity.includes("android.intent.category.LAUNCHER")) {
      throw new Error("MainActivity still exposes a launcher intent after icon preparation.");
    }

    manifest = manifest.replace(
      mainActivity,
      updatedActivity + "\n" + [MANIFEST_MARKER, createActivityAliases()].join("\n"),
    );
    await writeFile(manifestPath, manifest);
    console.info("[Android] Added five mutually-exclusive app launcher icon aliases.");
  }

  const drawableDirectory = path.join(androidRoot, "app", "src", "main", "res", "drawable-nodpi");
  await mkdir(drawableDirectory, { recursive: true });

  for (const entry of ICONS) {
    if (!entry.source) continue;
    const sourcePath = path.resolve("public", "icons", "daily-defaults", entry.source);
    const targetPath = path.join(
      drawableDirectory,
      `home_control_icon_${entry.id.replace(/-/g, "_")}.webp`,
    );
    await copyFile(sourcePath, targetPath);
  }

  console.info("[Android] Packaged the alternate launcher icon artwork.");
}
