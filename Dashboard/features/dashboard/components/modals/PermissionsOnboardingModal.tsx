"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { TextReveal } from "@/components/motion/text-reveal";
import { CenterMorphModal } from "@/components/motion/center-morph-modal";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Check, Info, ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { HardDrive, Monitor, Volume2 } from "@/components/ui/hugeicons-groups/media";
import { Bell, Lock, Mic, X } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import {
  EASE_IN_OUT,
  EASE_OUT,
  ERROR_SHAKE_KEYFRAMES,
  getStaggerDelay,
  TRANSITION_BACKDROP_ENTER,
  TRANSITION_BACKDROP_EXIT,
  TRANSITION_ENTER_QUICK,
  TRANSITION_EXIT_QUICK,
} from "@/lib/ease";
import { triggerHaptic } from "@/lib/haptics";
import {
  type DashboardPermissionId,
  type DashboardPermissionSnapshot,
  DEFAULT_PERMISSION_SELECTION,
  hasDashboardConsent,
  type PermissionSelectionMap,
  type PermissionStateStatus,
  probeAllDashboardPermissions,
  readDashboardConsent,
  requestSelectedDashboardPermissions,
  openDashboardAppSettings,
  subscribePermissionsModal,
} from "@/lib/permissions";
import { PresenceGate } from "@/lib/presence-gate";

interface PermissionDescriptor {
  id: DashboardPermissionId;
  title: string;
  description: string;
  required?: boolean;
  Icon: HugeIconComponent;
}

const PERMISSION_ITEMS: readonly PermissionDescriptor[] = [
  {
    id: "storage",
    title: "کوکی و حافظه محلی",
    description: "ذخیره تنظیمات، فونت‌ها و کش آفلاین داشبورد در مرورگر",
    required: true,
    Icon: HardDrive,
  },
  {
    id: "microphone",
    title: "میکروفون فرمان صوتی",
    description: "دسترسی به میکروفون و سرویس تشخیص گفتار برای دریافت فرمان صوتی",
    Icon: Mic,
  },
  {
    id: "audio",
    title: "خروجی صدا و بازخورد لمسی",
    description: "پخش افکت‌های صوتی و لرزش لمسی هنگام کنترل قطعات",
    Icon: Volume2,
  },
  {
    id: "notifications",
    title: "اعلان‌های پس‌زمینه",
    description: "نمایش اعلان رویدادهایی که هنگام اجرای برنامه در پس‌زمینه دریافت می‌شوند",
    Icon: Bell,
  },
  {
    id: "wakeLock",
    title: "بیدار نگه‌داشتن نمایشگر",
    description: "جلوگیری از خاموش شدن خودکار صفحه روی تبلت یا نمایشگر ثابت",
    Icon: Monitor,
  },
];

function formatStatusLabel(status?: PermissionStateStatus, detail?: string) {
  switch (status) {
    case "granted":
      return { text: detail ?? "فعال و تاییدشده", toneClass: "text-success" };
    case "denied":
      return { text: detail ?? "مسدود در تنظیمات دستگاه یا مرورگر", toneClass: "text-destructive" };
    case "unsupported":
      return { text: detail ?? "پشتیبانی نمی‌شود", toneClass: "text-text-muted" };
    default:
      return { text: "آماده درخواست", toneClass: "text-text-secondary" };
  }
}

