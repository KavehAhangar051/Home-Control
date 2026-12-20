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
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import java.util.concurrent.atomic.AtomicBoolean;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.enums.ReadyState;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONArray;
import org.json.JSONObject;

final class ClosedVoiceDispatch {
    private static volatile ClosedVoiceDispatch current;
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final long STATES_CACHE_TTL_MS = 6000L;
    private static final double FALLBACK_AMBIGUITY_MARGIN = 0.12;
    private static final double AMBIGUITY_LL_GAP = 1.5;
    private static Set<String> foldedWordSet(String... words) {
        Set<String> set = new HashSet<>(words.length * 2);
        for (String word : words) {
            String norm = VoiceAudioDsp.foldPersianPhonetics(
                VoiceAudioDsp.normalizePersianFast(word)
            );
            if (!norm.isEmpty()) set.add(norm);
        }
        return set;
    }

    private static final Set<String> FALLBACK_FILLER_TOKENS = foldedWordSet(
        "رو", "را", "لطفا", "لطفاً", "برام"
    );
    private static final Set<String> PROTECTED_ACTION_TOKENS = foldedWordSet(
        "روشن", "خاموش", "باز", "ببند", "بسته", "فعال", "غیرفعال", "وصل", "قطع", "بالا", "پایین", "کم", "زیاد"
    );
    private static final Set<String> PROTECTED_NUMBER_TOKENS = foldedWordSet(
        "صفر", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده"
    );

    private static boolean isProtectedFallbackToken(String token) {
        if (token == null || token.isEmpty()) return false;
        if (PROTECTED_ACTION_TOKENS.contains(token) || PROTECTED_NUMBER_TOKENS.contains(token)) return true;
        for (int i = 0; i < token.length(); i++) {
            char c = token.charAt(i);
            if ((c >= '0' && c <= '9') || (c >= '\u06F0' && c <= '\u06F9') || (c >= '\u0660' && c <= '\u0669')) {
                return true;
            }
        }
        return false;
    }

