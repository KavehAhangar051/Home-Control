"use client";

import { type ReactNode, useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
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
    });
    clearToast();
  }, [storeToast, clearToast, toast]);

  return null;
}

export function GlobalToastProvider({ children }: { children: ReactNode }) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isAndroidChrome =
    /Android/i.test(userAgent) &&
    /Chrome\/[\d.]+/i.test(userAgent) &&
    !/(EdgA|OPR|SamsungBrowser|MiuiBrowser)/i.test(userAgent);

  return (
    <ToastProvider
      position="bottom-right"
      bottom={20}
      inset={20}
      max={3}
      reducedMotion={!animationsEnabled}
      disableGrain={isAndroidChrome}
    >
      <StoreToastBridge />
      {children}
    </ToastProvider>
  );
}
