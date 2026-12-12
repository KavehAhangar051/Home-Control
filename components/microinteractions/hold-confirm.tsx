"use client";
// Source: https://microinteractions.dev/hold-confirm/

import * as React from "react";
import { cn } from "@/lib/utils";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "hold-to-confirm": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export type HoldConfirmButtonProps = {
  label?: string;
  holdingLabel?: string;
  confirmedLabel?: string;
  /** Visual emphasis: default uses dashboard accent, destructive uses danger tint. */
  tone?: "accent" | "destructive";
  /** Assistive technologies that click without a sustained press get this dialog instead of the hold. */
  dialog?: {
    label?: string;
    question?: React.ReactNode;
    cancel?: string;
    confirm?: string;
  };
  disabled?: boolean;
  onConfirm?: () => void;
  className?: string;
  buttonClassName?: string;
};

/**
 * Hold-to-confirm button following the exact 1,200ms linear fill and release-to-cancel
 * microinteraction specification from https://microinteractions.dev/hold-confirm/.
 */
export function HoldConfirmButton({
  label = "نگه دارید برای تأیید",
  holdingLabel = "همچنان نگه دارید…",
  confirmedLabel = "تأیید شد",
  tone = "accent",
  dialog = {},
  disabled = false,
  onConfirm,
  className,
  buttonClassName,
}: HoldConfirmButtonProps) {
  const root = React.useRef<HTMLElement>(null);
  const confirmRef = React.useRef(onConfirm);
  confirmRef.current = onConfirm;

  React.useEffect(() => {
    void import("./hold-confirm-element");
    const element = root.current;

    if (!element) return;
    const handle = () => confirmRef.current?.();
    element.addEventListener("holdconfirm", handle);

    return () => element.removeEventListener("holdconfirm", handle);
  }, []);

  const labels = (
    <span
      aria-hidden="true"
      className="inline-grid max-w-full min-w-0 justify-items-center text-center opacity-[calc(1-var(--hold-confirmed))] transition-opacity duration-(--hold-state) ease-(--hold-ease) *:col-start-1 *:row-start-1 *:min-w-0 *:max-w-full *:break-words"
    >
      <span className="group-data-[state=confirmed]/hold:invisible group-data-[state=holding]/hold:invisible">
        {label}
      </span>
      <span className="invisible group-data-[state=confirmed]/hold:visible group-data-[state=holding]/hold:visible">
        {holdingLabel}
      </span>
      {/* Sizes the button for the confirmed label and its check, which sit in an absolute layer. */}
      <span className="invisible ps-6.5">{confirmedLabel}</span>
    </span>
  );

  const fillToneClass =
    tone === "destructive"
      ? "text-destructive-foreground before:bg-destructive"
      : "text-accent3-foreground before:bg-accent3";

  const confirmedToneClass =
    tone === "destructive" ? "text-destructive-foreground" : "text-accent3-foreground";

  const idleToneClass =
    tone === "destructive"
      ? "text-destructive before:bg-destructive/12 before:border before:border-destructive/30 pointer-fine:enabled:hover:before:bg-destructive/18"
      : "text-text-primary before:bg-secondary before:border before:border-border-color pointer-fine:enabled:hover:before:bg-card-hover-bg";

  return (
    <hold-to-confirm
      ref={root}
      dir="rtl"
      className={cn(
        "relative inline-flex max-w-full min-w-0 w-full sm:w-auto [--hold-ease:cubic-bezier(0.23,1,0.32,1)]",
        className,
      )}
    >
      <button
        type="button"
        aria-label={label}
        data-state="idle"
        disabled={disabled}
        className={cn(
          "group/hold relative isolate inline-grid min-h-11 w-full sm:w-auto sm:min-w-52 max-w-full min-w-0 cursor-pointer touch-pan-y place-items-center overflow-hidden rounded-xl px-3.5 sm:px-5 py-2.5 text-center text-sm/[1.25] font-semibold whitespace-normal sm:whitespace-nowrap select-none [--hold-confirmed:0] [--hold-release:0ms] [--hold-state:0ms] [-webkit-touch-callout:none] before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:transition-[background-color,transform] before:duration-[150ms,140ms] before:ease-[ease,var(--hold-ease)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 data-[state=confirmed]:[--hold-confirmed:1] forced-colors:text-[ButtonText] forced-colors:outline-1 forced-colors:outline-offset-0 forced-colors:outline-[ButtonText] forced-colors:before:bg-[ButtonFace] forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-4 forced-colors:focus-visible:outline-[Highlight] not-forced-colors:data-pointer-focus:outline-none motion-safe:data-pressed:before:transform-[scale(0.98)] motion-safe:data-[input=pointer]:[--hold-release:180ms] motion-safe:data-[input=pointer]:[--hold-state:160ms] disabled:cursor-not-allowed disabled:opacity-50",
          idleToneClass,
          buttonClassName,
        )}
      >
        {labels}
        <span
          data-hold-progress
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] px-3.5 sm:px-5 transition-[clip-path] duration-(--hold-release) ease-(--hold-ease) [clip-path:inset(0_0_0_100%)] before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:transition-transform before:duration-140 before:ease-(--hold-ease) group-data-[state=confirmed]/hold:[clip-path:inset(0)] group-data-[state=holding]/hold:duration-(--hold-duration) group-data-[state=holding]/hold:ease-linear group-data-[state=holding]/hold:[clip-path:inset(0)] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none forced-colors:before:bg-[Highlight] forced-colors:before:forced-color-adjust-none motion-safe:group-data-pressed/hold:before:transform-[scale(0.98)]",
            fillToneClass,
          )}
        >
          {labels}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 flex transform-[translateY(calc((1-var(--hold-confirmed))*-3px))] items-center justify-center gap-2 rounded-[inherit] opacity-(--hold-confirmed) transition-[opacity,transform] duration-(--hold-state) ease-(--hold-ease) forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none",
            confirmedToneClass,
          )}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="size-4.5 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]"
          >
            <path d="m4.5 10 3.5 3.5 7.5-7.5" />
          </svg>
          {confirmedLabel}
        </span>
      </button>
      <span className="sr-only" data-hold-instructions />
      <span className="sr-only" role="status" />
      <dialog
        dir="rtl"
        aria-label={dialog.label ?? "تأیید این عملیات"}
        className="m-auto w-[min(340px,calc(100vw-32px))] rounded-2xl border border-border-color bg-card-bg-solid p-5 text-right text-text-primary shadow-xl backdrop:bg-black/45"
      >
        <p className="mb-5 text-sm leading-6 text-text-secondary">
          {dialog.question ?? "آیا از انجام این عملیات مطمئن هستید؟"}
        </p>
        <div className="flex flex-wrap justify-end gap-2 *:min-h-11 *:cursor-pointer *:rounded-xl *:border *:border-transparent *:px-4 *:text-sm *:font-semibold *:whitespace-normal *:sm:whitespace-nowrap *:focus-visible:outline-2 *:focus-visible:outline-offset-2 *:focus-visible:outline-accent3">
          <button
            type="button"
            value="cancel"
            className="border-border-color bg-bg-main text-text-secondary pointer-fine:hover:bg-card-hover-bg pointer-fine:hover:text-text-primary"
          >
            {dialog.cancel ?? "انصراف"}
          </button>
          <button
            type="button"
            value="confirm"
            className={
              tone === "destructive"
                ? "bg-destructive text-destructive-foreground"
                : "bg-accent3 text-accent3-foreground"
            }
          >
            {dialog.confirm ?? "تأیید"}
          </button>
        </div>
      </dialog>
    </hold-to-confirm>
  );
}
