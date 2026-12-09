"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  CLOUDFLARE_WORKER_URL_STORAGE_KEY,
  fetchConfigFromCloudflare,
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  normalizeCloudflareWorkerUrl,
  resetCloudflareCircuitBreaker,
  setCloudflareWorkerUrl,
  subscribeCloudflareWorkerUrl,
  syncCloudflareWorkerUrlFromStorage,
} from "@/features/iot/services/cloudflareService";
import type { EspConfig } from "@/features/iot/services/esp32Config";
import { cancelIdleStorageWrite } from "@/lib/asyncScheduler";
import { getActiveAuthUserSnapshot } from "@/lib/authSessionBridge";
import { debugLog } from "@/lib/debug";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { useBridgeAuthUser } from "../useBridgeAuthUser";

import {
  type CloudflareInitSyncOptions,
  executeBypassFallback,
  executeCloudflareInitSync,
} from "./core/cloudflareSyncCoordinator";

export const REFRESH_CLOUDFLARE_CONFIG_EVENT = "home-control:refresh-cloudflare-config";

export interface RefreshCloudflareConfigEventDetail {
  resolve?: (success: boolean) => void;
  clearCacheBeforeFetch?: boolean;
}

type RefreshConfigEvent = CustomEvent<RefreshCloudflareConfigEventDetail | null | undefined>;

function isRefreshConfigEvent(event: Event): event is RefreshConfigEvent {
  if (!(event instanceof CustomEvent)) return false;

  const detail: unknown = event.detail;

  if (detail === null || detail === undefined) return true;

  if (typeof detail !== "object") return false;

  if ("clearCacheBeforeFetch" in detail && typeof detail.clearCacheBeforeFetch !== "boolean") {
    return false;
  }

  if ("resolve" in detail && typeof detail.resolve !== "function") return false;

  return true;
}

const getServerWorkerUrlSnapshot = () => "";

interface UseCloudflareInitProps {
  mounted: boolean;
  handleApplyEspConfig: (config: EspConfig) => void;
}

