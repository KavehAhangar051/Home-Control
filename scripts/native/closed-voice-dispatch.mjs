import { writeFile } from "node:fs/promises";
import path from "node:path";

/** A capability snapshot, not a persisted session: process death also revokes dispatch. */
export async function prepareClosedVoiceDispatch(directory, packageName) {
  await writeFile(path.join(directory, "ClosedVoiceDispatch.java"), String.raw`package ${packageName};

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import java.util.concurrent.atomic.AtomicBoolean;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONArray;
import org.json.JSONObject;

final class ClosedVoiceDispatch {
    private static volatile ClosedVoiceDispatch current;
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final double FALLBACK_THRESHOLD = 0.78;
    private static final double FALLBACK_AMBIGUITY_MARGIN = 0.08;
    private final Map<String, String> commands = new HashMap<>();
    private final String host;
    private final long expiresAt;
    private final Network network;
    private String lastPayload = "";
    private long lastSent;
    private volatile WebSocketClient active;

    private static Network network(Context context) {
        ConnectivityManager manager = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        return manager == null ? null : manager.getActiveNetwork();
    }

    private static boolean privateAddress(String host) {
        if (!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) return false;
        String[] parts = host.split("\\.");
        for (String part : parts) {
            if (Integer.parseInt(part) > 255 || (part.length() > 1 && part.startsWith("0"))) return false;
        }
        int second = Integer.parseInt(parts[1]);
        return parts[0].equals("10") || (parts[0].equals("192") && second == 168)
            || (parts[0].equals("172") && second >= 16 && second <= 31);
    }

    private ClosedVoiceDispatch(Context context, JSONObject plan) throws Exception {
        host = plan.getString("host");
        expiresAt = plan.getLong("expiresAt");
        network = network(context);
        if (!privateAddress(host) || network == null) return;
        JSONArray routes = plan.getJSONArray("routes");
        for (int i = 0; i < routes.length(); i++) {
            JSONObject route = routes.getJSONObject(i);
            String phrase = VoiceAudioDsp.normalizePersianFast(route.getString("phrase"));
            JSONArray actions = route.getJSONArray("actions");
            if (phrase.isEmpty() || actions.length() == 0) continue;
            JSONObject frame = new JSONObject();
            if (actions.length() == 1) {
                JSONObject item = actions.getJSONObject(0);
                frame.put("command", "set_state").put("pin", item.getInt("pin"))
                    .put("state", item.getBoolean("state") ? 1 : 0);
                if (!item.isNull("timer")) frame.put("timer", item.getInt("timer"));
            } else {
                JSONArray batchActions = new JSONArray();
                for (int j = 0; j < actions.length(); j++) {
                    JSONObject item = actions.getJSONObject(j);
                    JSONObject entry = new JSONObject()
                        .put("pin", item.getInt("pin"))
                        .put("state", item.getBoolean("state"));
                    if (!item.isNull("timer")) entry.put("timer", item.getInt("timer"));
                    batchActions.put(entry);
                }
                frame.put("command", "batch_state").put("actions", batchActions);
            }
            String payload = frame.toString();
            String existing = commands.get(phrase);
            commands.put(phrase, existing == null || existing.equals(payload) ? payload : "");
        }
    }

    static synchronized void configure(Context context, JSONObject plan) {
        ClosedVoiceDispatch old = current;
        current = null;
        if (old != null && old.active != null) old.active.close();
        if (plan != null) {
            try { current = new ClosedVoiceDispatch(context, plan); } catch (Exception ignored) {}
        }
    }

    private boolean valid(Context context) {
        return current == this && System.currentTimeMillis() < expiresAt && network != null
            && network.equals(network(context));
    }

    private static double fallbackSimilarity(String first, String second) {
        if (first.equals(second)) return 1.0;
        String[] tokensA = first.split(" ");
        String[] tokensB = second.split(" ");
        if (tokensA.length == 0 || tokensA.length != tokensB.length) return 0.0;
        int hits = 0;
        for (int i = 0; i < tokensA.length; i++) {
            String a = tokensA[i];
            String b = tokensB[i];
            if (a.equals(b)) {
                hits++;
            } else if (Math.min(a.length(), b.length()) >= 3
                && Math.abs(a.length() - b.length()) <= 2
                && VoiceAudioDsp.buildConsonantSkeleton(a).equals(VoiceAudioDsp.buildConsonantSkeleton(b))) {
                hits++;
            }
        }
        return (double) hits / (double) tokensA.length;
    }

    private String resolveFallbackPayload(String phrase) {
        String split = VoiceAudioDsp.splitGluedPersianTokens(phrase);
        String direct = commands.get(split);
        if (direct != null) return direct.isEmpty() ? null : direct;
        String foldedQuery = VoiceAudioDsp.foldPersianPhonetics(split);
        String bestPayload = null;
        double bestScore = 0.0;
        double secondScore = 0.0;
        for (Map.Entry<String, String> entry : commands.entrySet()) {
            String payload = entry.getValue();
            if (payload == null || payload.isEmpty()) continue;
            String foldedRoute = VoiceAudioDsp.foldPersianPhonetics(VoiceAudioDsp.splitGluedPersianTokens(entry.getKey()));
            double score = fallbackSimilarity(foldedRoute, foldedQuery);
            if (score < FALLBACK_THRESHOLD) continue;
            if (score > bestScore) {
                if (bestPayload != null && !bestPayload.equals(payload)) {
                    secondScore = bestScore;
                }
                bestScore = score;
                bestPayload = payload;
            } else if (bestPayload != null && !bestPayload.equals(payload) && score > secondScore) {
                secondScore = score;
            }
        }
        if (bestPayload != null && (secondScore == 0.0 || (bestScore - secondScore) >= FALLBACK_AMBIGUITY_MARGIN)) {
            return bestPayload;
        }
        return null;
    }

    static synchronized void dispatch(Context context, List<String> candidates, String wakeLabel, boolean wakeAlreadyVerified) {
        ClosedVoiceDispatch plan = current;
        if (plan == null || !plan.valid(context) || plan.commands.isEmpty()) {
            feedback(context, "نشست یا اتصال محلی در دسترس نیست");
            return;
        }
        long dispatchStartedAtMs = SystemClock.elapsedRealtime();
        String selected = null;
        for (String text : candidates) {
            // Verified candidates already contain the remainder. Do not strip a device name twice.
            String command = wakeAlreadyVerified ? text : VoiceAudioDsp.extractAfterWakeWord(text, wakeLabel);
            if (command == null || command.isEmpty()) continue;
            String phrase = VoiceAudioDsp.normalizePersianFast(command);
            String payload = plan.commands.get(phrase);
            if (payload == null) {
                payload = plan.resolveFallbackPayload(phrase);
            }
            if (payload == null) continue;
            if (payload.isEmpty() || (selected != null && !selected.equals(payload))) return;
            selected = payload;
        }
        if (selected == null || plan.active != null) return;
        long now = SystemClock.elapsedRealtime();
        if (selected.equals(plan.lastPayload) && now - plan.lastSent < 2500L) return;
        plan.lastPayload = selected;
        plan.lastSent = now;
        try { plan.send(context, selected, dispatchStartedAtMs); } catch (RuntimeException error) {
            plan.active = null;
            feedback(context, "اتصال به برد برقرار نشد");
        }
    }

    private void send(Context context, String payload, long dispatchStartedAtMs) {
        AtomicBoolean finished = new AtomicBoolean();
        WebSocketClient socket = new WebSocketClient(URI.create("ws://" + host + ":81"), new Draft_6455(), null, 2000) {
            @Override public void onOpen(ServerHandshake response) {
                if (finished.get() || !valid(context)) { close(); return; }
                send("{\"command\":\"client_hello\",\"client\":\"capacitor-dashboard\"}");
                send("{\"command\":\"get_state\"}");
            }
            @Override public void onMessage(String message) {
                try {
                    JSONObject response = new JSONObject(message);
                    JSONObject states = response.optJSONObject("states");
                    if (!"state_sync".equals(response.optString("type")) || states == null) return;
                    JSONObject frame = new JSONObject(payload);
                    JSONArray actions = frame.optJSONArray("actions");
                    if (actions == null) actions = new JSONArray().put(frame);
                    for (int i = 0; i < actions.length(); i++) {
                        String pinKey = String.valueOf(actions.getJSONObject(i).get("pin"));
                        if (states.isNull(pinKey)) return;
                    }
                    synchronized (ClosedVoiceDispatch.class) {
                        if (!valid(context) || finished.get()) return;
                        VoiceAudioDsp.recordAlwaysOnClosedActionSendMs(
                            Math.max(0L, SystemClock.elapsedRealtime() - dispatchStartedAtMs));
                        send(payload);
                        finish("فرمان به اتصال محلی ارسال شد");
                        close();
                    }
                } catch (Exception ignored) { close(); }
            }
            private void finish(String message) {
                if (!finished.compareAndSet(false, true)) return;
                active = null;
                if (current == ClosedVoiceDispatch.this) feedback(context, message);
            }
            @Override public void onError(Exception error) { finish("اتصال به برد برقرار نشد"); }
            @Override public void onClose(int code, String reason, boolean remote) {
                finish("اتصال به برد بسته شد");
            }
        };
        socket.setSocketFactory(network.getSocketFactory());
        active = socket;
        socket.connect();
        main.postDelayed(() -> {
            synchronized (ClosedVoiceDispatch.class) {
                if (finished.compareAndSet(false,true)) {
                    socket.closeConnection(1001, "timeout");
                    active = null;
                    if (current == this) feedback(context,"پاسخی از برد دریافت نشد");
                }
            }
        }, 3500L);
    }

    private static void feedback(Context context, String text) {
        try {
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context,"home-control-always-on-voice") : new Notification.Builder(context);
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(5000L);
            if (manager != null) manager.notify(4111, builder.setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("فرمان صوتی").setContentText(text).build());
        } catch (RuntimeException ignored) {}
    }
}
`);
}
