"use client";

import { CanvasViewportControls } from "@/components/ui/canvas-viewport-controls";
import {
  Boxes,
  ClipboardPaste,
  Copy,
  Files,
  Grid,
  Lock,
  Redo2,
  Undo2,
  Unlock,
} from "@/components/ui/dashboard-direct-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface WorkflowFooterControlsProps {
  inPortal: boolean;
  zoom: number;
  snapToGrid: boolean;
  isLocked: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  hasClipboard: boolean;
  onZoomBy: (delta: number) => void;
  onFitView: () => void;
  onToggleSnap: () => void;
  onToggleLock: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onToggleSubflowGroup: () => void;
}

export default function WorkflowFooterControls({
  inPortal,
  zoom,
  snapToGrid,
  isLocked,
  canUndo,
  canRedo,
  hasSelection,
  hasClipboard,
  onZoomBy,
  onFitView,
  onToggleSnap,
  onToggleLock,
  onUndo,
  onRedo,
  onCopy,
  onPaste,
  onDuplicate,
  onToggleSubflowGroup,
}: WorkflowFooterControlsProps) {
  return (
    <div
      dir="rtl"
      data-canvas-chrome="true"
      onPointerDown={(e) => e.stopPropagation()}
      className={
        inPortal
          ? "pointer-events-auto flex max-w-full items-center justify-center"
          : "pointer-events-none absolute inset-x-0 top-2.5 z-30 flex items-center justify-center px-2"
      }
    >
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-border-color bg-card-bg-solid/95 px-2 py-1 text-xs shadow-lg">
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 border-e border-border-color pe-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!canUndo || isLocked}
                  onClick={onUndo}
                  aria-label="واگرد (Ctrl+Z)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Undo2 className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>واگرد (Ctrl+Z)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!canRedo || isLocked}
                  onClick={onRedo}
                  aria-label="ازنو (Ctrl+Y)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Redo2 className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>ازنو (Ctrl+Y)</TooltipContent>
          </Tooltip>
        </div>

        {/* Clipboard & Sub-flow Grouping */}
        <div className="flex items-center gap-0.5 border-e border-border-color pe-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={onCopy}
                  aria-label="کپی گره (Ctrl+C)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>کپی گره (Ctrl+C)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!hasClipboard || isLocked}
                  onClick={onPaste}
                  aria-label="چسباندن گره (Ctrl+V)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ClipboardPaste className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>چسباندن (Ctrl+V)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!hasSelection || isLocked}
                  onClick={onDuplicate}
                  aria-label="کپی گره (Ctrl+D)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Files className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>کپی گره (Ctrl+D)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={!hasSelection || isLocked}
                  onClick={onToggleSubflowGroup}
                  aria-label="گروه‌بندی در باکس زیرمدار (Ctrl+G)"
                  className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Boxes className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>گروه‌بندی زیرمدار (Ctrl+G)</TooltipContent>
          </Tooltip>
        </div>

        <CanvasViewportControls zoom={zoom} onZoomBy={onZoomBy} onFitView={onFitView} trackZoom />

        <div className="flex items-center gap-0.5 border-s border-border-color ps-1">
          <button
            type="button"
            aria-pressed={snapToGrid}
            onClick={onToggleSnap}
            aria-label="چسبندگی به شبکه"
            className={`inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              snapToGrid
                ? "bg-accent3-transparent text-accent3"
                : "text-text-muted hover:bg-secondary hover:text-text-primary"
            }`}
          >
            <Grid className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={isLocked}
            onClick={onToggleLock}
            aria-label={isLocked ? "باز کردن قفل بوم" : "قفل کردن بوم"}
            className={`inline-flex h-11 md:h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs md:text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              isLocked
                ? "bg-warning-soft text-warning"
                : "text-text-muted hover:bg-secondary hover:text-text-primary"
            }`}
          >
            {isLocked ? (
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{isLocked ? "قفل" : "آزاد"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
