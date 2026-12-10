"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Camera, Check, ImagePlus, Smartphone, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import {
  DAILY_ICON_DAYS,
  type DailyIconAssignment,
  type DailyIconDay,
  type DailyIconKind,
  type DailyIconProfileAssignments,
} from "@/features/iot/hooks/store/dailyIcons";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { pinDailyIconShortcut } from "@/lib/capacitor/daily-icon-shortcuts";
import {
  hasAnimatedIconWidgetSupport,
  pinAnimatedIconWidget,
} from "@/lib/capacitor/animated-icon-widget";
import { syncAnimatedWidgetSchedule } from "./animatedWidgetSync";
import {
  createPresetAssignment,
  DAILY_ICON_PRESETS,
  getDailyIconPresetUrl,
} from "./dailyIconAssets";
import {
  DAILY_ICON_MAX_UPLOAD_BYTES,
  deleteDailyIconUpload,
  saveDailyIconUpload,
} from "./dailyIconStorage";

const EMPTY_ASSIGNMENTS: DailyIconProfileAssignments = {};
const FILE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,.gif";

function getTodayKey(): DailyIconDay {
  const keys: DailyIconDay[] = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  return keys[new Date().getDay()];
}

function useIconPreview(
  profileId: string,
  assignment: DailyIconAssignment | undefined,
): { src: string | null; missing: boolean } {
  const [src, setSrc] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    setSrc(null);
    setMissing(false);

    if (!assignment) return () => undefined;

    if (assignment.source === "preset") {
      setSrc(getDailyIconPresetUrl(assignment.assetId));
      return () => undefined;
    }

    void import("./dailyIconStorage")
      .then(({ getDailyIconBlob }) => getDailyIconBlob(profileId, assignment))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
          setMissing(true);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assignment?.assetId, assignment?.source, profileId]);

  return { src, missing };
}

