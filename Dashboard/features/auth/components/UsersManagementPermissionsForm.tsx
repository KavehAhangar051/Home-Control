"use client";

import type { Dispatch, SetStateAction } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { CompositeDevice, Segment } from "@/features/iot";
import { ALL_WORKSPACE_ACCESS_VIEWS } from "../core/permissions";
import type { UserAccountStatus, UserPermissions, UserRole, WorkspaceAccessView } from "../types";
import { UsersManagementDeviceAccess } from "./UsersManagementDeviceAccess";
import { toggleStringItem } from "./usersManagement.helpers";

export interface UserDraftState {
  displayName: string;
  role: Exclude<UserRole, "owner">;
  status: UserAccountStatus;
  permissions: UserPermissions;
}

const VIEW_LABELS: Record<WorkspaceAccessView, string> = {
  home: "داشبورد خانه (همیشه فعال)",
  easy_setup: "راه‌اندازی آسوده سیستم",
  analytics: "تحلیل سنسورها",
  modules: "ماژول‌ها و قطعات",
  lighting: "تجهیزات روشنایی",
  automations: "اتوماسیون‌ها",
  settings: "تنظیمات داشبورد",
};

interface UsersManagementPermissionsFormProps {
  formId: string;
  draft: UserDraftState;
  setDraft: Dispatch<SetStateAction<UserDraftState | null>>;
  availableGroups: string[];
  compositeDevices: CompositeDevice[];
  selectableSegments: Segment[];
}

export function UsersManagementPermissionsForm({
  formId,
  draft,
  setDraft,
  availableGroups,
  compositeDevices,
  selectableSegments,
}: UsersManagementPermissionsFormProps) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-edit-display`}>نام نمایشی</Label>
          <Input
            id={`${formId}-edit-display`}
            value={draft.displayName}
            onChange={(e) =>
              setDraft((prev) => (prev ? { ...prev, displayName: e.target.value } : prev))
            }
            maxLength={80}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-edit-role`}>نقش کاربری</Label>
          <Select
            id={`${formId}-edit-role`}
            dir="rtl"
            size="md"
            value={draft.role}
            className="min-h-11"
            onChange={(e) => {
              const nextRole = e.target.value === "manager" ? "manager" : "member";
              setDraft((prev) => (prev ? { ...prev, role: nextRole } : prev));
            }}
          >
            <option value="member">عضو</option>
            <option value="manager">ناظر</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-edit-status`}>وضعیت حساب</Label>
          <Select
            id={`${formId}-edit-status`}
            dir="rtl"
            size="md"
            value={draft.status}
            className="min-h-11"
            onChange={(e) => {
              const nextStatus = e.target.value === "suspended" ? "suspended" : "active";
              setDraft((prev) => (prev ? { ...prev, status: nextStatus } : prev));
            }}
          >
            <option value="active">فعال</option>
            <option value="suspended">مسدود شده (ممنوعیت ورود)</option>
          </Select>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-border-color pt-4">
        <h3 className="heading-group">صفحات مجاز داشبورد</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ALL_WORKSPACE_ACCESS_VIEWS.map((view) => {
            const isHome = view === "home";
            const checked = isHome || draft.permissions.allowedViews.includes(view);
            const checkboxId = `${formId}-view-${view}`;

            return (
              <label
                key={view}
                htmlFor={checkboxId}
                className={`flex min-h-11 items-center gap-2.5 rounded-xl border border-border-color bg-bg-main/60 px-3 py-2 text-xs ${
                  isHome ? "opacity-75" : "cursor-pointer hover:border-accent3/50"
                }`}
              >
                <Checkbox
                  id={checkboxId}
                  checked={checked}
                  disabled={isHome}
                  onCheckedChange={(next) => {
                    if (isHome) return;

                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            permissions: {
                              ...prev.permissions,
                              allowedViews: toggleStringItem(
                                prev.permissions.allowedViews,
                                view,
                                next,
                              ),
                            },
                          }
                        : prev,
                    );
                  }}
                />
                <span className="text-text-primary">{VIEW_LABELS[view]}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-border-color pt-4">
        <h3 className="heading-group">اختیارات عملیاتی</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              {
                key: "canControlOutputs",
                label: "کنترل خروجی‌ها و فرمان به دستگاه‌ها",
              },
              {
                key: "canExecuteMacros",
                label: "اجرای دکمه‌های سفارشی و سناریوها",
              },
              {
                key: "canUseVoiceCommands",
                label: "استفاده از فرمان صوتی",
              },
              {
                key: "canEditHardwareConfig",
                label: "افزودن/حذف قطعات و تغییر تنظیمات سخت‌افزار",
              },
            ] as const
          ).map((cap) => {
            const checkboxId = `${formId}-cap-${cap.key}`;

            return (
              <label
                key={cap.key}
                htmlFor={checkboxId}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border-color bg-bg-main/60 px-3 py-2 text-xs hover:border-accent3/50"
              >
                <Checkbox
                  id={checkboxId}
                  checked={draft.permissions[cap.key]}
                  onCheckedChange={(next) =>
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            permissions: {
                              ...prev.permissions,
                              [cap.key]: next,
                            },
                          }
                        : prev,
                    )
                  }
                />
                <span className="text-text-primary">{cap.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      <UsersManagementDeviceAccess
        formId={formId}
        draft={draft}
        setDraft={setDraft}
        availableGroups={availableGroups}
        compositeDevices={compositeDevices}
        selectableSegments={selectableSegments}
      />
    </>
  );
}
