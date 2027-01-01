import type { EspConfig } from "@/features/iot/services/config/types";

export interface CloudflareInitSyncDeps {
  maxAttempts?: number;
  configLocalCacheEnabled: boolean;
  isCloudflareEnabled: () => boolean;
  isOnline: () => boolean;
  isBypassed: () => boolean;
  reconcileRemote?: (config: EspConfig) => EspConfig;
  fetchConfig: (timeoutMs: number) => Promise<EspConfig | null>;
  /** Snapshot of locally owned config used to reject a remote read made stale by local edits. */
  getLocalConfigSignature?: () => string;
  isCurrentRequest?: () => boolean;
  readLocalCache: () => EspConfig | null;
  writeLocalCache: (config: EspConfig) => boolean;
  clearLocalCache: () => void;
  applyConfig: (config: EspConfig) => void;
  onWorkerUrlChange: (url: string) => void;
  onResetEmptyState: () => void;
  onSyncStatus: (loading: boolean, progress: number, message: string) => void;
  onBumpRemoteEpoch: () => void;
  onReady: () => void;
  onRemoteConfigApplied?: (cachePersisted: boolean | null) => void;
  onCacheRecovered?: () => void;
  onEmptyFallback?: () => void;
  sleep?: (ms: number) => Promise<void>;
  warn?: (tag: string, msg: string, cause?: unknown) => void;
  info?: (tag: string, msg: string, cause?: unknown) => void;
}

export type CloudflareInitSyncOutcome =
  | { kind: "remote_applied"; attempts: number }
  | { kind: "cache_recovered" }
  | { kind: "empty_fallback" }
  | { kind: "refresh_failed" }
  | { kind: "local_changes_preserved" }
  | { kind: "superseded" }
  | { kind: "aborted_by_bypass" };

export function executeBypassFallback(
  deps: Pick<
    CloudflareInitSyncDeps,
    | "configLocalCacheEnabled"
    | "readLocalCache"
    | "applyConfig"
    | "onResetEmptyState"
    | "onBumpRemoteEpoch"
    | "onSyncStatus"
    | "onReady"
    | "onCacheRecovered"
    | "onEmptyFallback"
    | "warn"
  >,
): "cache_recovered" | "empty_fallback" {
  if (deps.configLocalCacheEnabled) {
    const cachedConfig = deps.readLocalCache();

    if (cachedConfig && Array.isArray(cachedConfig.segments) && cachedConfig.layout) {
      deps.applyConfig(cachedConfig);
      deps.onBumpRemoteEpoch();
      deps.onSyncStatus(false, 100, "اتصال به سرور برقرار نیست؛ تنظیمات کش‌شده بارگذاری شد.");
      deps.onReady();
      deps.onCacheRecovered?.();
      deps.warn?.("ConfigSync", "Recovered configuration from optional local cache.");

      return "cache_recovered";
    }
  }

  deps.onResetEmptyState();
  deps.onBumpRemoteEpoch();
  deps.onSyncStatus(
    false,
    0,
    "تنظیمات از سرور دریافت نشد؛ داشبورد با گروه‌ها و قطعه‌های خالی آماده است.",
  );
  deps.onReady();
  deps.onEmptyFallback?.();
  deps.warn?.(
    "ConfigSync",
    "Cloud configuration unavailable; initialized empty groups and segments.",
  );

  return "empty_fallback";
}

function isValidCachedConfig(config: EspConfig | null): config is EspConfig {
  return Boolean(config && Array.isArray(config.segments) && config.layout);
}

export interface CloudflareInitSyncOptions {
  hydrateCache?: boolean;
  preserveCurrentStateOnFailure?: boolean;
  requestTimeoutMs?: number;
  silent?: boolean;
}

/**
 * Uses local configuration only as an instant/offline fallback; every successful Worker
 * response is authoritative and replaces the cached snapshot.
 */
