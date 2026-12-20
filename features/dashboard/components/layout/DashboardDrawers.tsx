"use client";

import dynamic from "next/dynamic";
import React from "react";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useIoTStore } from "@/features/iot";

function DrawerLoading({ open }: { open: boolean }) {
  if (!open) return null;

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto w-fit rounded-xl bg-background px-4 py-2 text-sm text-foreground shadow-lg"
    >
      در حال باز کردن پنل…
    </div>
  );
}

function AutomationsLoading() {
  const open = useIoTStore((state) => state.isAutomationsMenuOpen);

  return <DrawerLoading open={open} />;
}

function AuxNodeLoading() {
  const open = useIoTStore((state) => state.isAuxNodeModalOpen);

  return <DrawerLoading open={open} />;
}

const AutomationsDrawer = dynamic(() => import("@/features/iot/public/AutomationsDrawer"), {
  ssr: false,
  loading: AutomationsLoading,
});

const AuxNodeModal = dynamic(() => import("@/features/iot/public/AuxNodeModal"), {
  ssr: false,
  loading: AuxNodeLoading,
});

const DRAWER_UNMOUNT_DELAY_MS = 380;
const MODAL_UNMOUNT_DELAY_MS = 320;

export default function DashboardDrawers() {
  const isAutomationsMenuOpen = useIoTStore((s) => s.isAutomationsMenuOpen);
  const setIsAutomationsMenuOpen = useIoTStore((s) => s.setIsAutomationsMenuOpen);
  const isAuxNodeModalOpen = useIoTStore((s) => s.isAuxNodeModalOpen);
  const closeAuxNodeModal = useIoTStore((s) => s.closeAuxNodeModal);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const isDark = useIoTStore((s) => s.isDark);
  const [mountAutomations, setMountAutomations] = React.useState(isAutomationsMenuOpen);
  const [mountAuxModal, setMountAuxModal] = React.useState(isAuxNodeModalOpen);

  React.useEffect(() => {
    if (isAutomationsMenuOpen) {
      setMountAutomations(true);

      return;
    }

    const timer = window.setTimeout(
      () => setMountAutomations(false),
      animationsEnabled ? DRAWER_UNMOUNT_DELAY_MS : 0,
    );

    return () => window.clearTimeout(timer);
  }, [isAutomationsMenuOpen, animationsEnabled]);

  React.useEffect(() => {
    if (isAuxNodeModalOpen) {
      setMountAuxModal(true);

      return;
    }

    const timer = window.setTimeout(
      () => setMountAuxModal(false),
      animationsEnabled ? MODAL_UNMOUNT_DELAY_MS : 0,
    );

    return () => window.clearTimeout(timer);
  }, [isAuxNodeModalOpen, animationsEnabled]);

  return (
    <>
      <ErrorBoundary
        fallbackTitle="خطا در پنل اتوماسیون"
        resetKeys={[isAutomationsMenuOpen]}
        onReset={() => setIsAutomationsMenuOpen(false)}
      >
        <React.Suspense fallback={null}>
          {(mountAutomations || isAutomationsMenuOpen) && (
            <AutomationsDrawer
              isOpen={isAutomationsMenuOpen}
              onClose={() => setIsAutomationsMenuOpen(false)}
              isDark={isDark}
              animationsEnabled={animationsEnabled}
            />
          )}
        </React.Suspense>
      </ErrorBoundary>

      <ErrorBoundary
        fallbackTitle="خطا در پنجره برد کمکی"
        resetKeys={[isAuxNodeModalOpen]}
        onReset={closeAuxNodeModal}
      >
        <React.Suspense fallback={null}>
          {(mountAuxModal || isAuxNodeModalOpen) && <AuxNodeModal />}
        </React.Suspense>
      </ErrorBoundary>
    </>
  );
}
