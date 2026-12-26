"use client";

import { useEffect, useState } from "react";
import { isAndroidNativePlatform } from "./runtime";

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
