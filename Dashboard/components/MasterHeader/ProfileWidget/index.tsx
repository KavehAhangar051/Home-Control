"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { UserRound } from "lucide-react";
import SidebarTooltip from "../SidebarTooltip";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import ProfileModal from "./ProfileModal";

interface ProfileWidgetProps {
  isSidebarCollapsed?: boolean;
}

export default function ProfileWidget({ isSidebarCollapsed = false }: ProfileWidgetProps) {
  const profile = usePreferencesStore((state) => state.userProfile);
  const [isOpen, setIsOpen] = useState(false);
  const closeModal = useCallback(() => setIsOpen(false), []);
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim();
  const label = fullName || "پروفایل من";

  return (
    <>
      <SidebarTooltip label={label} enabled={isSidebarCollapsed}>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="باز کردن پروفایل کاربر"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          className={`group flex h-10 w-full min-w-0 items-center gap-2.5 rounded-lg border border-sidebar-border bg-sidebar-control-bg px-2 text-right transition-colors duration-150 hover:border-accent3/50 hover:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${isSidebarCollapsed ? "justify-center px-0" : ""}`}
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
              <div className="w-full truncate text-xs font-semibold text-sidebar-text">
                {label}
              </div>
              <div className="text-[10px] font-medium text-sidebar-muted">
                {fullName ? "مشاهده و ویرایش پروفایل" : "تکمیل پروفایل"}
              </div>
            </div>
          )}
        </button>
      </SidebarTooltip>

      <ProfileModal isOpen={isOpen} onClose={closeModal} />
    </>
  );
}
