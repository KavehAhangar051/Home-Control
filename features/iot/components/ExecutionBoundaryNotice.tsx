"use client";

import { Cloud, Cpu, Monitor, MousePointerClick } from "@/components/ui/dashboard-direct-icons";
import { cn } from "@/lib/utils";

export type ExecutionBoundaryKind = "esp32" | "cloudflare" | "dashboard-manual" | "browser-tab";

interface ExecutionBoundaryNoticeProps {
  kind: ExecutionBoundaryKind;
  compact?: boolean;
  className?: string;
}

const BOUNDARY_META: Record<
  ExecutionBoundaryKind,
  {
    icon: typeof Cpu;
    badge: string;
    description: string;
    containerClass: string;
    badgeClass: string;
    iconClass: string;
  }
> = {
  esp32: {
    icon: Cpu,
    badge: "اجرا روی برد ESP32",
    description:
      "شرط‌های استاندارد ورودی و قوانین همگام‌شده ترموستات به‌صورت آفلاین روی خود برد اجرا می‌شوند؛ حتی بدون اینترنت و مرورگر باز (به‌جز عملیات HTTP و شرط‌های بازه زمانی که از طریق سرویس ابری Worker پردازش می‌شوند).",
    containerClass: "border-success/35 bg-success-soft",
    badgeClass: "border-success/35 bg-card-bg-solid text-success",
    iconClass: "text-success",
  },
  cloudflare: {
    icon: Cloud,
    badge: "اجرا روی سرور ابری Cloudflare",
    description:
      "زمان‌بندی‌ها، تایمرها و شرط‌های آب‌وهوایی در ابر اجرا می‌شوند؛ مرورگر لازم نیست باز بماند، اما همگام‌سازی ابری، اینترنت و آنلاین بودن برد ضروری است.",
    containerClass: "border-accent4/35 bg-accent4-transparent",
    badgeClass: "border-accent4/35 bg-card-bg-solid text-accent4",
    iconClass: "text-accent4",
  },
  "dashboard-manual": {
    icon: MousePointerClick,
    badge: "اجرای دستی با لمس کاربر",
    description:
      "این دکمه‌ها با لمس یا کلیک کاربر داخل داشبورد اجرا می‌شوند و می‌توانند از طریق فرمان صوتی یا اتوماسیون ابری نیز فراخوانی شوند.",
    containerClass: "border-accent3/35 bg-accent3-transparent",
    badgeClass: "border-accent3/35 bg-card-bg-solid text-accent3",
    iconClass: "text-accent3",
  },
  "browser-tab": {
    icon: Monitor,
    badge: "اجرا در تب فعال داشبورد",
    description:
      "منطق و تایمرهای این استودیو فقط تا زمانی که این داشبورد در مرورگر یا اپ باز است اجرا می‌شوند و با بستن صفحه متوقف خواهند شد.",
    containerClass: "border-warning/40 bg-warning-soft",
    badgeClass: "border-warning/40 bg-card-bg-solid text-warning",
    iconClass: "text-warning",
  },
};

export function ExecutionBoundaryNotice({
  kind,
  compact = false,
  className,
}: ExecutionBoundaryNoticeProps) {
  const meta = BOUNDARY_META[kind];
  const Icon = meta.icon;

  return (
    <div
      dir="rtl"
      role="note"
      aria-label={`محل اجرا: ${meta.badge}`}
      className={cn(
        "flex min-w-0 items-start gap-2.5 rounded-xl border text-start",
        compact ? "px-3 py-1.5 text-[11px] leading-5" : "px-3.5 py-2.5 text-xs leading-5",
        meta.containerClass,
        className,
      )}
    >
      <Icon
        className={cn("shrink-0", compact ? "mt-0.5 size-3.5" : "mt-0.5 size-4", meta.iconClass)}
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1 text-text-primary/90">
        <span
          className={cn(
            "me-1.5 inline-flex items-center rounded-md border px-1.5 py-0.5 font-semibold",
            compact ? "text-[10px]" : "text-[11px]",
            meta.badgeClass,
          )}
        >
          {meta.badge}
        </span>
        <span className="text-text-secondary">{meta.description}</span>
      </p>
    </div>
  );
}
