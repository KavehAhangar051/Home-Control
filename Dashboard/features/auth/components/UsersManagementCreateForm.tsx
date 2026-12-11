"use client";

import type { FormEvent } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { UserRole } from "../types";

interface UsersManagementCreateFormProps {
  formId: string;
  isOpen: boolean;
  displayName: string;
  username: string;
  password: string;
  role: Exclude<UserRole, "owner">;
  error: string;
  isCreating: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDisplayNameChange: (value: string) => void;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onRoleChange: (value: Exclude<UserRole, "owner">) => void;
  onCancel: () => void;
}

export function UsersManagementCreateForm({
  formId,
  isOpen,
  displayName,
  username,
  password,
  role,
  error,
  isCreating,
  onSubmit,
  onDisplayNameChange,
  onUsernameChange,
  onPasswordChange,
  onRoleChange,
  onCancel,
}: UsersManagementCreateFormProps) {
  return (
    <AutoHeight deps={[isOpen]}>
      {isOpen && (
        <form
          onSubmit={onSubmit}
          noValidate
          className="mt-fluid-md space-y-fluid-sm rounded-2xl border border-accent3/35 bg-card-bg p-fluid-md shadow-sm"
        >
          <h2 className="heading-panel">ساخت حساب کاربری جدید</h2>
          <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-4">
            <div className="space-y-fluid-xs">
              <Label htmlFor={`${formId}-new-display`}>نام نمایشی</Label>
              <Input
                id={`${formId}-new-display`}
                value={displayName}
                onChange={(e) => {
                  onDisplayNameChange(e.target.value);
                }}
                placeholder="مثلاً علی یا اتاق کنترل"
                maxLength={80}
              />
            </div>
            <div className="space-y-fluid-xs">
              <Label htmlFor={`${formId}-new-user`}>نام کاربری</Label>
              <Input
                id={`${formId}-new-user`}
                dir="ltr"
                value={username}
                onChange={(e) => {
                  onUsernameChange(e.target.value);
                }}
                placeholder="ali.home"
                maxLength={32}
              />
            </div>
            <div className="space-y-fluid-xs">
              <Label htmlFor={`${formId}-new-pass`}>رمز عبور اولیه</Label>
              <Input
                id={`${formId}-new-pass`}
                dir="ltr"
                type="password"
                value={password}
                onChange={(e) => {
                  onPasswordChange(e.target.value);
                }}
                placeholder="حداقل ۸ کاراکتر + عدد"
                maxLength={128}
              />
            </div>
            <div className="space-y-fluid-xs">
              <Label htmlFor={`${formId}-new-role`}>نقش</Label>
              <Select
                id={`${formId}-new-role`}
                dir="rtl"
                size="md"
                value={role}
                className="min-h-11"
                onChange={(e) => {
                  onRoleChange(e.target.value === "manager" ? "manager" : "member");
                }}
              >
                <option value="member">عضو (محدود / فرزند یا کارمند)</option>
                <option value="manager">ناظر (مدیر میانی)</option>
              </Select>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              className="min-h-11 sm:min-h-8"
            >
              انصراف
            </Button>
            <Button type="submit" size="sm" disabled={isCreating} className="min-h-11 sm:min-h-8">
              {isCreating ? "در حال ساخت..." : "ثبت کاربر جدید"}
            </Button>
          </div>
        </form>
      )}
    </AutoHeight>
  );
}
