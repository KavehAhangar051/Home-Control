type WindowWithCapacitor = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
};

function readCapacitorBridge(): WindowWithCapacitor["Capacitor"] | undefined {
  if (typeof window === "undefined") return undefined;

  // SAFETY: Capacitor injects this typed bridge into its own Android/iOS WebView.
  return (window as WindowWithCapacitor).Capacitor;
}

/**
 * Lightweight, zero-dependency Capacitor native platform detector.
 * Reads the bridge injected synchronously by Capacitor's Android/iOS WebView
 * so web/PWA entry routes never pull `@capacitor/core` into the initial JS graph.
 */
export function isCapacitorNativePlatform(): boolean {
  const capacitor = readCapacitorBridge();

  try {
    const nativeResult = capacitor?.isNativePlatform?.();

    if (nativeResult === true) return true;

    if (nativeResult === false) return false;
  } catch {
    return false;
  }

  const platform = getCapacitorPlatform();

  return platform === "android" || platform === "ios";
}

export function getCapacitorPlatform(): string {
  const capacitor = readCapacitorBridge();

  try {
    const platform = capacitor?.getPlatform?.();

    return platform ?? "web";
  } catch {
    return "web";
  }
}
