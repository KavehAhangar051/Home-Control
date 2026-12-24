"use client";

import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { cn } from "@/lib/utils";
import { PlatformIcon } from "../PlatformSettingsUI";

export type StatusTone = "success" | "destructive" | "warning" | "muted";

export interface StatusReading {
  label: string;
  value: string;
  Icon: HugeIconComponent;
  tone?: StatusTone;
  detail?: string;
}

const TONE_STYLES: Record<StatusTone, { icon: string; value: string }> = {
  success: { icon: "bg-success-soft text-success", value: "text-success" },
  destructive: { icon: "bg-destructive-soft text-destructive", value: "text-destructive" },
  warning: { icon: "bg-warning-soft text-warning", value: "text-warning" },
  muted: { icon: "bg-card-hover-bg text-text-muted", value: "text-text-muted" },
};

/**
 * Responsive reading tiles shared by the Android permissions and device info sections.
 * One column on narrow cards (<352px), two on phones/tablets, and optional three on wide
 * cards; each tile keeps its icon, label, reading and optional detail in one compact block.
 */
export default function StatusList({
  rows,
  wideColumns = 2,
}: {
  rows: readonly StatusReading[];
  wideColumns?: 2 | 3;
}) {
  return (
    <dl
      className={cn(
        "grid min-w-0 grid-cols-1 gap-2 @min-[22rem]/settings-card:grid-cols-2",
        wideColumns === 3 && "@min-[44rem]/settings-card:grid-cols-3",
      )}
    >
      {rows.map(({ label, value, Icon, tone, detail }) => {
        const styles = tone ? TONE_STYLES[tone] : null;

        return (
          <div
            key={label}
            className="flex min-w-0 items-start gap-2.5 rounded-xl border border-border-color bg-card-bg-solid p-3"
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-lg",
                styles ? styles.icon : "bg-accent3/10 text-accent3",
              )}
            >
              <PlatformIcon icon={Icon} className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <dt className="min-w-0 text-[11px] leading-4 text-text-secondary">{label}</dt>
              <dd
                className={cn(
                  "min-w-0 text-xs font-semibold leading-5 wrap-break-word",
                  styles?.value ?? "text-text-primary",
                )}
              >
                <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                  {tone && (
                    <span
                      className="size-1.5 shrink-0 rounded-full bg-current"
                      aria-hidden="true"
                    />
                  )}
                  <bdi dir="auto" className="min-w-0 wrap-break-word">
                    {value}
                  </bdi>
                </span>
              </dd>
              {detail && (
                <dd className="min-w-0 text-[11px] leading-4 text-text-muted wrap-break-word">
                  {detail}
                </dd>
              )}
            </div>
          </div>
        );
      })}
    </dl>
  );
}
