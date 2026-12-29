"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
  subscribeActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import { isAndroidNativeRuntime } from "@/lib/capacitor/android-permissions";
import { isIosNativeRuntime } from "@/lib/capacitor/ios-runtime";
import {
  fetchBackgroundPushConfig,
  removeAndroidPushToken,
  removeBrowserPushSubscription,
  saveAndroidPushToken,
  saveBrowserPushSubscription,
} from "../services/authClient";
import type { PushNotificationsPlugin } from "@capacitor/push-notifications";

export interface BackgroundNotificationsSnapshot {
  available: boolean;
  enabled: boolean;
  busy: boolean;
  message: string;
  platform: "web" | "android" | null;
}

const INITIAL_STATE: BackgroundNotificationsSnapshot = {
  available: true,
  enabled: false,
  busy: false,
  message: "برای دریافت اعلان هنگام بسته بودن داشبورد، اعلان پس‌زمینه را فعال کن.",
  platform: null,
};

let snapshot = INITIAL_STATE;
let initialized = false;
let nativePlugin: PushNotificationsPlugin | null = null;
let nativeListenersReady = false;
let pendingAndroidToken: string | null = null;
const listeners = new Set<() => void>();
const BACKGROUND_PUSH_OPT_IN_KEY = "home-control:background-push-opt-in:v1";

function hasBackgroundPushOptIn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(BACKGROUND_PUSH_OPT_IN_KEY) === "true";
  } catch {
    return false;
  }
}

function setBackgroundPushOptIn(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) window.localStorage.setItem(BACKGROUND_PUSH_OPT_IN_KEY, "true");
    else window.localStorage.removeItem(BACKGROUND_PUSH_OPT_IN_KEY);
  } catch {
    // Private browsing may block storage; explicit registration remains available for this session.
  }
}

function publish(next: Partial<BackgroundNotificationsSnapshot>): void {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): BackgroundNotificationsSnapshot {
  return snapshot;
}

function hasCloudSession(): boolean {
  const user = getActiveAuthUserSnapshot();
  return getActiveAuthBackend() === "cloudflare" && Boolean(user && user.status === "active");
}