export async function executeCloudflareInitSync(
  deps: CloudflareInitSyncDeps,
  options?: CloudflareInitSyncOptions,
): Promise<CloudflareInitSyncOutcome> {
  const maxAttempts = Math.max(1, deps.maxAttempts ?? 2);
  const hydrateCache = options?.hydrateCache ?? true;
  const preserveCurrentStateOnFailure = options?.preserveCurrentStateOnFailure ?? false;
  const firstAttemptTimeoutMs = options?.requestTimeoutMs ?? 7000;
  const silent = options?.silent ?? false;

  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let hasAppliedCache = false;
  let appliedCacheSignature: string | null = null;

  if (!deps.configLocalCacheEnabled) {
    deps.clearLocalCache();
  } else if (hydrateCache) {
    const cachedConfig = deps.readLocalCache();

    if (isValidCachedConfig(cachedConfig)) {
      appliedCacheSignature = JSON.stringify(cachedConfig);
      deps.applyConfig(cachedConfig);
      deps.onBumpRemoteEpoch();
      deps.onReady();
      hasAppliedCache = true;
      deps.info?.("ConfigSync", "Hydrated instant configuration from local SWR cache.", {
        segments: cachedConfig.segments.length,
        groups: cachedConfig.layout?.groups_order?.length ?? 0,
      });
    }
  }

  if (!deps.isCloudflareEnabled()) {
    deps.warn?.(
      "ConfigSync",
      "Cloudflare sync is inactive for the current authentication session; no Worker config will be applied.",
    );

    if (preserveCurrentStateOnFailure) {
      deps.onSyncStatus(
        false,
        0,
        "همگام‌سازی Cloudflare برای نشست فعلی فعال نیست؛ نسخه محلی حفظ شد.",
      );

      return { kind: "refresh_failed" };
    }

    if (hasAppliedCache) {
      deps.onSyncStatus(false, 100, "اتصال به سرور برقرار نیست؛ تنظیمات کش‌شده بارگذاری شد.");
      deps.onCacheRecovered?.();

      return { kind: "cache_recovered" };
    }

    return { kind: executeBypassFallback(deps) };
  }

  if (!deps.isOnline()) {
    deps.warn?.("ConfigSync", "Browser offline detected; bypassing remote configuration wait.");

    if (preserveCurrentStateOnFailure) {
      deps.onSyncStatus(false, 0, "اتصال اینترنت برقرار نیست؛ نسخه فعلی حفظ شد.");

      return { kind: "refresh_failed" };
    }

    if (hasAppliedCache) {
      deps.onSyncStatus(false, 100, "اتصال به سرور برقرار نیست؛ تنظیمات کش‌شده بارگذاری شد.");
      deps.onCacheRecovered?.();

      return { kind: "cache_recovered" };
    }

    return { kind: executeBypassFallback(deps) };
  }

  let attemptCount = 0;

  while (!deps.isBypassed() && attemptCount < maxAttempts) {
    attemptCount++;

    if (!silent) {
      deps.onSyncStatus(
        !hasAppliedCache && !preserveCurrentStateOnFailure,
        Math.min(25 + attemptCount * 35, 95),
        `در حال دریافت تنظیمات از سرور ابری (تلاش ${attemptCount} از ${maxAttempts})…`,
      );
    }

    try {
      const timeoutMs =
        attemptCount === 1 ? firstAttemptTimeoutMs : Math.max(firstAttemptTimeoutMs, 7000);
      const localSignatureBeforeFetch = deps.getLocalConfigSignature?.();
      let cfConfig = await deps.fetchConfig(timeoutMs);

      if (deps.isBypassed()) return { kind: "aborted_by_bypass" };

      if (deps.isCurrentRequest && !deps.isCurrentRequest()) return { kind: "superseded" };

      if (cfConfig && Array.isArray(cfConfig.segments) && cfConfig.layout) {
        const localConfigChangedDuringFetch =
          localSignatureBeforeFetch !== undefined &&
          deps.getLocalConfigSignature?.() !== localSignatureBeforeFetch;

        if (localConfigChangedDuringFetch) {
          deps.onSyncStatus(
            false,
            0,
            "درخواست همگام‌سازی با تغییر محلی هم‌زمان شد؛ تغییرات محلی حفظ شدند.",
          );

          if (!hasAppliedCache) deps.onReady();

          deps.info?.(
            "ConfigSync",
            "Discarded a stale remote snapshot after local config changed.",
          );

          return { kind: "local_changes_preserved" };
        }

        if (deps.isBypassed()) {
          return { kind: "aborted_by_bypass" };
        }

        if (cfConfig.worker_url) {
          deps.onWorkerUrlChange(cfConfig.worker_url);
        }

        if (deps.reconcileRemote) cfConfig = deps.reconcileRemote(cfConfig);

        const cachePersisted = deps.configLocalCacheEnabled ? deps.writeLocalCache(cfConfig) : null;

        const remoteMatchesAppliedCache =
          hasAppliedCache && appliedCacheSignature === JSON.stringify(cfConfig);

        // The Worker response is authoritative; when it is identical to the already-hydrated
        // cache, the remote confirmation needs no second Store application or epoch bump.
        if (!remoteMatchesAppliedCache) {
          deps.applyConfig(cfConfig);
          deps.onBumpRemoteEpoch();
        }

        if (!silent) {
          deps.onSyncStatus(
            false,
            100,
            cachePersisted === null
              ? "تنظیمات از سرور دریافت شد."
              : cachePersisted
                ? "تنظیمات از سرور دریافت شد و حافظه محلی همگام شد."
                : "تنظیمات از سرور دریافت شد؛ ذخیره در حافظه محلی ناموفق بود.",
          );
          deps.onRemoteConfigApplied?.(cachePersisted);
        }

        if (!hasAppliedCache) {
          deps.onReady();
        }

        deps.info?.("ConfigSync", "Authoritative Cloud configuration applied.", {
          segments: cfConfig.segments.length,
          groups: cfConfig.layout?.groups_order?.length ?? 0,
          replacedFallback: hasAppliedCache && !remoteMatchesAppliedCache,
        });

        return { kind: "remote_applied", attempts: attemptCount };
      }

      deps.warn?.("ConfigSync", "Cloudflare returned an invalid configuration payload.", {
        attempt: attemptCount,
      });
    } catch (error) {
      deps.warn?.("ConfigSync", "Cloud configuration request failed.", {
        attempt: attemptCount,
        reason: error instanceof Error ? error.message : String(error),
      });
    }

    if (deps.isBypassed()) {
      return { kind: "aborted_by_bypass" };
    }

    if (deps.isCurrentRequest && !deps.isCurrentRequest()) return { kind: "superseded" };

    if (attemptCount < maxAttempts) {
      if (!silent) {
        deps.onSyncStatus(
          !hasAppliedCache,
          Math.min(25 + attemptCount * 35, 95),
          "دریافت تنظیمات ناموفق بود؛ تلاش مجدد…",
        );
      }

      await sleep(250);
    }
  }

  if (deps.isBypassed()) {
    return { kind: "aborted_by_bypass" };
  }

  if (preserveCurrentStateOnFailure) {
    if (!silent) {
      deps.onSyncStatus(false, 0, "دریافت تنظیمات از سرور انجام نشد؛ نسخه فعلی حفظ شد.");
    }

    return { kind: "refresh_failed" };
  }

  if (hasAppliedCache || (hydrateCache && isValidCachedConfig(deps.readLocalCache()))) {
    deps.onSyncStatus(false, 100, "اتصال به سرور برقرار نیست؛ آخرین تنظیمات کش‌شده حفظ شد.");
    deps.onCacheRecovered?.();

    return { kind: "cache_recovered" };
  }

  return { kind: executeBypassFallback(deps) };
}

export type CloudflarePushDecision = "reset" | "baseline" | "noop" | "schedule";

/**
 * Pure transition rule deciding whether a config signature change should reset,
 * establish a baseline (after remote hydration), no-op, or schedule a push.
 */
export function evaluateCloudflarePushTransition(params: {
  isFullyReady: boolean;
  remoteSyncEpoch: number;
  lastRemoteEpoch: number;
  lastSyncedSignature: string | null;
  configSignature: string;
}): CloudflarePushDecision {
  if (!params.isFullyReady) return "reset";

  if (params.lastSyncedSignature === null || params.lastRemoteEpoch !== params.remoteSyncEpoch) {
    return "baseline";
  }

  if (params.lastSyncedSignature === params.configSignature) {
    return "noop";
  }

  return "schedule";
}
