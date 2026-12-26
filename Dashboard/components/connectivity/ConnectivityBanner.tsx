"use client";

import { useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Globe,
  Monitor,
  RefreshCw,
  WifiOff,
} from "@/components/ui/dashboard-direct-icons";
import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { useAuthStore } from "@/features/auth";
import {
  getCloudflareWorkerUrl,
  subscribeCloudflareWorkerUrl,
  useMediaQuery,
} from "@/features/iot";
import {
  getPlatformBehaviorGuide,
  resolveConnectivitySnapshot,
} from "@/lib/connectivity/networkPolicy";
import { useOnlineStatus } from "@/lib/hooks/use-pwa";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";

const getServerWorkerUrl = () => "";

export function ConnectivityBanner() {
  const isOnline = useOnlineStatus();
  const isMobileViewport = useMediaQuery("(max-width: 767px)");
  const isMobile = isCapacitorNativePlatform() || isMobileViewport;

  const savedWorkerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrl,
  );

  const session = useAuthStore((s) => s.session);
  const status = useAuthStore((s) => s.status);
  const switchToCloudflareAuth = useAuthStore((s) => s.switchToCloudflareAuth);
  const initializeAuthStatus = useAuthStore((s) => s.initializeAuthStatus);

  const [showGuide, setShowGuide] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const isLocalOnly = Boolean(session?.localOnly || status?.localOnly);
  const isOfflineFallback = Boolean(status?.offlineFallback);
  const hasWorkerUrl = Boolean(savedWorkerUrl.trim());

  const snapshot = resolveConnectivitySnapshot({
    isOnline,
    hasWorkerUrl,
    isMobile,
    isLocalOnly,
    isOfflineFallback,
    workerReachable: status?.backend === "cloudflare" ? true : null,
  });

  const handleSyncClick = async () => {
    setIsSyncing(true);
    try {
      if (isLocalOnly && hasWorkerUrl) {
        await switchToCloudflareAuth();
      } else {
        await initializeAuthStatus();
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const guideRows = getPlatformBehaviorGuide();

  return (
    <section
      dir="rtl"
      aria-label="وضعیت اتصال محلی و گلوبال"
      className={`mx-auto w-full max-w-6xl rounded-2xl border px-3.5 py-2.5 text-xs transition-colors ${
        snapshot.isWarningTone
          ? "border-warning/35 bg-warning/10 text-text-primary"
          : snapshot.mode === "global_reconnected_ready"
            ? "border-accent3/35 bg-accent3/10 text-text-primary"
            : "border-border-color bg-card-bg/85 text-text-secondary"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {!isOnline || snapshot.isWarningTone ? (
            <WifiOff className="size-4 shrink-0 text-warning" aria-hidden="true" />
          ) : snapshot.mode === "global_online" ? (
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Globe className="size-4 shrink-0 text-accent3" aria-hidden="true" />
          )}

          <div className="min-w-0">
            <span className="font-semibold text-text-primary">{snapshot.badgeLabel}</span>
            <span className="mx-1.5 text-text-muted">·</span>
            <span className="text-text-muted">{snapshot.platformLabel}</span>
            {snapshot.mode === "global_reconnected_ready" && (
              <span className="ms-2 text-text-primary/85">{snapshot.title}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {snapshot.recommendedAction === "sync_global" && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void handleSyncClick()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-primary px-3 py-1 text-xs font-medium text-primary-foreground transition-opacity disabled:opacity-60"
            >
              <RefreshCw
                className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{isSyncing ? "در حال بررسی…" : "همگام‌سازی با سرور"}</span>
            </button>
          )}

          <button
            type="button"
            aria-expanded={showGuide}
            onClick={() => setShowGuide((prev) => !prev)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-color bg-bg-main px-2.5 py-1 text-xs font-medium text-text-primary/85 hover:bg-card-hover-bg"
          >
            <span>راهنمای آفلاین و آنلاین</span>
            <ChevronDown
              className={`size-3.5 transition-transform ${showGuide ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {showGuide && (
        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border-color/70 pt-3 sm:grid-cols-2">
          {guideRows.map((row) => {
            const Icon = row.platform === "mobile" ? Smartphone : Monitor;
            const isCurrent = row.platform === snapshot.platform;
            return (
              <div
                key={row.platform}
                className={`rounded-xl border p-3 leading-6 ${
                  isCurrent ? "border-accent3/40 bg-accent3/5" : "border-border-color bg-bg-main/70"
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-text-primary">
                  <Icon className="size-3.5 text-accent3" aria-hidden="true" />
                  <span>{row.title}</span>
                  {isCurrent && (
                    <span className="ms-auto text-micro font-normal text-accent3">دستگاه فعلی</span>
                  )}
                </div>
                <p className="text-micro text-text-secondary">
                  <strong className="text-text-primary">وقتی اینترنت قطع است:</strong>{" "}
                  {row.offlineBehavior}
                </p>
                <p className="mt-1 text-micro text-text-secondary">
                  <strong className="text-text-primary">وقتی اینترنت وصل شد:</strong>{" "}
                  {row.reconnectBehavior}
                </p>
              </div>
            );
          })}
          <p className="text-micro leading-5 text-text-muted sm:col-span-2">
            {snapshot.description}
          </p>
        </div>
      )}
    </section>
  );
}
