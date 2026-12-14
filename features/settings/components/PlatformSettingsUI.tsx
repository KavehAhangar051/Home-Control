"use client";

import type { ReactNode } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { buttonVariants } from "@/components/ui/button-variants";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { CheckCircle, XCircle } from "@/components/ui/hugeicons-groups/shell";
import { cn } from "@/lib/utils";

const actionSize =
  "h-auto min-h-11 w-full min-w-11 whitespace-normal rounded-xl px-3 py-2 text-center font-semibold";

export const primaryAction = buttonVariants({ variant: "accent", className: actionSize });
export const secondaryAction = buttonVariants({ variant: "outline", className: actionSize });

export function PlatformIcon({
  icon: Icon,
  className,
}: {
  icon: HugeIconComponent;
  className?: string;
}) {
  const reduceMotion = useDashboardReducedMotion();

  return (
    <Icon
      aria-hidden="true"
      animateOnHover={!reduceMotion}
      className={cn("size-4 shrink-0", className)}
    />
  );
}

export function PlatformHeading({
  as: Heading,
  icon,
  id,
  children,
}: {
  as: "h2" | "h3";
  icon: HugeIconComponent;
  id?: string;
  children: ReactNode;
}) {
  return (
    <Heading
      id={id}
      className={cn(
        Heading === "h2" ? "heading-panel" : "heading-item",
        "flex min-w-0 items-center gap-2 text-start",
      )}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent3/10 text-accent3 sm:size-8">
        <PlatformIcon icon={icon} className="sm:size-[18px]" />
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </Heading>
  );
}

const notices = {
  warning: [Info, "border-warning/40 bg-warning-soft", "text-warning"],
  error: [XCircle, "border-destructive/40 bg-destructive-soft", "text-destructive"],
  success: [CheckCircle, "border-success/40 bg-success-soft", "text-success"],
} as const;

export function UpdateNotice({
  tone,
  children,
}: {
  tone: keyof typeof notices;
  children: ReactNode;
}) {
  const [icon, surface, color] = notices[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-atomic="true"
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-lg border-s-2 px-2.5 py-2 text-xs leading-5 text-text-primary",
        surface,
      )}
    >
      <PlatformIcon icon={icon} className={cn("mt-0.5", color)} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </div>
  );
}
