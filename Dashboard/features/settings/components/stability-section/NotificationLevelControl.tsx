"use client";

import { Bell } from "lucide-react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { NotificationLevel } from "@/features/iot/hooks/store/types";

const OPTIONS: Array<{ value: NotificationLevel; label: string }> = [
  { value: "all", label: "همه اعلان‌ها" },
  { value: "important", label: "مهم و خطاها" },
  { value: "errors", label: "فقط خطاها" },
];

export default function NotificationLevelControl() {
  const notificationLevel = useIoTStore((state) => state.notificationLevel);
  const setNotificationLevel = useIoTStore((state) => state.setNotificationLevel);

  return (
    <section className="space-y-3 border-b border-border-color pb-3.5 sm:pb-4">
      <div className="flex items-start gap-2.5 text-right">
        <Bell aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent4" />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-xs font-medium text-text-primary">سطح اعلان‌ها</h3>
          <p className="text-xs leading-relaxed text-text-secondary">
            مشخص کنید چه پیام‌هایی هنگام مدیریت خانه نمایش داده شوند.
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="سطح نمایش اعلان‌ها"
        className="grid grid-cols-3 gap-2"
      >
        {OPTIONS.map((option) => {
          const selected = notificationLevel === option.value;

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => setNotificationLevel(option.value)}
              className={
                "min-h-10 rounded-xl border px-2 py-2 text-xs font-medium transition-colors " +
                (selected
                  ? "border-accent3 bg-accent3/10 text-accent3"
                  : "border-border-color bg-card-bg text-text-secondary hover:bg-card-hover-bg")
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
