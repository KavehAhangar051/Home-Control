"use client";

import { useMemo } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { CheckCircle, RefreshCw, XCircle } from "@/components/ui/hugeicons-groups/shell";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AuditEventAction, AuditLogEntry, AuthUser } from "../types";
import { createPersianDateTimeFormat } from "@/lib/localeFormat";

const AUDIT_ACTION_LABELS: Record<AuditEventAction, string> = {
  "auth.bootstrap": "ثبت رئیس سامانه",
  "auth.login_success": "ورود موفق",
  "auth.login_failed": "تلاش ورود ناموفق",
  "auth.logout": "خروج از حساب",
  "auth.password_changed": "تغییر رمز عبور شخصی",
  "user.created": "ایجاد کاربر جدید",
  "user.updated": "ویرایش دسترسی کاربر",
  "user.deleted": "حذف کاربر",
  "user.password_reset": "بازنشانی رمز کاربر",
  "device.pin_updated": "تغییر وضعیت خروجی",
  "device.macro_executed": "اجرای دکمه سفارشی",
  "access.denied": "مسدودسازی دسترسی غیرمجاز",
};

const AUDIT_DATE_FORMATTER = createPersianDateTimeFormat({
  dateStyle: "short",
  timeStyle: "medium",
});

function formatAuditTime(timestamp: number): string {
  try {
    return AUDIT_DATE_FORMATTER.format(new Date(timestamp));
  } catch {
    return String(timestamp);
  }
}

interface UsersManagementAuditPanelProps {
  formId: string;
  users: AuthUser[];
  auditLogs: AuditLogEntry[];
  isLoading: boolean;
  outcomeFilter: "all" | "allowed" | "denied";
  actorFilter: string;
  onOutcomeFilterChange: (filter: "all" | "allowed" | "denied") => void;
  onActorFilterChange: (actor: string) => void;
  onRefresh: () => void;
}

export function UsersManagementAuditPanel({
  formId,
  users,
  auditLogs,
  isLoading,
  outcomeFilter,
  actorFilter,
  onOutcomeFilterChange,
  onActorFilterChange,
  onRefresh,
}: UsersManagementAuditPanelProps) {
  const auditActors = useMemo(() => {
    const names = new Set<string>();

    for (const user of users) names.add(user.username);

    for (const entry of auditLogs) {
      if (entry.actorUsername && entry.actorUsername !== "anonymous") {
        names.add(entry.actorUsername);
      }
    }

    return Array.from(names);
  }, [auditLogs, users]);

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((entry) => {
      if (outcomeFilter === "allowed" && !entry.allowed) return false;

      if (outcomeFilter === "denied" && entry.allowed) return false;

      if (actorFilter !== "all" && entry.actorUsername !== actorFilter) return false;

      return true;
    });
  }, [actorFilter, auditLogs, outcomeFilter]);

  return (
    <Effect fade className="space-y-fluid-md">
      <div className="flex flex-wrap items-end justify-between gap-fluid-sm rounded-2xl border border-border-color bg-card-bg p-fluid-sm">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${formId}-audit-outcome`}>وضعیت رویداد</Label>
            <Select
              id={`${formId}-audit-outcome`}
              dir="rtl"
              size="sm"
              value={outcomeFilter}
              onChange={(e) => {
                const val = e.target.value;
                onOutcomeFilterChange(val === "allowed" || val === "denied" ? val : "all");
              }}
              className="min-h-11"
            >
              <option value="all">همه رویدادها</option>
              <option value="allowed">عملیات مجاز و موفق</option>
              <option value="denied">تلاش‌های مسدودشده / ناموفق</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${formId}-audit-actor`}>کاربر</Label>
            <Select
              id={`${formId}-audit-actor`}
              dir="rtl"
              size="sm"
              value={actorFilter}
              onChange={(e) => onActorFilterChange(e.target.value)}
              className="min-h-11"
            >
              <option value="all">همه کاربران</option>
              {auditActors.map((actor) => (
                <option key={actor} value={actor}>
                  @{actor}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoading}
          onClick={() => void onRefresh()}
          className="min-h-11 w-full sm:w-auto"
        >
          <RefreshCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} aria-hidden="true" />
          بروزرسانی گزارش
        </Button>
      </div>

      <div className="space-y-fluid-xs">
        {filteredAuditLogs.length === 0 ? (
          <div
            role={isLoading ? "status" : undefined}
            className="rounded-2xl border border-dashed border-border-color bg-card-bg p-fluid-md text-center text-sm text-text-muted"
          >
            {isLoading ? "در حال دریافت گزارش فعالیت‌ها…" : "رویدادی با این فیلترها یافت نشد."}
          </div>
        ) : (
          filteredAuditLogs.map((entry) => (
            <article
              key={entry.id}
              className="flex min-w-0 flex-col gap-fluid-xs rounded-xl border border-border-color bg-card-bg p-fluid-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {entry.allowed ? (
                    <CheckCircle className="size-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <XCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                  )}
                  <span className="text-xs font-bold text-text-primary">
                    {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                  </span>
                  <span className="max-w-full break-words rounded-md border border-border-color bg-bg-main px-1.5 py-1 text-xs font-medium text-text-secondary">
                    <bdi dir="auto">{entry.actorDisplayName}</bdi> (
                    <bdi dir="ltr" className="break-all">
                      @{entry.actorUsername}
                    </bdi>
                    )
                  </span>
                  <bdi
                    dir="auto"
                    className="max-w-full break-all rounded bg-secondary px-1.5 py-1 font-mono text-xs text-text-muted"
                  >
                    {entry.target}
                  </bdi>
                </div>
                <p className="text-xs leading-5 text-text-secondary">{entry.detail}</p>
              </div>

              <time
                dateTime={new Date(entry.timestamp).toISOString()}
                className="shrink-0 text-xs font-medium tabular-nums text-text-muted"
              >
                {formatAuditTime(entry.timestamp)}
              </time>
            </article>
          ))
        )}
      </div>
    </Effect>
  );
}
