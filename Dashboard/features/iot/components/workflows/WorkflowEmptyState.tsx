"use client";

import WorkflowStageshow from "@/components/stageshow/WorkflowStageshow";
import { CloudUpload, Plus } from "@/components/ui/hugeicons-groups/shell";
import { ExecutionBoundaryNotice } from "../ExecutionBoundaryNotice";
import { WorkflowSchematicSymbol } from "./WorkflowSchematicSymbols";

interface WorkflowEmptyStateProps {
  onStartDesigning: () => void;
  onImportWorkflow?: () => void;
}

export default function WorkflowEmptyState({
  onStartDesigning,
  onImportWorkflow,
}: WorkflowEmptyStateProps) {
  return (
    <div
      dir="rtl"
      className="relative flex size-full min-h-[480px] flex-1 items-center justify-center overflow-hidden bg-bg-main p-4 sm:p-6"
      style={{
        backgroundImage: "radial-gradient(var(--border-color) 1.35px, transparent 1.35px)",
        backgroundSize: "18px 18px",
      }}
    >
      <div className="bezel-shell relative z-10 w-full max-w-4xl">
        <div className="bezel-core grid grid-cols-1 items-center gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-8">
          <div className="flex flex-col items-start gap-5 text-start">
            <div
              dir="ltr"
              className="flex h-12 w-18 items-center justify-center rounded-xl border border-border-color bg-bg-main text-accent3 dark:shadow-[inset_0_1px_0_var(--edge-highlight-soft)]"
            >
              <WorkflowSchematicSymbol kind="logic_and" className="h-8 w-14" />
            </div>

            <div className="space-y-1.5">
              <h2 className="heading-hero">گردش‌های کاری</h2>
              <p className="text-xs leading-6 text-text-secondary sm:text-sm">
                گیت‌های منطقی، تایمرها و قطعات خانه را روی بوم بگذار و به هم وصل کن.
              </p>
            </div>

            <ExecutionBoundaryNotice kind="browser-tab" className="w-full" />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onStartDesigning}
                className="group inline-flex min-h-11 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-accent3 py-2 ps-5 pe-2 text-sm font-bold text-accent3-foreground shadow-xs transition-[transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none hover:opacity-95 [-webkit-tap-highlight-color:transparent] active:scale-[0.98]"
              >
                <span>ایجاد مدار جدید</span>
                <span className="flex size-7 items-center justify-center rounded-lg bg-accent3-foreground/15 transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none can-hover:group-hover:scale-105">
                  <Plus className="size-4 shrink-0" aria-hidden="true" />
                </span>
              </button>

              {onImportWorkflow && (
                <button
                  type="button"
                  onClick={onImportWorkflow}
                  className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-bg-main px-4 text-xs font-bold text-text-primary transition-colors hover:border-accent3 hover:text-accent3"
                >
                  <CloudUpload className="size-4 shrink-0" aria-hidden="true" />
                  <span>ورود فایل JSON</span>
                </button>
              )}
            </div>
          </div>

          <WorkflowStageshow />
        </div>
      </div>
    </div>
  );
}
