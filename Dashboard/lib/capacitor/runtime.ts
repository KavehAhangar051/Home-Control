type CapacitorPlatform = "android" | "ios" | "web";

type WindowWithCapacitor = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    isNative?: boolean;
    getPlatform?: () => string;
  };
};

function readCapacitorBridge(): WindowWithCapacitor["Capacitor"] | undefined {
  if (typeof window === "undefined") return undefined;

  // SAFETY: Capacitor injects this typed bridge into its own Android/iOS WebView.
  return (window as WindowWithCapacitor).Capacitor;
}

/**
 * Returns the normalized Capacitor platform without importing @capacitor/core.
 * Unknown values and server/browser contexts resolve to "web".
 */
export function getCapacitorPlatform(): CapacitorPlatform {
  try {
    const platform = readCapacitorBridge()?.getPlatform?.();

    if (platform === "android" || platform === "ios") return platform;
  } catch {
    return "web";
  }

  return "web";
}

/**
 * Lightweight, zero-dependency native detector.
 * The older boolean bridge remains a fallback when isNativePlatform() is absent.
 */
export function isCapacitorNativePlatform(): boolean {
  const capacitor = readCapacitorBridge();

  try {
    const nativeResult = capacitor?.isNativePlatform?.();

    if (nativeResult === true || nativeResult === false) return nativeResult;

    if (capacitor?.isNative === true || capacitor?.isNative === false) return capacitor.isNative;
  } catch {
    return false;
  }

  return getCapacitorPlatform() !== "web";
}

export function isAndroidNativePlatform(): boolean {
  return isCapacitorNativePlatform() && getCapacitorPlatform() === "android";
}

export function isIosNativePlatform(): boolean {
  return isCapacitorNativePlatform() && getCapacitorPlatform() === "ios";
}
