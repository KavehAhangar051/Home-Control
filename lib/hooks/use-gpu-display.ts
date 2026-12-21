"use client";
import { useEffect } from "react";

export function useGpuDisplayObserver(): void {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    document.documentElement.style.setProperty("--display-dpr", String(dpr));
  }, []);
}
