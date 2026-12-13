"use client";

import {
  DAILY_ICON_DAYS,
  type DailyIconAssignment,
  type DailyIconDay,
  type DailyIconProfileAssignments,
} from "@/features/iot";
import {
  refreshAnimatedIconWidget,
  setAnimatedIconWidgetEnabled,
  syncAnimatedIconWidgetDay,
} from "@/lib/capacitor/animated-icon-widget";
import { blobToBase64, blobToPngBase64 } from "./dailyIconConversion";
import { getDailyIconBlob } from "@/features/settings/services/daily-icons/dailyIconStorage";

const syncedAssignmentsByProfile = new Map<string, Map<DailyIconDay, string>>();
let syncGeneration = 0;
let syncQueue: Promise<void> = Promise.resolve();

function fingerprintAssignment(assignment: DailyIconAssignment | undefined): string {
  return assignment ? assignment.source + ":" + assignment.assetId + ":" + assignment.mimeType : "";
}

/** Pushes only changed days into private Android storage and cancels stale schedules. */
export async function syncAnimatedWidgetSchedule(
  profileId: string,
  enabled: boolean,
  assignmentsByDay: DailyIconProfileAssignments,
): Promise<void> {
  if (!profileId) return;

  const generation = ++syncGeneration;

  // This switch is deliberately sent before queued image work so turning the
  // feature off immediately restores the regular app icon on existing widgets.
  await setAnimatedIconWidgetEnabled(profileId, enabled);

  if (!enabled || generation !== syncGeneration) return;

  const syncSchedule = async () => {
    if (generation !== syncGeneration) return;

    let syncedDays = syncedAssignmentsByProfile.get(profileId);

    if (!syncedDays) {
      syncedDays = new Map<DailyIconDay, string>();
      syncedAssignmentsByProfile.set(profileId, syncedDays);
    }

    for (const { key: day } of DAILY_ICON_DAYS) {
      if (generation !== syncGeneration) return;

      const assignment = assignmentsByDay[day]?.app;
      const fingerprint = fingerprintAssignment(assignment);

      if (syncedDays.get(day) === fingerprint) continue;

      if (!assignment) {
        await syncAnimatedIconWidgetDay(profileId, day, "");
        syncedDays.set(day, fingerprint);
        continue;
      }

      try {
        const blob = await getDailyIconBlob(profileId, assignment);
        const pngBase64 = await blobToPngBase64(blob);
        const gifBase64 = assignment.mimeType === "image/gif" ? await blobToBase64(blob) : "";

        if (generation !== syncGeneration) return;

        await syncAnimatedIconWidgetDay(profileId, day, pngBase64, gifBase64);
        syncedDays.set(day, fingerprint);
      } catch (error) {
        console.warn(
          "[DailyIcons] Could not prepare a day for the animated Android widget.",
          day,
          error,
        );

        if (generation !== syncGeneration) return;
        await syncAnimatedIconWidgetDay(profileId, day, "");
      }
    }

    if (generation === syncGeneration) await refreshAnimatedIconWidget();
  };

  const pending = syncQueue.then(syncSchedule, syncSchedule);
  syncQueue = pending.catch(() => undefined);
  await pending;
}
