"use client";

import { useEffect } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { DAILY_ICON_DAYS, type DailyIconDay } from "@/features/iot/hooks/store/dailyIcons";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { syncDailyIconShortcuts } from "@/lib/capacitor/daily-icon-shortcuts";
import { getDailyIconBlob } from "./dailyIconStorage";

function getCurrentDay(): DailyIconDay {
  const days: DailyIconDay[] = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  return days[new Date().getDay()];
}

function getNextMidnightDelay(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
  return Math.max(1000, next.getTime() - now.getTime());
}

async function blobToPngBase64(blob: Blob): Promise<string> {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: true });
  if (!context) throw new Error("Canvas برای تبدیل آیکون Native در دسترس نیست.");

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob);
    try {
      const ratio = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      bitmap.close();
    }
  } else {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("تصویر برای میانبر Android قابل رمزگشایی نیست."));
        image.src = objectUrl;
      });
      const ratio = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return canvas.toDataURL("image/png").split(",")[1] ?? "";
}

export default function DailyIconRuntime() {
  const localProfileId = usePreferencesStore((state) => state.userProfile.profileId);
  const authenticatedUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const profileId = authenticatedUserId ?? localProfileId;
  const ensureUserProfileId = usePreferencesStore((state) => state.ensureUserProfileId);
  const enabled = usePreferencesStore(
    (state) =>
      state.dailyIconsEnabledByProfile[authenticatedUserId ?? state.userProfile.profileId] !==
      false,
  );
  const assignmentsByProfile = usePreferencesStore((state) => state.dailyIconAssignmentsByProfile);

  useEffect(() => {
    if (!profileId) ensureUserProfileId();
  }, [ensureUserProfileId, profileId]);

  useEffect(() => {
    if (!profileId) return;

    const assignments = assignmentsByProfile[profileId] ?? {};
    let cancelled = false;
    let midnightTimer: number | null = null;
    let activeObjectUrl: string | null = null;
    const originalIconLinks = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'),
    ).map((link) => ({
      link,
      href: link.getAttribute("href"),
      type: link.getAttribute("type"),
      sizes: link.getAttribute("sizes"),
    }));
    const restoreOriginalFavicons = () => {
      for (const original of originalIconLinks) {
        if (!original.link.isConnected) continue;
        if (original.href === null) original.link.removeAttribute("href");
        else original.link.setAttribute("href", original.href);
        if (original.type === null) original.link.removeAttribute("type");
        else original.link.setAttribute("type", original.type);
        if (original.sizes === null) original.link.removeAttribute("sizes");
        else original.link.setAttribute("sizes", original.sizes);
      }
    };

    const applyFavicon = async () => {
      const assignment = enabled ? assignments[getCurrentDay()]?.favicon : undefined;
      const existingLink = document.querySelector<HTMLLinkElement>(
        'link[data-home-control-daily-favicon="true"]',
      );
      if (!assignment) {
        restoreOriginalFavicons();
        existingLink?.remove();
        if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
        return;
      }

      try {
        const blob = await getDailyIconBlob(profileId, assignment);
        if (cancelled) return;

        const nextUrl = URL.createObjectURL(blob);
        let link = existingLink;
        if (!link) {
          link = document.createElement("link");
          link.rel = "icon";
          link.dataset.homeControlDailyFavicon = "true";
          document.head.appendChild(link);
        }

        // Update every declared favicon as well so framework-provided 192/512px
        // icons cannot win selection over the user's daily icon.
        const targets =
          originalIconLinks.length > 0
            ? originalIconLinks
                .map((original) => original.link)
                .filter((iconLink) => iconLink.isConnected)
            : [link];
        for (const iconLink of targets) {
          iconLink.type = assignment.mimeType;
          iconLink.href = nextUrl;
        }
        link.type = assignment.mimeType;
        link.sizes = "any";
        link.href = nextUrl;

        if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = nextUrl;
      } catch (error) {
        console.warn("[DailyIcons] Could not apply the scheduled favicon.", error);
        restoreOriginalFavicons();
        existingLink?.remove();
        if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = null;
      }
    };

    const scheduleMidnight = () => {
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      midnightTimer = window.setTimeout(() => {
        void applyFavicon();
        scheduleMidnight();
      }, getNextMidnightDelay());
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") void applyFavicon();
    };

    void applyFavicon();
    scheduleMidnight();
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleVisibility);

    return () => {
      cancelled = true;
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleVisibility);
      restoreOriginalFavicons();
      document
        .querySelector<HTMLLinkElement>('link[data-home-control-daily-favicon="true"]')
        ?.remove();
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    };
  }, [assignmentsByProfile, enabled, profileId]);

  useEffect(() => {
    if (!profileId || !isAndroidNativePlatform()) return;

    const assignments = assignmentsByProfile[profileId] ?? {};
    let cancelled = false;

    void (async () => {
      const icons: { day: DailyIconDay; pngBase64: string }[] = [];

      if (enabled) {
        for (const { key } of DAILY_ICON_DAYS) {
          const assignment = assignments[key]?.app;
          if (!assignment) continue;

          try {
            const blob = await getDailyIconBlob(profileId, assignment);
            const pngBase64 = await blobToPngBase64(blob);
            if (pngBase64) icons.push({ day: key, pngBase64 });
          } catch (error) {
            console.warn("[DailyIcons] Could not prepare an Android shortcut image.", error);
          }
        }
      }

      if (cancelled) return;

      try {
        await syncDailyIconShortcuts(profileId, enabled, icons);
      } catch (error) {
        console.warn("[DailyIcons] Android shortcut synchronization is unavailable.", error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [assignmentsByProfile, enabled, profileId]);

  return null;
}
