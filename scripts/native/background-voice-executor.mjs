import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
  return source.replaceAll("__PACKAGE__", packageName);
}

const TINY_ASR_BACKGROUND_EXECUTOR = `package __PACKAGE__;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.util.Base64;

/**
 * Bounded background executor for simple digital voice commands while the WebView is gone.
 *
 * It executes only an exact normalized phrase from a short-lived snapshot supplied by the
 * authorized JS bridge. There is no fuzzy matching, no macro/analog/HTTP action, no arbitrary
 * URL and no fallback transport. Push buttons use a wire-v2 timed pulse of at most 5 seconds.
 * Commands go only to a private-LAN Local WebSocket on port 81 after the device confirms the
 * target pins in its state snapshot.
 */
public final class TinyAsrBackgroundExecutor {
    static final int MAX_ROUTES = 128;
    static final int MAX_ACTIONS = 16;
    static final int MAX_PULSE_SECONDS = 5;
    static final int MAX_PHRASE_LENGTH = 80;
    static final long MAX_SNAPSHOT_TTL_MS = 8L * 60L * 60L * 1000L;
    static final long MIN_REPEAT_INTERVAL_MS = 2500L;
    static final int MAX_DISPATCH_PER_MINUTE = 6;
    private static final int WS_PORT = 81;
    private static final long WS_CONNECT_TIMEOUT_MS = 2500L;
    private static final long WS_HANDSHAKE_TIMEOUT_MS = 3500L;
    private static final long WARM_WS_IDLE_MS = 90_000L;
    private static final int WS_MAX_FRAME_BYTES = 65536;
    private static final int NOTIFICATION_ID = 4103;
    private static final int MAX_SEND_RETRIES = 2;
    private static final long RETRY_BACKOFF_MS = 400L;
    private static final String PREFS_NAME = "home_control_background_voice";
    private static final String KEY_HOST = "host";
    private static final String KEY_EXPIRES_AT_MS = "expires_at_ms";
    private static final String KEY_PHRASES = "phrases";
    private static final String KEY_ACTIONS = "actions";
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private static final Object SNAPSHOT_LOCK = new Object();
    private static final Object DISPATCH_LOCK = new Object();
    private static final Object WARM_WS_LOCK = new Object();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "TinyAsrBgDispatch");
        thread.setDaemon(true);
        return thread;
    });

    private static WarmWsConnection warmWs = null;

    private static volatile Snapshot snapshot = null;
    private static volatile boolean restoredFromPrefs = false;
    private static volatile long dispatchCount = 0L;
    private static volatile String lastDispatchResult = "idle";
    private static long lastDispatchAtMs = -1L;
    private static long rateWindowStartedAtMs = -1L;
    private static int rateWindowCount = 0;
    private static String lastPayloadKey = "";

    private TinyAsrBackgroundExecutor() {
    }

    static final class Action {
        final int pin;
        final boolean state;
        final int timerSec;

        Action(int pin, boolean state) {
            this(pin, state, 0);
        }

        Action(int pin, boolean state, int timerSec) {
            this.pin = pin;
            this.state = state;
            this.timerSec = timerSec;
        }
    }

    static final class Route {
        final String phrase;
        final Action[] actions;
        final String payloadKey;
        final boolean ambiguous;

        Route(String phrase, Action[] actions, String payloadKey, boolean ambiguous) {
            this.phrase = phrase;
            this.actions = actions;
            this.payloadKey = payloadKey == null ? "" : payloadKey;
            this.ambiguous = ambiguous;
        }
    }

    static final class Snapshot {
        final String host;
        final long expiresAtMs;
        final Map<String, Route> routes;

        Snapshot(String host, long expiresAtMs, Map<String, Route> routes) {
            this.host = host == null ? "" : host;
            this.expiresAtMs = expiresAtMs;
            this.routes = routes;
        }
    }

    public static void updateSnapshot(
            Context context,
            String host,
            long expiresAtMs,
            String[] phrases,
            String[] actionSpecs
    ) {
        long nowMs = System.currentTimeMillis();
        Snapshot next = buildSnapshot(host, expiresAtMs, phrases, actionSpecs, nowMs);
        synchronized (SNAPSHOT_LOCK) {
            String prevHost = snapshot == null ? "" : snapshot.host;
            snapshot = next;
            restoredFromPrefs = true;
            if (next == null) {
                lastDispatchResult = "snapshot_cleared";
            }
            if (next == null || !next.host.equals(prevHost)) {
                closeWarmConnection();
            }
            // Persist under the same lock so two updates cannot write prefs out of order.
            persistSnapshot(context, next);
        }
    }

    private static void ensureSnapshotRestored(Context context) {
        if (restoredFromPrefs || context == null) {
            return;
        }
        synchronized (SNAPSHOT_LOCK) {
            if (restoredFromPrefs) {
                return;
            }
            restoredFromPrefs = true;
            try {
                SharedPreferences prefs = context.getApplicationContext()
                        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String host = prefs.getString(KEY_HOST, "");
                long expiresAtMs = prefs.getLong(KEY_EXPIRES_AT_MS, 0L);
                String[] phrases = splitLines(prefs.getString(KEY_PHRASES, ""));
                String[] actions = splitLines(prefs.getString(KEY_ACTIONS, ""));
                Snapshot restored = buildSnapshot(
                        host, expiresAtMs, phrases, actions, System.currentTimeMillis());
                if (restored == null || restored.routes.isEmpty()) {
                    clearPersistedSnapshot(prefs);
                    return;
                }
                if (snapshot == null) {
                    snapshot = restored;
                }
            } catch (RuntimeException ignored) {
            }
        }
    }

    private static void persistSnapshot(Context context, Snapshot next) {
        if (context == null) {
            return;
        }
        try {
            SharedPreferences prefs = context.getApplicationContext()
                    .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            if (next == null || next.routes.isEmpty()) {
                clearPersistedSnapshot(prefs);
                return;
            }
            List<String> phrases = new ArrayList<>();
            List<String> actions = new ArrayList<>();
            for (Route route : next.routes.values()) {
                if (route.ambiguous || route.actions == null || route.actions.length == 0) {
                    continue;
                }
                phrases.add(route.phrase);
                actions.add(actionSpec(route.actions));
            }
            prefs.edit()
                    .putString(KEY_HOST, next.host)
                    .putLong(KEY_EXPIRES_AT_MS, next.expiresAtMs)
                    .putString(KEY_PHRASES, joinLines(phrases.toArray(new String[0])))
                    .putString(KEY_ACTIONS, joinLines(actions.toArray(new String[0])))
                    .apply();
        } catch (RuntimeException ignored) {
        }
    }

    private static void clearPersistedSnapshot(SharedPreferences prefs) {
        prefs.edit()
                .remove(KEY_HOST)
                .remove(KEY_EXPIRES_AT_MS)
                .remove(KEY_PHRASES)
                .remove(KEY_ACTIONS)
                .apply();
    }

    private static String actionSpec(Action[] actions) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < actions.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(actions[i].pin).append(':').append(actions[i].state ? '1' : '0');
            if (actions[i].timerSec > 0) {
                sb.append(':').append(actions[i].timerSec);
            }
        }
        return sb.toString();
    }

    static String joinLines(String[] values) {
        if (values == null || values.length == 0) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < values.length; i++) {
            if (i > 0) {
                sb.append('\\n');
            }
            if (values[i] != null) {
                sb.append(values[i]);
            }
        }
        return sb.toString();
    }

    static String[] splitLines(String joined) {
        if (joined == null || joined.isEmpty()) {
            return new String[0];
        }
        return joined.split("\\n", -1);
    }

    static Snapshot buildSnapshot(
            String host,
            long expiresAtMs,
            String[] phrases,
            String[] actionSpecs,
            long nowMs
    ) {
        String safeHost = normalizeHost(host);
        if (safeHost.isEmpty() || expiresAtMs <= nowMs || phrases == null || actionSpecs == null) {
            return null;
        }
        long effectiveExpiry = Math.min(expiresAtMs, nowMs + MAX_SNAPSHOT_TTL_MS);
        Map<String, Route> routes = new HashMap<>();
        int count = Math.min(phrases.length, actionSpecs.length);
        count = Math.min(count, MAX_ROUTES);
        for (int i = 0; i < count; i++) {
            String phrase = PersianWakePhraseMatcher.normalize(phrases[i]);
            if (phrase.isEmpty() || phrase.length() > MAX_PHRASE_LENGTH) {
                continue;
            }
            Action[] actions = parseActions(actionSpecs[i]);
            if (actions == null) {
                continue;
            }
            String payloadKey = payloadKey(actions);
            Route existing = routes.get(phrase);
            if (existing == null) {
                routes.put(phrase, new Route(phrase, actions, payloadKey, false));
            } else if (!existing.payloadKey.equals(payloadKey)) {
                // One phrase must never mean two different hardware payloads.
                routes.put(phrase, new Route(phrase, new Action[0], "", true));
            }
        }
        return new Snapshot(safeHost, effectiveExpiry, routes);
    }

    static Action[] parseActions(String spec) {
        if (spec == null) {
            return null;
        }
        String trimmed = spec.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        String[] parts = trimmed.split(",", -1);
        if (parts.length == 0 || parts.length > MAX_ACTIONS) {
            return null;
        }
        Action[] actions = new Action[parts.length];
        Set<Integer> seenPins = new HashSet<>();
        for (int i = 0; i < parts.length; i++) {
            String part = parts[i].trim();
            String[] fields = part.split(":", -1);
            if (fields.length < 2 || fields.length > 3) {
                return null;
            }
            String pinText = fields[0].trim();
            String stateText = fields[1].trim();
            int pin;
            try {
                pin = Integer.parseInt(pinText);
            } catch (NumberFormatException error) {
                return null;
            }
            if (pin < 0 || pin > 127 || seenPins.contains(pin)) {
                return null;
            }
            boolean state;
            if ("1".equals(stateText) || "true".equalsIgnoreCase(stateText)) {
                state = true;
            } else if ("0".equals(stateText) || "false".equalsIgnoreCase(stateText)) {
                state = false;
            } else {
                return null;
            }
            int timerSec = 0;
            if (fields.length == 3) {
                try {
                    timerSec = Integer.parseInt(fields[2].trim());
                } catch (NumberFormatException error) {
                    return null;
                }
                // A timed action is a momentary pulse only; reject off timers and bounds.
                if (!state || timerSec < 1 || timerSec > MAX_PULSE_SECONDS) {
                    return null;
                }
            }
            seenPins.add(pin);
            actions[i] = new Action(pin, state, timerSec);
        }
        return actions;
    }

    private static String payloadKey(Action[] actions) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < actions.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(actions[i].pin).append('=').append(actions[i].state ? '1' : '0');
            if (actions[i].timerSec > 0) {
                sb.append('@').append(actions[i].timerSec);
            }
        }
        return sb.toString();
    }

    static byte[] encodeCommand(Action[] actions) {
        if (actions == null || actions.length == 0 || actions.length > MAX_ACTIONS) {
            return null;
        }
        boolean hasTimer = false;
        for (int i = 0; i < actions.length; i++) {
            if (actions[i].timerSec > 0) {
                hasTimer = true;
                break;
            }
        }
        if (actions.length == 1 && !hasTimer) {
            return new byte[] {
                    (byte) 0x80,
                    (byte) (actions[0].pin | (actions[0].state ? 0x80 : 0))
            };
        }
        if (actions.length == 1) {
            int sec = actions[0].timerSec;
            return new byte[] {
                    (byte) 0x81,
                    (byte) (actions[0].pin | (actions[0].state ? 0x80 : 0)),
                    (byte) (sec & 0xff),
                    (byte) ((sec >>> 8) & 0xff)
            };
        }
        if (!hasTimer) {
            byte[] command = new byte[2 + actions.length];
            command[0] = (byte) 0x83;
            command[1] = (byte) actions.length;
            for (int i = 0; i < actions.length; i++) {
                command[2 + i] = (byte) (actions[i].pin | (actions[i].state ? 0x80 : 0));
            }
            return command;
        }
        byte[] command = new byte[2 + (actions.length * 3)];
        command[0] = (byte) 0x83;
        command[1] = (byte) (0x80 | actions.length);
        for (int i = 0; i < actions.length; i++) {
            int offset = 2 + (i * 3);
            int sec = actions[i].timerSec;
            command[offset] = (byte) (actions[i].pin | (actions[i].state ? 0x80 : 0));
            command[offset + 1] = (byte) (sec & 0xff);
            command[offset + 2] = (byte) ((sec >>> 8) & 0xff);
        }
        return command;
    }

    static boolean isAllowedHost(String rawHost) {
        return !normalizeHost(rawHost).isEmpty();
    }

    static String normalizeHost(String rawHost) {
        if (rawHost == null) {
            return "";
        }
        String host = rawHost.trim().toLowerCase(Locale.US);
        if (host.isEmpty() || host.length() > 253) {
            return "";
        }
        if (host.endsWith(".local")) {
            String name = host.substring(0, host.length() - 6);
            if (name.isEmpty() || name.length() > 63) {
                return "";
            }
            for (int i = 0; i < name.length(); i++) {
                char c = name.charAt(i);
                boolean ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-';
                if (!ok || (i == 0 && c == '-') || (i == name.length() - 1 && c == '-')) {
                    return "";
                }
            }
            return host;
        }
        String[] octets = host.split("\\\\.", -1);
        if (octets.length != 4) {
            return "";
        }
        int[] values = new int[4];
        for (int i = 0; i < 4; i++) {
            String octet = octets[i];
            if (octet.isEmpty() || octet.length() > 3) {
                return "";
            }
            for (int j = 0; j < octet.length(); j++) {
                char c = octet.charAt(j);
                if (c < '0' || c > '9') {
                    return "";
                }
            }
            try {
                values[i] = Integer.parseInt(octet);
            } catch (NumberFormatException error) {
                return "";
            }
            if (values[i] < 0 || values[i] > 255) {
                return "";
            }
        }
        boolean privateLan = values[0] == 10
                || (values[0] == 172 && values[1] >= 16 && values[1] <= 31)
                || (values[0] == 192 && values[1] == 168);
        return privateLan ? host : "";
    }

    private static boolean isSafeCommandFiller(String token) {
        return token.equals("را") || token.equals("رو")
                || token.equals("لطفا") || token.equals("برام") || token.equals("بهم")
                || token.equals("الان") || token.equals("سریع") || token.equals("زود")
                || token.equals("ممنون") || token.equals("مرسی") || token.equals("دیگه")
                || token.equals("کن") || token.equals("بکن")
                || token.equals("کنید") || token.equals("بکنید");
    }

    static String stripSafeCommandFillers(String normalized) {
        if (normalized == null || normalized.isEmpty()) {
            return "";
        }
        String[] tokens = normalized.split(" ");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < tokens.length; i++) {
            String t = tokens[i];
            if (t.isEmpty() || isSafeCommandFiller(t)) {
                continue;
            }
            if (sb.length() > 0) {
                sb.append(' ');
            }
            sb.append(t);
        }
        return sb.toString();
    }

    static Route matchInSnapshot(Snapshot candidate, String commandText, long nowMs) {
        if (candidate == null || candidate.routes == null || nowMs > candidate.expiresAtMs) {
            return null;
        }
        String normalized = PersianWakePhraseMatcher.normalize(commandText);
        if (normalized.isEmpty()) {
            return null;
        }
        Route route = candidate.routes.get(normalized);
        if (route == null) {
            String compact = stripSafeCommandFillers(normalized);
            if (!compact.isEmpty() && !compact.equals(normalized)) {
                route = candidate.routes.get(compact);
            }
        }
        if (route == null || route.ambiguous || route.actions == null || route.actions.length == 0) {
            return null;
        }
        return route;
    }

    /**
     * Pre-warms the LAN WebSocket when the wake word fires while the WebView is closed,
     * so the command frame ships immediately instead of paying a 2-6s handshake afterwards.
     */
    public static void prewarmAsync(Context context) {
        if (context == null) {
            return;
        }
        ensureSnapshotRestored(context);
        long nowMs = System.currentTimeMillis();
        final String host;
        synchronized (SNAPSHOT_LOCK) {
            if (snapshot == null || nowMs > snapshot.expiresAtMs || snapshot.host.isEmpty()) {
                return;
            }
            host = snapshot.host;
        }
        synchronized (WARM_WS_LOCK) {
            if (warmWs != null && warmWs.isReusableFor(host, nowMs)) {
                return;
            }
        }
        try {
            EXECUTOR.execute(() -> {
                long startedAt = System.currentTimeMillis();
                synchronized (WARM_WS_LOCK) {
                    if (warmWs != null && warmWs.isReusableFor(host, startedAt)) {
                        return;
                    }
                }
                WarmWsConnection opened = null;
                try {
                    opened = openWarmConnection(host);
                } catch (IOException | RuntimeException ignored) {
                    return;
                }
                WarmWsConnection stale;
                synchronized (WARM_WS_LOCK) {
                    stale = warmWs;
                    warmWs = opened;
                }
                if (stale != null) {
                    stale.closeQuietly();
                }
            });
        } catch (RuntimeException ignored) {
        }
    }

    public static boolean dispatch(Context context, VoiceCommandProposal proposal) {
        if (context == null || proposal == null) {
            return false;
        }
        if (!"voice_always_on".equals(proposal.origin())) {
            return false;
        }
        ensureSnapshotRestored(context);
        long nowMs = System.currentTimeMillis();
        Snapshot current;
        Route route;
        synchronized (SNAPSHOT_LOCK) {
            current = snapshot;
            route = matchInSnapshot(current, proposal.commandText(), nowMs);
        }
        if (current == null || route == null) {
            return false;
        }
        synchronized (DISPATCH_LOCK) {
            if (nowMs - rateWindowStartedAtMs >= 60_000L || rateWindowStartedAtMs < 0L) {
                rateWindowStartedAtMs = nowMs;
                rateWindowCount = 0;
            }
            if (rateWindowCount >= MAX_DISPATCH_PER_MINUTE) {
                lastDispatchResult = "rate_limited";
                return false;
            }
            if (route.payloadKey.equals(lastPayloadKey)
                    && lastDispatchAtMs >= 0L
                    && (nowMs - lastDispatchAtMs) < MIN_REPEAT_INTERVAL_MS) {
                lastDispatchResult = "cooldown";
                return false;
            }
            rateWindowCount++;
            lastPayloadKey = route.payloadKey;
            lastDispatchAtMs = nowMs;
            dispatchCount++;
        }
        final Context appContext = context.getApplicationContext();
        final String host = current.host;
        final Action[] actions = route.actions;
        final String phrase = route.phrase;
        try {
            EXECUTOR.execute(() -> {
                boolean sent = false;
                for (int attempt = 0; attempt <= MAX_SEND_RETRIES; attempt++) {
                    boolean retryable = false;
                    try {
                        sent = sendViaLocalWebSocket(host, actions);
                    } catch (RuntimeException | IOException ignored) {
                        sent = false;
                        retryable = true;
                    }
                    // Protocol rejections (bad handshake, missing pin) are deterministic;
                    // retrying them only wastes radio time and battery.
                    if (sent || !retryable) {
                        break;
                    }
                    if (attempt < MAX_SEND_RETRIES) {
                        try {
                            Thread.sleep(RETRY_BACKOFF_MS * (attempt + 1));
                        } catch (InterruptedException interrupted) {
                            Thread.currentThread().interrupt();
                            break;
                        }
                    }
                }
                lastDispatchResult = sent ? "sent" : "send_failed";
                notifyResult(appContext, phrase, sent);
            });
        } catch (RuntimeException error) {
            lastDispatchResult = "executor_rejected";
            return false;
        }
        return true;
    }

    public static void restoreSnapshot(Context context) {
        ensureSnapshotRestored(context);
    }

    public static int routeCount(Context context) {
        ensureSnapshotRestored(context);
        Snapshot current = snapshot;
        if (current == null) {
            return 0;
        }
        int count = 0;
        for (Route route : current.routes.values()) {
            if (!route.ambiguous && route.actions.length > 0) {
                count++;
            }
        }
        return count;
    }

    public static long dispatchCount() {
        return dispatchCount;
    }

    public static String lastDispatchResult() {
        return lastDispatchResult;
    }

    private static void notifyResult(Context context, String phrase, boolean sent) {
        if (context == null) {
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManager manager =
                    (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                return;
            }
            String text = sent
                    ? "فرمان پس‌زمینه ارسال شد: " + phrase
                    : "ارسال فرمان پس‌زمینه ناموفق بود: " + phrase;
            NotificationCompat.Builder builder =
                    new NotificationCompat.Builder(context, TinyAsrForegroundService.CHANNEL_ID)
                            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                            .setContentTitle(sent ? "فرمان صوتی پس‌زمینه" : "خطای فرمان پس‌زمینه")
                            .setContentText(text)
                            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                            .setAutoCancel(true);
            manager.notify(NOTIFICATION_ID, builder.build());
        } catch (RuntimeException ignored) {
            // Result feedback must never crash the service or the dispatch worker.
        }
    }

    private static final class WarmWsConnection {
        final String host;
        final Socket socket;
        final InputStream in;
        final OutputStream out;
        Set<Integer> devicePins;
        long lastUsedMs;

        WarmWsConnection(
                String host,
                Socket socket,
                InputStream in,
                OutputStream out,
                Set<Integer> devicePins,
                long nowMs
        ) {
            this.host = host;
            this.socket = socket;
            this.in = in;
            this.out = out;
            this.devicePins = devicePins;
            this.lastUsedMs = nowMs;
        }

        boolean isReusableFor(String targetHost, long nowMs) {
            return host.equals(targetHost)
                    && !socket.isClosed()
                    && socket.isConnected()
                    && nowMs >= lastUsedMs
                    && (nowMs - lastUsedMs) < WARM_WS_IDLE_MS;
        }

        void closeQuietly() {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    private static void closeWarmConnection() {
        WarmWsConnection toClose;
        synchronized (WARM_WS_LOCK) {
            toClose = warmWs;
            warmWs = null;
        }
        if (toClose != null) {
            toClose.closeQuietly();
        }
    }

    private static WarmWsConnection openWarmConnection(String safeHost) throws IOException {
        Socket socket = new Socket();
        boolean handedOff = false;
        try {
            socket.connect(new InetSocketAddress(safeHost, WS_PORT), (int) WS_CONNECT_TIMEOUT_MS);
            socket.setSoTimeout((int) WS_HANDSHAKE_TIMEOUT_MS);
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = socket.getOutputStream();
            byte[] nonce = new byte[16];
            RANDOM.nextBytes(nonce);
            String key = Base64.encodeToString(nonce, Base64.NO_WRAP);
            String request = "GET / HTTP/1.1\\r\\n"
                    + "Host: " + safeHost + ":" + WS_PORT + "\\r\\n"
                    + "Upgrade: websocket\\r\\n"
                    + "Connection: Upgrade\\r\\n"
                    + "Sec-WebSocket-Key: " + key + "\\r\\n"
                    + "Sec-WebSocket-Version: 13\\r\\n\\r\\n";
            out.write(request.getBytes(StandardCharsets.US_ASCII));
            out.flush();
            String headers = readHttpHeaders(in);
            if (!headers.startsWith("HTTP/1.1 101") && !headers.startsWith("HTTP/1.0 101")) {
                return null;
            }
            String expectedAccept = webSocketAccept(key);
            String acceptHeader = headerValue(headers, "sec-websocket-accept");
            if (acceptHeader.isEmpty() || !acceptHeader.equals(expectedAccept)) {
                return null;
            }
            sendFrame(out, 0x1, "{\\"command\\":\\"client_hello\\",\\"client\\":\\"capacitor-dashboard\\"}"
                    .getBytes(StandardCharsets.UTF_8));
            sendFrame(out, 0x2, new byte[] { (byte) 0x84 });
            out.flush();

            Set<Integer> devicePins = null;
            long deadlineMs = System.currentTimeMillis() + WS_HANDSHAKE_TIMEOUT_MS;
            socket.setSoTimeout(400);
            while (devicePins == null && System.currentTimeMillis() < deadlineMs) {
                WsFrame frame;
                try {
                    frame = readFrame(in);
                } catch (SocketTimeoutException timeout) {
                    continue;
                }
                if (frame == null) {
                    break;
                }
                if (frame.opcode == 0x8) {
                    return null;
                }
                if (frame.opcode == 0x9) {
                    sendFrame(out, 0xA, frame.payload);
                    out.flush();
                    continue;
                }
                if (frame.opcode == 0xA) {
                    continue;
                }
                if (frame.opcode == 0x1) {
                    devicePins = parseTextStatePins(new String(frame.payload, StandardCharsets.UTF_8));
                } else if (frame.opcode == 0x2) {
                    devicePins = parseBinaryStatePins(frame.payload);
                }
            }
            if (devicePins == null) {
                return null;
            }
            handedOff = true;
            return new WarmWsConnection(safeHost, socket, in, out, devicePins, System.currentTimeMillis());
        } finally {
            if (!handedOff) {
                try {
                    socket.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    /** Drains already-buffered server frames without blocking; returns false if the peer closed. */
    private static boolean drainPendingFrames(WarmWsConnection conn) throws IOException {
        while (conn.in.available() > 0) {
            WsFrame frame = readFrame(conn.in);
            if (frame == null || frame.opcode == 0x8) {
                return false;
            }
            if (frame.opcode == 0x9) {
                sendFrame(conn.out, 0xA, frame.payload);
                conn.out.flush();
            } else if (frame.opcode == 0x1) {
                Set<Integer> updated = parseTextStatePins(new String(frame.payload, StandardCharsets.UTF_8));
                if (updated != null) {
                    conn.devicePins = updated;
                }
            } else if (frame.opcode == 0x2) {
                Set<Integer> updated = parseBinaryStatePins(frame.payload);
                if (updated != null) {
                    conn.devicePins = updated;
                }
            }
        }
        return true;
    }

    private static boolean sendOnConnection(WarmWsConnection conn, Action[] actions) throws IOException {
        for (int i = 0; i < actions.length; i++) {
            if (!conn.devicePins.contains(actions[i].pin)) {
                return false;
            }
        }
        byte[] command = encodeCommand(actions);
        if (command == null) {
            return false;
        }
        sendFrame(conn.out, 0x2, command);
        conn.out.flush();
        conn.lastUsedMs = System.currentTimeMillis();
        return true;
    }

    private static boolean sendViaLocalWebSocket(String host, Action[] actions) throws IOException {
        String safeHost = normalizeHost(host);
        if (safeHost.isEmpty() || actions == null || actions.length == 0 || actions.length > MAX_ACTIONS) {
            return false;
        }
        // Try the cached warm socket first so repeat commands skip TCP/handshake/0x84 sync.
        WarmWsConnection existing;
        synchronized (WARM_WS_LOCK) {
            existing = warmWs;
            warmWs = null;
        }
        if (existing != null) {
            long nowMs = System.currentTimeMillis();
            if (existing.isReusableFor(safeHost, nowMs)) {
                try {
                    if (drainPendingFrames(existing)) {
                        boolean sent = sendOnConnection(existing, actions);
                        synchronized (WARM_WS_LOCK) {
                            warmWs = existing;
                        }
                        return sent;
                    }
                } catch (IOException ignored) {
                    // Stale socket: fall through to a single clean reconnect below.
                }
            }
            existing.closeQuietly();
        }
        WarmWsConnection fresh = openWarmConnection(safeHost);
        if (fresh == null) {
            return false;
        }
        boolean keepWarm = false;
        try {
            boolean sent = sendOnConnection(fresh, actions);
            keepWarm = true;
            return sent;
        } finally {
            if (keepWarm) {
                synchronized (WARM_WS_LOCK) {
                    if (warmWs != null) {
                        warmWs.closeQuietly();
                    }
                    warmWs = fresh;
                }
            } else {
                fresh.closeQuietly();
            }
        }
    }

    private static String readHttpHeaders(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        int matched = 0;
        while (out.size() < 8192) {
            int b = in.read();
            if (b < 0) {
                break;
            }
            out.write(b);
            if ((matched == 0 || matched == 2) && b == '\\r') {
                matched++;
            } else if ((matched == 1 || matched == 3) && b == '\\n') {
                matched++;
                if (matched == 4) {
                    break;
                }
            } else {
                matched = b == '\\r' ? 1 : 0;
            }
        }
        return out.toString("ISO-8859-1");
    }

    private static String headerValue(String headers, String name) {
        String prefix = name.toLowerCase(Locale.US) + ":";
        String[] lines = headers.split("\\r\\n");
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            if (line.toLowerCase(Locale.US).startsWith(prefix)) {
                return line.substring(prefix.length()).trim();
            }
        }
        return "";
    }

    private static String webSocketAccept(String key) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-1");
            byte[] hash = digest.digest((key + WS_GUID).getBytes(StandardCharsets.US_ASCII));
            return Base64.encodeToString(hash, Base64.NO_WRAP);
        } catch (Exception error) {
            return "";
        }
    }

    private static final class WsFrame {
        final int opcode;
        final byte[] payload;

        WsFrame(int opcode, byte[] payload) {
            this.opcode = opcode;
            this.payload = payload;
        }
    }

    private static WsFrame readFrame(InputStream in) throws IOException {
        int b0 = in.read();
        int b1 = in.read();
        if (b0 < 0 || b1 < 0) {
            return null;
        }
        boolean fin = (b0 & 0x80) != 0;
        int opcode = b0 & 0x0f;
        boolean masked = (b1 & 0x80) != 0;
        long length = b1 & 0x7f;
        if (length == 126L) {
            length = ((long) readByte(in) << 8) | readByte(in);
        } else if (length == 127L) {
            length = 0L;
            for (int i = 0; i < 8; i++) {
                length = (length << 8) | readByte(in);
            }
        }
        if (length < 0L || length > WS_MAX_FRAME_BYTES || !fin || opcode == 0x0) {
            return null;
        }
        byte[] mask = new byte[4];
        if (masked) {
            readExact(in, mask, 4);
        }
        byte[] payload = new byte[(int) length];
        readExact(in, payload, payload.length);
        if (masked) {
            for (int i = 0; i < payload.length; i++) {
                payload[i] = (byte) (payload[i] ^ mask[i & 3]);
            }
        }
        return new WsFrame(opcode, payload);
    }

    private static int readByte(InputStream in) throws IOException {
        int value = in.read();
        if (value < 0) {
            throw new IOException("unexpected eof");
        }
        return value;
    }

    private static void readExact(InputStream in, byte[] target, int length) throws IOException {
        int offset = 0;
        while (offset < length) {
            int read = in.read(target, offset, length - offset);
            if (read < 0) {
                throw new IOException("unexpected eof");
            }
            offset += read;
        }
    }

    private static void sendFrame(OutputStream out, int opcode, byte[] payload) throws IOException {
        byte[] safePayload = payload == null ? new byte[0] : payload;
        out.write(0x80 | (opcode & 0x0f));
        int length = safePayload.length;
        if (length <= 125) {
            out.write(0x80 | length);
        } else if (length <= 65535) {
            out.write(0x80 | 126);
            out.write((length >>> 8) & 0xff);
            out.write(length & 0xff);
        } else {
            out.write(0x80 | 127);
            for (int i = 7; i >= 0; i--) {
                out.write((int) (((long) length >>> (8 * i)) & 0xff));
            }
        }
        byte[] mask = new byte[4];
        RANDOM.nextBytes(mask);
        out.write(mask);
        byte[] masked = new byte[length];
        for (int i = 0; i < length; i++) {
            masked[i] = (byte) (safePayload[i] ^ mask[i & 3]);
        }
        out.write(masked);
    }

    static Set<Integer> parseTextStatePins(String text) {
        if (text == null || !text.contains("state_sync") || !text.contains("\\"states\\"")) {
            return null;
        }
        int statesIndex = text.indexOf("\\"states\\"");
        int open = text.indexOf('{', statesIndex + 8);
        if (open < 0) {
            return null;
        }
        Set<Integer> pins = new HashSet<>();
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        boolean expectKey = true;
        int keyStart = -1;
        String lastString = "";
        for (int i = open; i < text.length(); i++) {
            char c = text.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (c == '\\\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                    if (depth == 1) {
                        lastString = text.substring(keyStart, i);
                    }
                }
                continue;
            }
            if (c == '"') {
                inString = true;
                keyStart = i + 1;
                continue;
            }
            if (c == '{' || c == '[') {
                depth++;
                if (depth == 1) {
                    expectKey = true;
                }
            } else if (c == '}' || c == ']') {
                depth--;
                if (depth <= 0) {
                    break;
                }
            } else if (c == ',' && depth == 1) {
                expectKey = true;
            } else if (c == ':' && depth == 1 && expectKey) {
                expectKey = false;
                String key = lastString.trim();
                if (key.length() <= 3) {
                    try {
                        int pin = Integer.parseInt(key);
                        if (pin >= 0 && pin <= 127) {
                            pins.add(pin);
                        }
                    } catch (NumberFormatException ignored) {
                    }
                }
            }
        }
        return pins;
    }

    static Set<Integer> parseBinaryStatePins(byte[] payload) {
        if (payload == null || payload.length < 3 || (payload[0] & 0xff) != 0x94) {
            return null;
        }
        int segCount = payload[1] & 0xff;
        int nodeCount = payload[2] & 0xff;
        int offset = 3;
        Set<Integer> pins = new HashSet<>();
        for (int i = 0; i < segCount; i++) {
            if (offset + 2 > payload.length) {
                return null;
            }
            int pin = payload[offset] & 0xff;
            int flags = payload[offset + 1] & 0xff;
            offset += 2;
            boolean hasVal = (flags & 0x40) != 0;
            boolean hasTmr = (flags & 0x20) != 0;
            boolean hasVirt = (flags & 0x10) != 0;
            offset += (hasVal ? 2 : 0) + (hasTmr ? 2 : 0) + (hasVirt ? 2 : 0);
            if (offset > payload.length) {
                return null;
            }
            if (pin <= 127) {
                pins.add(pin);
            }
        }
        offset += nodeCount * 9;
        if (offset > payload.length) {
            return null;
        }
        return pins;
    }
}
`;

