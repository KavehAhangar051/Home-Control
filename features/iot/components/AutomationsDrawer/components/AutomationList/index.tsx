import { Effect } from "@/components/animate-ui/primitives/effects";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { ResponsiveGrid } from "@/components/ui/grid";
import { Edit2, Thermometer } from "@/components/ui/hugeicons-groups/controls";
import { Clock, Layers } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Automation } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isPendingTimerTimestamp } from "@/features/iot/utils/automationSchedule";
import { EASE_OUT } from "@/lib/ease";
import { useOptionalAutomationContext } from "../../context/AutomationContext";
import { DAYS_MAP } from "../AutomationForm/constants";

interface AutomationListProps {
  handleEdit?: (auto: Automation) => void;
  handleDelete?: (id: string) => void;
  handleToggle?: (id: string, enabled: boolean) => void;
}

function AutomationCardItem({
  auto,
  animationsEnabled,
  handleEdit,
  handleDelete,
  handleToggle,
}: {
  auto: Automation;
  animationsEnabled: boolean;
  handleEdit: (auto: Automation) => void;
  handleDelete: (id: string) => void;
  handleToggle: (id: string, enabled: boolean) => void;
}) {
  const { ref, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const isOneShotTimer =
    !auto.intervalMinutes &&
    isPendingTimerTimestamp(auto.targetTimestamp) &&
    auto.repeatCount === 1;

  const scheduleTypeLabel = auto.intervalMinutes
    ? "پایش دمایی دوره‌ای"
    : isOneShotTimer
      ? "تایمر یک‌بارمصرف"
      : auto.repeatCount
        ? `تکرار محدود (${auto.repeatCount} بار)`
        : "برنامه دوره‌ای";

  const activeDaysLabel =
    !auto.intervalMinutes && auto.days && auto.days.length > 0
      ? auto.days
          .map((d: number) => DAYS_MAP.find((m) => m.value === d)?.label)
          .filter(Boolean)
          .join("، ")
      : null;

  const handleConfirmDelete = async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    handleDelete(auto.id);
  };

  return (
    <Card
      ref={ref}
      style={{ opacity: dissolving ? 0 : 1, pointerEvents: dissolving ? "none" : undefined }}
      className={`!gap-0 !rounded-2xl !border-border-color !p-fluid-sm !shadow-none [content-visibility:auto] [contain-intrinsic-size:auto_176px] [contain:layout_style_paint] transition-colors ${auto.enabled ? "!bg-card-bg-solid" : "!bg-card-bg"}`}
    >
      {/* Card Header */}
      <div className="mb-fluid-xs flex min-w-0 items-center justify-between gap-fluid-sm">
        <h3 className="heading-item min-w-0 flex-1 wrap-anywhere">{auto.title}</h3>

        <div className="flex shrink-0 items-center gap-2.5">
          <span
            className={`text-xs font-medium ${auto.enabled ? "text-accent3" : "text-text-secondary"}`}
          >
            {auto.enabled ? "فعال" : "غیرفعال"}
          </span>
          <Toggle
            pressed={auto.enabled}
            onPressedChange={(pressed) => handleToggle(auto.id, pressed)}
            aria-label={`وضعیت اتوماسیون ${auto.title}`}
            className="h-auto min-h-11 min-w-11 shrink-0 rounded-[7px] border-0 bg-transparent p-0 hover:bg-transparent aria-pressed:bg-transparent data-[state=on]:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
          >
            <GrainToggleEffect
              value={auto.enabled}
              size="sm"
              onColor="var(--accent3)"
              offColor="var(--input)"
              reducedMotion={!animationsEnabled}
            />
          </Toggle>
        </div>
      </div>

      {/* Card Body - Time & Unboxed Metadata */}
      <div className="mt-1 mb-fluid-xs flex flex-col gap-fluid-xs">
        {auto.intervalMinutes ? (
          <div className="flex min-w-0 items-center gap-2">
            <Thermometer
              strokeWidth={1.5}
              className="size-4 text-accent3 shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-medium text-text-primary tabular-nums">
              <bdi dir="auto">{auto.city}</bdi>: دما{" "}
              {auto.temperatureCondition === "greater" ? "بیشتر از" : "کمتر از"}{" "}
              <span className="font-mono text-base tabular-nums" dir="ltr">
                {auto.temperatureThreshold}°C
              </span>
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Clock strokeWidth={1.5} className="size-4 text-accent3 shrink-0" aria-hidden="true" />
            <span
              className="text-lg font-medium font-mono tabular-nums text-text-primary"
              dir="ltr"
            >
              {auto.time}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-text-secondary">
          <span>{scheduleTypeLabel}</span>
          {Array.isArray(auto.segmentConditions) &&
          auto.segmentConditions.some((c) => c.enabled !== false) ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {auto.segmentConditions.filter((c) => c.enabled !== false).length} شرط قطعه
                {auto.segmentConditions.filter((c) => c.enabled !== false).length > 1
                  ? ` (${auto.segmentConditionLogic === "or" ? "OR" : "AND"})`
                  : ""}
              </span>
            </>
          ) : null}
          {auto.intervalMinutes ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                هر{" "}
                <bdi dir="ltr" className="tabular-nums">
                  {auto.intervalMinutes / 60}
                </bdi>{" "}
                ساعت
              </span>
            </>
          ) : null}
          {!auto.intervalMinutes && auto.conditionType === "weather" && auto.city ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                شرط <bdi dir="auto">{auto.city}</bdi> (
                {auto.temperatureCondition === "greater" ? "بیشتر از" : "کمتر از"}{" "}
                <bdi dir="ltr" className="tabular-nums">
                  {auto.temperatureThreshold}°C
                </bdi>
                )
              </span>
            </>
          ) : null}
          {activeDaysLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{activeDaysLabel}</span>
            </>
          ) : null}
        </div>
      </div>

      {/* Card Footer - Actions summary & controls */}
      <div className="flex flex-wrap items-center justify-between gap-fluid-sm mt-auto pt-fluid-xs border-t border-border-color">
        <div className="text-xs tabular-nums text-text-secondary font-medium flex items-center gap-1.5">
          <Layers className="size-3.5 opacity-70" aria-hidden="true" />
          <span>
            <bdi dir="ltr" className="tabular-nums">
              {auto.actions?.length || 0}
            </bdi>{" "}
            عملیات تنظیم شده
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => handleEdit(auto)}
                  aria-label={`ویرایش اتوماسیون ${auto.title}`}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-text-primary transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
                >
                  <Edit2 className="size-4" aria-hidden="true" />
                </Button>
              }
            />
            <TooltipContent>ویرایش</TooltipContent>
          </Tooltip>
          <DeleteButton
            size="default"
            resetAfter={0}
            onConfirm={handleConfirmDelete}
            label={`حذف اتوماسیون ${auto.title}`}
            classNames={{
              confirmation: "[&_button]:min-h-11 [&_button]:min-w-11",
            }}
          />
        </div>
      </div>
    </Card>
  );
}

