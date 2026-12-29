"use client";

import { AnimatePresence, m } from "motion/react";
import type React from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { TextCascade } from "@/components/motion/text-cascade";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { CloudUpload, WifiOff } from "@/components/ui/hugeicons-groups/shell";
import { EASE_OUT, SPRING_PRESS } from "@/lib/ease";

interface LowDataModeBannerProps {
  lowDataMode: boolean;
  animationsEnabled: boolean;
  refetchIot: () => void;
  manualSaveMode?: boolean;
  unsavedChangesCount?: number;
  triggerCloudflarePush?: () => void;
}

const ALERT_LAYOUT =
  "!grid !grid-cols-[1.25rem_minmax(0,1fr)_auto] !items-start !gap-x-3 !gap-y-1 !px-4 !py-3.5 text-start";

const ACTION_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-accent3 px-3 py-2 text-xs font-medium text-accent3-foreground transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-accent3-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 max-sm:w-full";

interface WarningBannerCardProps {
  icon: React.ReactNode;
  title: string;
  description: React.ReactNode;
  actionLabel: string;
  onAction?: () => void;
  disabled?: boolean;
  reduceMotion: boolean;
}

function WarningBannerCard({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  disabled = false,
  reduceMotion,
}: WarningBannerCardProps) {
  return (
    <Effect
      fade
      slide={{ direction: "down", offset: 6 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
      className="w-full"
    >
      <Alert dir="rtl" variant="warning" className={ALERT_LAYOUT}>
        {icon}
        <AlertTitle className="!col-start-2 !row-start-1 !min-h-0 !line-clamp-none min-w-0 break-words text-sm font-medium leading-5">
          {title}
        </AlertTitle>
        <AlertDescription className="!col-start-2 !row-start-2 min-w-0 break-words whitespace-normal text-xs leading-6">
          {description}
        </AlertDescription>
        <AlertAction className="max-sm:w-full">
          <m.button
            type="button"
            onClick={onAction}
            disabled={disabled}
            {...(!(reduceMotion || disabled) ? { whileTap: { scale: 0.96 } } : {})}
            {...(!reduceMotion ? { transition: SPRING_PRESS } : {})}
            className={ACTION_BUTTON_CLASS}
          >
            {actionLabel}
          </m.button>
        </AlertAction>
      </Alert>
    </Effect>
  );
}

export default function LowDataModeBanner({
  lowDataMode,
  animationsEnabled,
  refetchIot,
  manualSaveMode = false,
  unsavedChangesCount = 0,
  triggerCloudflarePush,
}: LowDataModeBannerProps) {
  const dashboardReducedMotion = useDashboardReducedMotion();
  const reduceMotion = !animationsEnabled || dashboardReducedMotion;
  const showUnsavedBanner = manualSaveMode && unsavedChangesCount > 0;

  return (
    <AutoHeight
      deps={[lowDataMode, showUnsavedBanner, unsavedChangesCount]}
      className="mx-auto w-full max-w-5xl"
    >
      <div className="flex w-full flex-col gap-fluid-xs">
        <AnimatePresence initial={false}>
          {lowDataMode && (
            <WarningBannerCard
              key="low-data-warning"
              icon={
                <WifiOff aria-hidden="true" className="!col-start-1 !row-start-1 !mt-0.5 !size-5" />
              }
              title="حالت صرفه‌جویی در مصرف اینترنت فعال است"
              description="دریافت خودکار داده‌ها متوقف شده است"
              actionLabel="به‌روزرسانی کنونی"
              {...(refetchIot !== undefined ? { onAction: refetchIot } : {})}
              reduceMotion={reduceMotion}
            />
          )}

          {showUnsavedBanner && (
            <WarningBannerCard
              key="unsaved-warning"
              icon={
                <CloudUpload
                  aria-hidden="true"
                  className="!col-start-1 !row-start-1 !mt-0.5 !size-5"
                />
              }
              title="تغییرات ذخیره‌نشده"
              description={
                <>
                  <TextCascade
                    text={String(unsavedChangesCount)}
                    className="font-semibold tabular-nums text-text-primary"
                  />{" "}
                  تغییر هنوز در حافظه ابری کلودفلر ذخیره نشده است
                </>
              }
              actionLabel="ذخیره‌سازی تغییرات"
              {...(triggerCloudflarePush !== undefined ? { onAction: triggerCloudflarePush } : {})}
              disabled={!triggerCloudflarePush}
              reduceMotion={reduceMotion}
            />
          )}
        </AnimatePresence>
      </div>
    </AutoHeight>
  );
}
