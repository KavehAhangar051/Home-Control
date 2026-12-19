"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { resetOfflineWorkspace, useIoTStore } from "@/features/iot/hooks/useIoTStore";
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
} from "@/features/iot/services/cloudflare";
import type { EspConfig } from "@/features/iot/services/config/types";
import { cancelIdleStorageWrite } from "@/lib/asyncScheduler";
import {
  readVoiceJournal,
  reconcileVoiceCommands,
  voiceScope,
} from "../../services/voiceCommandJournal";
import {
  applyPendingSegmentRules,
  readSegmentRuleJournal,
  reconcileSegmentRules,
} from "../../services/segmentRuleJournal";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { debugLog } from "@/lib/debug";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import {
  hydrateLocalStorageVault,
  readKvSync,
  removeKv,
  writeKvSync,
} from "@/lib/localDb/indexedKv";
import { useBridgeAuthUser } from "../useBridgeAuthUser";
import { buildEspConfig, persistStoreConfigToCloudflare } from "./core/buildEspConfig";

import {
  type CloudflareInitSyncOptions,
  executeBypassFallback,
  executeCloudflareInitSync,
} from "./core/cloudflareSyncCoordinator";

export const REFRESH_CLOUDFLARE_CONFIG_EVENT = "home-control:refresh-cloudflare-config";

export interface RefreshCloudflareConfigEventDetail {
  resolve?: (success: boolean) => void;
  clearCacheBeforeFetch?: boolean;
  silent?: boolean;
}

type RefreshConfigEvent = CustomEvent<RefreshCloudflareConfigEventDetail | null | undefined>;

const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;
const AUTOMATION_POST_FIRE_REFRESH_GRACE_MS = 1500;
const MAX_SINGLE_TIMER_MS = 24 * 60 * 60 * 1000;

function computeNextFiniteAutomationTrigger(
  automations: ReturnType<typeof useIoTStore.getState>["automations"],
  nowMs: number,
): { id: string; ts: number } | null {
  let earliest: { id: string; ts: number } | null = null;

  for (const auto of automations) {
    const repeatCount = auto.repeatCount ?? null;

    if (!auto.enabled || repeatCount === null || repeatCount <= 0) {
      continue;
    }

    let candidateTs: number | null = null;

    const targetTimestamp = auto.targetTimestamp ?? null;

    if (targetTimestamp !== null && Number.isFinite(targetTimestamp) && targetTimestamp > 0) {
      candidateTs = targetTimestamp;
    } else if (!auto.intervalMinutes && auto.time.trim()) {
      const parts = auto.time.trim().split(":").map(Number);
      const hours = parts[0];
      const minutes = parts[1];
      const seconds = Number.isFinite(parts[2]) ? parts[2] : 0;

      if (
        Number.isInteger(hours) &&
        Number.isInteger(minutes) &&
        hours >= 0 &&
        hours <= 23 &&
        minutes >= 0 &&
        minutes <= 59
      ) {
        const nowTehranMs = nowMs + TEHRAN_OFFSET_MS;
        const nowTehran = new Date(nowTehranMs);

        const days =
          Array.isArray(auto.days) && auto.days.length > 0 ? auto.days : [nowTehran.getUTCDay()];

        let bestDelay = Number.POSITIVE_INFINITY;

        for (const day of days) {
          if (!Number.isInteger(day) || day < 0 || day > 6) continue;

          let dayDiff = day - nowTehran.getUTCDay();

          if (dayDiff < 0) dayDiff += 7;

          const candidate = new Date(nowTehranMs);
          candidate.setUTCDate(candidate.getUTCDate() + dayDiff);
          candidate.setUTCHours(hours, minutes, Math.min(59, Math.max(0, seconds)), 0);

          if (dayDiff === 0 && candidate.getTime() <= nowTehranMs) {
            candidate.setUTCDate(candidate.getUTCDate() + 7);
          }

          const delay = candidate.getTime() - nowTehranMs;

          if (delay < bestDelay) bestDelay = delay;
        }

        if (Number.isFinite(bestDelay)) {
          candidateTs = nowMs + bestDelay;
        }
      }
    }

    if (candidateTs !== null && (earliest === null || candidateTs < earliest.ts)) {
      earliest = { id: auto.id, ts: candidateTs };
    }
  }

  return earliest;
}

function isRefreshConfigEvent(event: Event): event is RefreshConfigEvent {
  if (!(event instanceof CustomEvent)) return false;

  const detail: unknown = event.detail;

  if (detail === null || detail === undefined) return true;

  if (typeof detail !== "object") return false;

  if ("clearCacheBeforeFetch" in detail && typeof detail.clearCacheBeforeFetch !== "boolean") {
    return false;
  }

  if ("silent" in detail && typeof detail.silent !== "boolean") {
    return false;
  }

  if ("resolve" in detail && typeof detail.resolve !== "function") return false;

  return true;
}

