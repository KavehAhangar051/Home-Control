"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { ChevronDown, Download, RefreshCw, Share2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createSharedPersonalization,
  deleteSharedPersonalization,
  fetchSharedPersonalization,
  listSharedPersonalizations,
  useAuthStore,
  type SharedPersonalizationSummary,
} from "@/features/auth";
import {
  applySharedPersonalizationSnapshot,
  buildSharedPersonalizationSnapshot,
  useIoTStore,
} from "@/features/iot";

export default function SharedPersonalizationsPanel() {
  const titleInputId = useId();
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
      } else if (!applySharedPersonalizationSnapshot(result.data.snapshot)) {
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
    <Card className="overflow-hidden border-border-color bg-card-bg">
      <CardContent className="space-y-3 p-3 sm:p-4">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="min-h-11 w-full justify-between gap-3 px-3 text-right"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Share2 className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <span className="truncate">تنظیمات محلی اشتراکی</span>
          </span>
          <ChevronDown
            className={
              "size-4 shrink-0 transition-transform motion-reduce:transition-none " +
              (expanded ? "rotate-180" : "")
            }
            aria-hidden="true"
          />
        </Button>

        {expanded && (
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <h2 className="heading-item">انتشار تنظیمات فعلی</h2>
              <p className="text-xs leading-6 text-text-secondary">
                یک عنوان مشخص انتخاب کنید تا سایر کاربران این محیط بتوانند چیدمان و ظاهر شما را
                دریافت کنند.
              </p>
              <label htmlFor={titleInputId} className="text-xs font-medium text-text-primary">
                عنوان تنظیمات
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id={titleInputId}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="مثلاً چیدمان شرکت"
                  maxLength={80}
                  autoComplete="off"
                  dir="auto"
                  disabled={isBusy || !activeUserId}
                  className="min-h-11 sm:flex-1"
                />
                <Button
                  type="button"
                  size="lg"
                  onClick={handlePublish}
                  disabled={isBusy || !activeUserId || title.trim().length < 2}
                  className="min-h-11 gap-2 sm:min-w-44"
                >
                  <Share2 className="size-4" aria-hidden="true" />
                  {isPublishing ? "در حال انتشار…" : "انتشار در پایگاه داده"}
                </Button>
              </div>
              <p className="text-[11px] leading-5 text-text-muted">
                فقط تم، رنگ‌ها، چیدمان گروه‌ها و قطعات و طرح‌های Trellis منتشر می‌شوند؛ پروفایل، گفتار و
                اطلاعات سخت‌افزار به اشتراک گذاشته نمی‌شوند.
              </p>
            </div>

            <div className="space-y-2 border-t border-border-color pt-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="heading-item">تنظیمات منتشرشده</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void refreshItems()}
                  disabled={isBusy}
                  className="min-h-10 gap-2"
                >
                  <RefreshCw
                    className={"size-3.5 " + (isLoading ? "animate-spin" : "")}
                    aria-hidden="true"
                  />
                  تازه‌سازی
                </Button>
              </div>

              {loadError && (
                <p
                  className="rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs leading-5 text-destructive"
                  role="alert"
                >
                  {loadError}
                </p>
              )}

              {isLoading ? (
                <p className="py-4 text-center text-xs text-text-muted">در حال دریافت فهرست…</p>
              ) : items.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border-color px-3 py-5 text-center text-xs text-text-muted">
                  هنوز تنظیمات اشتراکی منتشر نشده است.
                </p>
              ) : (
                <ul className="max-h-[26rem] space-y-2 overflow-y-auto">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-col gap-3 rounded-xl border border-border-color bg-bg-main p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <h3 className="heading-subgroup break-words">{item.title}</h3>
                        <p className="text-[11px] text-text-muted">
                          منتشرکننده: {item.authorDisplayName}
                          {item.isOwner ? " · متعلق به شما" : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleApply(item)}
                          disabled={isBusy}
                          className="min-h-10 gap-2"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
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
                                className="min-h-10"
                              >
                                {deletingId === item.id ? "در حال حذف…" : "تأیید حذف"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={isBusy}
                                className="min-h-10"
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
                              className="min-h-10 gap-2 text-destructive hover:text-destructive"
                              aria-label={"حذف تنظیمات " + item.title}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              حذف
                            </Button>
                          ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <p className="text-[11px] leading-5 text-text-muted">
                دریافت یک نسخه از تنظیمات را روی حساب و مرورگر شما اعمال می‌کند. این کار تنظیمات فعلی
                ظاهر و چیدمان شما را جایگزین می‌کند، اما به پیکربندی ESP32 یا اتوماسیون‌ها دست نمی‌زند.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
