"use client";

import {
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  ShieldCheck,
  Trash2,
  UserRound,
} from "@/components/ui/dashboard-direct-icons";
import Image from "next/image";
import { type ChangeEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/grid";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getRoleDisplayLabel, useAuthStore, validatePasswordStrength } from "@/features/auth";
import {
  type UserProfile,
  type UserProfileGender,
  useIoTStore,
  usePreferencesStore,
} from "@/features/iot";
import { prepareProfileImage } from "./profileImage";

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

function isUserProfileGender(value: string): value is UserProfileGender {
  return (
    value === "" ||
    value === "female" ||
    value === "male" ||
    value === "non-binary" ||
    value === "prefer-not-to-say"
  );
}

export default function ProfileWorkspace() {
  const sessionUser = useAuthStore((state) => state.session?.user ?? null);
  const updateUser = useAuthStore((state) => state.updateUser);
  const changeOwnPassword = useAuthStore((state) => state.changeOwnPassword);
  const logout = useAuthStore((state) => state.logout);

  const profile = usePreferencesStore((state) => state.userProfile);
  const setUserProfile = usePreferencesStore((state) => state.setUserProfile);
  const showToast = useIoTStore((state) => state.showToast);

  const [form, setForm] = useState<ProfileFormState>(() => toFormState(profile));
  const [formError, setFormError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();

  useEffect(() => {
    if (!sessionUser) return;

    setForm({
      firstName: sessionUser.profile.firstName || profile.firstName,
      lastName: sessionUser.profile.lastName || profile.lastName,
      age: sessionUser.profile.age === null ? "" : String(sessionUser.profile.age),
      gender: sessionUser.profile.gender,
      avatarDataUrl: sessionUser.profile.avatarDataUrl ?? profile.avatarDataUrl,
    });
  }, [sessionUser?.id, sessionUser, profile.firstName, profile.lastName, profile.avatarDataUrl]);

  const firstNameId = `${baseId}-first-name`;
  const lastNameId = `${baseId}-last-name`;
  const ageId = `${baseId}-age`;
  const genderId = `${baseId}-gender`;
  const currentPasswordId = `${baseId}-current-pass`;
  const newPasswordId = `${baseId}-new-pass`;
  const confirmPasswordId = `${baseId}-confirm-pass`;
  const fullName = [form.firstName, form.lastName].filter(Boolean).join(" ").trim();

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setIsProcessingImage(true);
    setFormError("");

    try {
      const avatarDataUrl = await prepareProfileImage(file);
      setForm((current) => ({ ...current, avatarDataUrl }));
      showToast("تصویر پروفایل آماده شد؛ برای ذخیره، تغییرات را ثبت کن.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "پردازش تصویر ناموفق بود.", "error");
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    const age = form.age.trim() === "" ? null : Number(form.age);

    if (!firstName || !lastName) {
      setFormError("نام و نام خانوادگی را وارد کن.");

      return;
    }

    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      setFormError("سن باید عددی بین 1 تا 120 باشد.");

      return;
    }

    setIsSavingProfile(true);
    setFormError("");

    try {
      if (sessionUser) {
        const result = await updateUser({
          target: "profile",
          input: {
            firstName,
            lastName,
            age,
            gender: form.gender,
            avatarDataUrl: form.avatarDataUrl,
          },
        });

        if (!result.ok) {
          setFormError(result.error || "ذخیره پروفایل در سرور ناموفق بود.");
          showToast(result.error || "ذخیره پروفایل در سرور ناموفق بود.", "error");

          return;
        }
      }

      setUserProfile({
        profileId: profile.profileId,
        firstName,
        lastName,
        age: age === null ? "" : String(age),
        gender: form.gender,
        avatarDataUrl: form.avatarDataUrl ?? "",
      });

      showToast("پروفایل حساب کاربری ذخیره شد.", "success");
    } catch {
      showToast("ذخیره پروفایل انجام نشد؛ دوباره تلاش کن.", "error");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");

    if (!currentPassword) {
      setPasswordError("رمز عبور فعلی را وارد کن.");

      return;
    }

    const strengthErr = validatePasswordStrength(newPassword);

    if (strengthErr) {
      setPasswordError(strengthErr);

      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError("تکرار رمز عبور جدید با رمز جدید مطابقت ندارد.");

      return;
    }

    setIsChangingPassword(true);
    const result = await changeOwnPassword(currentPassword, newPassword);
    setIsChangingPassword(false);

    if (!result.ok) {
      setPasswordError(result.error || "تغییر رمز عبور ناموفق بود.");

      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    showToast("رمز عبور حساب کاربری با موفقیت تغییر یافت.", "success");
  };

  return (
    <Container
      size="lg"
      className="@container/workspace max-w-5xl space-y-fluid-sm text-start"
      dir="rtl"
    >
      <header className="flex flex-wrap items-center justify-between gap-fluid-sm border-b border-border-color pb-fluid-sm">
        <div className="flex min-w-0 items-center gap-fluid-sm">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg text-accent3">
            <UserRound className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="heading-page">پروفایل کاربر</h1>
            <div className="mt-fluid-unit flex flex-wrap items-center gap-2 text-xs text-text-muted">
              {sessionUser ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-md border border-accent3/35 bg-accent3-transparent px-2 py-0.5 font-semibold text-accent3">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    {getRoleDisplayLabel(sessionUser.role)}
                  </span>
                  <span dir="ltr" className="font-mono">
                    @{sessionUser.username}
                  </span>
                </>
              ) : (
                <span>اطلاعات شخصی و تصویر نمایه خود را مدیریت کن.</span>
              )}
            </div>
          </div>
        </div>

        {sessionUser && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void logout()}
            className="border-destructive/35 text-destructive hover:bg-destructive/10"
          >
            <LogOut className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
            خروج از حساب کاربری
          </Button>
        )}
      </header>

      <form onSubmit={handleSubmit} noValidate className="space-y-fluid-md">
        <section className="rounded-2xl border border-border-color bg-card-bg p-fluid-md shadow-sm">
          <div className="flex flex-col gap-fluid-sm sm:flex-row sm:items-center">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-color bg-card-hover-bg text-text-muted">
              {form.avatarDataUrl ? (
                <Image
                  src={form.avatarDataUrl}
                  alt="پیش‌نمایش تصویر پروفایل"
                  width={80}
                  height={80}
                  unoptimized
                  className="size-full object-cover"
                />
              ) : (
                <UserRound className="size-8" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-fluid-xs">
              <h2 className="heading-panel">تصویر پروفایل</h2>
              <p className="text-xs leading-5 text-text-muted">
                تصویر برای کاهش حجم به‌صورت خودکار بهینه شده و برای حساب شخصی تو ذخیره می‌شود.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isProcessingImage}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="size-3.5" aria-hidden="true" />
                  {isProcessingImage ? "در حال پردازش…" : "انتخاب تصویر"}
                </Button>
                {form.avatarDataUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setForm((current) => ({ ...current, avatarDataUrl: null }))}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    حذف تصویر
                  </Button>
                )}
              </div>
              <p className="text-micro text-text-muted">
                JPG، PNG یا WebP؛ حداکثر حجم ورودی 8 مگابایت.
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
        </section>

        <section className="rounded-2xl border border-border-color bg-card-bg p-fluid-md shadow-sm">
          <div className="mb-fluid-sm">
            <h2 className="heading-panel">اطلاعات شخصی</h2>
            <p className="mt-fluid-unit text-xs text-text-muted">
              {fullName || "نام و مشخصات خود را وارد کن."}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-2">
            <div className="space-y-fluid-xs">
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
                placeholder="نام"
                {...(formError && !form.firstName.trim() ? { error: formError } : {})}
              />
            </div>
            <div className="space-y-fluid-xs">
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
                {...(formError && !form.lastName.trim() ? { error: formError } : {})}
              />
            </div>
            <div className="space-y-fluid-xs">
              <Label htmlFor={ageId}>
                سن <span className="font-normal text-text-muted">(اختیاری)</span>
              </Label>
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
                placeholder="مثلاً 30"
                {...(formError.includes("سن") ? { error: formError } : {})}
              />
            </div>
            <div className="space-y-fluid-xs">
              <Label htmlFor={genderId}>
                جنسیت <span className="font-normal text-text-muted">(اختیاری)</span>
              </Label>
              <Select
                id={genderId}
                value={form.gender}
                onChange={(event) => {
                  const gender = event.target.value;

                  if (!isUserProfileGender(gender)) return;

                  setForm((current) => ({
                    ...current,
                    gender,
                  }));
                }}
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
            <p
              role="alert"
              className="mt-fluid-sm rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {formError}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-fluid-sm rounded-xl border border-border-color bg-card-hover-bg/50 px-fluid-md py-fluid-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-text-muted">
            تغییرات پروفایل و ترجیحات شخصی داشبورد به‌صورت اختصاصی برای همین حساب کاربری همگام‌سازی
            می‌شوند.
          </p>
          <Button
            type="submit"
            disabled={isProcessingImage || isSavingProfile}
            className="shrink-0"
          >
            {isSavingProfile ? "در حال ذخیره…" : "ذخیره پروفایل"}
          </Button>
        </section>
      </form>

      {sessionUser && (
        <form
          onSubmit={handleChangePassword}
          noValidate
          className="space-y-fluid-sm rounded-2xl border border-border-color bg-card-bg p-fluid-md shadow-sm"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-accent3" aria-hidden="true" />
            <h2 className="heading-panel">تغییر رمز عبور حساب</h2>
          </div>

          <div className="grid grid-cols-1 items-start gap-fluid-sm @3xl/workspace:grid-cols-3">
            <div className="space-y-fluid-xs">
              <Label
                htmlFor={currentPasswordId}
                className="text-sm font-semibold text-text-primary"
              >
                رمز عبور فعلی
              </Label>
              <div className="relative" dir="ltr">
                <Input
                  id={currentPasswordId}
                  dir="ltr"
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setPasswordError("");
                  }}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="••••••••"
                  className="h-11 pe-12 text-base sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  aria-label={
                    showCurrentPassword ? "پنهان کردن رمز عبور فعلی" : "نمایش رمز عبور فعلی"
                  }
                  aria-pressed={showCurrentPassword}
                  className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  {showCurrentPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-fluid-xs">
              <Label htmlFor={newPasswordId} className="text-sm font-semibold text-text-primary">
                رمز عبور جدید
              </Label>
              <div className="relative" dir="ltr">
                <Input
                  id={newPasswordId}
                  dir="ltr"
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPasswordError("");
                  }}
                  aria-describedby={`${newPasswordId}-hint`}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-11 pe-12 text-base sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? "پنهان کردن رمز عبور جدید" : "نمایش رمز عبور جدید"}
                  aria-pressed={showNewPassword}
                  className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  {showNewPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p id={`${newPasswordId}-hint`} className="text-xs leading-5 text-text-primary/85">
                حداقل 8 کاراکتر شامل عدد و حرف
              </p>
            </div>

            <div className="space-y-fluid-xs">
              <Label
                htmlFor={confirmPasswordId}
                className="text-sm font-semibold text-text-primary"
              >
                تکرار رمز عبور جدید
              </Label>
              <div className="relative" dir="ltr">
                <Input
                  id={confirmPasswordId}
                  dir="ltr"
                  type={showConfirmNewPassword ? "text" : "password"}
                  value={confirmNewPassword}
                  onChange={(e) => {
                    setConfirmNewPassword(e.target.value);
                    setPasswordError("");
                  }}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="تکرار رمز جدید"
                  className="h-11 pe-12 text-base sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                  aria-label={
                    showConfirmNewPassword
                      ? "پنهان کردن تکرار رمز عبور جدید"
                      : "نمایش تکرار رمز عبور جدید"
                  }
                  aria-pressed={showConfirmNewPassword}
                  className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  {showConfirmNewPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {passwordError && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {passwordError}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="outline"
              disabled={isChangingPassword}
              className="min-h-11"
            >
              {isChangingPassword ? "در حال تغییر رمز…" : "ثبت رمز عبور جدید"}
            </Button>
          </div>
        </form>
      )}
    </Container>
  );
}
