"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface RuntimeIssue {
  source: string;
  message: string;
  detail?: string;
}

interface DashboardRuntimeErrorDetail {
  message?: string;
  stack?: string;
  componentStack?: string;
}

function describeReason(reason: unknown): string {
  if (reason instanceof Error) {
    return [reason.name + ": " + reason.message, reason.stack].filter(Boolean).join("\n");
  }
  if (typeof reason === "string") return reason;
  try {
    return JSON.stringify(reason);
  } catch {
    return String(reason);
  }
}

function getRuntimeEnvironment(): string {
  const viewport = window.innerWidth + "×" + window.innerHeight;
  const screenSize = window.screen.width + "×" + window.screen.height;
  const serviceWorkerState =
    !("serviceWorker" in navigator)
      ? "unsupported"
      : navigator.serviceWorker.controller
        ? "controlled"
        : "not-controlled";

  return [
    "Browser: " + navigator.userAgent,
    "Viewport: " + viewport + "; screen: " + screenSize + "; DPR: " + window.devicePixelRatio,
    "Online: " + navigator.onLine + "; Service Worker: " + serviceWorkerState,
    "URL: " + window.location.origin + window.location.pathname,
    "Time: " + new Date().toISOString(),
  ].join("\n");
}

/**
 * Lightweight, opt-in mobile diagnostics. Open with ?diagnostics=1.
 * Captures browser errors and React ErrorBoundary catches without DevTools.
 */
export default function RuntimeDiagnostics() {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [environment, setEnvironment] = useState("");
  const [issues, setIssues] = useState<RuntimeIssue[]>([]);
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    const diagnosticsEnabled =
      new URLSearchParams(window.location.search).get("diagnostics") === "1";
    setEnabled(diagnosticsEnabled);
    setOpen(diagnosticsEnabled);
    setEnvironment(getRuntimeEnvironment());

    const addIssue = (issue: RuntimeIssue) => {
      setIssues((current) => [...current.slice(-3), issue]);
      setOpen(true);
    };

    const handleError = (event: Event) => {
      if (event instanceof ErrorEvent) {
        addIssue({
          source: "JavaScript",
          message: event.message || "خطای نامشخص JavaScript",
          detail: [
            event.filename ? event.filename + ":" + event.lineno + ":" + event.colno : "",
            event.error instanceof Error ? event.error.stack : "",
          ].filter(Boolean).join("\n"),
        });
        return;
      }

      const target = event.target;
      if (target instanceof HTMLScriptElement) {
        addIssue({
          source: "Script resource",
          message: "بارگذاری یک فایل JavaScript ناموفق بود.",
          detail: new URL(target.src, window.location.href).pathname,
        });
      } else if (target instanceof HTMLLinkElement && target.rel === "stylesheet") {
        addIssue({
          source: "Stylesheet resource",
          message: "بارگذاری یک فایل CSS ناموفق بود.",
          detail: new URL(target.href, window.location.href).pathname,
        });
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      addIssue({
        source: "Unhandled Promise",
        message: "یک Promise بدون مدیریت خطا رد شد.",
        detail: describeReason(event.reason),
      });
    };

    const handleReactError = (event: Event) => {
      const detail = (event as CustomEvent<DashboardRuntimeErrorDetail>).detail;
      addIssue({
        source: "React Error Boundary",
        message: detail?.message || "خطا هنگام رندر React",
        detail: [detail?.stack, detail?.componentStack].filter(Boolean).join("\n"),
      });
    };

    window.addEventListener("error", handleError, true);
    window.addEventListener("unhandledrejection", handleRejection);
    window.addEventListener("home-control:runtime-error", handleReactError);

    return () => {
      window.removeEventListener("error", handleError, true);
      window.removeEventListener("unhandledrejection", handleRejection);
      window.removeEventListener("home-control:runtime-error", handleReactError);
    };
  }, []);

  if (!enabled && issues.length === 0) return null;

  const report = [
    "Home Control Dashboard — Runtime Diagnostic",
    environment,
    ...issues.map((issue, index) =>
      "\n[" + (index + 1) + "] " + issue.source + "\n" + issue.message + "\n" + (issue.detail || ""),
    ),
  ].join("\n");

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) {
      setCopyStatus("متن گزارش را لمس و کپی کنید.");
      return;
    }
    void navigator.clipboard.writeText(report).then(
      () => setCopyStatus("گزارش کپی شد."),
      () => setCopyStatus("کپی خودکار ممکن نیست؛ متن گزارش را دستی کپی کنید."),
    );
  };

  return (
    <div className="pointer-events-none fixed inset-x-2 top-[max(0.5rem,env(safe-area-inset-top))] z-[10000] flex justify-end">
      {open ? (
        <section
          dir="ltr"
          role="alert"
          aria-live="polite"
          className="pointer-events-auto flex max-h-[58dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 bg-[#171717] text-left text-white shadow-2xl"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
            <div className="min-w-0">
              <h2 className="text-xs font-bold">
                {issues.length > 0 ? "Runtime errors (" + issues.length + ")" : "Runtime diagnostics"}
              </h2>
              <p className="mt-0.5 text-[10px] text-white/65">
                {issues.length > 0 ? "اطلاعات خطا برای بررسی" : "حالت تشخیص فعال است"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="button" size="sm" variant="accent" onClick={handleCopy} className="h-8 px-2.5 text-[11px]">
                کپی گزارش
              </Button>
              <Button type="button" size="sm" variant="accent" onClick={() => setOpen(false)} className="h-8 px-2.5 text-[11px]">
                بستن
              </Button>
            </div>
          </header>
          <pre className="min-h-0 overflow-auto whitespace-pre-wrap break-words px-3 py-2.5 text-[10px] leading-5 text-white/90">
            {report}
          </pre>
          {copyStatus ? (
            <p dir="rtl" className="shrink-0 border-t border-white/10 px-3 py-2 text-[10px] text-emerald-300">
              {copyStatus}
            </p>
          ) : null}
        </section>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="accent"
          onClick={() => setOpen(true)}
          className="pointer-events-auto h-9 rounded-full px-3 text-[11px] shadow-xl"
        >
          نمایش گزارش خطا ({issues.length})
        </Button>
      )}
    </div>
  );
}
