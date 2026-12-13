"use client";

import type { Dispatch, SetStateAction } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { resolveSegmentGroup } from "@/features/iot";
import type { CompositeDevice, Segment } from "@/features/iot";
import type { DeviceAccessMode } from "../types";
import type { UserDraftState } from "./UsersManagementPermissionsForm";
import { toggleStringItem } from "./usersManagement.helpers";

interface UsersManagementDeviceAccessProps {
  formId: string;
  draft: UserDraftState;
  setDraft: Dispatch<SetStateAction<UserDraftState | null>>;
  availableGroups: string[];
  compositeDevices: CompositeDevice[];
  selectableSegments: Segment[];
}

export function UsersManagementDeviceAccess({
  formId,
  draft,
  setDraft,
  availableGroups,
  compositeDevices,
  selectableSegments,
}: UsersManagementDeviceAccessProps) {
  return (
    <div className="space-y-3 border-t border-border-color pt-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${formId}-device-mode`}>سیاست دسترسی به گروه‌ها و دستگاه‌ها</Label>
        <Select
          id={`${formId}-device-mode`}
          dir="rtl"
          size="md"
          value={draft.permissions.deviceAccess.mode}
          className="min-h-11"
          onChange={(e) => {
            const rawMode = e.target.value;

            const mode: DeviceAccessMode =
              rawMode === "allowlist" || rawMode === "denylist" ? rawMode : "all";

            setDraft((prev) =>
              prev
                ? {
                    ...prev,
                    permissions: {
                      ...prev.permissions,
                      deviceAccess: {
                        ...prev.permissions.deviceAccess,
                        mode,
                      },
                    },
                  }
                : prev,
            );
          }}
        >
          <option value="all">دسترسی به همه گروه‌ها و دستگاه‌ها</option>
          <option value="allowlist">فقط موارد انتخاب‌شده مجاز باشند (لیست سفید)</option>
          <option value="denylist">
            همه آزاد بجز موارد مسدودشده (لیست سیاه — مثلاً مسدود کردن در ورودی)
          </option>
        </Select>
      </div>

      <AutoHeight deps={[draft.permissions.deviceAccess.mode]}>
        {draft.permissions.deviceAccess.mode !== "all" && (
          <div className="space-y-3 rounded-xl border border-border-color bg-bg-main/60 p-3.5">
            <p className="text-xs text-text-secondary">
              {draft.permissions.deviceAccess.mode === "allowlist"
                ? "مواردی که تیک بخورند برای این کاربر نمایش داده شده و قابل کنترل خواهند بود."
                : "مواردی که تیک بخورند از دید و کنترل این کاربر پنهان و مسدود می‌شوند."}
            </p>

            {availableGroups.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-text-muted">گروه‌ها</span>
                <div className="flex flex-wrap gap-2">
                  {availableGroups.map((group) => {
                    const checked = draft.permissions.deviceAccess.groups.includes(group);

                    const gid = `${formId}-grp-${group}`;

                    return (
                      <label
                        key={group}
                        htmlFor={gid}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                      >
                        <Checkbox
                          id={gid}
                          size="sm"
                          checked={checked}
                          onCheckedChange={(next) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    permissions: {
                                      ...prev.permissions,
                                      deviceAccess: {
                                        ...prev.permissions.deviceAccess,
                                        groups: toggleStringItem(
                                          prev.permissions.deviceAccess.groups,
                                          group,
                                          next,
                                        ),
                                      },
                                    },
                                  }
                                : prev,
                            )
                          }
                        />
                        <span>{group}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {compositeDevices.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-text-muted">
                  تجهیزات ترکیبی (درب، ترموستات، RGB و ...)
                </span>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {compositeDevices.map((device) => {
                    const checked = draft.permissions.deviceAccess.compositeDeviceIds.includes(
                      device.id,
                    );

                    const cid = `${formId}-cmp-${device.id}`;

                    return (
                      <label
                        key={device.id}
                        htmlFor={cid}
                        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                      >
                        <Checkbox
                          id={cid}
                          size="sm"
                          checked={checked}
                          onCheckedChange={(next) =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    permissions: {
                                      ...prev.permissions,
                                      deviceAccess: {
                                        ...prev.permissions.deviceAccess,
                                        compositeDeviceIds: toggleStringItem(
                                          prev.permissions.deviceAccess.compositeDeviceIds,
                                          device.id,
                                          next,
                                        ),
                                      },
                                    },
                                  }
                                : prev,
                            )
                          }
                        />
                        <span className="truncate" title={device.title}>
                          {device.title}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {selectableSegments.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-text-muted">قطعات منفرد</span>
                <div className="custom-scrollbar grid max-h-[min(50dvh,28rem)] grid-cols-1 gap-1.5 overflow-y-auto overscroll-contain sm:grid-cols-2">
                  {selectableSegments.map((seg) => {
                    const checked = draft.permissions.deviceAccess.segmentIds.includes(seg.id);

                    const sid = `${formId}-seg-${seg.id}`;

                    return (
                      <label
                        key={seg.id}
                        htmlFor={sid}
                        className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Checkbox
                            id={sid}
                            size="sm"
                            checked={checked}
                            onCheckedChange={(next) =>
                              setDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      permissions: {
                                        ...prev.permissions,
                                        deviceAccess: {
                                          ...prev.permissions.deviceAccess,
                                          segmentIds: toggleStringItem(
                                            prev.permissions.deviceAccess.segmentIds,
                                            seg.id,
                                            next,
                                          ),
                                        },
                                      },
                                    }
                                  : prev,
                              )
                            }
                          />
                          <span className="truncate" title={seg.title}>
                            {seg.title}
                          </span>
                        </span>
                        <span dir="ltr" className="shrink-0 font-mono text-[10px] text-text-muted">
                          {resolveSegmentGroup(seg.group)} · {seg.pin}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </AutoHeight>
    </div>
  );
}
