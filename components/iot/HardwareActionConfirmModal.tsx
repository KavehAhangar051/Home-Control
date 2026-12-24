"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  approveConfirmation,
  getConfirmationQueueSnapshot,
  getServerConfirmationQueueSnapshot,
  rejectConfirmation,
  setSafetyNotice,
  subscribeConfirmationQueue,
} from "@/lib/iot/safety-boundary/confirmation-queue";

const ORIGINS = {
  ui: "کنترل مستقیم",
  voice: "فرمان صوتی",
  ai_agent: "دستیار هوش مصنوعی",
  automation: "صحنه یا گردش‌کار",
  scene: "صحنه",
  workflow: "گردش‌کار",
} as const;

export function HardwareActionConfirmModal() {
  const { pending, lastSafetyNotice } = useSyncExternalStore(
    subscribeConfirmationQueue,
    getConfirmationQueueSnapshot,
    getServerConfirmationQueueSnapshot,
  );

  const current = pending[0];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (current && !dialog.open) dialog.showModal();

    if (!current && dialog.open) dialog.close();
  }, [current]);

  useEffect(() => {
    if (!current) return;
    const tick = () => setNow(Date.now());
    tick();
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [current]);

  return (
    <>
      {lastSafetyNotice && (
        <div
          role="status"
          dir="rtl"
          className="fixed bottom-4 start-4 z-[100] flex max-w-sm items-start gap-3 rounded-xl border border-warning/35 bg-card-bg-solid p-4 text-sm leading-6 text-text-primary shadow-xl"
        >
          <span className="min-w-0 flex-1 wrap-anywhere">{lastSafetyNotice}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSafetyNotice(null)}
            className="min-h-9 shrink-0"
          >
            بستن
          </Button>
        </div>
      )}
      <dialog
        ref={dialogRef}
        dir="rtl"
        aria-labelledby="hardware-confirm-title"
        aria-describedby="hardware-confirm-description"
        onCancel={(event) => {
          event.preventDefault();

          if (current) rejectConfirmation(current.challenge.challengeId);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-border-color bg-card-bg-solid p-5 text-start text-text-primary shadow-2xl backdrop:bg-black/70 sm:p-6"
      >
        {current && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h2 id="hardware-confirm-title" className="heading-panel">
                تأیید فرمان دستگاه
              </h2>
              <p
                id="hardware-confirm-description"
                className="text-sm leading-6 text-text-secondary"
              >
                پیش از ارسال، فرمان و مقصد را بررسی کنید. این تأیید، ایمنی فیزیکی دستگاه را تضمین
                نمی‌کند.
              </p>
            </div>

            <dl className="space-y-2.5 rounded-xl border border-border-color bg-bg-main p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <dt className="shrink-0 text-xs text-text-muted">منشأ</dt>
                <dd className="min-w-0 font-medium text-text-primary">
                  {ORIGINS[current.challenge.origin]}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <dt className="shrink-0 text-xs text-text-muted">مقصد</dt>
                <dd className="min-w-0 wrap-anywhere font-medium text-text-primary" dir="auto">
                  {current.challenge.deviceId}
                </dd>
              </div>
              <div className="space-y-1 border-t border-border-color pt-2.5">
                <dt className="text-xs text-text-muted">فرمان درخواستی</dt>
                <dd className="min-w-0 wrap-anywhere font-medium text-text-primary" dir="auto">
                  {current.challenge.summary}
                </dd>
              </div>
            </dl>

            {current.advisoryWarning && (
              <p className="rounded-xl border border-warning/35 bg-warning-soft p-3 text-xs leading-5 text-warning">
                اطلاعات تشخیصی سمت کاربر، نه تأیید ایمنی: {current.advisoryWarning}
              </p>
            )}

            <p className="text-xs text-text-secondary">
              زمان باقی‌مانده:{" "}
              <span className="font-mono font-semibold tabular-nums text-text-primary" dir="ltr">
                {now ? Math.max(0, Math.ceil((current.challenge.expiresAtMs - now) / 1000)) : "…"}
              </span>{" "}
              ثانیه
            </p>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap">
              <Button
                type="button"
                variant="accent"
                size="lg"
                onClick={() => approveConfirmation(current.challenge.challengeId)}
                className="h-auto min-h-11 w-full sm:w-auto"
              >
                تأیید و ارسال
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => rejectConfirmation(current.challenge.challengeId)}
                className="h-auto min-h-11 w-full sm:w-auto"
              >
                لغو
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
