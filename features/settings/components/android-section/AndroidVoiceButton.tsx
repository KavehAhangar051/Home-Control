"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { triggerVoiceFeedback } from "@/features/iot/public/voiceFeedback";
import {
  useVoiceLiveOutcome,
  useVoiceLivePrefs,
  voiceSafetyReasonLabel,
} from "@/features/iot/public/useTinyAsrLiveBridge";
import {
  ensureAndroidMicrophonePermission,
  invalidateAndroidMicrophonePermission,
} from "@/lib/capacitor/android-permissions";
import {
  getTinyAsrSimulationStatus,
  isAndroidTinyAsrAvailable,
  preloadTinyAsrModels,
  startTinyAsrPtt,
  stopTinyAsrPtt,
  subscribeTinyAsrSimulationStatus,
  type TinyAsrSimulationStatus,
} from "@/lib/capacitor/tinyasr-simulation";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export type AndroidVoiceButtonVariant = "header" | "vertical" | "dock";

interface AndroidVoiceButtonProps {
  variant?: AndroidVoiceButtonVariant;
  collapsed?: boolean;
}

const OUTCOME_PILL_VISIBLE_MS = 8000;

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main";

function outcomePillText(outcome: ReturnType<typeof useVoiceLiveOutcome>): string | null {
  if (!outcome) {
    return null;
  }

  if (outcome.outcome === "executed") {
    return `اجرا شد${outcome.matchedLabel ? `: ${outcome.matchedLabel}` : ""}`;
  }

  if (outcome.outcome === "simulated") {
    return `شبیه‌سازی${outcome.matchedLabel ? `: ${outcome.matchedLabel}` : ""}`;
  }

  if (outcome.outcome === "awaiting_confirmation") {
    return "در انتظار تأیید فرمان";
  }

  return `رد شد: ${voiceSafetyReasonLabel(outcome.reasonCode ?? "")}`;
}

/**
 * Quick voice button for native Android only. The host files mount it lazily behind
 * platform and permission gates, so Web and iOS never download or render it.
 *
 * Telegram-style push-to-talk: press and hold to record, release to stop and send.
 * The native ASR/VAD models preload in the background on mount (and stay warm after
 * each session), so the press starts capture immediately and never waits on a load.
 * The button uses the same surface, radius and accent
 * tokens as its sibling header, sidebar and dock controls. The active state shows
 * an accent ring, and the dock variant adds a floating status pill with the partial
 * transcript, final transcript, or last matched device.
 */
