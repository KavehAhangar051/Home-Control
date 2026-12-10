"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, KeyRound, LogOut, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { getRoleDisplayLabel, useAuthStore, validatePasswordStrength } from "@/features/auth";
import { Container } from "@/components/ui/grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  usePreferencesStore,
  type UserProfile,
  type UserProfileGender,
} from "@/features/iot/hooks/usePreferencesStore";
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
  const updateOwnProfile = useAuthStore((state) => state.updateOwnProfile);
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
      showToast("تصویر پروفایل آماده شد؛ برای ذخیره، تغییرات را ثبت کنید.", "success");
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
      setFormError("نام و نام خانوادگی را وارد کنید.");

      return;
    }

    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      setFormError("سن باید عددی بین ۱ تا ۱۲۰ باشد.");

      return;
    }

    setIsSavingProfile(true);
    setFormError("");

    try {
      setUserProfile({
        profileId: profile.profileId,
        firstName,
        lastName,
        age,
        gender: form.gender,
        avatarDataUrl: form.avatarDataUrl,
      });

      if (sessionUser) {
        const result = await updateOwnProfile({
          firstName,
          lastName,
          age,
          gender: form.gender,
          avatarDataUrl: form.avatarDataUrl,
        });

        if (!result.ok) {
          setFormError(result.error || "ذخیره پروفایل در سرور ناموفق بود.");
          showToast(result.error || "ذخیره پروفایل در سرور ناموفق بود.", "error");

          return;
        }
      }

      showToast("پروفایل حساب کاربری ذخیره شد.", "success");
    } catch {
      showToast("ذخیره پروفایل انجام نشد؛ لطفاً دوباره تلاش کنید.", "error");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");

    if (!currentPassword) {
      setPasswordError("رمز عبور فعلی را وارد کنید.");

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
    showToast("رمز عبور حساب کاربری با موفقیت تغییر یافت.", "success");
  };

  return (
    <Container
      size="lg"
      className="@container/workspace mx-auto max-w-5xl space-y-5 px-0 py-2 text-right sm:space-y-6 sm:px-4 sm:py-6 lg:px-6"
      dir="rtl"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border-color pb-4 sm:pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg text-accent3">
            <UserRound className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-snug text-text-primary sm:text-2xl">
              پروفایل کاربر
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-muted">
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
                <span>اطلاعات شخصی و تصویر نمایه خود را مدیریت کنید.</span>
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
            <LogOut className="size-3.5" aria-hidden="true" />
            خروج از حساب کاربری
          </Button>
        )}
      </header>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <section className="rounded-2xl border border-border-color bg-card-bg p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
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

            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-sm font-semibold text-text-primary">تصویر پروفایل</div>
              <p className="text-xs leading-5 text-text-muted">
                تصویر برای کاهش حجم به‌صورت خودکار بهینه شده و برای حساب شخصی شما ذخیره می‌شود.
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
                  {isProcessingImage ? "در حال پردازش..." : "انتخاب تصویر"}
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
              <p className="text-[11px] text-text-muted">
                JPG، PNG یا WebP؛ حداکثر حجم ورودی ۸ مگابایت.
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

        <section className="rounded-2xl border border-border-color bg-card-bg p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-text-primary">اطلاعات شخصی</h2>
            <p className="mt-1 text-xs text-text-muted">
              {fullName || "نام و مشخصات خود را وارد کنید."}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                placeholder="مثلاً ۳۰"
                error={formError.includes("سن") ? formError : undefined}
              />
            </div>
            <div className="space-y-2">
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
              className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {formError}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-border-color bg-card-hover-bg/50 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <p className="text-xs leading-5 text-text-muted">
            تغییرات پروفایل و ترجیحات شخصی داشبورد به‌صورت اختصاصی برای همین حساب کاربری همگام‌سازی
            می‌شوند.
          </p>
          <Button
            type="submit"
            disabled={isProcessingImage || isSavingProfile}
            className="shrink-0"
          >
            {isSavingProfile ? "در حال ذخیره..." : "ذخیره پروفایل"}
          </Button>
        </section>
      </form>

      {sessionUser && (
        <form
          onSubmit={handleChangePassword}
          noValidate
          className="space-y-4 rounded-2xl border border-border-color bg-card-bg p-4 shadow-sm sm:p-5"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-accent3" aria-hidden="true" />
            <h2 className="text-sm font-bold text-text-primary">تغییر رمز عبور حساب</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={currentPasswordId}>رمز عبور فعلی</Label>
              <Input
                id={currentPasswordId}
                dir="ltr"
                type="password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPasswordError("");
                }}
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={newPasswordId}>رمز عبور جدید</Label>
              <Input
                id={newPasswordId}
                dir="ltr"
                type="password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPasswordError("");
                }}
                autoComplete="new-password"
                placeholder="حداقل ۸ کاراکتر + عدد"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={confirmPasswordId}>تکرار رمز عبور جدید</Label>
              <Input
                id={confirmPasswordId}
                dir="ltr"
                type="password"
                value={confirmNewPassword}
                onChange={(e) => {
                  setConfirmNewPassword(e.target.value);
                  setPasswordError("");
                }}
                autoComplete="new-password"
                placeholder="تکرار رمز جدید"
              />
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
            <Button type="submit" variant="outline" disabled={isChangingPassword}>
              {isChangingPassword ? "در حال تغییر رمز..." : "ثبت رمز عبور جدید"}
            </Button>
          </div>
        </form>
      )}
    </Container>
  );
}
