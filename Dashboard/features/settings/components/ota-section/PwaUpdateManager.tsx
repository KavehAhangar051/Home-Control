"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton } from "@/components/microinteractions";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { Globe } from "@/components/ui/hugeicons-groups/media";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  PlatformHeading,
  PlatformIcon,
  secondaryAction,
  UpdateNotice,
} from "../PlatformSettingsUI";
import { isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";

type UpdateState = "idle" | "up-to-date" | "checking" | "available" | "applying" | "error";

function isMobileBrowser(): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export default function PwaUpdateManager() {
  const [eligible, setEligible] = useState(false);
  const [state, setState] = useState<UpdateState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const applyingRef = useRef(false);

  const syncWaitingWorker = useCallback((current: ServiceWorkerRegistration) => {
    if (current.waiting) {
      setState("available");
      setError(null);
    }
  }, []);

  useEffect(() => {
    if (isCapacitorNativeRuntime() || !isMobileBrowser() || !("serviceWorker" in navigator)) {
      return;
    }

    setEligible(true);
    let mounted = true;

    const handleControllerChange = () => {
      if (applyingRef.current) window.location.reload();
    };

    const removeListeners = new Set<() => void>();

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    void navigator.serviceWorker
      .getRegistration("./")
      .then((current) => {
        if (!mounted || !current) return;
        setRegistration(current);
        syncWaitingWorker(current);

        const observeInstallingWorker = (installing: ServiceWorker | null) => {
          if (!installing) return;
          setState("checking");

          const handleStateChange = () => {
            if (!mounted) return;

            if (installing.state === "installed" && current.waiting) {
              setState("available");
              setError(null);
            } else if (installing.state === "redundant") {
              setState("error");
              setError("دریافت نسخه جدید Service Worker ناموفق بود. دوباره تلاش کنید.");
            }

            if (installing.state === "installed" || installing.state === "redundant") {
              installing.removeEventListener("statechange", handleStateChange);
              removeListeners.delete(removeStateChangeListener);
            }
          };

          const removeStateChangeListener = () => {
            installing.removeEventListener("statechange", handleStateChange);
          };

          installing.addEventListener("statechange", handleStateChange);
          removeListeners.add(removeStateChangeListener);
        };

        observeInstallingWorker(current.installing);

        const handleUpdateFound = () => observeInstallingWorker(current.installing);
        current.addEventListener("updatefound", handleUpdateFound);
        removeListeners.add(() => current.removeEventListener("updatefound", handleUpdateFound));
      })
      .catch((cause: unknown) => {
        if (mounted) {
          setState("error");
          setError(cause instanceof Error ? cause.message : "دسترسی به Service Worker ناموفق بود.");
        }
      });

    return () => {
      mounted = false;
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);

      for (const removeListener of removeListeners) removeListener();
      removeListeners.clear();
    };
  }, [syncWaitingWorker]);

  const checkForUpdates = useCallback(async () => {
    setError(null);
    setState("checking");

    try {
      const current =
        registration ??
        (await navigator.serviceWorker.getRegistration("./")) ??
        (await navigator.serviceWorker.register("./sw.js", {
          scope: "./",
          updateViaCache: "none",
        }));

      setRegistration(current);
      await current.update();
      syncWaitingWorker(current);

      if (!current.waiting && !current.installing) {
        setState("up-to-date");
      }
    } catch (reason) {
      setState("error");
      setError(reason instanceof Error ? reason.message : "بررسی نسخه جدید ناموفق بود.");
    }
  }, [registration, syncWaitingWorker]);

  const applyUpdate = useCallback(() => {
    const waiting = registration?.waiting;

    if (!waiting) {
      setState("error");
      setError("نسخه آماده فعال‌سازی پیدا نشد. دوباره نسخه جدید را بررسی کنید.");

      return;
    }

    applyingRef.current = true;
    setState("applying");
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [registration]);

  if (!eligible) return null;

  return (
    <section
      aria-labelledby="pwa-update-heading"
      className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      dir="rtl"
    >
      <PlatformHeading as="h2" id="pwa-update-heading" icon={Globe}>
        به‌روزرسانی PWA
      </PlatformHeading>
      <AutoHeight>
        <div className="space-y-2">
          {error && <UpdateNotice tone="error">{error}</UpdateNotice>}
          {state === "available" && (
            <>
              <UpdateNotice tone="success">
                نسخه آماده است؛ برای اعمال، دکمه را نگه دارید.
              </UpdateNotice>
              <HoldConfirmButton
                label="اعمال و راه‌اندازی مجدد"
                holdingLabel="همچنان نگه دارید…"
                confirmedLabel="در حال فعال‌سازی…"
                dialog={{
                  label: "تأیید فعال‌سازی نسخه جدید",
                  question:
                    "نسخه جدید آماده است. برای اعمال آن، داشبورد یک‌بار بارگذاری مجدد می‌شود. ابتدا عملیات جاری دستگاه‌ها را تمام کنید. ادامه می‌دهید؟",
                  cancel: "انصراف",
                  confirm: "اعمال نسخه جدید",
                }}
                onConfirm={applyUpdate}
                className="w-full max-sm:[&_dialog_button]:w-full"
                buttonClassName="w-full min-w-0"
              />
            </>
          )}
          {state === "up-to-date" && <UpdateNotice tone="success">نسخهٔ وب به‌روز است.</UpdateNotice>}
          {state === "applying" && (
            <p role="status" className="text-xs text-text-secondary">
              <TextShimmer duration={1.6}>در حال فعال‌سازی…</TextShimmer>
            </p>
          )}
          <button
            type="button"
            onClick={checkForUpdates}
            disabled={state === "checking" || state === "applying"}
            className={secondaryAction}
          >
            <PlatformIcon
              icon={RefreshCw}
              className={state === "checking" ? "animate-spin" : undefined}
            />
            {state === "checking" ? (
              <TextShimmer duration={1.6}>در حال بررسی…</TextShimmer>
            ) : (
              "بررسی نسخه جدید"
            )}
          </button>
        </div>
      </AutoHeight>
    </section>
  );
}
