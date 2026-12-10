"use client";

import { type ReactNode, useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { ToastProvider, useToast } from "./toast";

function StoreToastBridge() {
  const storeToast = useIoTStore((state) => state.toast);
  const clearToast = useIoTStore((state) => state.clearToast);
  const toast = useToast();

  useEffect(() => {
    if (!storeToast) return;

    toast.show({
      title: storeToast.message,
      tone: storeToast.type,
      action: storeToast.action
        ? { label: storeToast.action.label, onPress: storeToast.action.onPress }
        : undefined,
      duration: storeToast.action ? 0 : undefined,
    });
    clearToast();
  }, [storeToast, clearToast, toast]);

  return null;
}

export function GlobalToastProvider({ children }: { children: ReactNode }) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const notificationsMode = usePreferencesStore((state) => state.notificationsMode);

  return (
    <ToastProvider
      position="bottom-right"
      bottom={20}
      inset={20}
      max={3}
      reducedMotion={!animationsEnabled}
      // Applied here, not at the ~40 call sites: one preference silences every
      // notification the dashboard can raise.
      notificationsMode={notificationsMode}
    >
      <StoreToastBridge />
      {children}
    </ToastProvider>
  );
}
