"use client";

import { AnimatePresence, m } from "motion/react";
import { useEffect } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Alert } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Clock, X } from "@/components/ui/hugeicons-groups/shell";
import { REFRESH_CLOUDFLARE_CONFIG_EVENT } from "@/features/iot";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import {
  DURATION,
  EASE_DRAWER,
  TRANSITION_BACKDROP_ENTER,
  TRANSITION_BACKDROP_EXIT,
  TRANSITION_EXIT_STANDARD,
} from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { ExecutionBoundaryNotice } from "../ExecutionBoundaryNotice";
import AutomationForm from "./components/AutomationForm";
import AutomationList from "./components/AutomationList";
import { AutomationProvider } from "./context/AutomationContext";

interface AutomationsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  animationsEnabled?: boolean;
}

export default function AutomationsDrawer({
  isOpen,
  onClose,
  isDark,
  animationsEnabled = true,
}: AutomationsDrawerProps) {
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = !animationsEnabled || dashboardReduced;
  const backdropBackground = isDark ? "rgba(9, 9, 11, 0.68)" : "rgba(24, 24, 27, 0.18)";

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.DRAWER, isOpen, () => {
    onClose();

    return true;
  });

  useEffect(() => {
    if (!isOpen) return;

    window.dispatchEvent(
      new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT, {
        detail: { silent: true },
      }),
    );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <m.button
          type="button"
          key="automations-backdrop"
          aria-label="بستن مدیریت اتوماسیون‌ها"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: TRANSITION_BACKDROP_EXIT }
          }
          transition={reduceMotion ? { duration: 0 } : TRANSITION_BACKDROP_ENTER}
          onClick={onClose}
          style={{ backdropFilter: "blur(16px)", background: backdropBackground }}
          className="fixed inset-0 z-50 cursor-pointer border-0 p-0"
        />
      )}
      {isOpen && (
        <m.div
          key="automations-panel"
          initial={reduceMotion ? false : { x: "100%", opacity: 0.85 }}
          animate={{ x: 0, opacity: 1 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { x: "100%", opacity: 0.9, transition: TRANSITION_EXIT_STANDARD }
          }
          transition={
            reduceMotion ? { duration: 0 } : { duration: DURATION.standard, ease: EASE_DRAWER }
          }
          style={{ contain: "layout style" }}
          className="fixed top-0 right-0 size-full max-w-md z-50"
          dir="rtl"
        >
          <PresenceGate>
            {({ gate }) => (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="automations-drawer-title"
                inert={gate.inert}
                style={gate.style}
                className="flex size-full flex-col overflow-hidden rounded-e-xl border-e border-border bg-background shadow-2xl"
              >
                {/* Header */}
                <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-6 pb-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-md bg-muted text-muted-foreground">
                      <Clock className="size-5" />
                    </div>
                    <h2 id="automations-drawer-title" className="heading-panel">
                      مدیریت اتوماسیون‌ها
                    </h2>
                  </div>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={onClose}
                    aria-label="بستن مدیریت اتوماسیون‌ها"
                    className="size-11 min-h-11 min-w-11 p-0 text-muted-foreground pointer-fine:hover:text-foreground pointer-fine:hover:bg-accent rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <X className="size-5" />
                  </Button>
                </div>

                {/* Content Body */}
                <div className="flex-1 overflow-y-auto overscroll-contain [&::-webkit-scrollbar]:hidden [scrollbar-width:none] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-6">
                  <ExecutionBoundaryNotice kind="cloudflare" />

                  {/* Info Box */}
                  <Alert
                    variant="info"
                    className="!flex !items-start !gap-3 !rounded-xl !border-border !bg-muted !p-4 text-xs leading-relaxed text-muted-foreground shadow-none"
                  >
                    <Info className="size-4 shrink-0 mt-0.5" />
                    <p>
                      زمان‌بندی یا شرط دمایی را تعریف کنید تا فرمان‌ها در زمان مقرر به تجهیزات ارسال
                      شوند.
                    </p>
                  </Alert>

                  <AutomationProvider>
                    <AutomationForm />
                    <AutomationList />
                  </AutomationProvider>
                </div>
              </div>
            )}
          </PresenceGate>
        </m.div>
      )}
    </AnimatePresence>
  );
}
