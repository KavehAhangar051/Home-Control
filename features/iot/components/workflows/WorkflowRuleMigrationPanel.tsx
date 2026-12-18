"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import type { Segment } from "@/features/iot/hooks/store/types";
import { planWorkflowRuleMigration } from "./workflowRuleMigration";
import type { WorkflowDefinition } from "./workflowTypes";

export default function WorkflowRuleMigrationPanel({
  segments,
  workflows,
  onCopy,
  onOpenWorkflow,
  onOpenInputRules,
}: {
  segments: Segment[];
  workflows: WorkflowDefinition[];
  onCopy: (sourceId?: string) => void;
  onOpenWorkflow: (workflowId: string) => void;
  onOpenInputRules?: (sourceId: string) => void;
}) {
  const candidates = useMemo(
    () => planWorkflowRuleMigration(segments, workflows),
    [segments, workflows],
  );
  if (!candidates.length) return null;
  const readyCount = candidates.filter((item) => item.status === "ready").length;
  const labels = {
    ready: "آمادهٔ کپی",
    unsupported: "فعلاً پشتیبانی نمی‌شود",
    "already-copied": "قبلاً کپی شده",
  };

  return (
    <details
      dir="rtl"
      className="shrink-0 border-b border-border-color bg-card-bg px-3 py-2 text-xs"
    >
      <summary className="cursor-pointer font-semibold text-text-primary">
        کپی شرط‌های ذخیره‌شده به گردش کاری
      </summary>
      <p className="mt-2 text-text-secondary">
        فرمان‌های روشن/خاموش فوری یا با تأخیر، همراه با شرط‌های تکمیلی سازگارِ دیجیتال و زمانی، کپی
        می‌شوند. پیش‌نویس‌ها غیرفعال‌اند و قوانین قبلی تغییر نمی‌کنند. قبل از فعال‌سازی، تداخل با قانون
        اصلی را بررسی کن.
      </p>
      <ul className="my-2 max-h-28 space-y-1 overflow-auto text-text-secondary">
        {candidates.map((item) => (
          <li key={item.source.id} className="flex items-center justify-between gap-2">
            <span>
              <bdi>{item.source.title}</bdi> —{" "}
              {item.status === "unsupported" ? item.reason : labels[item.status]}
            </span>
            {item.status === "ready" ? (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => onCopy(item.source.id)}
              >
                کپی
              </Button>
            ) : item.status === "already-copied" ? (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => onOpenWorkflow(item.workflowId)}
              >
                بازکردن
              </Button>
            ) : (
              onOpenInputRules && (
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => onOpenInputRules(item.source.id)}
                >
                  قانون اصلی
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!readyCount}
        onClick={() => onCopy()}
      >
        ساخت پیش‌نویس‌ها ({readyCount.toLocaleString("fa-IR")})
      </Button>
    </details>
  );
}
