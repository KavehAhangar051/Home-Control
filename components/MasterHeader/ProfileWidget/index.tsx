"use client";

import Image from "next/image";
import { UserRound, WifiOff } from "@/components/ui/dashboard-direct-icons";
import { getRoleDisplayLabel, getUserDisplayName, useAuthStore } from "@/features/auth";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import SidebarTooltip from "../SidebarTooltip";

interface ProfileWidgetProps {
  isSidebarCollapsed?: boolean;
}

export default function ProfileWidget({ isSidebarCollapsed = false }: ProfileWidgetProps) {
  const authUser = useAuthStore((state) => state.session?.user ?? null);
  const isDeviceGuest = useAuthStore((state) => state.session?.deviceGuest === true);
  const logout = useAuthStore((state) => state.logout);
  const profile = usePreferencesStore((state) => state.userProfile);
  const activeWorkspaceView = useIoTStore((state) => state.activeWorkspaceView);
  const setActiveWorkspaceView = useIoTStore((state) => state.setActiveWorkspaceView);
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
  const label = fullName || getUserDisplayName(authUser) || "پروفایل من";
  const isActive = activeWorkspaceView === "profile";

  const subtitle = authUser
    ? `${getRoleDisplayLabel(authUser.role)} · @${authUser.username}`
    : fullName
      ? "مشاهده و ویرایش پروفایل"
      : "تکمیل پروفایل";

  if (isDeviceGuest) {
    return (
      <SidebarTooltip label="خروج از حالت مهمان محلی" enabled={isSidebarCollapsed}>
        <button
          type="button"
          onClick={() => void logout()}
          aria-label="خروج از حالت مهمان محلی"
          className={`group flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-2 text-start text-warning transition-colors hover:border-warning/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${isSidebarCollapsed ? "justify-center px-0" : ""}`}
        >
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          {!isSidebarCollapsed && (
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
              <span className="w-full truncate text-xs font-semibold">مهمان محلی</span>
              <span className="w-full truncate text-[10px]">بدون حساب · فقط این دستگاه</span>
            </span>
          )}
        </button>
      </SidebarTooltip>
    );
  }

  return (
    <SidebarTooltip label={label} enabled={isSidebarCollapsed}>
      <button
        type="button"
        onClick={() => setActiveWorkspaceView("profile")}
        aria-label="باز کردن پروفایل کاربر"
        aria-current={isActive ? "page" : undefined}
        className={`group flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-lg border border-sidebar-border bg-sidebar-control-bg px-2 text-start transition-colors duration-150 hover:border-accent3/50 hover:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${isSidebarCollapsed ? "justify-center px-0" : ""} ${isActive ? "border-accent3/45 bg-sidebar-hover" : ""}`}
      >
        <div className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sidebar-border bg-sidebar-hover text-sidebar-muted">
          {profile.avatarDataUrl ? (
            <Image
              src={profile.avatarDataUrl}
              alt={fullName ? `تصویر پروفایل ${fullName}` : "تصویر پروفایل"}
              width={32}
              height={32}
              unoptimized
              className="size-full object-cover"
            />
          ) : (
            <UserRound className="size-4" aria-hidden="true" />
          )}
        </div>

        {!isSidebarCollapsed && (
          <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <div className="w-full truncate text-xs font-semibold text-sidebar-text">{label}</div>
            <div className="w-full truncate text-[10px] font-medium text-sidebar-muted">
              {subtitle}
            </div>
          </div>
        )}
      </button>
    </SidebarTooltip>
  );
}
