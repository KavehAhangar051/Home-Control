"use client";

import { type ReactNode, useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { ToastProvider, useToast } from "./toast";

function StoreToastBridge() {
  const storeToast = useIoTStore((state) => state.toastQueue[0] ?? null);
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

  return (
    <ToastProvider
      position="bottom-right"
      bottom={20}
      inset={20}
      max={3}
      reducedMotion={!animationsEnabled}
    >
      <StoreToastBridge />
      {children}
    </ToastProvider>
  );
}
