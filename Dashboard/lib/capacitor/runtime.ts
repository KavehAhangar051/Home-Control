type WindowWithCapacitor = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
};

/**
 * Lightweight, zero-dependency Capacitor native platform detector.
 * Reads the bridge injected synchronously by Capacitor's Android/iOS WebView
 * so web/PWA entry routes never pull `@capacitor/core` into the initial JS graph.
 */
export function isCapacitorNativePlatform(): boolean {
  if (typeof window === "undefined") return false;

  const capacitor = (window as WindowWithCapacitor).Capacitor;

  if (typeof capacitor?.isNativePlatform === "function") {
    try {
      return capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }

  const platform = getCapacitorPlatform();

  return platform === "android" || platform === "ios";
}

export function getCapacitorPlatform(): string {
  if (typeof window === "undefined") return "web";

  const capacitor = (window as WindowWithCapacitor).Capacitor;

  if (typeof capacitor?.getPlatform === "function") {
    try {
      return capacitor.getPlatform();
    } catch {
      return "web";
    }
  }

  return "web";
}