export default function PermissionsOnboardingModal() {
  const showToast = useIoTStore((s) => s.showToast);
  const systemReduced = useReducedMotion();
  const reduceMotion = useDashboardReducedMotion() || systemReduced === true;
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasReviewedOnce, setHasReviewedOnce] = useState(false);
  const [blockedIds, setBlockedIds] = useState<DashboardPermissionId[]>([]);

  const [statuses, setStatuses] = useState<
    Partial<Record<DashboardPermissionId, DashboardPermissionSnapshot>>
  >({});

  const [selection, setSelection] = useState<PermissionSelectionMap>(DEFAULT_PERMISSION_SELECTION);

  const syncLiveStatus = useCallback(async () => {
    const probed = await probeAllDashboardPermissions();
    setStatuses(probed);
    const saved = readDashboardConsent();

    setSelection({
      storage: true,
      microphone: saved ? saved.permissions.microphone : probed.microphone.status !== "denied",
      audio: saved ? saved.permissions.audio : true,
      notifications: saved
        ? saved.permissions.notifications
        : probed.notifications.status !== "denied",
      wakeLock: probed.wakeLock.status === "granted" || Boolean(saved?.permissions.wakeLock),
    });
  }, []);

  useEffect(() => {
    // Permission onboarding must never block the dashboard on first load.
    // Open it only after an explicit user action from Settings.
    return subscribePermissionsModal((nextOpen) => {
      if (nextOpen) {
        setBlockedIds([]);
        setHasReviewedOnce(false);
        setIsOpen(true);
        void syncLiveStatus();
      } else {
        setIsOpen(false);
      }
    });
  }, [syncLiveStatus]);

  const handleCloseAsEssential = useCallback(async () => {
    if (isSubmitting) return;
    soundManager.playClick();
    triggerHaptic("tap");

    if (!hasDashboardConsent()) {
      setIsSubmitting(true);

      try {
        await requestSelectedDashboardPermissions(
          {
            storage: true,
            microphone: false,
            audio: selection.audio,
            notifications: false,
            wakeLock: selection.wakeLock,
          },
          "essential",
        );
      } finally {
        setIsSubmitting(false);
      }
    }

    setIsOpen(false);
  }, [isSubmitting, selection.audio, selection.wakeLock]);

  const closeAsEssentialRef = useRef(handleCloseAsEssential);
  closeAsEssentialRef.current = handleCloseAsEssential;

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.MODAL, isOpen, () => {
    if (isSubmitting) return true;

    void handleCloseAsEssential();

    return true;
  });

  useEffect(() => {
    if (!isOpen) return;

    const activeElement = document.activeElement;
    openerRef.current = activeElement instanceof HTMLElement ? activeElement : null;

    const focusFrame = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void closeAsEssentialRef.current();

        return;
      }

      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;

      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0 && !element.closest("[inert]"));

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        closeButtonRef.current?.focus({ preventScroll: true });
      } else if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      openerRef.current?.focus({ preventScroll: true });
      openerRef.current = null;
    };
  }, [isOpen]);

  const handleToggleItem = (id: DashboardPermissionId) => {
    if (id === "storage" || isSubmitting) return;
    soundManager.playClick();
    triggerHaptic("tap");
    setSelection((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    if (!isOpen) return;

    const refreshWhenActive = () => {
      if (document.visibilityState !== "visible") return;

      void probeAllDashboardPermissions().then((nextStatuses) => {
        setStatuses(nextStatuses);
        setBlockedIds((currentIds) =>
          currentIds.filter((id) => nextStatuses[id].status === "denied"),
        );
      });
    };

    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);

    return () => {
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
    };
  }, [isOpen]);

  const handleOpenDeviceSettings = async () => {
    const opened = await openDashboardAppSettings();

    if (!opened) {
      showToast("برای تغییر مجوز میکروفون، تنظیمات سایت را در مرورگر باز کنید.", "error");
    }
  };

  const handleGrantAll = async () => {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setBlockedIds([]);

    try {
      const result = await requestSelectedDashboardPermissions(selection, "all");
      setStatuses(result.statuses);
      setBlockedIds(result.blockedIds);
      setHasReviewedOnce(true);

      if (result.blockedIds.length === 0) {
        soundManager.playSuccess();
        showToast("دسترسی‌ها تایید و در کوکی داشبورد ذخیره شد.", "success");
        setIsOpen(false);
      } else {
        soundManager.playError();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="permissions-onboarding-backdrop"
          dir="rtl"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: TRANSITION_BACKDROP_EXIT }
          }
          transition={reduceMotion ? { duration: 0 } : TRANSITION_BACKDROP_ENTER}
          className="fixed inset-0 z-[185] bg-black/65 backdrop-blur-[2px]"
        >
          <PresenceGate>
            {({ gate }) => (
              <div
                inert={gate.inert}
                style={gate.style}
                className="relative flex size-full items-end justify-center ps-[max(0.5rem,env(safe-area-inset-right,0px))] pe-[max(0.5rem,env(safe-area-inset-left,0px))] pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] sm:items-center sm:ps-[max(1.25rem,env(safe-area-inset-right,0px))] sm:pe-[max(1.25rem,env(safe-area-inset-left,0px))] sm:pt-[max(1.25rem,env(safe-area-inset-top,0px))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="بستن پنجره دسترسی‌ها"
                  onClick={() => void handleCloseAsEssential()}
                  className="fixed inset-0 cursor-default border-0 bg-transparent p-0"
                />
                <CenterMorphModal
                  ref={dialogRef}
                  key="permissions-onboarding-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="permissions-modal-title"
                  reducedMotion={reduceMotion}
                  cornerRadius={30}
                  className="relative z-10 w-full max-w-xl"
                >
                  <div className="bezel-shell">
                    <Card className="@container/permissions-modal bezel-core flex max-h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden overscroll-contain bg-card-bg-solid text-start shadow-2xl">
                      <CardHeader className="shrink-0 border-b border-border-color px-4 pb-3 pt-4 @sm/permissions-modal:px-6 @sm/permissions-modal:pb-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <CardTitle
                              id="permissions-modal-title"
                              className="flex items-center gap-2 text-base font-semibold text-balance text-text-primary @sm/permissions-modal:text-lg"
                            >
                              <ShieldCheck
                                strokeWidth={1.8}
                                aria-hidden="true"
                                className="size-4.5 shrink-0 text-accent3"
                              />
                              <TextReveal
                                text="دسترسی‌های داشبورد"
                                stagger={0.045}
                                blur={5}
                                yOffset="24%"
                              />
                            </CardTitle>
                            <p className="text-xs leading-6 text-text-secondary">
                              مجوزهای موردنیاز را انتخاب کنید؛ وضعیت سیستم و انتخاب‌های داشبورد
                              جداگانه نگهداری می‌شوند.
                            </p>
                          </div>

                          <button
                            type="button"
                            ref={closeButtonRef}
                            onClick={() => void handleCloseAsEssential()}
                            disabled={isSubmitting}
                            aria-label="بستن پنجره دسترسی‌ها"
                            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border-color bg-card-bg text-text-secondary transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                          >
                            <X aria-hidden="true" className="size-4" strokeWidth={2} />
                          </button>
                        </div>
                      </CardHeader>

                      <CardContent className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-0">
                        <div className="divide-y divide-border-color">
                          {PERMISSION_ITEMS.map(
                            ({ id, title, description, required, Icon }, index) => {
                              const snapshot = statuses[id];

                              const statusMeta = formatStatusLabel(
                                snapshot?.status,
                                snapshot?.detail,
                              );

                              const isUnsupported = snapshot?.status === "unsupported";
                              const isChecked = required ? true : selection[id] && !isUnsupported;

                              return (
                                <m.div
                                  key={id}
                                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={
                                    reduceMotion
                                      ? { duration: 0 }
                                      : {
                                          duration: 0.22,
                                          ease: EASE_OUT,
                                          delay: 0.1 + getStaggerDelay(index, 0.03, 0.16),
                                        }
                                  }
                                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 py-2.5 @sm/permissions-modal:flex-nowrap @sm/permissions-modal:px-6 @sm/permissions-modal:py-3.5"
                                >
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-primary">
                                      <Icon
                                        aria-hidden="true"
                                        className="size-4"
                                        strokeWidth={1.7}
                                      />
                                    </div>

                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <span className="text-xs font-semibold text-text-primary @sm/permissions-modal:text-sm">
                                          {title}
                                        </span>
                                        <span aria-hidden="true" className="text-text-muted">
                                          ·
                                        </span>
                                        <span
                                          role="status"
                                          aria-live="polite"
                                          aria-atomic="true"
                                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${statusMeta.toneClass}`}
                                        >
                                          {snapshot?.status === "granted" && (
                                            <Check aria-hidden="true" className="size-3 shrink-0" />
                                          )}
                                          {snapshot?.status === "denied" && (
                                            <Info aria-hidden="true" className="size-3 shrink-0" />
                                          )}
                                          {statusMeta.text}
                                        </span>
                                      </div>
                                      <p className="text-[11px] leading-5 text-text-secondary @sm/permissions-modal:text-xs">
                                        {description}
                                      </p>
                                    </div>
                                  </div>

                                  {required ? (
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <span className="inline-flex shrink-0 cursor-help items-center gap-1 text-[11px] font-medium text-text-muted whitespace-nowrap">
                                            <Lock aria-hidden="true" className="size-3.5" />
                                            ضروری
                                          </span>
                                        }
                                      />
                                      <TooltipContent>
                                        برای ذخیره رضایت کوکی و تنظیمات ضروری است
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : (
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={isChecked}
                                      aria-label={title}
                                      disabled={isUnsupported || isSubmitting}
                                      onClick={() => handleToggleItem(id)}
                                      className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[7px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg-solid disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      <GrainToggleEffect
                                        value={isChecked}
                                        size="sm"
                                        onColor="var(--accent3)"
                                        offColor="var(--bg-main)"
                                        reducedMotion={reduceMotion}
                                      />
                                    </button>
                                  )}
                                </m.div>
                              );
                            },
                          )}
                        </div>

                        <AutoHeight deps={[hasReviewedOnce, blockedIds.length]}>
                          <AnimatePresence mode="wait">
                            {hasReviewedOnce && blockedIds.length > 0 && (
                              <m.div
                                key={`blocked-permissions-${blockedIds.join(",")}`}
                                initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                                animate={
                                  reduceMotion
                                    ? { opacity: 1, y: 0 }
                                    : {
                                        opacity: 1,
                                        y: 0,
                                        x: [...ERROR_SHAKE_KEYFRAMES],
                                        transition: {
                                          opacity: TRANSITION_ENTER_QUICK,
                                          y: TRANSITION_ENTER_QUICK,
                                          x: { duration: 0.34, ease: EASE_IN_OUT },
                                        },
                                      }
                                }
                                exit={
                                  reduceMotion
                                    ? { opacity: 0, transition: { duration: 0 } }
                                    : { opacity: 0, y: -4, transition: TRANSITION_EXIT_QUICK }
                                }
                                className="border-t border-border-color px-4 py-3 @sm/permissions-modal:px-6"
                              >
                                <Alert variant="warning" dir="rtl">
                                  <Info aria-hidden="true" className="size-4" />
                                  <AlertTitle>برخی دسترسی‌ها فعال نشده‌اند</AlertTitle>
                                  <AlertDescription>
                                    در اپلیکیشن، مجوزها را از تنظیمات دستگاه فعال کنید. در نسخه وب،
                                    تنظیمات مجوزهای سایت در مرورگر را بررسی کنید.
                                  </AlertDescription>
                                  {blockedIds.includes("microphone") && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      onClick={() => void handleOpenDeviceSettings()}
                                      className="mt-2 min-h-11 min-w-11"
                                    >
                                      باز کردن تنظیمات مجوزها
                                    </Button>
                                  )}
                                </Alert>
                              </m.div>
                            )}
                          </AnimatePresence>
                        </AutoHeight>
                      </CardContent>

                      <CardFooter className="sticky bottom-0 z-10 flex shrink-0 flex-col-reverse gap-2.5 border-t border-border-color bg-card-bg-solid px-4 py-3.5 @sm/permissions-modal:flex-row @sm/permissions-modal:items-center @sm/permissions-modal:justify-between @sm/permissions-modal:px-6 @sm/permissions-modal:py-4">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleCloseAsEssential()}
                          disabled={isSubmitting}
                          className="min-h-11 w-full min-w-0 shrink-0 @sm/permissions-modal:w-auto @sm/permissions-modal:whitespace-nowrap"
                        >
                          فقط موارد ضروری
                        </Button>

                        {hasReviewedOnce && blockedIds.length > 0 ? (
                          <Button
                            type="button"
                            onClick={() => setIsOpen(false)}
                            className="min-h-11 w-full min-w-0 bg-accent3 text-accent3-foreground hover:opacity-90 shrink-0 @sm/permissions-modal:w-auto @sm/permissions-modal:whitespace-nowrap"
                          >
                            ورود به داشبورد
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            onClick={() => void handleGrantAll()}
                            disabled={isSubmitting}
                            className="min-h-11 w-full min-w-0 bg-accent3 text-accent3-foreground hover:opacity-90 shrink-0 @sm/permissions-modal:w-auto @sm/permissions-modal:whitespace-nowrap"
                          >
                            <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
                            <span>
                              {isSubmitting ? "در حال دریافت مجوزها…" : "تایید و فعال‌سازی"}
                            </span>
                          </Button>
                        )}
                      </CardFooter>
                    </Card>
                  </div>
                </CenterMorphModal>
              </div>
            )}
          </PresenceGate>
        </m.div>
      )}
    </AnimatePresence>
  );
}
