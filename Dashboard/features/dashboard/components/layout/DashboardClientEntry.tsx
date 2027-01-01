"use client";

import { Suspense, useEffect } from "react";
import DashboardBootSkeleton from "@/components/DashboardBootSkeleton";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import DashboardShell from "@/features/dashboard/components/layout/DashboardShell";
import {
  DASHBOARD_PRESENTATION_RESTORED_EVENT,
  readSavedDisplayMode,
  useIoTStore,
  usePreferencesStore,
  WORKFLOWS_UPDATED_EVENT,
} from "@/features/iot";
import { hydrateLocalStorageVault } from "@/lib/localDb/indexedKv";

export default function DashboardClientEntry() {
  useEffect(() => {
    let cancelled = false;

    const warmSegmentIconPack = async () => {
      const { preloadSegmentIconPack } = await import("@/features/iot/public/preloadSegmentIconPack");

      if (!cancelled) {
        const state = usePreferencesStore.getState();

        preloadSegmentIconPack(state.dashboardIconStyle, state.dashboardIconVariant);
      }
    };

    void warmSegmentIconPack().catch(() => undefined);

    const unsubscribeIconPack = usePreferencesStore.subscribe((state, previousState) => {
      if (
        state.dashboardIconStyle !== previousState.dashboardIconStyle ||
        state.dashboardIconVariant !== previousState.dashboardIconVariant
      ) {
        void warmSegmentIconPack().catch(() => undefined);
      }
    });

    return () => {
      cancelled = true;
      unsubscribeIconPack();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void hydrateLocalStorageVault().then(async (summary) => {
      if (cancelled) return;

      if (summary.hydratedCount > 0 || summary.recoveredFromOpfsCount > 0) {
        await usePreferencesStore.persist.rehydrate();

        if (cancelled) return;

        const nextMode = readSavedDisplayMode();

        if (useIoTStore.getState().workspaceDisplayMode !== nextMode) {
          useIoTStore.setState({ workspaceDisplayMode: nextMode });
        }

        window.dispatchEvent(new CustomEvent(WORKFLOWS_UPDATED_EVENT));
        window.dispatchEvent(new CustomEvent(DASHBOARD_PRESENTATION_RESTORED_EVENT));
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <ErrorBoundary
      fallbackTitle="خطا در بارگذاری پوسته داشبورد"
      fallbackDescription="بخشی از فایل‌های برنامه بارگذاری نشد. روی دکمه تلاش مجدد کلیک کن تا صفحه دوباره بارگذاری شود."
      onReset={() => window.location.reload()}
    >
      <Suspense fallback={<DashboardBootSkeleton />}>
        <DashboardShell />
      </Suspense>
    </ErrorBoundary>
  );
}
