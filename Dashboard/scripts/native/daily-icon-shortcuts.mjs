import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DAILY_ICON_SHORTCUTS_PLUGIN_CLASS = "PersonalizedIconShortcutsPlugin";

export async function prepareDailyIconShortcutsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, `${DAILY_ICON_SHORTCUTS_PLUGIN_CLASS}.java`);
  const pluginSource = String.raw`package ${packageName};

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "PersonalizedIconShortcuts")
public class PersonalizedIconShortcutsPlugin extends Plugin {
    private static final long MAX_ICON_BYTES = 2L * 1024L * 1024L;
    private static final String[] DAYS = {
        "saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"
    };

    @Override
    public void load() {
        super.load();
        DailyIconAlarmReceiver.scheduleNext(getContext());
    }

    @PluginMethod
    public void syncDailyIcons(PluginCall call) {
        new Thread(() -> {
        String profileId = call.getString("profileId");
        Boolean enabledValue = call.getBoolean("enabled", Boolean.TRUE);
        JSArray icons = call.getArray("icons");

        if (profileId == null || profileId.trim().isEmpty()) {
            call.reject("A local profile identifier is required.");
            return;
        }

        String safeProfileId = profileId.replaceAll("[^A-Za-z0-9_-]", "");
        if (safeProfileId.length() > 64) {
            safeProfileId = safeProfileId.substring(0, 64);
        }
        if (safeProfileId.isEmpty()) {
            call.reject("The local profile identifier is invalid.");
            return;
        }

        Set<String> savedDays = new HashSet<>();
        File profileDirectory = new File(
            new File(getContext().getFilesDir(), "daily-icon-shortcuts"),
            safeProfileId
        );
        if (!profileDirectory.exists() && !profileDirectory.mkdirs()) {
            call.reject("Could not create the private icon directory.");
            return;
        }

        try {
            if (icons != null) {
                for (int index = 0; index < icons.length(); index++) {
                    JSONObject item = icons.getJSONObject(index);
                    String day = item.optString("day", "");
                    String encoded = item.optString("pngBase64", "");
                    if (!isSupportedDay(day)) {
                        throw new IllegalArgumentException("Unsupported weekday in the icon schedule.");
                    }
                    if (encoded.isEmpty()) continue;

                    byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                    if (bytes.length == 0 || bytes.length > MAX_ICON_BYTES) {
                        throw new IllegalArgumentException("A native shortcut icon exceeds the size limit.");
                    }
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap == null || bitmap.getWidth() > 1024 || bitmap.getHeight() > 1024) {
                        if (bitmap != null) bitmap.recycle();
                        throw new IllegalArgumentException("A shortcut image could not be decoded safely.");
                    }

                    File iconFile = new File(profileDirectory, "daily-icon-" + day + ".png");
                    try (FileOutputStream output = new FileOutputStream(iconFile, false)) {
                        if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
                            throw new IllegalStateException("Could not write a shortcut image.");
                        }
                        output.flush();
                    } finally {
                        bitmap.recycle();
                    }
                    savedDays.add(day);
                }
            }

            for (String day : DAYS) {
                if (!savedDays.contains(day)) {
                    File unused = new File(profileDirectory, "daily-icon-" + day + ".png");
                    if (unused.exists() && !unused.delete()) {
                        throw new IllegalStateException("Could not remove an unused daily icon.");
                    }
                }
            }

            SharedPreferences preferences = getContext().getSharedPreferences(
                DailyIconAlarmReceiver.PREFERENCES_NAME,
                Context.MODE_PRIVATE
            );
            preferences.edit()
                .putBoolean(DailyIconAlarmReceiver.enabledPreferenceKey(safeProfileId),
                    enabledValue == null || enabledValue.booleanValue())
                .apply();

            DailyIconAlarmReceiver.updatePinnedShortcuts(getContext());
            DailyIconAlarmReceiver.scheduleNext(getContext());

            JSObject result = new JSObject();
            result.put("success", true);
            result.put("savedDays", savedDays.size());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not save the daily icon schedule.", error);
        }
        }, "HomeControl-DailyIconSync").start();
    }

    @PluginMethod
    public void pinDailyIconShortcut(PluginCall call) {
        new Thread(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                call.reject("Pinned shortcuts require Android 8.0 or newer.");
                return;
            }

            String profileId = call.getString("profileId");
            if (profileId == null || profileId.trim().isEmpty()) {
                call.reject("A local profile identifier is required.");
                return;
            }

            String safeProfileId = profileId.replaceAll("[^A-Za-z0-9_-]", "");
            if (safeProfileId.length() > 64) {
                safeProfileId = safeProfileId.substring(0, 64);
            }
            if (safeProfileId.isEmpty()) {
                call.reject("The local profile identifier is invalid.");
                return;
            }

            try {
                boolean pinned = DailyIconAlarmReceiver.pinDailyShortcut(getContext(), safeProfileId);
                if (!pinned) {
                    call.reject("The launcher does not support pinning shortcuts or no icon is set for today.");
                    return;
                }
                DailyIconAlarmReceiver.scheduleNext(getContext());
                JSObject result = new JSObject();
                result.put("success", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Could not create the personalized home-screen shortcut.", error);
            }
        }, "HomeControl-PinDailyIcon").start();
    }

    private static boolean isSupportedDay(String day) {
        for (String supported : DAYS) {
            if (supported.equals(day)) return true;
        }
        return false;
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(pluginPath, "utf8");
  } catch {
    // Generated Android project does not contain this project-owned plugin yet.
  }

  if (existing !== pluginSource) {
    await writeFile(pluginPath, pluginSource);
    console.info("[Android] Generated the personalized daily-icon shortcut plugin.");
  }
}

export async function prepareDailyIconAlarmReceiver(sourceDirectory, packageName) {
  const receiverPath = path.join(sourceDirectory, "DailyIconAlarmReceiver.java");
  const receiverSource = String.raw`package ${packageName};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

