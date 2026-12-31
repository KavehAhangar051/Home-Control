"use client";

import { useId } from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { House } from "@/components/ui/hugeicons-groups/navigation";
import { usePreferencesStore } from "@/features/iot";
import {
  DASHBOARD_ICON_STYLE_OPTIONS,
  getDashboardIconVariantOptions,
  resolveDashboardIconVariantForStyle,
  type DashboardIconStyle,
  type DashboardIconVariant,
} from "@/lib/dashboardIconStyles";
import { triggerHaptic } from "@/lib/haptics";

function DashboardIconPreview({ style, active }: { style: DashboardIconStyle; active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-12 shrink-0 place-items-center rounded-xl border border-border-color bg-card-bg-solid text-accent3"
    >
      <House className="size-7" iconStyleOverride={style} active={active} />
    </span>
  );
}

export default function DashboardIconStyleSection() {
  const groupId = useId();
  const selectedStyle = usePreferencesStore((state) => state.dashboardIconStyle);
  const setDashboardIconStyle = usePreferencesStore((state) => state.setDashboardIconStyle);
  const selectedVariant = usePreferencesStore((state) => state.dashboardIconVariant);
  const setDashboardIconVariant = usePreferencesStore((state) => state.setDashboardIconVariant);
  const variantOptions = getDashboardIconVariantOptions(selectedStyle);
  const activeVariant = resolveDashboardIconVariantForStyle(selectedStyle, selectedVariant);

  const handleSelect = (style: DashboardIconStyle) => {
    if (selectedStyle === style) return;

    setDashboardIconStyle(style);
    triggerHaptic("tap");
  };

  const handleSelectVariant = (variant: DashboardIconVariant) => {
    if (selectedVariant === variant) return;

    setDashboardIconVariant(variant);
    triggerHaptic("tap");
  };

  return (
    <section className="space-y-2.5" aria-labelledby={`${groupId}-heading`} dir="rtl">
      <div className="space-y-1">
        <h3 id={`${groupId}-heading`} className="heading-group">
          سبک آیکون‌های داشبورد
        </h3>
        <p id={`${groupId}-description`} className="text-xs leading-5 text-text-muted">
          یک مجموعهٔ آیکون برای سراسر داشبورد انتخاب کن.
        </p>
      </div>

      <fieldset aria-describedby={`${groupId}-description`} className="min-w-0">
        <legend className="sr-only">انتخاب سبک آیکون داشبورد</legend>
        <div className="grid min-w-0 grid-cols-1 gap-2 @sm/settings-card:grid-cols-4">
          {DASHBOARD_ICON_STYLE_OPTIONS.map((option) => {
            const isSelected = selectedStyle === option.id;
            const inputId = `${groupId}-${option.id}`;

            return (
              <label key={option.id} htmlFor={inputId} className="block min-w-0 cursor-pointer">
                <input
                  id={inputId}
                  type="radio"
                  name={`${groupId}-dashboard-icon-style`}
                  value={option.id}
                  checked={isSelected}
                  onChange={() => handleSelect(option.id)}
                  className="peer sr-only"
                />
                <span
                  className={`relative flex min-h-20 w-full min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-[border-color,background-color] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-accent3 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ring-offset @sm/settings-card:min-h-32 @sm/settings-card:flex-col @sm/settings-card:justify-center @sm/settings-card:gap-2 @sm/settings-card:px-2 @sm/settings-card:text-center ${
                    isSelected
                      ? "border-accent3 bg-accent3/10"
                      : "border-border-color bg-card-bg-solid hover:border-text-muted/50 hover:bg-card-hover-bg"
                  }`}
                >
                  <DashboardIconPreview style={option.id} active={isSelected} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1 @sm/settings-card:flex-none">
                    <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-text-primary @sm/settings-card:justify-center">
                      {option.title}
                      {option.isDefault && (
                        <span className="rounded-md bg-accent3-transparent px-1.5 py-0.5 text-nano font-medium text-accent3">
                          پیش‌فرض
                        </span>
                      )}
                    </span>
                    <span className="text-micro leading-4 text-text-muted">
                      {option.description}
                    </span>
                  </span>
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-md border @sm/settings-card:absolute @sm/settings-card:end-2 @sm/settings-card:top-2 ${
                      isSelected
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color text-transparent"
                    }`}
                    aria-hidden="true"
                  >
                    <Check className="size-3.5" />
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {variantOptions.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="space-y-1">
            <h4 className="text-xs font-semibold text-text-primary">حالت نمایش آیکون‌ها</h4>
            <p id={`${groupId}-variant-description`} className="text-xs leading-5 text-text-muted">
              {selectedStyle === "fontawesome"
                ? "انتخاب استایل آیکون‌ها فقط روی پک Font Awesome اعمال می‌شود؛ نسخهٔ رایگان فقط حالت خطی (Regular) و توپر (Solid) را دارد."
                : "انتخاب وزن آیکون‌ها فقط روی پک Phosphor اعمال می‌شود."}
            </p>
          </div>

          <fieldset aria-describedby={`${groupId}-variant-description`} className="min-w-0">
            <legend className="sr-only">انتخاب حالت نمایش آیکون داشبورد</legend>
            <div className="grid min-w-0 grid-cols-2 gap-2 @sm/settings-card:grid-cols-4">
              {variantOptions.map((option) => {
                const isSelected = activeVariant === option.id;
                const inputId = `${groupId}-variant-${option.id}`;

                return (
                  <label key={option.id} htmlFor={inputId} className="block min-w-0 cursor-pointer">
                    <input
                      id={inputId}
                      type="radio"
                      name={`${groupId}-dashboard-icon-variant`}
                      value={option.id}
                      checked={isSelected}
                      onChange={() => handleSelectVariant(option.id)}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex min-h-11 w-full min-w-0 items-center rounded-xl border px-3 py-2 text-start transition-[border-color,background-color] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-accent3 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ring-offset ${
                        isSelected
                          ? "border-accent3 bg-accent3/10"
                          : "border-border-color bg-card-bg-solid hover:border-text-muted/50 hover:bg-card-hover-bg"
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-xs font-semibold text-text-primary">
                          {option.title}
                        </span>
                        <span className="text-micro leading-4 text-text-muted">
                          {option.description}
                        </span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
      )}
    </section>
  );
}
