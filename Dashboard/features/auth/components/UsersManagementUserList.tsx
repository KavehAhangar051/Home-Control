"use client";

import type { RefObject } from "react";
import { ChevronLeft } from "@/components/ui/hugeicons-groups/shell";
import { getRoleDisplayLabel, getUserDisplayName } from "../core/permissions";
import type { AuthUser } from "../types";

interface UsersManagementUserListProps {
  users: AuthUser[];
  selectedUserId: string | undefined;
  isLoading: boolean;
  mobileUsersView: "list" | "detail";
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSelectUser: (userId: string) => void;
}

export function UsersManagementUserList({
  users,
  selectedUserId,
  isLoading,
  mobileUsersView,
  headingRef,
  onSelectUser,
}: UsersManagementUserListProps) {
  return (
    <aside
      aria-label="فهرست کاربران"
      className={`min-w-0 space-y-fluid-sm @4xl/workspace:col-span-4 ${mobileUsersView === "detail" ? "hidden @4xl/workspace:block" : ""}`}
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="heading-panel px-1 focus-visible:outline-2 focus-visible:outline-accent3"
      >
        حساب‌های کاربری
      </h2>
      {users.length === 0 ? (
        <div
          role={isLoading ? "status" : undefined}
          className="rounded-xl border border-dashed border-border-color bg-card-bg p-fluid-sm text-sm text-text-secondary"
        >
          {isLoading ? "در حال دریافت کاربران…" : "هنوز حساب کاربری‌ای ساخته نشده است."}
        </div>
      ) : (
        <div className="space-y-fluid-xs">
          {users.map((user) => {
            const isSelected = selectedUserId === user.id;
            const display = getUserDisplayName(user);

            return (
              <button
                key={user.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectUser(user.id)}
                className={`flex min-h-16 w-full cursor-pointer items-center justify-between gap-fluid-xs rounded-xl border p-fluid-sm text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  isSelected
                    ? "border-accent3 bg-accent3/10"
                    : "border-border-color bg-card-bg hover:border-accent3/50"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-sm font-bold text-accent3"
                  >
                    {display.trim().slice(0, 1) || "؟"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-sm font-semibold text-text-primary">
                        {display}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                          user.status === "active"
                            ? "bg-success/10 text-success"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {user.status === "active" ? "فعال" : "مسدود"}
                      </span>
                    </span>
                    <span
                      dir="ltr"
                      className="mt-0.5 block truncate text-start font-mono text-xs text-text-muted"
                    >
                      @{user.username}
                    </span>
                  </span>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                      user.role === "owner"
                        ? "border-accent3/40 bg-accent3-transparent text-accent3"
                        : "border-border-color bg-bg-main text-text-secondary"
                    }`}
                  >
                    {getRoleDisplayLabel(user.role)}
                  </span>
                  <ChevronLeft className="size-4 text-text-muted" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
}