function getDashboardScope(): URL {
  const basePath = (process.env["NEXT_PUBLIC_DASHBOARD_BASE_PATH"] ?? "").replace(/\/$/, "");
  return new URL(`${basePath || ""}/`, window.location.origin);
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function showForegroundToast(body: string, tone: unknown): void {
  const message = typeof body === "string" ? body.trim().slice(0, 200) : "";
  if (!message) return;
  const safeTone = tone === "success" || tone === "warning" || tone === "error" ? tone : "info";
  // The toast store is already mounted by the Dashboard runtime.
  import("@/features/iot/public/useIoTStore").then(({ useIoTStore }) => {
    useIoTStore.getState().showToast(message, safeTone);
  });
}

async function syncAndroidToken(token: string): Promise<void> {
  if (!token) return;
  pendingAndroidToken = token;
  if (!hasBackgroundPushOptIn()) return;
  if (!hasCloudSession()) {
    publish({
      enabled: false,
      platform: "android",
      message: "برای ثبت اعلان، ابتدا وارد حساب آنلاین شو.",
    });
    return;
  }

  const result = await saveAndroidPushToken(token);
  if (!result.ok) {
    publish({
      enabled: false,
      platform: "android",
      ...(result.error !== undefined ? { message: result.error } : {}),
    });
    return;
  }
  publish({
    available: true,
    enabled: true,
    busy: false,
    platform: "android",
    message: "اعلان پس‌زمینه برای این دستگاه فعال است.",
  });
}

async function ensureNativePlugin(): Promise<PushNotificationsPlugin> {
  if (nativePlugin) return nativePlugin;
  const module = await import("@capacitor/push-notifications");
  nativePlugin = module.PushNotifications;

  if (!nativeListenersReady) {
    nativeListenersReady = true;
    await nativePlugin.addListener("registration", ({ value }) => {
      void syncAndroidToken(value);
    });
    await nativePlugin.addListener("registrationError", ({ error }) => {
      setBackgroundPushOptIn(false);
      publish({
        enabled: false,
        busy: false,
        platform: "android",
        message: `ثبت اعلان اندروید ناموفق بود: ${String(error).slice(0, 180)}`,
      });
    });
    await nativePlugin.addListener("pushNotificationReceived", (notification) => {
      showForegroundToast(notification.body ?? "", notification.data?.tone);
    });
    await nativePlugin.addListener("pushNotificationActionPerformed", (event) => {
      const notification = event.notification;
      showForegroundToast(notification.body ?? "", notification.data?.tone);
    });
    try {
      await nativePlugin.createChannel({
        id: "home-control-alerts",
        name: "Home Control Alerts",
        description: "اعلان‌های شرط‌ها و اتوماسیون‌های خانه هوشمند",
        importance: 4,
        visibility: 1,
        vibration: true,
      });
    } catch {
      // Android versions without notification channels use the plugin fallback channel.
    }
  }

  return nativePlugin;
}

async function syncExistingBrowserSubscription(): Promise<void> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted" ||
    !("serviceWorker" in navigator) ||
    !hasCloudSession() ||
    !hasBackgroundPushOptIn()
  ) {
    return;
  }

  try {
    const config = await fetchBackgroundPushConfig();
    if (!config.ok || !config.data.webEnabled || !config.data.webPublicKey) return;
    const registration = await navigator.serviceWorker.getRegistration(getDashboardScope().href);
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;

    const serialized = subscription.toJSON();
    if (!serialized.endpoint || !serialized.keys?.["p256dh"] || !serialized.keys["auth"]) return;
    const saved = await saveBrowserPushSubscription({
      endpoint: serialized.endpoint,
      expirationTime: serialized.expirationTime ?? null,
      keys: { p256dh: serialized.keys["p256dh"], auth: serialized.keys["auth"] },
    });
    if (saved.ok) {
      publish({
        enabled: true,
        busy: false,
        platform: "web",
        message: "اعلان پس‌زمینه برای این مرورگر فعال است.",
      });
    }
  } catch {
    // Background resynchronization is best-effort; the explicit enable action reports errors.
  }
}

async function syncExistingAndroidSubscription(): Promise<void> {
  if (!isAndroidNativeRuntime() || !hasCloudSession() || !hasBackgroundPushOptIn()) return;
  try {
    const config = await fetchBackgroundPushConfig();
    if (!config.ok || !config.data.androidEnabled) {
      publish({
        available: true,
        platform: "android",
        message: config.ok ? "سرویس FCM روی سرور هنوز پیکربندی نشده است." : config.error,
      });
      return;
    }
    const plugin = await ensureNativePlugin();
    const permission = await plugin.checkPermissions();
    if (permission.receive !== "granted") {
      publish({
        platform: "android",
        message: "برای دریافت اعلان، مجوز اعلان اندروید را فعال کن.",
      });
      return;
    }
    await plugin.register();
  } catch (error) {
    publish({
      enabled: false,
      busy: false,
      platform: "android",
      message: error instanceof Error ? error.message : "راه‌اندازی اعلان اندروید ناموفق بود.",
    });
  }
}

function syncExistingSubscription(): void {
  if (isIosNativeRuntime()) return;
  if (!hasCloudSession()) {
    publish({
      enabled: false,
      busy: false,
      message: "برای اعلان از راه دور، وارد حساب آنلاین شو.",
    });
    return;
  }
  if (isAndroidNativeRuntime()) {
    void syncExistingAndroidSubscription();
  } else {
    void syncExistingBrowserSubscription();
  }
}