    private static boolean isProtectedMismatch(String a, String b) {
        return isProtectedFallbackToken(a) || isProtectedFallbackToken(b);
    }
    private final Map<String, String> commands = new HashMap<>();
    private final String host;
    private final long expiresAt;
    private final Network network;
    private String lastPayload = "";
    private long lastSent;
    private volatile DispatchSocket active;
    private volatile DispatchSocket warm;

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
        if (old != null) {
            if (old.active != null) old.active.cancel();
            if (old.warm != null) old.warm.cancel();
        }
        if (plan != null) {
            try { current = new ClosedVoiceDispatch(context, plan); } catch (Exception ignored) {}
        }
    }

    static synchronized void prewarm(Context context) {
        ClosedVoiceDispatch plan = current;
        if (plan != null && plan.valid(context) && !plan.commands.isEmpty()) plan.prewarmSocket(context);
    }

    private void prewarmSocket(Context context) {
        synchronized (ClosedVoiceDispatch.class) {
            if (!valid(context) || active != null) return;
            if (warm != null) {
                if (warm.isOpen() || warm.isConnecting()) return;
                warm.cancel();
            }
            DispatchSocket socket = null;
            try {
                socket = new DispatchSocket(context);
                warm = socket;
                socket.connect();
                DispatchSocket prewarmedSocket = socket;
                main.postDelayed(() -> {
                    synchronized (ClosedVoiceDispatch.class) {
                        if (warm == prewarmedSocket && prewarmedSocket.payload == null) {
                            warm = null;
                            prewarmedSocket.cancel();
                        }
                    }
                }, STATES_CACHE_TTL_MS);
            } catch (RuntimeException ignored) {
                warm = null;
                if (socket != null) socket.cancel();
            }
        }
    }

    private boolean valid(Context context) {
        return current == this && System.currentTimeMillis() < expiresAt && network != null
            && network.equals(network(context));
    }

    private static String[] stripFallbackFillers(String text) {
        String trimmed = text.trim();
        if (trimmed.isEmpty()) return new String[0];
        String[] raw = trimmed.split(" ");
        int kept = 0;
        for (String token : raw) {
            if (!token.isEmpty() && !FALLBACK_FILLER_TOKENS.contains(token)) kept++;
        }
        if (kept == 0) {
            int nonEmpty = 0;
            for (String token : raw) {
                if (!token.isEmpty()) nonEmpty++;
            }
            if (nonEmpty == raw.length) return raw;
            String[] compact = new String[nonEmpty];
            int idx = 0;
            for (String token : raw) {
                if (!token.isEmpty()) compact[idx++] = token;
            }
            return compact;
        }
        String[] filtered = new String[kept];
        int idx = 0;
        for (String token : raw) {
            if (!token.isEmpty() && !FALLBACK_FILLER_TOKENS.contains(token)) filtered[idx++] = token;
        }
        return filtered;
    }

    private static boolean fallbackTokensMatch(String a, String b) {
        if (a.equals(b)) return true;
        return Math.min(a.length(), b.length()) >= 3
            && Math.abs(a.length() - b.length()) <= 2
            && VoiceAudioDsp.buildConsonantSkeleton(a).equals(VoiceAudioDsp.buildConsonantSkeleton(b));
    }

    private static double fallbackSimilarityTokens(String[] tokensA, String[] tokensB) {
        if (tokensA.length == 0 || tokensB.length == 0) return 0.0;
        int diff = Math.abs(tokensA.length - tokensB.length);
        if (diff > 1) return 0.0;
        int maxLen = Math.max(tokensA.length, tokensB.length);
        if (diff == 0) {
            int hits = 0;
            for (int i = 0; i < tokensA.length; i++) {
                if (fallbackTokensMatch(tokensA[i], tokensB[i])) {
                    hits++;
                } else if (isProtectedMismatch(tokensA[i], tokensB[i])) {
                    return 0.0;
                }
            }
            return (double) hits / (double) maxLen;
        }
        String[] shorter = tokensA.length < tokensB.length ? tokensA : tokensB;
        String[] longer = tokensA.length < tokensB.length ? tokensB : tokensA;
        int bestHits = 0;
        boolean foundValid = false;
        for (int skip = 0; skip < longer.length; skip++) {
            if (isProtectedFallbackToken(longer[skip])) continue;
            int hits = 0;
            boolean valid = true;
            for (int i = 0; i < shorter.length; i++) {
                int j = i < skip ? i : i + 1;
                if (fallbackTokensMatch(shorter[i], longer[j])) {
                    hits++;
                } else if (isProtectedMismatch(shorter[i], longer[j])) {
                    valid = false;
                    break;
                }
            }
            if (valid) {
                foundValid = true;
                if (hits > bestHits) bestHits = hits;
            }
        }
        if (!foundValid) return 0.0;
        return (double) bestHits / (double) maxLen;
    }

    private static double fallbackThresholdForLength(int maxTokenCount) {
        if (maxTokenCount <= 2) return 1.0;
        if (maxTokenCount == 3) return 0.66;
        if (maxTokenCount == 4) return 0.74;
        return 0.78;
    }

    private String resolveFallbackPayload(String phrase) {
        String split = VoiceAudioDsp.splitGluedPersianTokens(phrase);
        String direct = commands.get(split);
        if (direct != null) return direct.isEmpty() ? null : direct;
        String foldedQuery = VoiceAudioDsp.foldPersianPhonetics(split);
        String[] queryTokens = stripFallbackFillers(foldedQuery);
        String bestPayload = null;
        double bestScore = 0.0;
        double secondScore = 0.0;
        for (Map.Entry<String, String> entry : commands.entrySet()) {
            String payload = entry.getValue();
            if (payload == null || payload.isEmpty()) continue;
            String foldedRoute = VoiceAudioDsp.foldPersianPhonetics(VoiceAudioDsp.splitGluedPersianTokens(entry.getKey()));
            String[] routeTokens = stripFallbackFillers(foldedRoute);
            int maxTokenCount = Math.max(routeTokens.length, queryTokens.length);
            double threshold = fallbackThresholdForLength(maxTokenCount);
            double score = foldedRoute.equals(foldedQuery)
                ? 1.0
                : fallbackSimilarityTokens(routeTokens, queryTokens);
            if (score < threshold) continue;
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
        dispatchScored(context, candidates, null, wakeLabel, wakeAlreadyVerified);
    }

    /**
     * Dispatches the highest-ranked matching command candidate. Vosk alternatives[].confidence
     * values are negative unnormalized lattice log-likelihoods (closer to 0 is better, NOT 0..1),
     * so ambiguity is checked via AMBIGUITY_LL_GAP rather than an absolute confidence threshold.
     */
    static synchronized void dispatchScored(
        Context context,
        List<String> candidates,
        double[] logLikelihoods,
        String wakeLabel,
        boolean wakeAlreadyVerified
    ) {
        ClosedVoiceDispatch plan = current;
        if (plan == null || !plan.valid(context) || plan.commands.isEmpty()) {
            feedback(context, "نشست یا اتصال محلی در دسترس نیست");
            return;
        }
        if (candidates == null || candidates.isEmpty()) return;
        boolean hasScores = logLikelihoods != null && logLikelihoods.length == candidates.size();
        if (hasScores) {
            for (double value : logLikelihoods) {
                if (!Double.isFinite(value)) {
                    hasScores = false;
                    break;
                }
            }
        }
        long dispatchStartedAtMs = SystemClock.elapsedRealtime();
        String selected = null;
        int selectedIndex = -1;
        double selectedScore = Double.NEGATIVE_INFINITY;
        for (int i = 0; i < candidates.size(); i++) {
            String text = candidates.get(i);
            // Verified candidates already contain the remainder. Do not strip a device name twice.
            String command = wakeAlreadyVerified ? text : VoiceAudioDsp.extractAfterWakeWord(text, wakeLabel);
            if (command == null || command.isEmpty()) continue;
            String phrase = VoiceAudioDsp.normalizePersianFast(command);
            String payload = plan.commands.get(phrase);
            if (payload == null) {
                payload = plan.resolveFallbackPayload(phrase);
            }
            if (payload == null) continue;
            if (payload.isEmpty()) return;
            if (selected == null) {
                selected = payload;
                selectedIndex = i;
                if (hasScores) selectedScore = logLikelihoods[i];
            } else if (!selected.equals(payload)) {
                boolean ambiguous = hasScores
                    ? (selectedScore - logLikelihoods[i]) < AMBIGUITY_LL_GAP
                    : (selectedIndex == 0 && i == 1);
                if (ambiguous) return;
                break;
            }
        }
        if (selected == null || plan.active != null) return;
        long now = SystemClock.elapsedRealtime();
        if (selected.equals(plan.lastPayload) && now - plan.lastSent < 2500L) return;
        try { plan.send(context, selected, dispatchStartedAtMs); } catch (RuntimeException error) {
            plan.active = null;
            feedback(context, "اتصال به برد برقرار نشد");
        }
    }

    private void send(Context context, String payload, long dispatchStartedAtMs) {
        synchronized (ClosedVoiceDispatch.class) {
            if (!valid(context) || active != null) return;
            DispatchSocket socket = warm;
            if (socket != null && !socket.isOpen() && !socket.isConnecting()) {
                socket.cancel();
                socket = null;
                warm = null;
            }
            boolean needsConnect = socket == null;
            if (needsConnect) {
                try {
                    socket = new DispatchSocket(context);
                } catch (RuntimeException error) {
                    feedback(context, "اتصال به برد برقرار نشد");
                    return;
                }
            }
            warm = null;
            active = socket;
            final DispatchSocket dispatchSocket = socket;
            dispatchSocket.attachPayload(payload, dispatchStartedAtMs);
            try {
                if (needsConnect) dispatchSocket.connect();
            } catch (RuntimeException error) {
                dispatchSocket.cancel();
                feedback(context, "اتصال به برد برقرار نشد");
                return;
            }
            main.postDelayed(() -> {
                synchronized (ClosedVoiceDispatch.class) {
                    if (active == dispatchSocket) dispatchSocket.timeout();
                }
            }, 3500L);
        }
    }

    private final class DispatchSocket extends WebSocketClient {
        private final Context context;
        private final AtomicBoolean finished = new AtomicBoolean();
        private String payload;
        private long dispatchStartedAtMs;
        private boolean awaitingDispatchState;
        private JSONObject cachedStates;
        private long cachedStatesAtMs;

        DispatchSocket(Context context) {
            super(URI.create("ws://" + host + ":81"), new Draft_6455(), null, 2000);
            this.context = context;
            setSocketFactory(network.getSocketFactory());
        }

        boolean isConnecting() {
            return getReadyState() == ReadyState.NOT_YET_CONNECTED;
        }

        @Override public void onOpen(ServerHandshake response) {
            synchronized (ClosedVoiceDispatch.class) {
                if (finished.get() || !valid(context)) { cancel(); return; }
                try {
                    send("{\"command\":\"client_hello\",\"client\":\"capacitor-dashboard\"}");
                    if (payload != null) awaitingDispatchState = true;
                    send("{\"command\":\"get_state\"}");
                } catch (RuntimeException error) {
                    if (payload == null) cancel();
                    else { finish("اتصال به برد برقرار نشد"); close(); }
                }
            }
        }

        @Override public void onMessage(String message) {
            try {
                JSONObject response = new JSONObject(message);
                JSONObject states = response.optJSONObject("states");
                if (!"state_sync".equals(response.optString("type")) || states == null) return;
                synchronized (ClosedVoiceDispatch.class) {
                    if (!valid(context) || finished.get()) { cancel(); return; }
                    cachedStates = states;
                    cachedStatesAtMs = SystemClock.elapsedRealtime();
                    if (payload == null || !awaitingDispatchState) return;
                    awaitingDispatchState = false;
                    sendActionIfReady(states);
                }
            } catch (Exception ignored) { cancel(); }
        }

        void attachPayload(String nextPayload, long startedAtMs) {
            synchronized (ClosedVoiceDispatch.class) {
                if (finished.get() || payload != null) return;
                payload = nextPayload;
                dispatchStartedAtMs = startedAtMs;
                if (cachedStates != null && (SystemClock.elapsedRealtime() - cachedStatesAtMs) <= STATES_CACHE_TTL_MS) {
                    sendActionIfReady(cachedStates);
                    return;
                }
                if (isOpen()) requestDispatchState();
            }
        }

        private void requestDispatchState() {
            if (finished.get() || payload == null || !isOpen()) return;
            awaitingDispatchState = true;
            try {
                send("{\"command\":\"get_state\"}");
            } catch (RuntimeException error) {
                finish("اتصال به برد برقرار نشد");
                close();
            }
        }

        private void sendActionIfReady(JSONObject states) {
            if (finished.get() || payload == null || states == null) return;
            try {
                JSONObject frame = new JSONObject(payload);
                JSONArray actions = frame.optJSONArray("actions");
                if (actions == null) actions = new JSONArray().put(frame);
                for (int i = 0; i < actions.length(); i++) {
                    String pinKey = String.valueOf(actions.getJSONObject(i).get("pin"));
                    if (states.isNull(pinKey)) {
                        finish("فرمان به دستگاه نرسید");
                        close();
                        return;
                    }
                }
                if (!valid(context)) { finish("اتصال به برد برقرار نشد"); close(); return; }
                VoiceAudioDsp.recordAlwaysOnClosedActionSendMs(
                    Math.max(0L, SystemClock.elapsedRealtime() - dispatchStartedAtMs));
                send(payload);
                ClosedVoiceDispatch.this.lastPayload = payload;
                ClosedVoiceDispatch.this.lastSent = SystemClock.elapsedRealtime();
                finish("فرمان به اتصال محلی ارسال شد");
                close();
            } catch (Exception ignored) {
                finish("فرمان به دستگاه نرسید");
                close();
            }
        }

        void timeout() {
            finish(payload == null ? "" : "پاسخی از برد دریافت نشد");
            closeConnection(1001, "timeout");
        }

        void cancel() {
            finish("");
            close();
        }

        private void finish(String message) {
            synchronized (ClosedVoiceDispatch.class) {
                if (!finished.compareAndSet(false, true)) return;
                if (active == this) active = null;
                if (warm == this) warm = null;
            }
            if (!message.isEmpty() && current == ClosedVoiceDispatch.this) feedback(context, message);
        }

        @Override public void onError(Exception error) {
            finish(payload == null ? "" : "اتصال به برد برقرار نشد");
        }

        @Override public void onClose(int code, String reason, boolean remote) {
            finish(payload == null ? "" : "اتصال به برد بسته شد");
        }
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
