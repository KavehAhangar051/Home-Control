"use client";

import {
  Grid,
  Layers,
  LayoutGrid,
  Lock,
  Maximize,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Unlock,
} from "@/components/ui/dashboard-direct-icons";
import React from "react";
import { createPortal } from "react-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePortalTarget } from "@/lib/hooks/use-portal-target";
import type { CanvasSubMode } from "./canvasTypes";
import type { CanvasWorkspaceScope } from "./useCanvasController";

interface CanvasChromeBarProps {
  workspaceScope?: CanvasWorkspaceScope;
  subMode: CanvasSubMode;
  zoom: number;
  snapToGrid: boolean;
  isLocked: boolean;
  compactView: boolean;
  onChangeSubMode: (mode: CanvasSubMode) => void;
  onToggleCompactView: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onToggleSnap: () => void;
  onToggleLock: () => void;
  onResetLayout: () => void;
}

export default React.memo(function CanvasChromeBar({
  workspaceScope = "home",
  subMode,
  zoom,
  snapToGrid,
  isLocked,
  compactView,
  onChangeSubMode,
  onToggleCompactView,
  onZoomIn,
  onZoomOut,
  onFitView,
  onToggleSnap,
  onToggleLock,
  onResetLayout,
}: CanvasChromeBarProps) {
  const footerSlot = usePortalTarget("dashboard-footer-center");

  const barContent = (
    <>
      <div
        dir="rtl"
        data-canvas-chrome="true"
        onPointerDown={(e) => e.stopPropagation()}
        className={
          footerSlot
            ? "pointer-events-auto flex max-w-full items-center justify-center"
            : "pointer-events-none absolute inset-x-0 top-2 z-30 flex items-center justify-center px-1.5 min-[380px]:px-2.5 md:top-2.5 md:px-2"
        }
      >
        <div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border-color/90 bg-card-bg-solid/95 px-1 py-1 text-xs shadow-md min-[380px]:gap-1 min-[380px]:px-1.5 md:rounded-2xl md:px-2 md:shadow-lg [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          {/* Home Dashboard Sub-mode switcher: Group Sheets | Segment Nodes */}
          {workspaceScope === "home" && (
            <Tabs
              value={subMode}
              onValueChange={onChangeSubMode}
              variant="pill"
              icons="selected"
              sound
              className="shrink-0"
            >
              <TabsList
                aria-label="حالت نمایش شیت بوم"
                className="border-0 bg-secondary/90 p-0.5 md:bg-secondary"
              >
                <TabsTrigger
                  value="groups"
                  icon={<Layers className="size-3.5 shrink-0" aria-hidden="true" />}
                  className="min-h-8 px-2 py-1 text-[11px] font-semibold min-[380px]:px-3 md:min-h-7 md:px-2.5"
                >
                  گروه‌ها
                </TabsTrigger>
                <TabsTrigger
                  value="segments"
                  icon={<LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />}
                  className="min-h-8 px-2 py-1 text-[11px] font-semibold min-[380px]:px-3 md:min-h-7 md:px-2.5"
                >
                  قطعات
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}

          {workspaceScope === "home" && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={compactView}
                    aria-label="نمای فشرده"
                    onClick={onToggleCompactView}
                    className={`inline-flex size-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[11px] font-semibold min-[380px]:w-auto min-[380px]:px-2.5 md:rounded-lg ${compactView ? "bg-accent3-transparent text-accent3" : "text-text-secondary pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary"}`}
                  >
                    <Minimize2 className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden min-[380px]:inline">فشرده</span>
                  </button>
                }
              />
              <TooltipContent>نمایش کنترل‌های قطعات بدون توضیحات اضافی</TooltipContent>
            </Tooltip>
          )}

          {/* Desktop & Tablet Footer Zoom +/-/% + Fit */}
          <div
            className={`flex shrink-0 items-center gap-0.5 ${
              workspaceScope === "home"
                ? "border-s border-border-color/75 ps-0.5 min-[380px]:ps-1"
                : ""
            }`}
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onZoomOut}
                    aria-label="کوچک‌نمایی شیت"
                    className="hidden size-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary md:inline-flex"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>کوچک‌نمایی</TooltipContent>
            </Tooltip>

            <button
              type="button"
              data-sheet-zoom-readout="true"
              onClick={onFitView}
              aria-label="تنظیم بزرگ‌نمایی روی نمای کلی"
              className="hidden h-8 min-w-[44px] cursor-pointer items-center justify-center rounded-lg px-1.5 text-[11px] font-bold tabular-nums text-text-primary pointer-fine:hover:bg-secondary md:inline-flex"
            >
              {Math.round(zoom * 100)}%
            </button>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onZoomIn}
                    aria-label="بزرگ‌نمایی شیت"
                    className="hidden size-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary md:inline-flex"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>بزرگ‌نمایی</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onFitView}
                    aria-label="نمای کلی شیت"
                    className="inline-flex size-8 cursor-pointer items-center justify-center gap-1 rounded-full border border-border-color/80 bg-secondary/90 text-[11px] font-semibold text-text-primary pointer-fine:hover:border-accent3 md:h-8 md:w-auto md:rounded-lg md:bg-secondary md:px-2.5"
                  >
                    <Maximize className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline">نمای کلی</span>
                  </button>
                }
              />
              <TooltipContent>جای‌گیری تمام گره‌ها در صفحه</TooltipContent>
            </Tooltip>
          </div>

          {/* Snap, Lock, and Reset Layout */}
          <div className="flex shrink-0 items-center gap-0.5 md:border-s md:border-border-color/75 md:ps-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={snapToGrid}
                    onClick={onToggleSnap}
                    aria-label="چسبندگی به شبکه شیت"
                    className={`hidden size-8 cursor-pointer items-center justify-center rounded-lg md:inline-flex ${
                      snapToGrid
                        ? "bg-accent3-transparent text-accent3"
                        : "text-text-muted pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary"
                    }`}
                  >
                    <Grid className="size-3.5" aria-hidden="true" />
                  </button>
                }
              />
              <TooltipContent>
                {snapToGrid ? "چسبندگی به شبکه: فعال" : "چسبندگی به شبکه: غیرفعال"}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-pressed={isLocked}
                    onClick={onToggleLock}
                    aria-label={
                      isLocked ? "باز کردن قفل جابه‌جایی" : "قفل کردن جابه‌جایی و تغییر سایز"
                    }
                    className={`inline-flex size-8 cursor-pointer items-center justify-center gap-1 rounded-full text-[11px] font-semibold md:h-8 md:w-auto md:rounded-lg md:px-2.5 ${
                      isLocked
                        ? "border border-warning/35 bg-warning-soft text-warning"
                        : "border border-border-color/80 bg-secondary/90 text-text-muted pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary md:border-transparent md:bg-transparent"
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="hidden lg:inline">{isLocked ? "قفل شده" : "آزاد"}</span>
                  </button>
                }
              />
              <TooltipContent>
                {isLocked
                  ? "قفل چیدمان فعال است (پیمایش لمسی با هر قسمت صفحه)"
                  : "جابه‌جایی و تغییر اندازه گره‌ها فعال است"}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onResetLayout}
                    aria-label="چیدمان خودکار شیت"
                    className="inline-flex size-8 cursor-pointer items-center justify-center gap-1 rounded-full border border-border-color/80 bg-secondary/90 text-[11px] font-medium text-text-muted pointer-fine:hover:bg-secondary pointer-fine:hover:text-text-primary md:h-8 md:w-auto md:rounded-lg md:border-transparent md:bg-transparent md:px-2"
                  >
                    <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden xl:inline">مرتب‌سازی</span>
                  </button>
                }
              />
              <TooltipContent>چیدن منظم قطعات و گروه‌ها روی شیت</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Mobile & Portrait Tablet One-Handed Thumb Zoom Pill (above bottom Dock) */}
      {!footerSlot && (
        <div
          dir="ltr"
          data-canvas-chrome="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed bottom-[var(--workspace-dock-clearance)] left-[max(0.75rem,env(safe-area-inset-left,0px))] z-30 flex flex-col items-center gap-0.5 rounded-2xl border border-border-color/90 bg-card-bg-solid/95 p-1 shadow-md md:hidden"
        >
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="بزرگ‌نمایی شیت"
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl text-text-primary transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none pointer-fine:hover:bg-secondary motion-safe:pointer-fine:active:scale-95"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-sheet-zoom-readout="true"
            onClick={onFitView}
            aria-label="نمای کلی و بازنشانی بزرگ‌نمایی"
            className="inline-flex h-7 min-w-9 cursor-pointer items-center justify-center rounded-lg px-1 text-[10px] font-bold tabular-nums text-text-secondary transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none pointer-fine:hover:bg-secondary motion-safe:pointer-fine:active:scale-95"
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            onClick={onZoomOut}
            aria-label="کوچک‌نمایی شیت"
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl text-text-primary transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none pointer-fine:hover:bg-secondary motion-safe:pointer-fine:active:scale-95"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );

  return footerSlot ? createPortal(barContent, footerSlot) : barContent;
});
