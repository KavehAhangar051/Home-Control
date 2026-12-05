import {
  type AndroidDiscoveredEspHost,
  type AndroidLocalNetworkInfo,
  AndroidRuntimePermissions,
  isAndroidNativeRuntime,
} from "./android-permissions";

export type { AndroidDiscoveredEspHost, AndroidLocalNetworkInfo };

/**
 * Reads the current Android Wi-Fi connectivity, IPv4 address, prefix length, and default gateway
 * without requesting location permissions.
 */
export async function getAndroidLocalNetworkInfo(): Promise<AndroidLocalNetworkInfo | null> {
  if (!isAndroidNativeRuntime()) return null;

  try {
    return await AndroidRuntimePermissions.getLocalNetworkInfo();
  } catch {
    return null;
  }
}

/**
 * Runs native Android NSD (`_ws._tcp`) mDNS service discovery to locate Achaemenid ESP32 nodes
 * on the active Wi-Fi LAN without relying on WebView `.local` resolution or MQTT.
 */
export async function discoverAndroidLocalEspHosts(
  timeoutMs = 2200,
): Promise<AndroidDiscoveredEspHost[]> {
  if (!isAndroidNativeRuntime()) return [];

  try {
    const result = await AndroidRuntimePermissions.discoverLocalEspHosts({ timeoutMs });

    return Array.isArray(result?.hosts) ? result.hosts : [];
  } catch {
    return [];
  }
}

/**
 * Subscribes to native Android Wi-Fi network change notifications (`networkChanged`).
 * Returns an unsubscribe handle safe to call from React/controller cleanups.
 */
export function subscribeAndroidNetworkChanges(
  listener: (info: AndroidLocalNetworkInfo) => void,
): () => void {
  if (!isAndroidNativeRuntime()) return () => {};

  let disposed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  void AndroidRuntimePermissions.addListener("networkChanged", listener)
    .then((registered: { remove: () => Promise<void> }) => {
      if (disposed) {
        void registered.remove();
      } else {
        handle = registered;
      }
    })
    .catch(() => {
      // Older native shells without networkChanged event support fall back to browser/visibility events.
    });

  return () => {
    disposed = true;

    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}

