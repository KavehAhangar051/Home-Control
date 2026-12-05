"use client";

import { AlertCircle, CheckCircle2, LoaderCircle, RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HoldConfirmButton } from "@/components/microinteractions";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { isCapacitorNativeRuntime } from "./capacitorUpdaterBridge";

type UpdateState = "idle" | "checking" | "available" | "applying" | "error";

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
        setState("idle");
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
    <section className="space-y-4" dir="rtl">
      <div className="flex items-start gap-3 rounded-2xl border border-border-color bg-card-bg p-4">
        <Smartphone className="mt-0.5 size-5 shrink-0 text-accent3" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm font-bold text-text-primary">به‌روزرسانی PWA موبایل</h2>
          <p className="text-xs leading-6 text-text-secondary">
            نسخه جدید به‌صورت خودکار دریافت و آماده می‌شود؛ فعال‌سازی فقط با تأیید شما انجام خواهد شد.
            نسخه وب دسکتاپ و کدهای Native تغییری نمی‌کنند.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs leading-6 text-red-500"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {state === "available" && (
        <div className="space-y-3 rounded-2xl border border-accent3/40 bg-accent3/5 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <CheckCircle2 className="size-5 text-accent3" aria-hidden="true" />
            نسخه جدید دریافت و آماده اعمال است
          </div>
          <p className="text-xs leading-6 text-text-secondary">
            نسخه فعلی تا زمان تأیید شما فعال می‌ماند. با اعمال نسخه جدید، صفحه یک‌بار بارگذاری مجدد
            می‌شود.
          </p>
          <HoldConfirmButton
            label="نگه دارید برای اعمال نسخه جدید"
            holdingLabel="همچنان نگه دارید…"
            confirmedLabel="در حال فعال‌سازی"
            dialog={{
              label: "تأیید فعال‌سازی نسخه جدید",
              question:
                "نسخه جدید آماده است. برای اعمال آن، داشبورد یک‌بار بارگذاری مجدد می‌شود. ابتدا عملیات جاری دستگاه‌ها را تمام کنید. ادامه می‌دهید؟",
              cancel: "انصراف",
              confirm: "اعمال نسخه جدید",
            }}
            onConfirm={applyUpdate}
            className="w-full"
            buttonClassName="w-full"
          />
        </div>
      )}

      {state === "applying" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-border-color bg-card-bg p-3 text-xs text-text-secondary"
        >
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          <TextShimmer duration={1.6}>در حال فعال‌سازی نسخه جدید...</TextShimmer>
        </div>
      )}

      {state === "idle" && (
        <div className="flex items-center gap-2 rounded-xl border border-border-color bg-card-bg p-3 text-xs text-text-secondary">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-500" aria-hidden="true" />
          برای بررسی نسخه جدید، دکمه زیر را بزنید.
        </div>
      )}

      <button
        type="button"
        onClick={checkForUpdates}
        disabled={state === "checking" || state === "applying"}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg disabled:cursor-not-allowed disabled:opacity-50"
      >
        {state === "checking" ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4" aria-hidden="true" />
        )}
        {state === "checking" ? (
          <TextShimmer duration={1.6}>در حال بررسی و دریافت نسخه...</TextShimmer>
        ) : (
          "بررسی نسخه جدید"
        )}
      </button>
    </section>
  );
}