public class DailyIconAlarmReceiver extends BroadcastReceiver {
    public static final String PREFERENCES_NAME = "home-control-daily-icon-shortcuts";
    private static final String ACTION_UPDATE = "com.homecontrol.dashboard.DAILY_ICON_UPDATE";
    private static final String SHORTCUT_PREFIX = "home-control-daily-";
    private static final int ALARM_REQUEST_CODE = 7318;

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context applicationContext = context.getApplicationContext();
        final BroadcastReceiver.PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                updatePinnedShortcuts(applicationContext);
                scheduleNext(applicationContext);
            } catch (RuntimeException error) {
                Log.e("HomeControlDailyIcons", "Could not refresh daily shortcuts.", error);
            } finally {
                pendingResult.finish();
            }
        }, "HomeControl-Daily-Icons").start();
    }

    public static String enabledPreferenceKey(String profileId) {
        return "enabled_" + profileId;
    }

    public static String shortcutId(String profileId) {
        return SHORTCUT_PREFIX + profileId;
    }

    public static void scheduleNext(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;

        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;

        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_YEAR, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 4);
        next.set(Calendar.MILLISECOND, 0);

        Intent intent = new Intent(context, DailyIconAlarmReceiver.class);
        intent.setAction(ACTION_UPDATE);
        PendingIntent pending = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
    }

    public static boolean pinDailyShortcut(Context context, String profileId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;

        ShortcutManager manager = (ShortcutManager) context.getSystemService(Context.SHORTCUT_SERVICE);
        if (manager == null || !manager.isRequestPinShortcutSupported()) return false;

        String day = getCurrentDayKey();
        Bitmap bitmap = loadDailyIcon(context, profileId, day);
        if (bitmap == null) return false;

        ShortcutInfo shortcut = buildShortcut(context, profileId, day, bitmap);
        boolean accepted = manager.requestPinShortcut(shortcut, null);
        bitmap.recycle();
        return accepted;
    }

    public static void updatePinnedShortcuts(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;

        ShortcutManager manager = (ShortcutManager) context.getSystemService(Context.SHORTCUT_SERVICE);
        if (manager == null) return;

        List<ShortcutInfo> pinned = manager.getPinnedShortcuts();
        if (pinned == null || pinned.isEmpty()) return;

        String day = getCurrentDayKey();
        ArrayList<ShortcutInfo> updates = new ArrayList<>();
        ArrayList<Bitmap> renderedIcons = new ArrayList<>();
        for (ShortcutInfo shortcut : pinned) {
            String id = shortcut.getId();
            if (id == null || !id.startsWith(SHORTCUT_PREFIX)) continue;

            String profileId = id.substring(SHORTCUT_PREFIX.length());
            Bitmap bitmap = loadDailyIcon(context, profileId, day);
            if (bitmap == null) bitmap = loadApplicationIcon(context);
            if (bitmap == null) continue;

            updates.add(buildShortcut(context, profileId, day, bitmap));
            renderedIcons.add(bitmap);
        }

        try {
            if (!updates.isEmpty()) manager.updateShortcuts(updates);
        } finally {
            for (Bitmap bitmap : renderedIcons) {
                if (!bitmap.isRecycled()) bitmap.recycle();
            }
        }
    }

    private static ShortcutInfo buildShortcut(Context context, String profileId, String day, Bitmap bitmap) {
        String label = "خانه هوشمند";
        String longLabel = "خانه هوشمند · " + getDayLabel(day);
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        return new ShortcutInfo.Builder(context, shortcutId(profileId))
            .setShortLabel(label)
            .setLongLabel(longLabel)
            .setIcon(Icon.createWithBitmap(bitmap))
            .setIntent(launchIntent)
            .build();
    }

    private static Bitmap loadDailyIcon(Context context, String profileId, String day) {
        SharedPreferences preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE);
        if (!preferences.getBoolean(enabledPreferenceKey(profileId), true)) return null;

        File directory = new File(
            new File(context.getFilesDir(), "daily-icon-shortcuts"),
            profileId
        );
        File image = new File(directory, "daily-icon-" + day + ".png");
        if (!image.isFile()) return null;

        Bitmap bitmap = BitmapFactory.decodeFile(image.getAbsolutePath());
        if (bitmap == null) return null;

        if (bitmap.getWidth() > 1024 || bitmap.getHeight() > 1024) {
            bitmap.recycle();
            return null;
        }
        return bitmap;
    }

    private static Bitmap loadApplicationIcon(Context context) {
        try {
            Drawable icon = context.getPackageManager().getActivityIcon(
                new ComponentName(context, MainActivity.class)
            );
            int width = Math.max(1, icon.getIntrinsicWidth());
            int height = Math.max(1, icon.getIntrinsicHeight());
            Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            icon.setBounds(0, 0, width, height);
            icon.draw(canvas);
            return bitmap;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String getCurrentDayKey() {
        switch (Calendar.getInstance().get(Calendar.DAY_OF_WEEK)) {
            case Calendar.SATURDAY: return "saturday";
            case Calendar.SUNDAY: return "sunday";
            case Calendar.MONDAY: return "monday";
            case Calendar.TUESDAY: return "tuesday";
            case Calendar.WEDNESDAY: return "wednesday";
            case Calendar.THURSDAY: return "thursday";
            default: return "friday";
        }
    }

    private static String getDayLabel(String day) {
        switch (day) {
            case "saturday": return "شنبه";
            case "sunday": return "یکشنبه";
            case "monday": return "دوشنبه";
            case "tuesday": return "سه‌شنبه";
            case "wednesday": return "چهارشنبه";
            case "thursday": return "پنجشنبه";
            default: return "جمعه";
        }
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(receiverPath, "utf8");
  } catch {
    // Generated Android project does not contain the daily shortcut receiver yet.
  }

  if (existing !== receiverSource) {
    await writeFile(receiverPath, receiverSource);
    console.info("[Android] Generated the daily icon alarm and pinned-shortcut updater.");
  }
}
