"use client";

import { AnimatePresence, m } from "motion/react";
import React from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  Check,
  Download,
  Edit3,
  FolderOpen,
  PanelLeft,
  Play,
  Plus,
  Share2,
  Trash2,
  X,
} from "@/components/ui/dashboard-direct-icons";
import { Select } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import type { WorkflowDefinition } from "./workflowTypes";

interface WorkflowHeaderBarProps {
  workflows: WorkflowDefinition[];
  hasWorkspacePicker?: boolean;
  activeWorkflow: WorkflowDefinition;
  isPaletteOpen: boolean;
  isConnecting: boolean;
  onTogglePalette: () => void;
  onSelectWorkflow: (id: string) => void;
  onCreateWorkflow: () => void;
  onRenameWorkflow: (id: string, name: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onToggleEnabled: (id: string, enabled: boolean) => void;
  onRunTest: () => void;
  onCancelConnect: () => void;
  onExportWorkflow: () => void;
  onShareWorkflow: () => void;
  onImportWorkflow: () => void;
}

export default function WorkflowHeaderBar({
  workflows,
  hasWorkspacePicker,
  activeWorkflow,
  isPaletteOpen,
  isConnecting,
  onTogglePalette,
  onSelectWorkflow,
  onCreateWorkflow,
  onRenameWorkflow,
  onDeleteWorkflow,
  onToggleEnabled,
  onRunTest,
  onCancelConnect,
  onExportWorkflow,
  onShareWorkflow,
  onImportWorkflow,
}: WorkflowHeaderBarProps) {
  const reduceMotion = useDashboardReducedMotion();
  const [editingWorkflowId, setEditingWorkflowId] = React.useState<string | null>(null);
  const [draftName, setDraftName] = React.useState(activeWorkflow.name);
  const isEditingName = editingWorkflowId === activeWorkflow.id;

  const commitRename = () => {
    const trimmed = draftName.trim();

    if (trimmed) {
      onRenameWorkflow(activeWorkflow.id, trimmed);
    }

    setEditingWorkflowId(null);
  };

  return (
    <div
      dir="rtl"
      onPointerDown={(e) => e.stopPropagation()}
      className="custom-scrollbar relative z-40 flex h-12 w-full shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-border-color bg-card-bg-solid px-2.5 sm:px-3"
    >
      {/* Right side in RTL: Workflow Selector + CRUD + Export/Import/Share */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        {isEditingName ? (
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  commitRename();
                }

                if (e.key === "Escape") {
                  setDraftName(activeWorkflow.name);
                  setEditingWorkflowId(null);
                }
              }}
              aria-label="نام گردش کار"
              className="h-10 sm:h-8 w-36 rounded-lg border border-accent3 bg-bg-main px-2 text-base sm:text-xs font-bold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent3/40 sm:w-44"
            />
            <button
              type="button"
              onClick={commitRename}
              aria-label="ثبت نام گردش کار"
              className="inline-flex size-10 sm:size-8 cursor-pointer items-center justify-center rounded-lg bg-accent3 text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <Check className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-1">
            {hasWorkspacePicker ? (
              <bdi className="max-w-32 truncate text-xs font-bold text-text-primary sm:max-w-48">
                {activeWorkflow.name}
              </bdi>
            ) : (
              <Select
                size="sm"
                aria-label="انتخاب گردش کار"
                value={activeWorkflow.id}
                onChange={(e) => onSelectWorkflow(e.target.value)}
                wrapperClassName="w-[140px] sm:w-[196px]"
                className="font-bold"
              >
                {workflows.map((wf) => (
                  <option key={wf.id} value={wf.id}>
                    {wf.name}
                  </option>
                ))}
              </Select>
            )}

            <button
              type="button"
              onClick={() => {
                setDraftName(activeWorkflow.name);
                setEditingWorkflowId(activeWorkflow.id);
              }}
              aria-label="تغییر نام گردش کار"
              className="inline-flex size-10 sm:size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-text-muted transition-colors hover:border-border-color hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <Edit3 className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onCreateWorkflow}
          aria-label="گردش کار جدید"
          className="inline-flex h-10 sm:h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-secondary px-2.5 sm:px-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span className="hidden md:inline">جدید</span>
        </button>

        <button
          type="button"
          onClick={() => onDeleteWorkflow(activeWorkflow.id)}
          aria-label={`حذف ${activeWorkflow.name}`}
          className="inline-flex size-10 sm:size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-text-muted transition-colors hover:border-destructive/35 hover:bg-destructive-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-1 border-s border-border-color ps-1.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onExportWorkflow}
                  aria-label="خروجی JSON گردش کار"
                  className="inline-flex h-10 sm:h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-bg-main px-2.5 sm:px-2 text-xs sm:text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <Download className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden xl:inline">خروجی JSON</span>
                </button>
              }
            />
            <TooltipContent>خروجی فایل JSON گردش کار</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onShareWorkflow}
                  aria-label="اشتراک‌گذاری گردش کار"
                  className="inline-flex size-10 sm:size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <Share2 className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <TooltipContent>اشتراک‌گذاری گردش کار</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onImportWorkflow}
                  aria-label="ورود JSON گردش کار"
                  className="inline-flex h-10 sm:h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-bg-main px-2.5 sm:px-2 text-xs sm:text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent3 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden xl:inline">ورود JSON</span>
                </button>
              }
            />
            <TooltipContent>وارد کردن سناریو از فایل JSON</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Center Status Hint while Connecting Ports */}
      <AnimatePresence>
        {isConnecting && (
          <m.div
            key="header-connecting-hint"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, scale: 0.95, y: -4, transition: TRANSITION_EXIT_QUICK }
            }
            transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK}
            className="hidden items-center gap-2 rounded-lg border border-accent3/40 bg-accent3-transparent px-2.5 py-1 text-[11px] font-bold text-accent3 lg:flex"
          >
            <span>پورت ورودی گره مقصد را انتخاب کن</span>
            <button
              type="button"
              onClick={onCancelConnect}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-xs hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <X className="size-3" aria-hidden="true" />
              لغو
            </button>
          </m.div>
        )}
      </AnimatePresence>

      {/* Left side in RTL: Run, Enable Switch, Left Palette Toggle */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onRunTest}
          aria-label="تست مدار گردش کار"
          className="inline-flex h-10 sm:h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-success px-3 sm:px-2.5 text-xs font-bold text-success-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-success/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success [-webkit-tap-highlight-color:transparent] active:scale-[0.96]"
        >
          <Play className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">تست مدار</span>
        </button>

        {/* Active / Draft Toggle Switch (Dissolve square grain style) */}
        <button
          type="button"
          role="switch"
          aria-checked={activeWorkflow.enabled}
          aria-label={activeWorkflow.enabled ? "گردش کار فعال است" : "گردش کار در حالت پیش‌نویس است"}
          onClick={() => onToggleEnabled(activeWorkflow.id, !activeWorkflow.enabled)}
          className="inline-flex h-10 sm:h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-color bg-bg-main px-2.5 sm:px-2 text-xs sm:text-[11px] font-semibold text-text-primary transition-colors hover:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <GrainToggleEffect
            value={activeWorkflow.enabled}
            size="xs"
            onColor="var(--success)"
            offColor="var(--input)"
            thumbColor="var(--success-foreground)"
            reducedMotion={reduceMotion}
          />
          <span className="hidden sm:inline">{activeWorkflow.enabled ? "فعال" : "پیش‌نویس"}</span>
        </button>

        <button
          type="button"
          aria-pressed={isPaletteOpen}
          onClick={onTogglePalette}
          className={`inline-flex h-10 sm:h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            isPaletteOpen
              ? "border-accent3 bg-accent3-transparent text-accent3"
              : "border-border-color bg-secondary text-text-primary hover:border-accent3"
          }`}
        >
          <PanelLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span>کتابخانه گره‌ها</span>
        </button>
      </div>
    </div>
  );
}
