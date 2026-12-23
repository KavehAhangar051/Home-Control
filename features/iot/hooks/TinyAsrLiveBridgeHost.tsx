"use client";

import { useTinyAsrLiveBridge } from "./useTinyAsrLiveBridge";

/**
 * Mounted lazily, client-only, and only on native Android inside the dashboard
 * provider. Renders nothing; running it activates the TinyASR live bridge.
 */
export default function TinyAsrLiveBridgeHost() {
  useTinyAsrLiveBridge();

  return null;
}
