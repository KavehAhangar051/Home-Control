import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface LtrTermProps {
  children: ReactNode;
  className?: string;
}

/**
 * Isolates short Latin/numeric technical tokens (e.g. "Android 9", "API 24", "SHA-256")
 * inside RTL prose and prevents mid-phrase line breaks on narrow viewports.
 */
export function LtrTerm({ children, className }: LtrTermProps) {
  return (
    <bdi
      dir="ltr"
      className={cn("inline-block whitespace-nowrap [overflow-wrap:normal]", className)}
    >
      {children}
    </bdi>
  );
}
