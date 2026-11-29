export interface CapacitorUpdaterBundle {
  id: string;
  version: string;
  status?: string;
}

export interface CapacitorUpdaterCurrentResult {
  bundle: CapacitorUpdaterBundle;
  native?: string;
}

export interface CapacitorUpdaterListResult {
  bundles: CapacitorUpdaterBundle[];
}

export interface CapacitorUpdaterDownloadEvent {
  percent: number;
}

export interface CapacitorPluginListenerHandle {
  remove: () => Promise<void>;
}

export interface CapacitorUpdaterPlugin {
  notifyAppReady: () => Promise<void>;
  current: () => Promise<CapacitorUpdaterCurrentResult>;
  list: () => Promise<CapacitorUpdaterListResult>;
  download: (options: {
    url: string;
    version: string;
    checksum?: string;
  }) => Promise<CapacitorUpdaterBundle>;
  set: (options: { id: string }) => Promise<void>;
  addListener: (
    eventName: "download",
    listenerFunc: (event: CapacitorUpdaterDownloadEvent) => void,
  ) => Promise<CapacitorPluginListenerHandle>;
}

interface CapacitorWindowRuntime {
  isNativePlatform?: () => boolean;
  isNative?: boolean;
  getPlatform?: () => string;
  Plugins?: {
    CapacitorUpdater?: CapacitorUpdaterPlugin;
  };
  registerPlugin?: <T>(pluginName: string) => T;
}

function getCapacitorRuntime(): CapacitorWindowRuntime | undefined {
  if (typeof window === "undefined") return undefined;

  return (window as Window & { Capacitor?: CapacitorWindowRuntime }).Capacitor;
}

export function isCapacitorNativeRuntime(): boolean {
  const capacitor = getCapacitorRuntime();
  if (!capacitor) return false;

  if (typeof capacitor.isNativePlatform === "function") return capacitor.isNativePlatform();
  if (typeof capacitor.isNative === "boolean") return capacitor.isNative;
  return typeof capacitor.getPlatform === "function" && capacitor.getPlatform() !== "web";
}

/**
 * Resolves the native CapacitorUpdater bridge injected by Capacitor's Android WebView
 * without bundling `@capgo/capacitor-updater` into browser/SSR builds.
 */
export async function getCapacitorUpdater(): Promise<CapacitorUpdaterPlugin> {
  const capacitor = getCapacitorRuntime();
  const plugin =
    capacitor?.Plugins?.CapacitorUpdater ??
    capacitor?.registerPlugin?.<CapacitorUpdaterPlugin>("CapacitorUpdater");

  if (!plugin || typeof plugin.current !== "function") {
    throw new Error("پلاگین به‌روزرسانی CapacitorUpdater در این محیط در دسترس نیست.");
  }

  return plugin;
}