function initializeBackgroundNotifications(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  if (isAndroidNativeRuntime()) {
    publish({ platform: "android" });
  } else if (isIosNativeRuntime()) {
    publish({
      available: false,
      platform: null,
      message:
        "اعلان پس‌زمینه برای اپ Native iOS هنوز پیکربندی نشده است؛ از نسخه وب یا Android استفاده کن.",
    });
  } else if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) {
    publish({ platform: "web" });
    navigator.serviceWorker.addEventListener("message", (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (
        data &&
        typeof data === "object" &&
        "type" in data &&
        data.type === "HOME_CONTROL_PUSH_NOTIFICATION" &&
        "notification" in data
      ) {
        const notification = data.notification as { body?: unknown; tone?: unknown };
        showForegroundToast(
          typeof notification.body === "string" ? notification.body : "",
          notification.tone,
        );
      }
    });
  } else {
    publish({
      available: false,
      platform: null,
      message: "اعلان پس‌زمینه در این مرورگر یا محیط اجرا پشتیبانی نمی‌شود.",
    });
  }

  subscribeActiveAuthUserSnapshot(() => syncExistingSubscription());
  syncExistingSubscription();
}

export async function enableBackgroundNotifications(): Promise<void> {
  if (snapshot.busy) return;
  publish({ busy: true, message: "در حال فعال‌سازی اعلان پس‌زمینه…" });

  try {
    if (!hasCloudSession()) {
      publish({
        enabled: false,
        busy: false,
        message: "برای اعلان از راه دور، ابتدا وارد حساب آنلاین شو.",
      });
      return;
    }

    if (isIosNativeRuntime()) {
      publish({
        available: false,
        enabled: false,
        busy: false,
        message: "اعلان پس‌زمینه برای اپ Native iOS هنوز پیکربندی نشده است.",
      });
      return;
    }

    if (isAndroidNativeRuntime()) {
      const plugin = await ensureNativePlugin();
      const permission = await plugin.checkPermissions();
      const requested =
        permission.receive === "granted" ? permission : await plugin.requestPermissions();
      if (requested.receive !== "granted") {
        publish({
          enabled: false,
          busy: false,
          platform: "android",
          message: "مجوز اعلان اندروید داده نشد.",
        });
        return;
      }

      const config = await fetchBackgroundPushConfig();
      if (!config.ok || !config.data.androidEnabled) {
        publish({
          enabled: false,
          busy: false,
          platform: "android",
          message: config.ok ? "سرویس FCM روی سرور هنوز پیکربندی نشده است." : config.error,
        });
        return;
      }

      setBackgroundPushOptIn(true);
      try {
        await plugin.createChannel({
          id: "home-control-alerts",
          name: "Home Control Alerts",
          description: "اعلان‌های شرط‌ها و اتوماسیون‌های خانه هوشمند",
          importance: 4,
          visibility: 1,
          vibration: true,
        });
      } catch {
        // The provider fallback channel remains available on older Android versions.
      }
      await plugin.register();
      publish({
        enabled: Boolean(pendingAndroidToken),
        busy: false,
        platform: "android",
        message: pendingAndroidToken
          ? "اعلان پس‌زمینه برای این دستگاه فعال است."
          : "در حال ثبت دستگاه در سرویس اعلان…",
      });
      return;
    }

    if (
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      publish({
        available: false,
        enabled: false,
        busy: false,
        message: "این مرورگر از Web Push پشتیبانی نمی‌کند.",
      });
      return;
    }
    if (!window.isSecureContext) {
      publish({
        enabled: false,
        busy: false,
        message: "برای فعال‌سازی اعلان مرورگر، اتصال HTTPS لازم است.",
      });
      return;
    }

    // Start the permission prompt immediately from the user's click before awaiting network work.
    const permissionPromise = Notification.requestPermission();
    const configPromise = fetchBackgroundPushConfig();
    const [permission, config] = await Promise.all([permissionPromise, configPromise]);
    if (permission !== "granted") {
      publish({
        enabled: false,
        busy: false,
        platform: "web",
        message: "مجوز اعلان مرورگر داده نشد.",
      });
      return;
    }
    if (!config.ok || !config.data.webEnabled || !config.data.webPublicKey) {
      publish({
        enabled: false,
        busy: false,
        platform: "web",
        message: config.ok ? "کلیدهای Web Push روی سرور پیکربندی نشده‌اند." : config.error,
      });
      return;
    }

    const scope = getDashboardScope();
    const scriptUrl = new URL("sw.js", scope);
    const registration = await navigator.serviceWorker.register(scriptUrl.href, {
      scope: scope.href,
      updateViaCache: "none",
    });
    await registration.update().catch(() => undefined);

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeApplicationServerKey(config.data.webPublicKey) as BufferSource,
      });
    }

    const serialized = subscription.toJSON();
    if (!serialized.endpoint || !serialized.keys?.["p256dh"] || !serialized.keys["auth"]) {
      throw new Error("اشتراک Web Push از مرورگر ناقص دریافت شد.");
    }
    const saved = await saveBrowserPushSubscription({
      endpoint: serialized.endpoint,
      expirationTime: serialized.expirationTime ?? null,
      keys: { p256dh: serialized.keys["p256dh"], auth: serialized.keys["auth"] },
    });
    if (!saved.ok) throw new Error(saved.error);

    setBackgroundPushOptIn(true);
    publish({
      enabled: true,
      busy: false,
      platform: "web",
      message: "اعلان پس‌زمینه برای این مرورگر فعال است.",
    });
  } catch (error) {
    if (isAndroidNativeRuntime()) setBackgroundPushOptIn(false);
    publish({
      enabled: false,
      busy: false,
      message: error instanceof Error ? error.message : "فعال‌سازی اعلان پس‌زمینه ناموفق بود.",
    });
  }
}