const getServerWorkerUrlSnapshot = () => "";

function isCloudflareAuthEnabled(): boolean {
  return isCloudflareEnabled() && getActiveAuthBackend() === "cloudflare";
}

interface UseCloudflareInitProps {
  mounted: boolean;
  handleApplyEspConfig: (config: EspConfig) => void;
}

export function useCloudflareInit({ handleApplyEspConfig }: UseCloudflareInitProps) {
  const setSyncStatus = useIoTStore((state) => state.setSyncStatus);
  const automations = useIoTStore((state) => state.automations);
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
  const syncGenerationRef = useRef(0);
  const triggeredAutoRefreshKeysRef = useRef<Set<string>>(new Set());
  const lastSilentVisibilityRefreshRef = useRef(0);

  const handleWorkerUrlChange = useCallback((url: string) => {
    setCloudflareWorkerUrl(url);
  }, []);

  const clearLocalCache = useCallback(() => {
    if (globalThis.window === undefined) return;

    cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);
    void removeKv(STORAGE_KEYS.CACHED_ESP_CONFIG);
  }, []);

  const readLocalCache = useCallback((): EspConfig | null => {
    if (globalThis.window === undefined) return null;

    const activeUser = getActiveAuthUserSnapshot();

    if (!activeUser) return null;

    try {
      const cached = readKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG);

      if (!cached) return null;

      // SAFETY: cached_esp_config holds serialized EspConfig structure
      const parsed = JSON.parse(cached) as EspConfig;
      const activeUrl = getCloudflareWorkerUrl();

      if (!activeUser.localOnly && activeUrl && parsed.worker_url) {
        const cachedWorkerUrl = normalizeCloudflareWorkerUrl(parsed.worker_url);

        if (cachedWorkerUrl && cachedWorkerUrl !== activeUrl) {
          return null;
        }
      }

      return {
        ...parsed,
        segments: applyPendingSegmentRules(parsed.segments),
        voiceCommands: readVoiceJournal()?.commands ?? parsed.voiceCommands,
      };
    } catch (error) {
      debugLog.error("ConfigSync", "Could not read optional configuration cache.", error);

      return null;
    }
  }, []);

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

    if (!isFullyReady && isCloudflareAuthEnabled()) {
      setIsCheckingCloudConfig(true);
    }
  }, [activeBridgeUserId, isFullyReady]);

  const handleBypassSync = useCallback(() => {
    bypassedRef.current = true;
    executeBypassFallback({
      configLocalCacheEnabled: FEATURE_FLAGS.configLocalCache,
      readLocalCache,
      applyConfig: handleApplyEspConfig,
      onResetEmptyState: resetOfflineWorkspace,
      onBumpRemoteEpoch: bumpRemoteEpoch,
      onSyncStatus: setSyncStatus,
      onReady: markReady,
      onCacheRecovered: () => {
        if (!isCloudflareAuthEnabled()) return;

        useIoTStore
          .getState()
          .showToast("تنظیمات از حافظه محلی بارگذاری شد؛ دریافت از سرور انجام نشد.", "error");
      },
      onEmptyFallback: () => {
        if (!isCloudflareAuthEnabled()) return;

        useIoTStore
          .getState()
          .showToast(
            "تنظیمات از سرور یا حافظه محلی در دسترس نیست؛ داشبورد با وضعیت خالی باز شد.",
            "error",
          );
      },
      warn: debugLog.warn,
    });
  }, [bumpRemoteEpoch, handleApplyEspConfig, markReady, readLocalCache, setSyncStatus]);

  const initCloudflareSync = useCallback(
    async (options?: CloudflareInitSyncOptions) => {
      bypassedRef.current = false;
      const requestGeneration = ++syncGenerationRef.current;
      await hydrateLocalStorageVault();

      const scope = voiceScope();

      const outcome = await executeCloudflareInitSync(
        {
          configLocalCacheEnabled: FEATURE_FLAGS.configLocalCache,
          isCloudflareEnabled: isCloudflareAuthEnabled,
          isOnline: () => globalThis.navigator?.onLine !== false,
          isBypassed: () => bypassedRef.current,
          fetchConfig: (timeoutMs) => fetchConfigFromCloudflare({ timeoutMs, retryAttempts: 1 }),
          getLocalConfigSignature: () => JSON.stringify(buildEspConfig(useIoTStore.getState())),
          isCurrentRequest: () =>
            requestGeneration === syncGenerationRef.current && scope === voiceScope(),
          reconcileRemote: (config) => ({
            ...config,
            segments: reconcileSegmentRules(config.segments),
            voiceCommands: reconcileVoiceCommands(config.voiceCommands),
          }),
          readLocalCache,
          writeLocalCache: (cfConfig) => {
            if (globalThis.window === undefined) return false;

            cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);

            try {
              // writeKvSync updates the in-memory mirror atomically and persists asynchronously to IndexedDB + OPFS.
              void writeKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG, JSON.stringify(cfConfig));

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
            if (!isCloudflareAuthEnabled()) return;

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
          onResetEmptyState: resetOfflineWorkspace,
          onSyncStatus: setSyncStatus,
          onBumpRemoteEpoch: bumpRemoteEpoch,
          onReady: markReady,
          warn: debugLog.warn,
          info: debugLog.info,
        },
        options,
      );

      const user = getActiveAuthUserSnapshot();

      const hasPendingVoice = Boolean(readVoiceJournal()?.pending.length);

      const hasPendingRules =
        !options?.silent &&
        Object.keys(readSegmentRuleJournal()?.rules ?? {}).length > 0;

      if (
        outcome.kind === "remote_applied" &&
        requestGeneration === syncGenerationRef.current &&
        scope === voiceScope() &&
        user &&
        canBridgeUserEditHardwareConfig(user) &&
        (hasPendingVoice || hasPendingRules)
      ) {
        const state = useIoTStore.getState();

        if (state.manualSaveMode) {
          if (hasPendingVoice || state.unsavedChangesCount === 0) {
            state.incrementUnsavedChanges();
          }
        } else {
          await persistStoreConfigToCloudflare();
        }
      }

      return outcome;
    },
    [
      bumpRemoteEpoch,
      clearLocalCache,
      handleApplyEspConfig,
      handleWorkerUrlChange,
      markReady,
      readLocalCache,
      setSyncStatus,
    ],
  );

  useEffect(() => {
    const handleManualRefresh = (event: Event) => {
      if (!isRefreshConfigEvent(event)) return;

      const refreshEvent = event;
      const isSilent = refreshEvent.detail?.silent === true;

      if (!getActiveAuthUserSnapshot()) {
        refreshEvent.detail?.resolve?.(false);

        return;
      }

      if (isSilent && useIoTStore.getState().unsavedChangesCount > 0) {
        refreshEvent.detail?.resolve?.(false);

        return;
      }

      if (!isSilent) {
        resetCloudflareCircuitBreaker();
      }

      if (refreshEvent.detail?.clearCacheBeforeFetch) {
        clearLocalCache();
      }

      void initCloudflareSync({
        hydrateCache: false,
        preserveCurrentStateOnFailure: true,
        requestTimeoutMs: 8000,
        silent: isSilent,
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

  // Keep finite-repeat automations and one-shot timers synchronized with the Worker
  // after they execute so exhausted entries disappear without a manual reload.
  useEffect(() => {
    if (!isFullyReady || !activeBridgeUserId || !isCloudflareAuthEnabled()) return;

    const nowMs = Date.now();
    const nextTrigger = computeNextFiniteAutomationTrigger(automations, nowMs);

    if (!nextTrigger) return;

    const triggerKey = `${nextTrigger.id}:${nextTrigger.ts}`;
    const delayMs = nextTrigger.ts - nowMs + AUTOMATION_POST_FIRE_REFRESH_GRACE_MS;

    let timerId: number | undefined;

    const dispatchSilentRefresh = () => {
      if (
        !isCloudflareAuthEnabled() ||
        globalThis.navigator?.onLine === false ||
        useIoTStore.getState().unsavedChangesCount > 0
      ) {
        return;
      }

      window.dispatchEvent(
        new CustomEvent<RefreshCloudflareConfigEventDetail>(REFRESH_CLOUDFLARE_CONFIG_EVENT, {
          detail: { silent: true },
        }),
      );
    };

    if (delayMs <= 0) {
      if (!triggeredAutoRefreshKeysRef.current.has(triggerKey)) {
        triggeredAutoRefreshKeysRef.current.add(triggerKey);
        timerId = window.setTimeout(dispatchSilentRefresh, 250);
      }
    } else if (delayMs <= MAX_SINGLE_TIMER_MS) {
      timerId = window.setTimeout(() => {
        triggeredAutoRefreshKeysRef.current.add(triggerKey);
        dispatchSilentRefresh();
      }, delayMs);
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();

      if (now - lastSilentVisibilityRefreshRef.current < 2000) return;
      lastSilentVisibilityRefreshRef.current = now;
      dispatchSilentRefresh();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeBridgeUserId, automations, isFullyReady]);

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