function DailyIconSlot({
  profileId,
  day,
  kind,
  assignment,
  onAssign,
  onUpload,
  onClear,
  onApplyToBoth,
  busy,
}: {
  profileId: string;
  day: DailyIconDay;
  kind: DailyIconKind;
  assignment: DailyIconAssignment | undefined;
  onAssign: (assignment: DailyIconAssignment) => void;
  onUpload: (file: File) => Promise<void>;
  onClear: () => void;
  onApplyToBoth: () => void;
  busy: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { src: preview, missing: missingUpload } = useIconPreview(profileId, assignment);
  const isFavicon = kind === "favicon";
  const title = isFavicon ? "فاویکان وب" : "آیکون میانبر اپلیکیشن";
  const description = isFavicon
    ? "آیکون زبانه مرورگر و نشانک‌ها"
    : "تصویر میانبر صفحه اصلی Android (جدا از آیکون اصلی APK)";

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await onUpload(file);
  };

  return (
    <section className="min-w-0 space-y-3 rounded-xl border border-border-color bg-card-bg-solid p-3">
      <div className="flex items-start gap-3">
        <div className="flex size-[76px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border-color bg-background p-1.5">
          {preview ? (
            <Image
              src={preview}
              alt={title + " برای " + day}
              width={64}
              height={64}
              unoptimized
              className="size-full object-contain"
            />
          ) : (
            <ImagePlus className="size-7 text-text-muted" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="heading-group">{title}</h3>
          <p className="text-xs leading-5 text-text-muted">{description}</p>
          <p className="break-all text-[11px] text-text-secondary">
            {assignment?.name ?? "هنوز تصویری برای این روز انتخاب نشده است"}
          </p>
          {missingUpload && (
            <p className="text-[11px] font-medium text-amber-600">
              فایل در این دستگاه موجود نیست؛ دوباره بارگذاری‌اش کن.
            </p>
          )}
          {assignment?.mimeType === "image/gif" && (
            <span className="inline-flex rounded-md border border-accent3/30 bg-accent3-transparent px-2 py-0.5 text-[10px] font-semibold text-accent3">
              GIF متحرک
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <Camera className="size-3.5" aria-hidden="true" />
          {busy ? "در حال ذخیره..." : "بارگذاری تصویر یا GIF"}
        </Button>
        {assignment && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={onApplyToBoth}>
              <Check className="size-3.5" aria-hidden="true" />
              اعمال برای هر دو آیکون
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onClear}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              حذف
            </Button>
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={FILE_ACCEPT}
        onChange={handleFileChange}
        aria-label={"بارگذاری " + title + " برای " + day}
        tabIndex={-1}
        className="sr-only"
      />

      <div className="space-y-2">
        <p className="text-[11px] font-semibold text-text-secondary">انتخاب از طرح‌های پیش‌فرض</p>
        <div className="grid grid-cols-4 gap-2">
          {DAILY_ICON_PRESETS.map((preset) => {
            const selected = assignment?.source === "preset" && assignment.assetId === preset.id;
            const url = getDailyIconPresetUrl(preset.id);

            return (
              <button
                key={preset.id}
                type="button"
                title={preset.name}
                aria-label={"انتخاب " + preset.name + " برای " + title}
                aria-pressed={selected}
                onClick={() => onAssign(createPresetAssignment(preset.id))}
                className={`relative flex min-w-0 flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                  selected
                    ? "border-accent3 bg-accent3-transparent"
                    : "border-border-color hover:border-accent3/50 hover:bg-card-hover-bg"
                }`}
              >
                <span className="flex size-11 items-center justify-center overflow-hidden rounded-lg bg-background">
                  {url && (
                    <Image
                      src={url}
                      alt=""
                      width={44}
                      height={44}
                      unoptimized
                      className="size-full object-contain"
                    />
                  )}
                </span>
                <span className="w-full truncate text-[10px] text-text-secondary">
                  {preset.name}
                </span>
                {selected && (
                  <span className="absolute end-1 top-1 flex size-4 items-center justify-center rounded-full bg-accent3 text-accent3-foreground">
                    <Check className="size-3" aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function DailyIconsSection() {
  const profile = usePreferencesStore((state) => state.userProfile);
  const authenticatedUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const ensureUserProfileId = usePreferencesStore((state) => state.ensureUserProfileId);
  const assignmentsByProfile = usePreferencesStore((state) => state.dailyIconAssignmentsByProfile);
  const enabledByProfile = usePreferencesStore((state) => state.dailyIconsEnabledByProfile);
  const setDailyIconAssignment = usePreferencesStore((state) => state.setDailyIconAssignment);
  const setDailyIconsEnabled = usePreferencesStore((state) => state.setDailyIconsEnabled);
  const animatedWidgetEnabledByProfile = usePreferencesStore(
    (state) => state.animatedHomeWidgetEnabledByProfile,
  );
  const setAnimatedHomeWidgetEnabled = usePreferencesStore(
    (state) => state.setAnimatedHomeWidgetEnabled,
  );
  const animationsEnabled = usePreferencesStore((state) => state.animationsEnabled);
  const showToast = useIoTStore((state) => state.showToast);
  const [selectedDay, setSelectedDay] = useState<DailyIconDay>(getTodayKey);
  const [uploading, setUploading] = useState<DailyIconKind | null>(null);
  const [isPinningShortcut, setIsPinningShortcut] = useState(false);
  const [isPinningAnimatedWidget, setIsPinningAnimatedWidget] = useState(false);
  const [animatedWidgetAvailable, setAnimatedWidgetAvailable] = useState(false);
  const profileId = authenticatedUserId ?? profile.profileId;
  const dayAssignments = profileId
    ? (assignmentsByProfile[profileId] ?? EMPTY_ASSIGNMENTS)
    : EMPTY_ASSIGNMENTS;
  const selectedAssignments = dayAssignments[selectedDay];
  const isEnabled = profileId ? enabledByProfile[profileId] !== false : true;
  const isAndroid = isAndroidNativePlatform();
  const isAnimatedWidgetEnabled = profileId
    ? animatedWidgetEnabledByProfile[profileId] === true
    : false;
  const appAssignmentCount = Object.values(dayAssignments).filter((values) =>
    Boolean(values?.app),
  ).length;
  const hasAnimatedAppGif = Object.values(dayAssignments).some(
    (values) => values?.app?.mimeType === "image/gif",
  );
  const todayAssignment = dayAssignments[getTodayKey()]?.app;

  useEffect(() => {
    if (!profileId) ensureUserProfileId();
  }, [ensureUserProfileId, profileId]);

  useEffect(() => {
    let cancelled = false;
    if (!isAndroid) return;

    void hasAnimatedIconWidgetSupport().then((available) => {
      if (!cancelled) setAnimatedWidgetAvailable(available);
    });
    return () => {
      cancelled = true;
    };
  }, [isAndroid]);

  const handleAssign = async (kind: DailyIconKind, next: DailyIconAssignment | null) => {
    const previous = dayAssignments[selectedDay]?.[kind];
    setDailyIconAssignment(profileId, selectedDay, kind, next);
    setDailyIconsEnabled(profileId, true);

    if (previous?.source === "upload") {
      const stillUsed = Object.entries(dayAssignments).some(([day, values]) => {
        if (!values) return false;

        return (["favicon", "app"] as const).some((otherKind) => {
          const value = values[otherKind];

          return (
            value?.source === "upload" &&
            value.assetId === previous.assetId &&
            !(day === selectedDay && otherKind === kind)
          );
        });
      });
      if (!stillUsed) {
        void deleteDailyIconUpload(profileId, previous.assetId).catch(() => undefined);
      }
    }
  };

  const handleUpload = async (kind: DailyIconKind, file: File) => {
    if (!profileId) return;
    setUploading(kind);

    try {
      const assignment = await saveDailyIconUpload(profileId, file);
      await handleAssign(kind, assignment);
      showToast(
        file.type === "image/gif"
          ? "GIF ذخیره شد؛ مرورگرهای سازگار آن را به‌صورت متحرک نمایش می‌دهند."
          : "تصویر آیکون ذخیره شد.",
        "success",
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "بارگذاری آیکون ناموفق بود.", "error");
    } finally {
      setUploading(null);
    }
  };

  const handlePinShortcut = async () => {
    if (!profileId || !todayAssignment) return;
    setIsPinningShortcut(true);
    try {
      await pinDailyIconShortcut(profileId);
      showToast("درخواست افزودن میانبر روزانه به صفحه اصلی Android ارسال شد.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "ساخت میانبر ناموفق بود.", "error");
    } finally {
      setIsPinningShortcut(false);
    }
  };

  const handleAnimatedWidgetToggle = (enabled: boolean) => {
    if (!profileId) return;
    setAnimatedHomeWidgetEnabled(profileId, enabled);
    showToast(
      enabled ? "ویجت متحرک آیکون برنامه فعال شد." : "نمایش متحرک ویجت غیرفعال شد.",
      "success",
    );
  };

  const handlePinAnimatedWidget = async () => {
    if (!profileId || appAssignmentCount === 0) return;
    setIsPinningAnimatedWidget(true);
    try {
      await syncAnimatedWidgetSchedule(profileId, true, dayAssignments);
      await pinAnimatedIconWidget();
      showToast("درخواست افزودن ویجت ارسال شد؛ آن را در پنجره Android تأیید کن.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "افزودن ویجت متحرک ناموفق بود.", "error");
    } finally {
      setIsPinningAnimatedWidget(false);
    }
  };

  const assignedCount = useMemo(
    () =>
      Object.values(dayAssignments).reduce(
        (count, values) => count + Number(Boolean(values?.favicon)) + Number(Boolean(values?.app)),
        0,
      ),
    [dayAssignments],
  );

  const renderSlot = (kind: DailyIconKind) => (
    <DailyIconSlot
      profileId={profileId}
      day={selectedDay}
      kind={kind}
      assignment={selectedAssignments?.[kind]}
      busy={uploading === kind}
      onAssign={(assignment) => void handleAssign(kind, assignment)}
      onUpload={(file) => handleUpload(kind, file)}
      onClear={() => void handleAssign(kind, null)}
      onApplyToBoth={() => {
        const assignment = selectedAssignments?.[kind];
        if (!assignment) return;
        const otherKind: DailyIconKind = kind === "favicon" ? "app" : "favicon";
        void handleAssign(otherKind, assignment);
        showToast("همان تصویر برای هر دو آیکون این روز تنظیم شد.", "success");
      }}
    />
  );

  return (
    <section className="space-y-4 border-b border-border-color pb-5" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-accent3" aria-hidden="true" />
            <h2 className="heading-panel">تقویم آیکون‌های شخصی</h2>
          </div>
          <p className="text-xs leading-5 text-text-secondary">
            برای هر روز هفته، فاویکان و آیکون میانبر خودت را جداگانه انتخاب کن؛ می‌توانی تصویر ثابت
            یا GIF بارگذاری کنی.
          </p>
        </div>
        <button
          type="button"
          aria-pressed={isEnabled}
          onClick={() => {
            setDailyIconsEnabled(profileId, !isEnabled);
            showToast(
              !isEnabled ? "تغییر خودکار آیکون‌ها فعال شد." : "تغییر خودکار آیکون‌ها غیرفعال شد.",
              "success",
            );
          }}
          className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            isEnabled
              ? "border-accent3/40 bg-accent3-transparent text-accent3"
              : "border-border-color bg-card-bg-solid text-text-muted"
          }`}
        >
          {isEnabled ? "تغییر خودکار فعال است" : "تغییر خودکار غیرفعال است"}
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5">
        <div>
          <p className="text-xs font-semibold text-text-primary">برنامه هفتگی</p>
          <p className="mt-1 text-[11px] text-text-muted">
            {assignedCount} از ۱۴ جایگاه آیکون تنظیم شده
          </p>
        </div>
        <span className="rounded-full bg-card-hover-bg px-2.5 py-1 text-[11px] text-text-secondary">
          {authenticatedUserId ? "حساب کاربری" : "پروفایل محلی"}
        </span>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="روز هفته">
        {DAILY_ICON_DAYS.map((day) => (
          <button
            key={day.key}
            type="button"
            role="tab"
            aria-selected={selectedDay === day.key}
            onClick={() => setSelectedDay(day.key)}
            className={`min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              selectedDay === day.key
                ? "border-accent3 bg-accent3-transparent text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary hover:bg-card-hover-bg"
            }`}
          >
            {day.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {renderSlot("favicon")}
        {renderSlot("app")}
      </div>

      {isAndroid && animatedWidgetAvailable && (
        <div className="space-y-3">
          <Toggle
            variant="outline"
            pressed={isAnimatedWidgetEnabled}
            disabled={!profileId}
            onPressedChange={handleAnimatedWidgetToggle}
            aria-label="ویجت متحرک آیکون برنامه"
            className={`switch-toggle flex h-auto min-h-[3.75rem] w-full items-center justify-between gap-3 whitespace-normal rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 sm:min-h-16 sm:p-4 ${
              isAnimatedWidgetEnabled
                ? "border-accent3 bg-card-hover-bg"
                : "border-border-color bg-card-bg hover:bg-card-hover-bg"
            }`}
          >
            <span className="min-w-0 flex-1 space-y-1 text-right">
              <span
                className={`block font-sans text-[13px] font-bold leading-snug transition-colors duration-150 sm:text-sm ${
                  isAnimatedWidgetEnabled ? "text-accent3" : "text-text-primary"
                }`}
              >
                ویجت متحرک آیکون برنامه
              </span>
              <span className="block font-sans text-[11px] font-normal leading-relaxed text-text-secondary sm:text-xs">
                {isAnimatedWidgetEnabled
                  ? hasAnimatedAppGif
                    ? "روشن · GIF انتخاب‌شده در ویجت صفحه اصلی پخش می‌شود"
                    : "روشن · ویجت فعال است؛ برای حرکت، یک GIF انتخاب کن"
                  : "خاموش · آیکون معمولی برنامه بدون انیمیشن باقی می‌ماند"}
              </span>
            </span>
            <GrainToggleEffect
              value={isAnimatedWidgetEnabled}
              size="sm"
              onColor="var(--accent3)"
              offColor="var(--bg-main)"
              reducedMotion={!animationsEnabled}
              className="shrink-0"
            />
          </Toggle>

          {isAnimatedWidgetEnabled && (
            <div className="flex flex-col gap-2 rounded-xl border border-accent3/25 bg-accent3-transparent p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold text-text-primary">افزودن به صفحه اصلی</p>
                <p className="text-[11px] leading-5 text-text-secondary">
                  {appAssignmentCount === 0
                    ? "ابتدا برای یکی از روزها در جایگاه آیکون میانبر اپلیکیشن تصویر انتخاب کن."
                    : hasAnimatedAppGif
                      ? "GIFهای جایگاه آیکون میانبر به حداکثر ۴ فریم کم‌حجم تبدیل می‌شوند؛ سرعت پخش به لانچر Android بستگی دارد."
                      : "تصاویر فعلی ثابت هستند؛ برای انیمیشن، یک GIF در جایگاه آیکون میانبر اپلیکیشن انتخاب کن."}
                </p>
                <p className="text-[11px] leading-5 text-text-muted">
                  این ویجت مستقل از آیکون APK است. با خاموش‌کردن گزینه، تصویرش به آیکون عادی
                  برمی‌گردد؛ حذف خود ویجت از صفحه اصلی با کاربر است.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={appAssignmentCount === 0 || isPinningAnimatedWidget}
                onClick={() => void handlePinAnimatedWidget()}
                className="shrink-0"
              >
                <Smartphone className="size-3.5" aria-hidden="true" />
                {isPinningAnimatedWidget ? "در حال آماده‌سازی..." : "افزودن ویجت متحرک"}
              </Button>
            </div>
          )}
        </div>
      )}

      {isAndroid && (
        <div className="flex flex-col gap-2 rounded-xl border border-accent3/25 bg-accent3-transparent p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2">
            <Smartphone className="mt-0.5 size-4 shrink-0 text-accent3" aria-hidden="true" />
            <p className="text-xs leading-5 text-text-secondary">
              میانبر روزانه را یک‌بار به صفحه اصلی اضافه کن؛ Android تصویر همان روز را به‌روزرسانی
              می‌کند. GIF در میانبر به فریم اول تبدیل می‌شود.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!todayAssignment || !isEnabled || isPinningShortcut}
            onClick={() => void handlePinShortcut()}
            className="shrink-0"
          >
            <Smartphone className="size-3.5" aria-hidden="true" />
            {isPinningShortcut ? "در حال ارسال..." : "افزودن میانبر روزانه"}
          </Button>
        </div>
      )}

      <div className="space-y-1 rounded-xl border border-border-color/70 bg-card-hover-bg/40 p-3">
        <p className="text-xs font-semibold text-text-primary">نکات سازگاری و حریم خصوصی</p>
        <p className="text-[11px] leading-5 text-text-muted">
          GIF برای فاویکان در مرورگرهای پشتیبان به‌صورت متحرک نمایش داده می‌شود؛ همه مرورگرها الزاماً
          انیمیشن فاویکان را اجرا نمی‌کنند. در Android میانبر شخصی قابل تغییر است، نه آیکون اصلی APK؛
          iOS نیز برای آیکون اصلی فقط تصاویر ازپیش‌قرارگرفته در بسته برنامه را می‌پذیرد.
        </p>
        <p className="text-[11px] leading-5 text-text-muted">
          تنظیمات انتخاب آیکون برای حساب واردشده جداگانه ذخیره و از مسیر تنظیمات شخصی حساب همگام
          می‌شود. فایل‌های بارگذاری‌شده (از جمله GIF) در حافظه محلی همین نصب نگهداری می‌شوند و هنوز بین
          دستگاه‌ها منتقل نمی‌شوند؛ برای انتقال فایل‌ها به دستگاه دیگر باید آن‌ها را همان‌جا دوباره
          بارگذاری کنی. هیچ‌کدام از این داده‌ها به تنظیمات IoT یا ESP ارسال نمی‌شوند.
        </p>
        <p className="text-[11px] leading-5 text-text-muted">
          حداکثر حجم هر فایل {Math.round(DAILY_ICON_MAX_UPLOAD_BYTES / (1024 * 1024))} مگابایت است.
        </p>
      </div>
    </section>
  );
}