const TINY_ASR_BACKGROUND_EXECUTOR_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.Test;

public class TinyAsrBackgroundExecutorTest {
    @Test
    public void allowsOnlyPrivateLanAndLocalHosts() {
        assertTrue(TinyAsrBackgroundExecutor.isAllowedHost("192.168.4.1"));
        assertTrue(TinyAsrBackgroundExecutor.isAllowedHost("10.0.0.5"));
        assertTrue(TinyAsrBackgroundExecutor.isAllowedHost("172.20.1.2"));
        assertTrue(TinyAsrBackgroundExecutor.isAllowedHost("achaemenid.local"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost("127.0.0.1"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost("8.8.8.8"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost("evil.example"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost("192.168.1.2:81"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost("192.168.1.2/path"));
        assertFalse(TinyAsrBackgroundExecutor.isAllowedHost(""));
    }

    @Test
    public void validatesActionSpecsAndBounds() {
        TinyAsrBackgroundExecutor.Action[] actions =
                TinyAsrBackgroundExecutor.parseActions("3:1,4:0");
        assertNotNull(actions);
        assertEquals(2, actions.length);
        assertTrue(actions[0].state);
        assertFalse(actions[1].state);
        assertNull(TinyAsrBackgroundExecutor.parseActions("3:1,3:0"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("128:1"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("-1:1"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("3:maybe"));
        assertNull(TinyAsrBackgroundExecutor.parseActions(""));
        assertNull(TinyAsrBackgroundExecutor.parseActions("3:1,"));
        TinyAsrBackgroundExecutor.Action[] pulse =
                TinyAsrBackgroundExecutor.parseActions("6:1:1");
        assertNotNull(pulse);
        assertEquals(1, pulse.length);
        assertEquals(1, pulse[0].timerSec);
        assertNull(TinyAsrBackgroundExecutor.parseActions("6:1:0"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("6:1:9"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("6:0:1"));
        assertNull(TinyAsrBackgroundExecutor.parseActions("6:1:1:1"));
        byte[] timed = TinyAsrBackgroundExecutor.encodeCommand(pulse);
        assertNotNull(timed);
        assertEquals(4, timed.length);
        assertEquals((byte) 0x81, timed[0]);
        assertEquals((byte) 0x86, timed[1]);
        assertEquals((byte) 0x01, timed[2]);
        assertEquals((byte) 0x00, timed[3]);
        byte[] mixed = TinyAsrBackgroundExecutor.encodeCommand(
                TinyAsrBackgroundExecutor.parseActions("3:1,6:1:1"));
        assertNotNull(mixed);
        assertEquals(8, mixed.length);
        assertEquals((byte) 0x83, mixed[0]);
        assertEquals((byte) 0x82, mixed[1]);
        assertEquals((byte) 0x83, mixed[2]);
        assertEquals((byte) 0x00, mixed[3]);
        assertEquals((byte) 0x00, mixed[4]);
        assertEquals((byte) 0x86, mixed[5]);
        assertEquals((byte) 0x01, mixed[6]);
        assertEquals((byte) 0x00, mixed[7]);
    }

    @Test
    public void matchesOnlyExactNormalizedPhrases() {
        String[] phrases = new String[] { "چراغ پذيرايي روشن", "چراغ اتاق خاموش" };
        String[] specs = new String[] { "3:1", "3:0" };
        long now = 1_000_000L;
        TinyAsrBackgroundExecutor.Snapshot snapshot = TinyAsrBackgroundExecutor.buildSnapshot(
                "192.168.4.1", now + 60_000L, phrases, specs, now);
        assertNotNull(snapshot);
        TinyAsrBackgroundExecutor.Route route = TinyAsrBackgroundExecutor.matchInSnapshot(
                snapshot, "چراغ پذیرایی روشن", now + 100L);
        assertNotNull(route);
        assertEquals(1, route.actions.length);
        assertEquals(3, route.actions[0].pin);
        assertTrue(route.actions[0].state);
        // Arabic yeh in the configured phrase and Persian yeh in the command normalize identically.
        assertNotNull(TinyAsrBackgroundExecutor.matchInSnapshot(
                snapshot, "چراغ اتاق خاموش", now + 100L));
        // Fuzzy or extra speech must not execute.
        assertNull(TinyAsrBackgroundExecutor.matchInSnapshot(snapshot, "چراغ اتاق رو روشن کن", now + 100L));
        assertNull(TinyAsrBackgroundExecutor.matchInSnapshot(snapshot, "چراغ اتاق", now + 100L));
    }

    @Test
    public void rejectsAmbiguousPhrasesAndExpiredSnapshots() {
        String[] phrases = new String[] { "چراغ روشن", "چراغ روشن" };
        String[] specs = new String[] { "3:1", "4:1" };
        long now = 1_000_000L;
        TinyAsrBackgroundExecutor.Snapshot snapshot = TinyAsrBackgroundExecutor.buildSnapshot(
                "192.168.4.1", now + 60_000L, phrases, specs, now);
        assertNotNull(snapshot);
        assertNull(TinyAsrBackgroundExecutor.matchInSnapshot(snapshot, "چراغ روشن", now + 100L));
        assertNull(TinyAsrBackgroundExecutor.buildSnapshot(
                "192.168.4.1", now - 1L, phrases, specs, now));
        TinyAsrBackgroundExecutor.Snapshot valid = TinyAsrBackgroundExecutor.buildSnapshot(
                "192.168.4.1", now + 60_000L, new String[] { "پنکه روشن" },
                new String[] { "5:1" }, now);
        assertNull(TinyAsrBackgroundExecutor.matchInSnapshot(valid, "پنکه روشن", now + 61_000L));
    }

    @Test
    public void persistsAndRestoresSnapshotLinesWithinTtl() {
        String[] phrases = new String[] { "پنکه روشن", "چراغ اتاق خاموش" };
        String[] actions = new String[] { "5:1", "7:0" };
        String[] backPhrases =
                TinyAsrBackgroundExecutor.splitLines(TinyAsrBackgroundExecutor.joinLines(phrases));
        String[] backActions =
                TinyAsrBackgroundExecutor.splitLines(TinyAsrBackgroundExecutor.joinLines(actions));
        assertEquals(2, backPhrases.length);
        assertEquals(2, backActions.length);
        assertEquals(0, TinyAsrBackgroundExecutor.splitLines("").length);
        long now = 1_000_000L;
        TinyAsrBackgroundExecutor.Snapshot restored = TinyAsrBackgroundExecutor.buildSnapshot(
                "192.168.4.1", now + 60_000L, backPhrases, backActions, now);
        assertNotNull(restored);
        assertNotNull(TinyAsrBackgroundExecutor.matchInSnapshot(restored, "پنکه روشن", now + 1L));
    }

    @Test
    public void parsesDeviceStateSnapshotPins() throws Exception {
        byte[] binary = new byte[] {
                (byte) 0x94, 2, 0,
                3, (byte) 0x80,
                4, 0x00
        };
        Set<Integer> pins = TinyAsrBackgroundExecutor.parseBinaryStatePins(binary);
        assertNotNull(pins);
        assertTrue(pins.contains(3));
        assertTrue(pins.contains(4));

        String text = "{\\"type\\":\\"state_sync\\",\\"states\\":{\\"3\\":true,\\"4\\":false},\\"values\\":{}}";
        Set<Integer> textPins = TinyAsrBackgroundExecutor.parseTextStatePins(text);
        assertNotNull(textPins);
        assertTrue(textPins.contains(3));
        assertTrue(textPins.contains(4));
        assertNull(TinyAsrBackgroundExecutor.parseTextStatePins("{\\"type\\":\\"pong\\"}"));
    }
}
`;

const BACKGROUND_EXECUTOR_SOURCES = [
  ["TinyAsrBackgroundExecutor.java", TINY_ASR_BACKGROUND_EXECUTOR],
];

export async function prepareTinyAsrBackgroundExecutor(sourceDirectory, packageName) {
  await mkdir(sourceDirectory, { recursive: true });

  for (const [fileName, template] of BACKGROUND_EXECUTOR_SOURCES) {
    await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
  }
}

export async function prepareTinyAsrBackgroundExecutorUnitTests(testDirectory, packageName) {
  await mkdir(testDirectory, { recursive: true });
  await writeFile(
    path.join(testDirectory, "TinyAsrBackgroundExecutorTest.java"),
    withPackage(packageName, TINY_ASR_BACKGROUND_EXECUTOR_TEST),
  );
}
