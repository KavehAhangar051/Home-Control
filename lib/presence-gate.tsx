"use client";
import type { ReactNode } from "react";

export function PresenceGate({
  show,
  open,
  children,
}: {
  show?: boolean;
  open?: boolean;
  children: ReactNode;
  [key: string]: unknown;
}) {
  const visible = show ?? open ?? true;
  if (!visible) return null;
  return <>{children}</>;
}
