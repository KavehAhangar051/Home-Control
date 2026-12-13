"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Download, Share } from "@/components/ui/hugeicons-groups/media";
import { ChevronDown, RefreshCw, Trash2 } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import {
  createSharedPersonalization,
  deleteSharedPersonalization,
  fetchSharedPersonalization,
  listSharedPersonalizations,
  type SharedPersonalizationSummary,
  useAuthStore,
} from "@/features/auth";
import {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
  isDecodedJson,
  useIoTStore,
} from "@/features/iot";
import { PlatformIcon } from "../PlatformSettingsUI";

export default function SharedPersonalizationsPanel() {
  const titleInputId = useId();
  const panelId = useId();
  const activeUserId = useAuthStore((state) => state.session?.user.id ?? null);
  const showToast = useIoTStore((state) => state.showToast);
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<SharedPersonalizationSummary[]>([]);
  const [loadError, setLoadError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const refreshItems = useCallback(async () => {
    if (!activeUserId) {
      setItems([]);
      setLoadError("برای مشاهده و اشتراک‌گذاری تنظیمات، ابتدا وارد حساب کاربری شوید.");

      return;
    }

    setIsLoading(true);

    try {
      const result = await listSharedPersonalizations();

      if (result.ok) {
        setItems(result.data ?? []);
        setLoadError("");
      } else {
        setLoadError(result.error ?? "دریافت فهرست تنظیمات اشتراکی ناموفق بود.");
      }
    } catch {
      setLoadError("ارتباط با سرور برای دریافت تنظیمات اشتراکی برقرار نشد.");
    } finally {
      setIsLoading(false);
    }
  }, [activeUserId]);

  useEffect(() => {
    if (expanded) void refreshItems();
  }, [expanded, refreshItems]);

  const handlePublish = async () => {
    const normalizedTitle = title.trim();

    if (normalizedTitle.length < 2 || normalizedTitle.length > 80) {
      showToast("عنوان تنظیمات باید بین ۲ تا ۸۰ نویسه باشد.", "warning");

      return;
    }

    setIsPublishing(true);

    try {
      const result = await createSharedPersonalization(
        normalizedTitle,
        buildSharedPersonalizationSnapshot(),
      );

      if (!result.ok) {
        showToast(result.error ?? "انتشار تنظیمات ناموفق بود.", "error");
      } else {
        setTitle("");
        showToast("تنظیمات «" + (result.data?.title ?? normalizedTitle) + "» منتشر شد.", "success");
        await refreshItems();
      }
    } catch {
      showToast("خطا در انتشار تنظیمات اشتراکی.", "error");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleApply = async (item: SharedPersonalizationSummary) => {
    setApplyingId(item.id);

    try {
      const result = await fetchSharedPersonalization(item.id);

      if (!result.ok || !result.data) {
        showToast(result.error ?? "دریافت تنظیمات انتخاب‌شده ناموفق بود.", "error");
      } else if (
        !isDecodedJson(result.data.snapshot) ||
        !applySharedPersonalizationSnapshot(result.data.snapshot)
      ) {
        showToast("ساختار تنظیمات دریافتی معتبر نیست و اعمال نشد.", "error");
      } else {
        showToast("تنظیمات «" + item.title + "» دریافت و اعمال شد.", "success");
      }
    } catch {
      showToast("خطا در دریافت یا اعمال تنظیمات اشتراکی.", "error");
    } finally {
      setApplyingId(null);
    }
  };

  const handleDelete = async (item: SharedPersonalizationSummary) => {
    setDeletingId(item.id);

    try {
      const result = await deleteSharedPersonalization(item.id);

      if (!result.ok) {
        showToast(result.error ?? "حذف تنظیمات اشتراکی ناموفق بود.", "error");
      } else {
        setConfirmDeleteId(null);
        showToast("تنظیمات «" + item.title + "» حذف شد.", "success");
        await refreshItems();
      }
    } catch {
      showToast("خطا در حذف تنظیمات اشتراکی.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const isBusy = isLoading || isPublishing || applyingId !== null || deletingId !== null;

  return (
    <section className="min-w-0 border-t border-border-color pt-fluid-sm">
      <h3 className="heading-item">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((current) => !current)}
          className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl px-2 text-start hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-accent3"
        >
          <PlatformIcon icon={Share} className="text-accent3" />
          <span className="min-w-0 flex-1 break-words">
            همگام‌سازی و اشتراک‌گذاری شخصی‌سازی‌های حساب
          </span>
          <PlatformIcon
            icon={ChevronDown}
            className={`ms-auto motion-safe:transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      <p className="mt-1 px-2 text-xs leading-5 text-text-secondary">
        انتشار یا دریافت تم، رنگ‌ها و چیدمان‌های شخصی‌سازی‌شدهٔ حساب کاربری بین کاربران همین محیط.
      </p>
      <AutoHeight id={panelId}>
        {expanded && (
          <div className="min-w-0 space-y-4 pt-3">
            <div className="space-y-1.5">
              <h4 className="heading-subgroup">انتشار تنظیمات فعلی</h4>
              <p className="text-xs leading-6 text-text-secondary">
                یک عنوان مشخص انتخاب کنید تا سایر کاربران این محیط بتوانند چیدمان و ظاهر شما را
                دریافت کنند.
              </p>
              <label htmlFor={titleInputId} className="text-xs font-medium text-text-primary">
                عنوان تنظیمات
              </label>
              <div className="grid min-w-0 grid-cols-1 gap-2 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                  id={titleInputId}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="مثلاً چیدمان شرکت"
                  maxLength={80}
                  autoComplete="off"
                  dir="auto"
                  disabled={isBusy || !activeUserId}
                  className="min-h-11 w-full min-w-0 text-base sm:text-sm"
                />
                <Button
                  type="button"
                  size="lg"
                  onClick={handlePublish}
                  disabled={isBusy || !activeUserId || title.trim().length < 2}
                  className="min-h-11 w-full"
                >
                  <PlatformIcon icon={Share} />
                  {isPublishing ? "در حال انتشار…" : "انتشار در پایگاه داده"}
                </Button>
              </div>
              <p className="text-xs leading-5 text-text-secondary">
                فقط تم، رنگ‌ها، چیدمان گروه‌ها و قطعات و طرح‌های Trellis منتشر می‌شوند؛ پروفایل، گفتار و
                اطلاعات سخت‌افزار به اشتراک گذاشته نمی‌شوند.
              </p>
            </div>

            <div className="space-y-2 border-t border-border-color pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="heading-subgroup">تنظیمات منتشرشده</h4>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void refreshItems()}
                  disabled={isBusy}
                  className="min-h-11 gap-2"
                >
                  <PlatformIcon
                    icon={RefreshCw}
                    className={isLoading ? "motion-safe:animate-spin" : undefined}
                  />
                  تازه‌سازی
                </Button>
              </div>

              {loadError && (
                <p
                  className="wrap-anywhere border-s-2 border-destructive ps-2 text-xs leading-5 text-text-primary"
                  role="alert"
                >
                  {loadError}
                </p>
              )}

              {isLoading ? (
                <p className="py-4 text-center text-xs text-text-muted">در حال دریافت فهرست…</p>
              ) : items.length === 0 ? (
                !loadError && (
                  <p className="py-3 text-xs text-text-secondary">
                    هنوز تنظیمات اشتراکی منتشر نشده است.
                  </p>
                )
              ) : (
                <ul className="min-w-0 space-y-2 @xl/settings-card:max-h-[26rem] @xl/settings-card:overflow-y-auto @xl/settings-card:overscroll-contain">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="grid min-w-0 gap-2 border-t border-border-color py-2 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto] @xl/settings-card:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="wrap-anywhere text-sm font-medium text-text-primary">
                          <bdi>{item.title}</bdi>
                        </p>
                        <p className="wrap-anywhere text-xs text-text-muted">
                          منتشرکننده: <bdi>{item.authorDisplayName}</bdi>
                          {item.isOwner ? " · متعلق به شما" : ""}
                        </p>
                      </div>
                      <div className="grid min-w-0 gap-2 @xl/settings-card:grid-flow-col">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleApply(item)}
                          disabled={isBusy}
                          className="min-h-11 gap-2"
                        >
                          <PlatformIcon icon={Download} />
                          {applyingId === item.id ? "در حال دریافت…" : "دریافت و اعمال"}
                        </Button>

                        {item.isOwner &&
                          (confirmDeleteId === item.id ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => void handleDelete(item)}
                                disabled={isBusy}
                                className="min-h-11"
                              >
                                {deletingId === item.id ? "در حال حذف…" : "تأیید حذف"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={isBusy}
                                className="min-h-11"
                              >
                                انصراف
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmDeleteId(item.id)}
                              disabled={isBusy}
                              className="min-h-11 gap-2 text-destructive hover:text-destructive"
                              aria-label={"حذف تنظیمات " + item.title}
                            >
                              <PlatformIcon icon={Trash2} />
                              حذف
                            </Button>
                          ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <p className="text-xs leading-5 text-text-secondary">
                دریافت یک نسخه از تنظیمات را روی حساب و مرورگر شما اعمال می‌کند. این کار تنظیمات فعلی
                ظاهر و چیدمان شما را جایگزین می‌کند، اما به پیکربندی ESP32 یا اتوماسیون‌ها دست نمی‌زند.
              </p>
            </div>
          </div>
        )}
      </AutoHeight>
    </section>
  );
}