export async function disableBackgroundNotifications(): Promise<void> {
  if (snapshot.busy) return;
  publish({ busy: true, message: "در حال غیرفعال‌سازی اعلان پس‌زمینه…" });

  try {
    if (isAndroidNativeRuntime()) {
      const plugin = await ensureNativePlugin();
      const token = pendingAndroidToken;
      if (token && hasCloudSession()) {
        const removed = await removeAndroidPushToken(token);
        if (!removed.ok) throw new Error(removed.error);
      }
      await plugin.unregister();
      pendingAndroidToken = null;
    } else if ("serviceWorker" in navigator) {
      const scope = getDashboardScope();
      const registration = await navigator.serviceWorker.getRegistration(scope.href);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        if (hasCloudSession()) {
          const removed = await removeBrowserPushSubscription(subscription.endpoint);
          if (!removed.ok) throw new Error(removed.error);
        }
        await subscription.unsubscribe();
      }
    }

    setBackgroundPushOptIn(false);
    publish({
      enabled: false,
      busy: false,
      message: "اعلان پس‌زمینه برای این دستگاه غیرفعال شد.",
    });
  } catch (error) {
    publish({
      busy: false,
      message: error instanceof Error ? error.message : "غیرفعال‌سازی اعلان پس‌زمینه ناموفق بود.",
    });
  }
}

export async function revokeCurrentDevicePushSubscription(): Promise<void> {
  if (!hasCloudSession()) {
    setBackgroundPushOptIn(false);
    return;
  }

  try {
    if (isAndroidNativeRuntime()) {
      const plugin = await ensureNativePlugin();
      if (pendingAndroidToken) await removeAndroidPushToken(pendingAndroidToken);
      await plugin.unregister();
      pendingAndroidToken = null;
    } else if ("serviceWorker" in navigator) {
      const scope = getDashboardScope();
      const registration = await navigator.serviceWorker.getRegistration(scope.href);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await removeBrowserPushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
    }
  } finally {
    setBackgroundPushOptIn(false);
    publish({
      enabled: false,
      busy: false,
      message: "اشتراک اعلان این دستگاه از حساب کاربری خارج شد.",
    });
  }
}

export interface BackgroundNotificationsController extends BackgroundNotificationsSnapshot {
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

export function useBackgroundNotifications(): BackgroundNotificationsController {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    initializeBackgroundNotifications();
  }, []);

  return {
    ...state,
    enable: enableBackgroundNotifications,
    disable: disableBackgroundNotifications,
  };
}
