"use client";

/**
 * @file features/iot/components/spatial/SpatialChromeBar.tsx
 * @description Compact, accessible control bar for the 3D Spatial View.
 * Docks into the desktop footer portal (`dashboard-footer-center`) just like CanvasChromeBar,
 * with solid surfaces (zero backdrop-filter over WebGL), Dashboard Tooltip primitives,
 * sub-mode switcher (Segments/Groups), Orbit/Pan drag mode, Fit All, Top View, Reset Camera,
 * Snap, Lock, Reset Layout, and an optional collapsible Controls Guide popover.
 */

import {
  Compass,
  Eye,
  Grid,
  Hand,
  HelpCircle,
  Layers,
  LayoutGrid,
  Lock,
  Maximize,
  Minus,
  Orbit,
  Plus,
  RotateCcw,
  Unlock,
  X,
} from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePortalTarget } from "@/lib/hooks/use-portal-target";
import type { SpatialNavMode, SpatialSubMode } from "./spatialTypes";

const GROUPS_TAB_ICON = <Layers className="size-3.5 shrink-0" aria-hidden="true" />;
const SEGMENTS_TAB_ICON = <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />;
const PASSIVE_LISTENER_OPTIONS: AddEventListenerOptions = { passive: true };

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface SpatialChromeBarProps {
  subMode: SpatialSubMode;
  navMode: SpatialNavMode;
  snapToGrid: boolean;
  isLocked: boolean;
  onChangeSubMode: (mode: SpatialSubMode) => void;
  onChangeNavMode: (mode: SpatialNavMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onTopView: () => void;
  onResetCamera: () => void;
  onToggleSnap: () => void;
  onToggleLock: () => void;
  onResetLayout: () => void;
}

export default React.memo(function SpatialChromeBar({
  subMode,
  navMode,
  snapToGrid,
  isLocked,
  onChangeSubMode,
  onChangeNavMode,
  onZoomIn,
  onZoomOut,
  onFitView,
  onTopView,
  onResetCamera,
  onToggleSnap,
  onToggleLock,
  onResetLayout,
}: SpatialChromeBarProps) {
  const footerSlot = usePortalTarget("dashboard-footer-center");
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const guideRef = useRef<HTMLDivElement | null>(null);

  const handleOrbitMode = useCallback(() => {
    onChangeNavMode("orbit");
  }, [onChangeNavMode]);

  const handlePanMode = useCallback(() => {
    onChangeNavMode("pan");
  }, [onChangeNavMode]);

  const handleToggleGuide = useCallback(() => {
    setIsGuideOpen((prev) => !prev);
  }, []);

  const handleCloseGuide = useCallback(() => {
    setIsGuideOpen(false);
  }, []);

  useAndroidBackHandler(ANDROID_BACK_PRIORITY.DRAWER, isGuideOpen, () => {
    handleCloseGuide();

    return true;
  });

  useEffect(() => {
    if (!isGuideOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Node ? event.target : null;

      if (guideRef.current && target && !guideRef.current.contains(target)) {
        setIsGuideOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsGuideOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown, PASSIVE_LISTENER_OPTIONS);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isGuideOpen]);

  const barContent = (
    <>
      <div
        dir="rtl"
        data-spatial-chrome="true"
        onPointerDown={STOP_POINTER_DOWN}
        className={
          footerSlot
            ? "pointer-events-auto relative flex max-w-full items-center justify-center"
            : "pointer-events-none absolute inset-x-0 top-2 z-30 flex items-center justify-center px-2.5 md:top-2.5 md:px-2"
        }
      >
        <div className="pointer-events-auto inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border-color/90 bg-card-bg-solid px-1.5 py-1 text-xs shadow-md md:rounded-2xl md:px-2 md:shadow-lg [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {/* Sub-mode switcher: Groups | Segments */}
          <Tabs
            value={subMode}
            onValueChange={onChangeSubMode}
            variant="pill"
            icons="selected"
            sound
            className="shrink-0"
          >
            <TabsList
              aria-label="حالت نمایش فضای سه‌بعدی"
              className="border-0 bg-secondary/90 p-0.5 md:bg-secondary"
            >
              <TabsTrigger
                value="groups"
                icon={GROUPS_TAB_ICON}
                className="min-h-8 px-3 py-1 text-[11px] font-semibold md:min-h-7 md:px-2.5"
              >
                گروه‌ها
              </TabsTrigger>
              <TabsTrigger
                value="segments"
                icon={SEGMENTS_TAB_ICON}
                className="min-h-8 px-3 py-1 text-[11px] font-semibold md:min-h-7 md:px-2.5"
              >
                قطعات
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Primary Drag Mode: Orbit | Pan */}
          <div className="flex shrink-0 items-center gap-0.5 border-s border-border-color/75 ps-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={navMode === "orbit"}
                    onClick={handleOrbitMode}
                    aria-label="حالت چرخش دوربین (Orbit)"
                    className={`inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:rounded-lg ${
                      navMode === "orbit"
                        ? "bg-accent3-transparent text-accent3"
                        : "text-text-muted hover:bg-secondary hover:text-text-primary"
                    }`}
                  >
                    <Orbit className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>حالت چرخش سه‌بعدی دوربین (Orbit)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={navMode === "pan"}
                    onClick={handlePanMode}
                    aria-label="حالت جابه‌جایی افقی روی صفحه (Pan)"
                    className={`inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:rounded-lg ${
                      navMode === "pan"
                        ? "bg-accent3-transparent text-accent3"
                        : "text-text-muted hover:bg-secondary hover:text-text-primary"
                    }`}
                  >
                    <Hand className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>حالت جابه‌جایی روی کف صفحه (Pan)</TooltipContent>
            </Tooltip>
          </div>

          {/* Camera Zoom & View Presets */}
          <div className="flex shrink-0 items-center gap-0.5 border-s border-border-color/75 ps-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onZoomOut}
                    aria-label="کوچک‌نمایی دوربین"
                    className="hidden size-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:inline-flex"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>کوچک‌نمایی (-)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onZoomIn}
                    aria-label="بزرگ‌نمایی دوربین"
                    className="hidden size-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:inline-flex"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>بزرگ‌نمایی (+)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onFitView}
                    aria-label="نمای کلی تمام قطعات"
                    className="inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-full border border-border-color/80 bg-secondary/90 text-[11px] font-semibold text-text-primary transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:border-accent3 [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:h-8 md:w-auto md:rounded-lg md:bg-secondary md:px-2"
                  >
                    <Maximize className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden lg:inline">نمای کلی</span>
                  </button>
                }
              />
              <TooltipContent>نمایش کامل همه اجزا در قاب (F)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onTopView}
                    aria-label="نمای از بالا"
                    className="inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-full text-[11px] font-medium text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:h-8 md:w-auto md:rounded-lg md:px-2"
                  >
                    <Eye className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden xl:inline">نمای بالا</span>
                  </button>
                }
              />
              <TooltipContent>زاویه دید از بالا (T)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onResetCamera}
                    aria-label="بازنشانی زاویه دوربین"
                    className="hidden size-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:inline-flex"
                  >
                    <Compass className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>بازنشانی دوربین به نمای مایل پیش‌فرض (R)</TooltipContent>
            </Tooltip>
          </div>

          {/* Layout Controls: Snap, Lock, Reset Layout, Controls Guide */}
          <div className="flex shrink-0 items-center gap-0.5 border-s border-border-color/75 ps-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={snapToGrid}
                    onClick={onToggleSnap}
                    aria-label="چسبندگی به شبکه کف"
                    className={`hidden size-8 cursor-pointer items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:inline-flex ${
                      snapToGrid
                        ? "bg-accent3-transparent text-accent3"
                        : "text-text-muted hover:bg-secondary hover:text-text-primary"
                    }`}
                  >
                    <Grid className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>
                {snapToGrid ? "چسبندگی به شبکه کف: فعال" : "چسبندگی به شبکه کف: غیرفعال"}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={isLocked}
                    onClick={onToggleLock}
                    aria-label={isLocked ? "باز کردن قفل چیدمان سه‌بعدی" : "قفل کردن چیدمان سه‌بعدی"}
                    className={`inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-full text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:h-8 md:w-auto md:rounded-lg md:px-2 ${
                      isLocked
                        ? "border border-warning/35 bg-warning-soft text-warning"
                        : "text-text-muted hover:bg-secondary hover:text-text-primary"
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="hidden xl:inline">{isLocked ? "قفل" : "آزاد"}</span>
                  </button>
                }
              />
              <TooltipContent>
                {isLocked
                  ? "چیدمان قفل است (فقط پیمایش و کنترل قطعات)"
                  : "جابه‌جایی و تغییر اندازه قطعات روی کف فعال است"}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onResetLayout}
                    aria-label="چیدمان مجدد فضای سه‌بعدی"
                    className="inline-flex size-8 cursor-pointer touch-manipulation items-center justify-center rounded-full text-text-muted transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:rounded-lg"
                  >
                    <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>بازنشانی چیدمان سه‌بعدی (بدون تغییر در بوم دوبعدی)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-expanded={isGuideOpen}
                    aria-label="راهنمای کنترل‌های سه‌بعدی"
                    onClick={handleToggleGuide}
                    className={`hidden size-8 cursor-pointer items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:inline-flex ${
                      isGuideOpen
                        ? "bg-accent3-transparent text-accent3"
                        : "text-text-muted hover:bg-secondary hover:text-text-primary"
                    }`}
                  >
                    <HelpCircle className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>راهنمای پیمایش و میانبرهای صفحه‌کلید</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Collapsible Controls Guide Popover */}
        {isGuideOpen && (
          <div
            ref={guideRef}
            role="dialog"
            aria-label="راهنمای پیمایش فضای سه‌بعدی"
            className={
              footerSlot
                ? "pointer-events-auto absolute bottom-12 end-0 z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border-color bg-card-bg-solid p-3.5 text-start shadow-xl"
                : "pointer-events-auto absolute top-12 end-3 z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border-color bg-card-bg-solid p-3.5 text-start shadow-xl"
            }
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-border-color/75 pb-2">
              <span className="text-xs font-bold text-text-primary">راهنمای پیمایش سه‌بعدی</span>
              <button
                type="button"
                aria-label="بستن راهنما"
                onClick={handleCloseGuide}
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 md:size-8"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            <dl className="space-y-1.5 text-[11px] text-text-secondary">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">چرخش دوربین (Orbit)</dt>
                <dd className="font-medium text-text-primary">درگ چپ / یک انگشت</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">جابه‌جایی کف (Pan)</dt>
                <dd className="font-medium text-text-primary">راست‌کلیک / دو انگشت</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">بزرگ‌نمایی (Zoom)</dt>
                <dd className="font-medium text-text-primary">اسکرول / نیشگون لمسی</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">جابه‌جایی کارت روی کف</dt>
                <dd className="font-medium text-text-primary">کشیدن نوار بالای کارت</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">تغییر عرض و طول</dt>
                <dd className="font-medium text-text-primary">کشیدن لبه‌ها و گوشه‌ها</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">تغییر ارتفاع سه‌بعدی</dt>
                <dd className="font-medium text-text-primary">کشیدن دستگیره ارتفاع بالای کارت</dd>
              </div>
              <div className="mt-2 border-t border-border-color/65 pt-2 flex items-center justify-between gap-2">
                <dt className="text-text-muted">حرکت و چرخش با کیبورد</dt>
                <dd dir="ltr" className="font-mono text-[10px] font-semibold text-text-primary">
                  WASD / Arrows · Q / E
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-text-muted">نماها و بزرگ‌نمایی</dt>
                <dd dir="ltr" className="font-mono text-[10px] font-semibold text-text-primary">
                  F · T · R · + / - · Esc
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      {/* Mobile One-Handed Thumb Camera Rail (above mobile dock) */}
      {!footerSlot && (
        <div
          dir="ltr"
          data-spatial-chrome="true"
          onPointerDown={STOP_POINTER_DOWN}
          className="pointer-events-auto fixed bottom-[var(--workspace-dock-clearance)] left-[max(0.75rem,env(safe-area-inset-left,0px))] z-30 flex flex-col items-center gap-0.5 rounded-2xl border border-border-color/90 bg-card-bg-solid p-1 shadow-md md:hidden"
        >
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="بزرگ‌نمایی دوربین"
            className="inline-flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-xl text-text-primary transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onResetCamera}
            aria-label="بازنشانی دوربین"
            className="inline-flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-xl text-text-secondary transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <Compass className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onZoomOut}
            aria-label="کوچک‌نمایی دوربین"
            className="inline-flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-xl text-text-primary transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-secondary [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );

  return footerSlot ? createPortal(barContent, footerSlot) : barContent;
});
