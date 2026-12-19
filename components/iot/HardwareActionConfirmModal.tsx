"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
          className="fixed bottom-4 start-4 z-[100] max-w-sm rounded-xl border border-amber-500 bg-background p-4 text-foreground shadow-xl"
        >
          <span>{lastSafetyNotice}</span>{" "}
          <button type="button" onClick={() => setSafetyNotice(null)} className="underline">
            بستن
          </button>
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
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-border bg-background p-6 text-foreground shadow-2xl backdrop:bg-black/70"
      >
        {current && (
          <div className="space-y-4">
            <h2 id="hardware-confirm-title" className="heading-panel">
              تأیید فرمان دستگاه
            </h2>
            <p id="hardware-confirm-description">
              پیش از ارسال، فرمان و مقصد را بررسی کنید. این تأیید، ایمنی فیزیکی دستگاه را تضمین
              نمی‌کند.
            </p>
            <dl className="space-y-2 break-words text-sm">
              <div>
                <dt className="font-bold">منشأ</dt>
                <dd>{ORIGINS[current.challenge.origin]}</dd>
              </div>
              <div>
                <dt className="font-bold">مقصد</dt>
                <dd dir="auto">{current.challenge.deviceId}</dd>
              </div>
              <div>
                <dt className="font-bold">فرمان درخواستی</dt>
                <dd dir="auto">{current.challenge.summary}</dd>
              </div>
            </dl>
            {current.advisoryWarning && (
              <p className="rounded-lg border border-amber-500 p-3 text-sm">
                اطلاعات تشخیصی سمت کاربر، نه تأیید ایمنی: {current.advisoryWarning}
              </p>
            )}
            <p className="text-sm">
              زمان باقی‌مانده:{" "}
              {now ? Math.max(0, Math.ceil((current.challenge.expiresAtMs - now) / 1000)) : "…"}{" "}
              ثانیه
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => approveConfirmation(current.challenge.challengeId)}
                className="rounded-lg bg-accent3-medium px-4 py-2 font-bold text-text-primary"
              >
                تأیید و ارسال
              </button>
              <button
                type="button"
                onClick={() => rejectConfirmation(current.challenge.challengeId)}
                className="rounded-lg border border-border px-4 py-2"
              >
                لغو
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
