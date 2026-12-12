"use client";

import { useEffect, useState } from "react";
import { isAndroidNativePlatform, isCapacitorNativePlatform } from "./runtime";

/**
 * Hydration-safe React hook returning true only when running inside the Capacitor
 * native Android shell. Server renders and initial client hydration stay false so
 * Web and Android shells never mismatch during SSR hydration.
 */
export function useIsAndroidNative(): boolean {
  const [isAndroidNative, setIsAndroidNative] = useState(false);

  useEffect(() => {
    setIsAndroidNative(isAndroidNativePlatform());
  }, []);

  return isAndroidNative;
}

/**
 * Hydration-safe React hook returning true inside any Capacitor native runtime.
 */
export function useIsCapacitorNative(): boolean {
  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    setIsNative(isCapacitorNativePlatform());
  }, []);

  return isNative;
}