export function useCloudflareInit({ handleApplyEspConfig }: UseCloudflareInitProps) {
  const setSegments = useIoTStore((state) => state.setSegments);
  const setCompositeDevices = useIoTStore((state) => state.setCompositeDevices);
  const setSyncStatus = useIoTStore((state) => state.setSyncStatus);
  const [isFullyReady, setIsFullyReady] = useState(false);
  const [isCheckingCloudConfig, setIsCheckingCloudConfig] = useState(false);
  const [remoteSyncEpoch, setRemoteSyncEpoch] = useState(0);

  const workerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrlSnapshot,
  );
  const bridgeUser = useBridgeAuthUser();
  const activeBridgeUserId = bridgeUser?.id ?? null;

  const bypassedRef = useRef(false);

  const handleWorkerUrlChange = useCallback((url: string) => {
    setCloudflareWorkerUrl(url);
  }, []);

  const clearLocalCache = useCallback(() => {
    if (globalThis.window === undefined) return;

    cancelIdleStorageWrite("cached_esp_config");

    try {
      localStorage.removeItem("cached_esp_config");
    } catch (error) {
      debugLog.warn("ConfigSync", "Could not clear the configuration cache.", error);
    }
  }, []);

  const readLocalCache = useCallback((): EspConfig | null => {
    if (globalThis.window === undefined) return null;

    if (!getActiveAuthUserSnapshot()) return null;

    try {
      const cached = localStorage.getItem("cached_esp_config");

      if (!cached) return null;

      // SAFETY: cached_esp_config holds serialized EspConfig structure
      const parsed = JSON.parse(cached) as EspConfig;
      const activeUrl = getCloudflareWorkerUrl();

      if (activeUrl && parsed.worker_url) {
        const cachedWorkerUrl = normalizeCloudflareWorkerUrl(parsed.worker_url);

        if (cachedWorkerUrl && cachedWorkerUrl !== activeUrl) {
          return null;
        }
      }

      return parsed;
    } catch (error) {
      debugLog.error("ConfigSync", "Could not read optional configuration cache.", error);

      return null;
    }
  }, []);

  const resetEmptyState = useCallback(() => {
    // Only shared hardware configuration is reset here. Browser-local layout
    // and appearance must survive a temporary Cloudflare/network failure.
    setSegments([]);
    setCompositeDevices([]);
  }, [setCompositeDevices, setSegments]);

  const bumpRemoteEpoch = useCallback(() => {
    setRemoteSyncEpoch((prev) => prev + 1);
  }, []);

  const markReady = useCallback(() => {
    setIsFullyReady(true);
    setIsCheckingCloudConfig(false);
  }, []);

  useLayoutEffect(() => {
    if (!activeBridgeUserId) {
      setIsFullyReady(false);
      setIsCheckingCloudConfig(false);

      return;
    }

    if (!isFullyReady && isCloudflareEnabled()) {
      setIsCheckingCloudConfig(true);
    }
  }, [activeBridgeUserId, isFullyReady]);

  const handleBypassSync = useCallback(() => {
    bypassedRef.current = true;
    executeBypassFallback({
      configLocalCacheEnabled: FEATURE_FLAGS.configLocalCache,
      readLocalCache,
      applyConfig: handleApplyEspConfig,
      onResetEmptyState: resetEmptyState,
      onBumpRemoteEpoch: bumpRemoteEpoch,
      onSyncStatus: setSyncStatus,
      onReady: markReady,
      onCacheRecovered: () => {
        useIoTStore
          .getState()
          .showToast("تنظیمات از حافظه محلی بارگذاری شد؛ دریافت از سرور انجام نشد.", "error");
      },
      onEmptyFallback: () => {
        useIoTStore
          .getState()
          .showToast(
            "تنظیمات از سرور یا حافظه محلی در دسترس نیست؛ داشبورد با وضعیت خالی باز شد.",
            "error",
          );
      },
      warn: debugLog.warn,
    });
  }, [
    bumpRemoteEpoch,
    handleApplyEspConfig,
    markReady,
    readLocalCache,
    resetEmptyState,
    setSyncStatus,
  ]);

  const initCloudflareSync = useCallback(
    async (options?: CloudflareInitSyncOptions) => {
      bypassedRef.current = false;

      return executeCloudflareInitSync(
        {
          configLocalCacheEnabled: FEATURE_FLAGS.configLocalCache,
          isCloudflareEnabled,
          isOnline: () => globalThis.navigator?.onLine !== false,
          isBypassed: () => bypassedRef.current,
          fetchConfig: (timeoutMs) => fetchConfigFromCloudflare({ timeoutMs, retryAttempts: 1 }),
          readLocalCache,
          writeLocalCache: (cfConfig) => {
            if (globalThis.window === undefined) return false;

            cancelIdleStorageWrite("cached_esp_config");

            try {
              // setItem replaces the existing value atomically; do not remove the last
              // known-good snapshot before the new serialized config is ready.
              localStorage.setItem("cached_esp_config", JSON.stringify(cfConfig));

              return true;
            } catch (error) {
              debugLog.error("ConfigSync", "Could not replace configuration cache.", error);

              return false;
            }
          },
          onRemoteConfigApplied: (cachePersisted) => {
            useIoTStore
              .getState()
              .showToast(
                cachePersisted === null
                  ? "تنظیمات از سرور دریافت شد."
                  : cachePersisted
                    ? "تنظیمات از سرور دریافت شد و حافظه محلی همگام شد."
                    : "تنظیمات از سرور دریافت شد؛ ذخیره در حافظه محلی ناموفق بود.",
                cachePersisted === false ? "error" : "success",
              );
          },
          onCacheRecovered: () => {
            useIoTStore
              .getState()
              .showToast("تنظیمات از حافظه محلی بارگذاری شد؛ دریافت از سرور انجام نشد.", "error");
          },
          onEmptyFallback: () => {
            if (!isCloudflareEnabled()) return;

            useIoTStore
              .getState()
              .showToast(
                "تنظیمات از سرور یا حافظه محلی در دسترس نیست؛ داشبورد با وضعیت خالی باز شد.",
                "error",
              );
          },
          clearLocalCache,
          applyConfig: handleApplyEspConfig,
          onWorkerUrlChange: handleWorkerUrlChange,
          onResetEmptyState: resetEmptyState,
          onSyncStatus: setSyncStatus,
          onBumpRemoteEpoch: bumpRemoteEpoch,
          onReady: markReady,
          warn: debugLog.warn,
          info: debugLog.info,
        },
        options,
      );
    },
    [
      bumpRemoteEpoch,
      clearLocalCache,
      handleApplyEspConfig,
      handleWorkerUrlChange,
      markReady,
      readLocalCache,
      resetEmptyState,
      setSyncStatus,
    ],
  );

  useEffect(() => {
    const handleManualRefresh = (event: Event) => {
      if (!isRefreshConfigEvent(event)) return;

      const refreshEvent = event;

      if (!getActiveAuthUserSnapshot()) {
        refreshEvent.detail?.resolve?.(false);

        return;
      }

      resetCloudflareCircuitBreaker();

      if (refreshEvent.detail?.clearCacheBeforeFetch) {
        clearLocalCache();
      }

      void initCloudflareSync({
        hydrateCache: false,
        preserveCurrentStateOnFailure: true,
        requestTimeoutMs: 8000,
      })
        .then((outcome) => refreshEvent.detail?.resolve?.(outcome.kind === "remote_applied"))
        .catch(() => refreshEvent.detail?.resolve?.(false));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === CLOUDFLARE_WORKER_URL_STORAGE_KEY) {
        syncCloudflareWorkerUrlFromStorage();
      }
    };

    window.addEventListener(REFRESH_CLOUDFLARE_CONFIG_EVENT, handleManualRefresh);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(REFRESH_CLOUDFLARE_CONFIG_EVENT, handleManualRefresh);
      window.removeEventListener("storage", handleStorage);
    };
  }, [clearLocalCache, initCloudflareSync]);

  useEffect(() => {
    if (!activeBridgeUserId) {
      return;
    }

    let cancelled = false;

    void Promise.resolve()
      .then(() => {
        if (!cancelled) {
          return initCloudflareSync();
        }
      })
      .catch((error) => {
        debugLog.error("ConfigSync", "Unexpected initialization failure; falling back.", error);

        if (!cancelled) {
          handleBypassSync();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeBridgeUserId, handleBypassSync, initCloudflareSync]);

  return {
    isFullyReady,
    isCheckingCloudConfig,
    setIsFullyReady,
    remoteSyncEpoch,
    handleBypassSync,
    workerUrl,
    setWorkerUrl: handleWorkerUrlChange,
    handleRetrySync: initCloudflareSync,
  };
}
