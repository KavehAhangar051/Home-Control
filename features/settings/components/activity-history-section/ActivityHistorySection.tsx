"use client";

import { AlertCircle, CheckCircle2, Clock3, History, RadioTower } from "lucide-react";
import { useSyncExternalStore } from "react";
import {
  getActivityHistoryServerSnapshot,
  getActivityHistorySnapshot,
  subscribeActivityHistory,
  type ActivityHistoryEntry,
  type ActivityOutcome,
} from "@/features/iot/services/activityHistory";

const ACTIVITY_TIME_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "medium",
  timeStyle: "short",
});

const ACTIVITY_NUMBER_FORMATTER = new Intl.NumberFormat("fa-IR");

function getOutcomeLabel(outcome: ActivityOutcome): string {
  switch (outcome) {
    case "confirmed":
      return "تأیید سخت‌افزار";
    case "acknowledged":
      return "رسید دریافت شد";
    case "state-only":
      return "وضعیت ناقص";
    case "sent":
      return "ارسال شد";
    case "failed":
      return "ارسال ناموفق";
    case "timeout":
      return "بدون پاسخ";
    case "mismatch":
      return "مغایرت وضعیت";
    case "saved":
      return "ذخیره شد";
    case "received":
      return "دریافت شد";
  }
}

function getOutcomeTone(outcome: ActivityOutcome): "success" | "warning" | "danger" | "neutral" {
  if (outcome === "confirmed" || outcome === "saved" || outcome === "received") return "success";

  if (outcome === "acknowledged" || outcome === "state-only" || outcome === "sent") {
    return outcome === "sent" ? "neutral" : "warning";
  }

  return "danger";
}

function getOutcomeClass(outcome: ActivityOutcome): string {
  const tone = getOutcomeTone(outcome);

  if (tone === "success") return "text-success bg-success/10";

  if (tone === "warning") return "text-warning bg-warning/10";

  if (tone === "danger") return "text-danger bg-danger/10";

  return "text-text-secondary bg-secondary/70";
}

function getSummaryCounts(entries: readonly ActivityHistoryEntry[]) {
  return entries.reduce(
    (counts, entry) => {
      if (entry.outcome === "confirmed") counts.confirmed += 1;
      else if (entry.outcome === "sent" || entry.outcome === "saved" || entry.outcome === "received") {
        counts.transported += 1;
      } else counts.attention += 1;

      return counts;
    },
    { confirmed: 0, transported: 0, attention: 0 },
  );
}

export default function ActivityHistorySection() {
  const entries = useSyncExternalStore(
    subscribeActivityHistory,
    getActivityHistorySnapshot,
    getActivityHistoryServerSnapshot,
  );

  const counts = getSummaryCounts(entries);

  return (
    <section
      className="min-w-0 space-y-4 text-right"
      dir="rtl"
      aria-labelledby="activity-history-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="activity-history-title" className="text-base font-semibold text-text-primary">
            تاریخچه فعالیت‌ها
          </h2>
          <p className="mt-1 text-xs leading-6 text-text-secondary">
            فرمان‌ها، رسیدها و وضعیت گزارش‌شده تجهیزات در این مرورگر
          </p>
        </div>
        <span className="rounded-full border border-border-color bg-secondary/60 px-3 py-1 text-xs tabular-nums text-text-secondary">
          {ACTIVITY_NUMBER_FORMATTER.format(entries.length)} / ۲۰۰ رویداد
        </span>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <div className="min-w-0 rounded-xl border border-border-color bg-card-bg p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
            تأییدشده
          </div>
          <p className="mt-2 text-xl font-semibold tabular-nums text-text-primary">
            {ACTIVITY_NUMBER_FORMATTER.format(counts.confirmed)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-border-color bg-card-bg p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
            <RadioTower className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
            ارسال، دریافت، ذخیره
          </div>
          <p className="mt-2 text-xl font-semibold tabular-nums text-text-primary">
            {ACTIVITY_NUMBER_FORMATTER.format(counts.transported)}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-border-color bg-card-bg p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
            <AlertCircle className="size-4 shrink-0 text-warning" aria-hidden="true" />
            نیازمند بررسی
          </div>
          <p className="mt-2 text-xl font-semibold tabular-nums text-text-primary">
            {ACTIVITY_NUMBER_FORMATTER.format(counts.attention)}
          </p>
        </div>
      </div>

      <p className="rounded-lg border border-border-color/70 bg-secondary/35 px-3 py-2 text-xs leading-6 text-text-secondary">
        «ارسال شد» فقط تحویل فرمان به مسیر ارتباطی را نشان می‌دهد. تنها وضعیت «تأیید سخت‌افزار» به معنی تطبیق گزارش ESP32 با فرمان است.
      </p>

      {entries.length === 0 ? (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border-color bg-card-bg/50 px-5 text-center">
          <span className="flex size-11 items-center justify-center rounded-xl border border-border-color bg-secondary/70 text-text-muted">
            <History className="size-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-text-primary">هنوز فعالیتی ثبت نشده است</p>
          <p className="max-w-sm text-xs leading-6 text-text-secondary">
            پس از کنترل تجهیزات، خواندن سنسورها یا اجرای دکمه‌های سفارشی، رویدادها اینجا نمایش داده می‌شوند.
          </p>
        </div>
      ) : (
        <ol className="space-y-2">
          {entries.slice(0, 80).map((entry) => (
            <li
              key={entry.id}
              className="flex min-w-0 items-start gap-3 rounded-xl border border-border-color bg-card-bg px-3 py-3"
            >
              <span
                className={
                  entry.outcome === "confirmed" || entry.outcome === "saved" || entry.outcome === "received"
                    ? "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success"
                    : entry.outcome === "failed" || entry.outcome === "timeout" || entry.outcome === "mismatch"
                      ? "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger"
                      : "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary/70 text-text-secondary"
                }
              >
                {entry.outcome === "confirmed" || entry.outcome === "saved" || entry.outcome === "received" ? (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                ) : entry.outcome === "failed" || entry.outcome === "timeout" || entry.outcome === "mismatch" ? (
                  <AlertCircle className="size-4" aria-hidden="true" />
                ) : (
                  <Clock3 className="size-4" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-sm font-medium text-text-primary">{entry.title}</p>
                    <span className="shrink-0 text-[10px] text-text-muted">
                      {entry.category === "automation" ? "اتوماسیون" : "تجهیزات"}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${getOutcomeClass(entry.outcome)}`}
                  >
                    {getOutcomeLabel(entry.outcome)}
                  </span>
                </div>
                <p className="text-xs leading-6 text-text-secondary">{entry.description}</p>
                <time
                  dateTime={new Date(entry.timestamp).toISOString()}
                  className="block text-[11px] tabular-nums text-text-muted"
                >
                  {ACTIVITY_TIME_FORMATTER.format(entry.timestamp)}
                </time>
              </div>
            </li>
          ))}
        </ol>
      )}

      {entries.length > 80 && (
        <p className="text-center text-xs text-text-muted">
          برای حفظ سرعت نمایش، ۸۰ رویداد آخر از مجموع ۲۰۰ رویداد نشان داده می‌شود.
        </p>
      )}
    </section>
  );
}
