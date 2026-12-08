"use client";

import Image from "next/image";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Camera, Trash2, UserRound, X } from "lucide-react";
import { CenterMorphModal } from "@/components/motion/center-morph-modal";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  DEFAULT_USER_PROFILE,
  usePreferencesStore,
  type UserProfile,
  type UserProfileGender,
} from "@/features/iot/hooks/usePreferencesStore";
import { prepareProfileImage } from "./profileImage";
import { PresenceGate } from "@/lib/presence-gate";

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ProfileFormState {
  firstName: string;
  lastName: string;
  age: string;
  gender: UserProfileGender;
  avatarDataUrl: string | null;
}

function toFormState(profile: UserProfile): ProfileFormState {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    age: profile.age === null ? "" : String(profile.age),
    gender: profile.gender,
    avatarDataUrl: profile.avatarDataUrl,
  };
}

export default function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const profile = usePreferencesStore((state) => state.userProfile);
  const setUserProfile = usePreferencesStore((state) => state.setUserProfile);
  const showToast = useIoTStore((state) => state.showToast);
  const reduceMotion = useDashboardReducedMotion();
  const [form, setForm] = useState<ProfileFormState>(() => toFormState(DEFAULT_USER_PROFILE));
  const [formError, setFormError] = useState("");
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const baseId = useId();
  const firstNameId = `${baseId}-first-name`;
  const lastNameId = `${baseId}-last-name`;
  const ageId = `${baseId}-age`;
  const genderId = `${baseId}-gender`;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLDivElement | null>(null);
  const [isModalActive, setIsModalActive] = useState(false);

  useEffect(() => {
    const root = document.createElement("div");
    root.dataset.profileModalPortal = "true";
    document.body.appendChild(root);
    setPortalRoot(root);

    return () => root.remove();
  }, []);

  useEffect(() => {
    setIsModalActive(isOpen);
    if (isOpen) {
      setForm(toFormState(profile));
      setFormError("");
    }
  }, [isOpen, profile]);

  useEffect(() => {
    if (!isModalActive) {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
      return;
    }

    if (!portalRoot) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const previousInert = new Map<HTMLElement, boolean>();

    for (const child of Array.from(document.body.children)) {
      if (!(child instanceof HTMLElement) || child === portalRoot) continue;
      previousInert.set(child, child.inert);
      child.inert = true;
    }

    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>("[data-dialog-initial-focus]")?.focus();
    });

    const focusableElements = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]'),
      );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        dialogRef.current?.focus();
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
      previousInert.forEach((wasInert, element) => {
        element.inert = wasInert;
      });
      document.body.style.overflow = previousOverflow;
    };
  }, [isModalActive, onClose, portalRoot]);

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsProcessingImage(true);
    setFormError("");

    try {
      const avatarDataUrl = await prepareProfileImage(file);
      setForm((current) => ({ ...current, avatarDataUrl }));
      showToast("تصویر پروفایل آماده شد؛ برای ذخیره، تغییرات را ثبت کنید.", "success");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "پردازش تصویر ناموفق بود.",
        "error",
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const age = form.age.trim() === "" ? null : Number(form.age);

    if (!firstName || !lastName) {
      setFormError("نام و نام خانوادگی را وارد کنید.");
      return;
    }

    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      setFormError("سن باید عددی بین ۱ تا ۱۲۰ باشد.");
      return;
    }

    try {
      setUserProfile({
        firstName,
        lastName,
        age,
        gender: form.gender,
        avatarDataUrl: form.avatarDataUrl,
      });
      showToast("پروفایل محلی ذخیره شد.", "success");
      onClose();
    } catch {
      showToast("ذخیره پروفایل در حافظه محلی انجام نشد؛ فضای ذخیره‌سازی را بررسی کنید.", "error");
    }
  };

  if (!portalRoot) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="profile-modal-backdrop"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${baseId}-title`}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.16 } }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
          className="fixed inset-0 z-[185] bg-black/65 backdrop-blur-[2px]"
        >
          <PresenceGate>
            {({ gate }) => (
              <div
                inert={gate.inert}
                style={gate.style}
                className="relative flex size-full items-end justify-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:items-center sm:p-5"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="بستن پنجره پروفایل"
                  onClick={onClose}
                  className="absolute inset-0 cursor-default border-0 bg-transparent p-0"
                />
                <CenterMorphModal
                  ref={dialogRef}
                  reducedMotion={reduceMotion}
                  cornerRadius={28}
                  tabIndex={-1}
                  className="relative z-10 w-full max-w-lg outline-none"
                >
                  <section className="bezel-shell">
                    <div className="bezel-core flex max-h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-[26px] border border-border-color bg-card-bg-solid text-right shadow-2xl">
                      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-color px-4 py-3.5 sm:px-5">
                        <div className="min-w-0">
                          <h2 id={`${baseId}-title`} className="text-sm font-bold text-text-primary">
                            پروفایل کاربر
                          </h2>
                          <p className="mt-1 text-[11px] text-text-muted">
                            اطلاعات شخصی این دستگاه
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={onClose}
                          aria-label="بستن"
                          className="size-9 shrink-0"
                        >
                          <X className="size-4" />
                        </Button>
                      </header>

                      <form onSubmit={handleSubmit} noValidate className="min-h-0 flex-1 overflow-y-auto">
                        <div className="space-y-5 p-4 sm:p-5">
                          <div className="flex items-center gap-4 rounded-2xl border border-border-color bg-card-hover-bg p-3">
                            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-color bg-bg-main text-text-muted">
                              {form.avatarDataUrl ? (
                                <Image
                                  src={form.avatarDataUrl}
                                  alt="پیش‌نمایش تصویر پروفایل"
                                  width={64}
                                  height={64}
                                  unoptimized
                                  className="size-full object-cover"
                                />
                              ) : (
                                <UserRound className="size-7" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="text-xs font-semibold text-text-primary">تصویر پروفایل</div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isProcessingImage}
                                  onClick={() => fileInputRef.current?.click()}
                                >
                                  <Camera className="size-3.5" />
                                  {isProcessingImage ? "در حال پردازش..." : "انتخاب تصویر"}
                                </Button>
                                {form.avatarDataUrl && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setForm((current) => ({ ...current, avatarDataUrl: null }))}
                                  >
                                    <Trash2 className="size-3.5" />
                                    حذف تصویر
                                  </Button>
                                )}
                              </div>
                              <p className="text-[10px] leading-5 text-text-muted">
                                JPG، PNG یا WebP؛ حداکثر ۸ مگابایت. تصویر به‌صورت محلی و فشرده ذخیره می‌شود.
                              </p>
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleImageChange}
                                tabIndex={-1}
                                aria-label="انتخاب تصویر پروفایل"
                                className="sr-only"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-2">
                              <Label htmlFor={firstNameId}>نام</Label>
                              <Input
                                id={firstNameId}
                                value={form.firstName}
                                onChange={(event) => {
                                  setForm((current) => ({ ...current, firstName: event.target.value }));
                                  setFormError("");
                                }}
                                maxLength={60}
                                autoComplete="given-name"
                                data-dialog-initial-focus
                                placeholder="نام"
                                error={formError && !form.firstName.trim() ? formError : undefined}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor={lastNameId}>نام خانوادگی</Label>
                              <Input
                                id={lastNameId}
                                value={form.lastName}
                                onChange={(event) => {
                                  setForm((current) => ({ ...current, lastName: event.target.value }));
                                  setFormError("");
                                }}
                                maxLength={80}
                                autoComplete="family-name"
                                placeholder="نام خانوادگی"
                                error={formError && !form.lastName.trim() ? formError : undefined}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor={ageId}>سن <span className="font-normal text-text-muted">(اختیاری)</span></Label>
                              <Input
                                id={ageId}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={120}
                                step={1}
                                value={form.age}
                                onChange={(event) => {
                                  setForm((current) => ({ ...current, age: event.target.value }));
                                  setFormError("");
                                }}
                                placeholder="مثلاً ۳۰"
                                error={formError.includes("سن") ? formError : undefined}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor={genderId}>جنسیت <span className="font-normal text-text-muted">(اختیاری)</span></Label>
                              <Select
                                id={genderId}
                                value={form.gender}
                                onChange={(event) =>
                                  setForm((current) => ({
                                    ...current,
                                    gender: event.target.value as UserProfileGender,
                                  }))
                                }
                                size="md"
                                dir="rtl"
                              >
                                <option value="">انتخاب نشده</option>
                                <option value="female">زن</option>
                                <option value="male">مرد</option>
                                <option value="non-binary">غیردودویی</option>
                                <option value="prefer-not-to-say">ترجیح می‌دهم نگویم</option>
                              </Select>
                            </div>
                          </div>

                          {formError && (
                            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                              {formError}
                            </p>
                          )}

                          <p className="rounded-xl border border-border-color bg-card-hover-bg px-3 py-2.5 text-[11px] leading-5 text-text-muted">
                            این پروفایل حساب ورود یا احراز هویت نیست. اطلاعات و تصویر فقط در حافظه محلی همین مرورگر ذخیره می‌شوند و به Cloudflare یا دستگاه‌های ESP ارسال نمی‌شوند.
                          </p>
                        </div>

                        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border-color px-4 py-3 sm:px-5">
                          <Button type="button" variant="ghost" onClick={onClose}>
                            انصراف
                          </Button>
                          <Button type="submit" disabled={isProcessingImage}>
                            ذخیره پروفایل
                          </Button>
                        </footer>
                      </form>
                    </div>
                  </section>
                </CenterMorphModal>
              </div>
            )}
          </PresenceGate>
        </m.div>
      )}
    </AnimatePresence>,
    portalRoot,
  );
}
