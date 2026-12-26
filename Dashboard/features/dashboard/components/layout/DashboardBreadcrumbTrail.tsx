"use client";

import { BreadcrumbItem, BreadcrumbPage, BreadcrumbSeparator } from "@/components/reui/breadcrumb";
import type { WorkspaceView } from "@/features/iot";
import { useWorkspaceHeaderMeta } from "./useWorkspaceHeaderMeta";

interface DashboardBreadcrumbTrailProps {
  activeView: Exclude<WorkspaceView, "home">;
}

export default function DashboardBreadcrumbTrail({ activeView }: DashboardBreadcrumbTrailProps) {
  const { title, subtitle, icon: ActiveIcon } = useWorkspaceHeaderMeta(activeView);

  return (
    <>
      <BreadcrumbItem className="min-w-0">
        {subtitle ? (
          <span className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-medium text-sidebar-muted sm:px-2">
            <ActiveIcon className="size-4 shrink-0 text-sidebar-muted" aria-hidden="true" />
            <span className="truncate" title={title}>
              {title}
            </span>
          </span>
        ) : (
          <BreadcrumbPage className="inline-flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1.5 font-semibold text-sidebar-text sm:px-2">
            <ActiveIcon className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <span className="truncate" title={title}>
              {title}
            </span>
          </BreadcrumbPage>
        )}
      </BreadcrumbItem>
      {subtitle && (
        <>
          <BreadcrumbSeparator className="inline-flex text-sidebar-muted opacity-60" />
          <BreadcrumbItem className="inline-flex min-w-0">
            <BreadcrumbPage className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-sm font-semibold text-sidebar-text sm:px-2">
              <span className="truncate">{subtitle}</span>
            </BreadcrumbPage>
          </BreadcrumbItem>
        </>
      )}
    </>
  );
}