export default function AndroidVoiceButton({
  variant = "header",
  collapsed = false,
}: AndroidVoiceButtonProps) {
  const [status, setStatus] = useState<TinyAsrSimulationStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const startRequestRef = useRef(false);
  const pressActiveRef = useRef(false);
  const [, setPillTick] = useState(0);
  const prefs = useVoiceLivePrefs();
  const lastOutcome = useVoiceLiveOutcome();
  const reduceMotion = useDashboardReducedMotion();

  useEffect(() => {
    if (!isAndroidTinyAsrAvailable()) {
      return;
    }

    let disposed = false;
    let unsubscribe: (() => Promise<void>) | null = null;

    // Warm the native models in the background now, long before the first press.
    void preloadTinyAsrModels().catch(() => undefined);

    void getTinyAsrSimulationStatus()
      .then((initial) => {
        if (!disposed && initial) {
          setStatus(initial);
        }
      })
      .catch(() => undefined);

    void subscribeTinyAsrSimulationStatus((next) => {
      if (!disposed) {
        setStatus(next);
      }
    })
      .then((remove) => {
        if (disposed) {
          void remove?.();
        } else {
          unsubscribe = remove;
        }
      })
      .catch(() => {
        unsubscribe = null;
      });

    return () => {
      disposed = true;

      if (unsubscribe) {
        void unsubscribe();
      }
    };
  }, []);

  useEffect(() => {
    if (!lastOutcome) {
      return;
    }

    const remaining = OUTCOME_PILL_VISIBLE_MS - (Date.now() - lastOutcome.atMs);

    if (remaining <= 0) {
      return;
    }

    const timer = setTimeout(() => setPillTick((tick) => tick + 1), remaining + 50);

    return () => clearTimeout(timer);
  }, [lastOutcome]);

  // Optimistically show the recording state the instant a tap starts, so the button
  // and its active ring respond immediately instead of freezing on the native cold-start.
  const recording = status?.ptt?.recording === true || starting;
  const running = status?.running === true;
  const isActive = recording || running;

  // Drop the optimistic hint as soon as the native stream confirms a live session.
  useEffect(() => {
    if (status?.ptt?.recording === true) {
      setStarting(false);
    }
  }, [status?.ptt?.recording]);

  useEffect(() => {
    if (recording && micDenied) {
      setMicDenied(false);
    }
  }, [micDenied, recording]);

  // Hold-to-talk: pointerdown starts capture immediately, releasing the finger
  // (or the Space/Enter key) stops it. The native side buffers frames while the
  // model finishes warming, so nothing here waits on a load.
  const handlePressEnd = useCallback(() => {
    if (!pressActiveRef.current) {
      return;
    }

    pressActiveRef.current = false;
    void stopTinyAsrPtt().catch(() => undefined);
  }, []);

  const handlePressStart = useCallback(() => {
    if (starting || pressActiveRef.current) {
      return;
    }

    pressActiveRef.current = true;
    triggerHaptic("tap");

    if (recording) {
      return;
    }

    if (startRequestRef.current) {
      return;
    }

    startRequestRef.current = true;
    setStarting(true);

    void (async () => {
      try {
        const permission = await ensureAndroidMicrophonePermission();

        if (permission !== "granted") {
          setMicDenied(true);
          void triggerVoiceFeedback("rejected", prefs.feedbackEnabled).catch(() => undefined);

          return;
        }

        if (!pressActiveRef.current) {
          // Released while permission was pending: never start a session.
          return;
        }

        setMicDenied(false);
        void triggerVoiceFeedback("wake", prefs.feedbackEnabled).catch(() => undefined);
        await startTinyAsrPtt();
      } catch {
        invalidateAndroidMicrophonePermission();
        void triggerVoiceFeedback("rejected", prefs.feedbackEnabled).catch(() => undefined);
      } finally {
        startRequestRef.current = false;
        setStarting(false);
      }
    })();
  }, [recording, starting, prefs.feedbackEnabled]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      // Capture the pointer so releasing the finger always stops the recording,
      // even if it slides off the button.
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      handlePressStart();
    },
    [handlePressStart],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if ((event.key === " " || event.key === "Enter") && !event.repeat) {
        event.preventDefault();
        handlePressStart();
      }
    },
    [handlePressStart],
  );

  const handleKeyUp = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        handlePressEnd();
      }
    },
    [handlePressEnd],
  );

  if (!isAndroidTinyAsrAvailable()) {
    return null;
  }

  const ariaLabel = recording
    ? "در حال ضبط فرمان صوتی؛ برای توقف رها کنید"
    : running
      ? "نگه دارید تا ضبط کنید (شنود همیشگی فعال است)"
      : "نگه دارید تا ضبط کنید";

  const icon = (
    <Mic
      aria-hidden="true"
      animateOnHover={!reduceMotion}
      strokeWidth={1.5}
      className={cn(
        variant === "dock" ? "size-[18px]" : "size-4",
        "shrink-0 transition-colors duration-150 motion-reduce:transition-none",
        isActive && !reduceMotion && "animate-pulse",
      )}
    />
  );

  if (variant === "header") {
    return (
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePressEnd}
        onPointerCancel={handlePressEnd}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(event) => event.preventDefault()}
        aria-label={ariaLabel}
        aria-pressed={recording}
        className={cn(
          "flex size-9 min-w-9 shrink-0 touch-none select-none items-center justify-center rounded-lg border transition-[color,background-color,border-color,scale] duration-150 ease-[var(--ease-out)] motion-safe:active:not-disabled:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-opacity",
          FOCUS_RING,
          isActive
            ? "border-accent3 bg-accent3-transparent text-accent3"
            : "border-sidebar-border bg-sidebar-control-bg text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-text",
        )}
      >
        {icon}
      </button>
    );
  }

  if (variant === "vertical") {
    return (
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePressEnd}
        onPointerCancel={handlePressEnd}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(event) => event.preventDefault()}
        aria-label={ariaLabel}
        aria-pressed={recording}
        className={cn(
          "relative flex h-9 touch-none select-none items-center rounded-lg border text-sm transition-colors duration-150 ease-[var(--ease-out)] motion-safe:active:not-disabled:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-opacity",
          collapsed ? "w-9 justify-center px-0" : "w-full justify-between gap-2.5 px-2.5",
          isActive
            ? "border-accent3/45 bg-accent3-transparent font-medium text-accent3"
            : "border-transparent bg-transparent font-normal text-text-secondary hover:bg-sidebar-hover hover:text-sidebar-text",
        )}
      >
        <span className={cn("flex min-w-0 items-center gap-2.5", collapsed && "justify-center")}>
          {icon}
          {!collapsed && (
            <span className="min-w-0 truncate text-sm">
              {recording
                ? starting
                  ? "در حال آماده‌سازی…"
                  : "در حال شنیدن…"
                : running
                  ? "شنود فعال است"
                  : "فرمان صوتی"}
            </span>
          )}
        </span>
        {!collapsed && (
          <span className="hidden rounded-md border border-sidebar-border bg-sidebar-control-bg px-1.5 py-0.5 text-micro font-normal text-sidebar-muted md:inline-block">
            نگه‌داری
          </span>
        )}
      </button>
    );
  }

  const outcomeFresh =
    lastOutcome !== null && Date.now() - lastOutcome.atMs < OUTCOME_PILL_VISIBLE_MS;

  const statusText = micDenied
    ? "دسترسی میکروفون داده نشده است"
    : recording
      ? starting && !status?.ptt?.lastPartialTranscript
        ? "در حال آماده‌سازی…"
        : status?.ptt?.lastPartialTranscript || "در حال شنیدن…"
      : outcomeFresh
        ? outcomePillText(lastOutcome)
        : null;

  return (
    <>
      {statusText && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.75rem)] z-40 flex justify-center px-4 md:hidden"
          dir="rtl"
        >
          <div
            role="status"
            className="line-clamp-2 w-[max-content] max-w-[calc(100vw-2rem)] whitespace-normal break-words rounded-lg border border-border-color bg-card-bg-solid px-3 py-1.5 text-center text-micro leading-4 text-text-secondary shadow-md"
          >
            {statusText}
          </div>
        </div>
      )}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePressEnd}
        onPointerCancel={handlePressEnd}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(event) => event.preventDefault()}
        aria-label={ariaLabel}
        aria-pressed={recording}
        className={cn(
          "relative isolate flex h-10 w-9 min-[360px]:size-11 shrink-0 touch-none select-none items-center justify-center rounded-2xl min-[360px]:rounded-[18px] border text-xs font-medium outline-none transition-[color,background-color,border-color,transform] duration-120 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] motion-safe:active:not-disabled:scale-[0.92] focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-1 focus-visible:ring-offset-card-bg-solid disabled:pointer-events-none disabled:opacity-50",
          isActive
            ? "border-sidebar-border/80 bg-sidebar-hover text-accent3 dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
            : "border-transparent bg-transparent text-text-muted hover:text-text-primary",
        )}
      >
        {icon}
      </button>
    </>
  );
}
