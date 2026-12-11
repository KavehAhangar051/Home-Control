"use client";

import type { RefObject } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton } from "@/components/microinteractions/hold-confirm";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { Lock } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CompositeDevice, Segment } from "@/features/iot/hooks/store/types";
import { createDefaultPermissionsForRole, getUserDisplayName } from "../core/permissions";
import type { AuthUser } from "../types";
import { UsersManagementPermissionsForm } from "./UsersManagementPermissionsForm";
import type { UsersManagementEditorState } from "./useUsersManagementEditor";

interface UsersManagementUserEditorProps {
  user: AuthUser | null;
  formId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  availableGroups: string[];
  compositeDevices: CompositeDevice[];
  selectableSegments: Segment[];
  editor: UsersManagementEditorState;
}

export function UsersManagementUserEditor({
  user,
  formId,
  headingRef,
  availableGroups,
  compositeDevices,
  selectableSegments,
  editor,
}: UsersManagementUserEditorProps) {
  const {
    draft,
    setDraft,
    isSavingUser,
    showResetPassword,
    setShowResetPassword,
    resetPasswordValue,
    setResetPasswordValue,
    resetPasswordError,
    setResetPasswordError,
    isResettingPassword,
    handleSaveDraft,
    handleResetPassword,
    handleDeleteUser,
  } = editor;

  if (!user) {
    return (
      <div className="rounded-2xl border border-dashed border-border-color p-fluid-md text-center text-xs text-text-muted">
        کاربری برای ویرایش انتخاب نشده است.
      </div>
    );
  }

  if (user.role === "owner") {
    return (
      <div className="rounded-2xl border border-border-color bg-card-bg p-fluid-md space-y-fluid-xs">
        <div className="flex items-center gap-2 text-accent3">
          <ShieldCheck className="size-5" aria-hidden="true" />
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="heading-panel min-w-0 wrap-anywhere focus-visible:outline-2 focus-visible:outline-accent3"
          >
            {getUserDisplayName(user)} (@{user.username})
          </h2>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          این حساب متعلق به رئیس سامانه است. رئیس به‌صورت دائمی به تمام بخش‌ها، سخت‌افزار، تنظیمات،
          مدیریت کاربران و گزارش‌های نظارتی دسترسی کامل دارد و توسط هیچ حساب دیگری قابل مسدودسازی یا
          حذف نیست.
        </p>
      </div>
    );
  }

  if (!draft) return null;

  return (
    <div className="space-y-fluid-md rounded-2xl border border-border-color bg-card-bg p-fluid-md shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-fluid-xs border-b border-border-color pb-fluid-sm">
        <div>
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="heading-panel min-w-0 wrap-anywhere focus-visible:outline-2 focus-visible:outline-accent3"
          >
            دسترسی‌های {user.profile.displayName}
          </h2>
          <p dir="ltr" className="font-mono text-xs text-text-muted">
            @{user.username}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 w-full whitespace-normal text-right sm:w-auto"
          onClick={() =>
            setDraft((previous) =>
              previous
                ? { ...previous, permissions: createDefaultPermissionsForRole(previous.role) }
                : previous,
            )
          }
        >
          اعمال الگوی پیش‌فرض نقش
        </Button>
      </div>

      <UsersManagementPermissionsForm
        formId={formId}
        draft={draft}
        setDraft={setDraft}
        availableGroups={availableGroups}
        compositeDevices={compositeDevices}
        selectableSegments={selectableSegments}
      />

      <AutoHeight deps={[showResetPassword]}>
        {showResetPassword && (
          <div className="space-y-2.5 rounded-xl border border-border-color bg-bg-main/70 p-3.5">
            <Label htmlFor={`${formId}-reset-pass`}>رمز عبور جدید کاربر</Label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                id={`${formId}-reset-pass`}
                dir="ltr"
                type="password"
                value={resetPasswordValue}
                onChange={(event) => {
                  setResetPasswordValue(event.target.value);
                  setResetPasswordError("");
                }}
                placeholder="حداقل ۸ کاراکتر و یک عدد"
                className="w-full sm:max-w-xs"
              />
              <Button
                type="button"
                size="sm"
                disabled={isResettingPassword}
                onClick={() => void handleResetPassword()}
                className="min-h-11 w-full sm:min-h-8 sm:w-auto"
              >
                {isResettingPassword ? "در حال ثبت..." : "ثبت رمز جدید"}
              </Button>
            </div>
            {resetPasswordError && (
              <p role="alert" className="text-xs text-destructive">
                {resetPasswordError}
              </p>
            )}
          </div>
        )}
      </AutoHeight>

      <div className="flex flex-col gap-fluid-sm border-t border-border-color pt-fluid-sm sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          disabled={isSavingUser}
          onClick={() => void handleSaveDraft()}
          className="min-h-11 w-full sm:w-auto"
        >
          {isSavingUser ? "در حال ذخیره..." : "ذخیره دسترسی‌ها"}
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowResetPassword((previous) => !previous)}
            className="min-h-11 sm:min-h-8"
          >
            <Lock className="size-3.5" aria-hidden="true" />
            بازنشانی رمز عبور
          </Button>
          <HoldConfirmButton
            tone="destructive"
            label="حذف حساب کاربر"
            holdingLabel="نگه دارید برای حذف..."
            confirmedLabel="در حال حذف..."
            onConfirm={() => void handleDeleteUser()}
            buttonClassName="min-h-11 w-full px-3 text-xs sm:w-auto"
            dialog={{
              label: "تأیید حذف کاربر",
              question: `آیا از حذف کامل حساب «${getUserDisplayName(user)}» اطمینان دارید؟`,
              cancel: "انصراف",
              confirm: "حذف کامل",
            }}
          />
        </div>
      </div>
    </div>
  );
}