export default function AutomationList({
  handleEdit: propHandleEdit,
  handleDelete: propHandleDelete,
  handleToggle: propHandleToggle,
}: AutomationListProps = {}) {
  const context = useOptionalAutomationContext();
  const storeAutomations = useIoTStore((state) => state.automations);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const dashboardMotionDisabled = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardMotionDisabled;
  const automations = context?.state.automations ?? storeAutomations;
  const handleEdit = propHandleEdit ?? context?.actions.handleEdit ?? (() => {});
  const handleDelete = propHandleDelete ?? context?.actions.handleDelete ?? (() => {});
  const handleToggle = propHandleToggle ?? context?.actions.handleToggle ?? (() => {});

  return (
    <div className="@container/autolist min-w-0 space-y-fluid-sm">
      {automations.length > 0 && (
        <h2
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="heading-panel tabular-nums"
        >
          {automations.length} اتوماسیون ثبت‌شده
        </h2>
      )}

      {automations.length === 0 ? (
        <Effect
          fade
          {...(dashboardMotionDisabled ? { initial: false as const } : {})}
          slide={{ direction: "up", offset: 6 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
        >
          <Card
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="!gap-fluid-xs !items-center !justify-center !rounded-2xl !border-dashed !bg-card-bg-solid !px-fluid-md !py-fluid-lg text-center shadow-none"
          >
            <Clock strokeWidth={1.5} className="size-7 text-text-muted opacity-40" />
            <h2 className="heading-panel">اتوماسیونی ثبت نشده است</h2>
          </Card>
        </Effect>
      ) : (
        <ResponsiveGrid minItemWidth="20rem" gap="var(--space-fluid-sm)">
          {automations.map((auto) => (
            <AutomationCardItem
              key={auto.id}
              auto={auto}
              animationsEnabled={shouldAnimate}
              handleEdit={handleEdit}
              handleDelete={handleDelete}
              handleToggle={handleToggle}
            />
          ))}
        </ResponsiveGrid>
      )}
    </div>
  );
}
