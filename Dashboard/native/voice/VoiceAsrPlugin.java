package com.homecontrol.dashboard;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * پلاگین Capacitor دستیار هوش مصنوعی آفلاین: ورود مدل، تزریق عبارت‌های فرمان و شروع/توقف شنود.
 */
@CapacitorPlugin(
    name = "VoiceAsr",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class VoiceAsrPlugin extends Plugin {
    private static final String PREFS = "voice_asr";
    private static VoiceAsrPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        VoiceListenService.applyContextPhrases(prefs.getString("phrasesNewline", ""));
    }

    /** ارسال رویداد به JS (از سرویس پس‌زمینه). */
    public static void emitEvent(String name, JSObject data) {
        VoiceAsrPlugin plugin = instance;
        if (plugin != null) {
            plugin.notifyListeners(name, data);
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context context = getContext();
        File model = VoiceListenService.modelFile(context);
        JSObject result = new JSObject();
        result.put("supported", TinyAsrJni.isLoaded());
        result.put("hasModel", model.isFile() && model.length() > 0);
        result.put("modelBytes", model.isFile() ? model.length() : 0);
        result.put("hasVad", hasVadAsset(context));
        result.put("listening", VoiceListenService.isRunning());
        result.put("version", TinyAsrJni.isLoaded() ? TinyAsrJni.nativeVersion() : 0);
        if (TinyAsrJni.isLoaded() && !hasVadAsset(context)) {
            result.put("error", "فایل VAD داخل بیلد نیست؛ scripts/build-voice-engine.mjs را اجرا کنید.");
        }
        call.resolve(result);
    }

    /** VAD سیلرو به‌صورت asset داخل APK هست یا قبلاً کپی شده است؟ */
    private boolean hasVadAsset(Context context) {
        File copied = new File(VoiceListenService.voiceDir(context), "silero_vad.onnx");
        if (copied.isFile() && copied.length() > 0) return true;
        try (InputStream ignored = context.getAssets().open("voice/silero_vad.onnx")) {
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    /** باز کردن انتخاب‌گر فایل سیستم برای ورود مدل `.tzf`. */
    @PluginMethod
    public void importModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.setType("*/*");
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(call, intent, "importModelResult");
    }

    /** نتیجهٔ انتخاب فایل: کپی جریانی به حافظهٔ داخلی + محاسبهٔ SHA-256. */
    @ActivityCallback
    private void importModelResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.reject("انتخاب فایل مدل لغو شد.");
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("فایل انتخاب‌شده خوانا نیست.");
            return;
        }
        Context context = getContext().getApplicationContext();
        Thread worker = new Thread(() -> {
            File tmp = new File(VoiceListenService.voiceDir(context), "model.tmp");
            try (InputStream input = context.getContentResolver().openInputStream(uri);
                 FileOutputStream output = new FileOutputStream(tmp)) {
                if (input == null) throw new IllegalStateException("باز کردن فایل ممکن نشد.");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[128 * 1024];
                long total = 0;
                int read;
                while ((read = input.read(buffer)) > 0) {
                    output.write(buffer, 0, read);
                    digest.update(buffer, 0, read);
                    total += read;
                }
                if (total < 1024 * 1024) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                    call.reject("این فایل مدل صوتی نیست (بیش از حد کوچک است).");
                    return;
                }
                File target = VoiceListenService.modelFile(context);
                //noinspection ResultOfMethodCallIgnored
                target.delete();
                if (!tmp.renameTo(target)) {
                    call.reject("ذخیرهٔ مدل روی گوشی ناموفق بود.");
                    return;
                }
                StringBuilder sha = new StringBuilder();
                for (byte part : digest.digest()) {
                    sha.append(String.format(Locale.US, "%02x", part));
                }
                JSObject resolved = new JSObject();
                resolved.put("bytes", total);
                resolved.put("sha256", sha.toString());
                call.resolve(resolved);
            } catch (Exception error) {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
                call.reject("ورود مدل انجام نشد: " + error.getMessage());
            }
        }, "VoiceAsrImport");
        worker.setDaemon(true);
        worker.start();
    }

    /** به‌روزرسانی لیست عبارت‌های فرمان در موتور جهت بایاس ContextGraph. */
    @PluginMethod
    public void setContextPhrases(PluginCall call) {
        JSArray phrasesArray = call.getArray("phrases");
        StringBuilder joined = new StringBuilder();
        if (phrasesArray != null) {
            for (int i = 0; i < phrasesArray.length(); i++) {
                String item = phrasesArray.optString(i, "").trim();
                if (item.isEmpty()) continue;
                if (joined.length() > 0) joined.append('\n');
                joined.append(item);
            }
        }
        String phrasesNewline = joined.toString();
        VoiceListenService.applyContextPhrases(phrasesNewline);
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString("phrasesNewline", phrasesNewline)
                .apply();
        call.resolve();
    }

    /** شروع سرویس شنود پس‌زمینه. */
    @PluginMethod
    public void startListening(PluginCall call) {
        Context context = getContext().getApplicationContext();
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("مجوز میکروفون داده نشده است.");
            return;
        }
        Intent intent = new Intent(context, VoiceListenService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("شروع شنود صوتی ناموفق بود: " + error.getMessage());
        }
    }

    /** توقف سرویس شنود پس‌زمینه. */
    @PluginMethod
    public void stopListening(PluginCall call) {
        Context context = getContext().getApplicationContext();
        context.stopService(new Intent(context, VoiceListenService.class));
        call.resolve();
    }
}
