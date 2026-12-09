"use client";

import { useSyncExternalStore } from "react";
import {
  type BridgeAuthUserSnapshot,
  getActiveAuthUserSnapshot,
  subscribeActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";

const getServerSnapshot = (): BridgeAuthUserSnapshot | null => null;

/**
 * Reactive subscription to the active auth snapshot via the dependency-free session bridge.
 */
export function useBridgeAuthUser(): BridgeAuthUserSnapshot | null {
  return useSyncExternalStore(
    subscribeActiveAuthUserSnapshot,
    getActiveAuthUserSnapshot,
    getServerSnapshot,
  );
}
