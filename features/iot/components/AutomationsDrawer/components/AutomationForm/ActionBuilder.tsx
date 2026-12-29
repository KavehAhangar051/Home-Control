import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Square } from "@/components/ui/hugeicons-groups/controls";
import { Layers, Play, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { AutomationAction } from "@/features/iot/hooks/store/types";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import { useId } from "react";
import { useAutomationActions } from "../../hooks/useAutomationActions";

interface ActionBuilderProps {
  actions: AutomationAction[];
  setActions: (actions: AutomationAction[]) => void;
  invalid?: boolean;
  errorMessageId?: string;
}

export default function ActionBuilder({
  actions,
  setActions,
  invalid = false,
  errorMessageId,
}: ActionBuilderProps) {
  const headingId = useId();

  const { addAction, updateAction, removeAction, segments, macros } = useAutomationActions(
    actions,
    setActions,
  );

  const controllableSegments = segments.filter(
    (seg) =>
      seg.type !== "placeholder" && !isReadOnlyInputSegment(seg) && seg.pin.trim().length > 0,
  );

  return (
    <fieldset
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorMessageId : undefined}
      className="@container/action-builder flex min-w-0 flex-col gap-3 border-0 p-0"
    >
      <legend
        id={headingId}
        className="flex w-full min-w-0 items-center justify-between gap-2 p-0 text-xs"
      >
        <span className="font-medium text-text-secondary">عملیات‌ها</span>
        <span className="text-text-muted">
          <bdi dir="ltr" className="tabular-nums">
            {actions.length}
          </bdi>{" "}
          مورد
        </span>
      </legend>

      {actions.length === 0 && (
        <Empty className="min-h-24 gap-0 border border-dashed border-border-color bg-card-bg/60 p-3">
          <EmptyDescription className="text-xs text-text-muted">
            عملیاتی انتخاب نشده است
          </EmptyDescription>
        </Empty>
      )}

      {(() => {
        const seenKeys = new Map<string, number>();

        return actions.map((act, index) => {
          const baseKey =
            act.actionKind === "notify"
              ? `notify-${index}`
              : act.targetPin !== undefined
                ? `pin-${act.targetPin}-${act.actionOn ? "on" : "off"}`
                : `macro-${act.targetMacro ?? "empty"}`;

          const occurrence = (seenKeys.get(baseKey) ?? 0) + 1;
          seenKeys.set(baseKey, occurrence);
          const itemKey = occurrence === 1 ? baseKey : `${baseKey}#${occurrence}`;

          return (
            <Card
              key={itemKey}
              className="!relative !min-w-0 !gap-2 !rounded-xl !border-border-color !bg-card-bg !p-3 group"
            >
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="min-w-0 break-words text-xs font-medium text-text-secondary">
                  عملیات{" "}
                  <bdi dir="ltr" className="tabular-nums">
                    {index + 1}
                  </bdi>
                </span>
                <DeleteButton
                  size="default"
                  resetAfter={0}
                  onConfirm={() => removeAction(index)}
                  label={`حذف عملیات ${index + 1}`}
                  classNames={{
                    confirmation: "[&_button]:min-h-11 [&_button]:min-w-11",
                  }}
                />
              </div>

              {act.actionKind === "notify" ? (
                <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border-color bg-card-bg-solid p-3">
                  <span className="self-start rounded-md border border-border-color bg-card-hover-bg px-2 py-1 text-xs font-medium text-text-secondary">
                    اعلان
                  </span>
                  <Input
                    aria-label={`متن اعلان عملیات ${index + 1}`}
                    value={act.notifyMessage ?? ""}
                    onChange={(event) => updateAction(index, { notifyMessage: event.target.value })}
                    maxLength={200}
                    placeholder="متن اعلان را وارد کن"
                    className="min-h-11 bg-card-bg"
                  />
                  <Select
                    aria-label={`نوع اعلان عملیات ${index + 1}`}
                    value={act.notifyTone ?? "info"}
                    onChange={(event) => {
                      const value = event.target.value;
                      updateAction(index, {
                        notifyTone:
                          value === "success" || value === "warning" || value === "error"
                            ? value
                            : "info",
                      });
                    }}
                    className="min-h-11 bg-card-bg"
                  >
                    <option value="info">اطلاع‌رسانی</option>
                    <option value="success">موفقیت</option>
                    <option value="warning">هشدار</option>
                    <option value="error">خطا</option>
                  </Select>
                  <p className="text-micro leading-5 text-text-muted">
                    این پیام هنگام اجرای اتوماسیون ارسال می‌شود و هیچ پایه‌ای را کنترل نمی‌کند.
                  </p>
                </div>
              ) : act.targetPin !== undefined ? (
                <>
                  <div className="flex min-w-0 flex-col items-stretch gap-2 @xs/action-builder:flex-row @xs/action-builder:items-center">
                    <span className="self-start text-xs font-medium text-text-secondary bg-card-hover-bg border border-border-color px-2 py-1 rounded-md @xs/action-builder:self-auto">
                      پایه
                    </span>
                    <Select
                      aria-label={`انتخاب پایه برای عملیات ${index + 1}`}
                      value={act.targetPin}
                      onChange={(e) => updateAction(index, { targetPin: e.target.value })}
                      wrapperClassName="min-w-0 flex-1"
                      className="min-h-11 min-w-11 bg-card-bg-solid p-2 rounded-lg text-xs"
                    >
                      {controllableSegments.map((seg) => (
                        <option key={seg.id} value={seg.pin}>
                          {seg.title} (
                          <bdi dir="ltr" className="tabular-nums">
                            GPIO {seg.pin}
                          </bdi>
                          )
                        </option>
                      ))}
                      {!controllableSegments.find((s) => s.pin === act.targetPin) && (
                        <option value={act.targetPin}>
                          پایه دستی:{" "}
                          <bdi dir="ltr" className="tabular-nums">
                            {act.targetPin}
                          </bdi>
                        </option>
                      )}
                    </Select>
                  </div>
                  <fieldset className="grid min-w-0 grid-cols-1 gap-1 rounded-lg border border-border-color bg-card-bg-solid p-1 @xs/action-builder:grid-cols-2">
                    <legend className="sr-only">حالت عملیات پایه {act.targetPin}</legend>
                    <ToggleGroup
                      aria-label={`حالت عملیات پایه ${act.targetPin}`}
                      value={[act.actionOn ? "on" : "off"]}
                      onValueChange={(values) => {
                        const nextValue = values[0];

                        if (nextValue === "on" || nextValue === "off") {
                          updateAction(index, { actionOn: nextValue === "on" });
                        }
                      }}
                      variant="outline"
                      size="sm"
                      spacing={1}
                      className="grid w-full grid-cols-2"
                    >
                      <ToggleGroupItem
                        value="on"
                        className="min-h-11 min-w-11 rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-text-secondary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 md:hover:bg-accent md:hover:text-foreground aria-pressed:bg-accent3 aria-pressed:text-accent3-foreground aria-pressed:hover:bg-accent3 aria-pressed:hover:text-accent3-foreground"
                      >
                        <Play data-icon="inline-start" strokeWidth={1.5} aria-hidden="true" /> روشن
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="off"
                        className="min-h-11 min-w-11 rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-text-secondary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive md:hover:bg-destructive/10 md:hover:text-destructive aria-pressed:bg-destructive aria-pressed:text-destructive-foreground aria-pressed:hover:bg-destructive aria-pressed:hover:text-destructive-foreground"
                      >
                        <Square data-icon="inline-start" strokeWidth={1.5} aria-hidden="true" />
                        خاموش
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </fieldset>
                </>
              ) : (
                <div className="flex min-w-0 flex-col items-stretch gap-2 @xs/action-builder:flex-row @xs/action-builder:items-center">
                  <span className="flex self-start items-center gap-1 text-xs font-medium text-text-secondary bg-card-hover-bg border border-border-color px-2 py-1 rounded-md @xs/action-builder:self-auto">
                    <Layers strokeWidth={1.5} className="size-3.5" aria-hidden="true" />
                    ماکرو
                  </span>
                  <Select
                    aria-label={`انتخاب ماکرو برای عملیات ${index + 1}`}
                    value={act.targetMacro ?? ""}
                    onChange={(e) => updateAction(index, { targetMacro: e.target.value })}
                    wrapperClassName="min-w-0 flex-1"
                    className="min-h-11 min-w-11 bg-card-bg-solid p-2 rounded-lg text-xs"
                  >
                    <option value="" disabled>
                      یک ماکرو انتخاب کن
                    </option>
                    {macros.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </Card>
          );
        });
      })()}

      <div className="grid min-w-0 grid-cols-1 gap-2 @xs/action-builder:grid-cols-3">
        <Button
          variant="ghost"
          type="button"
          onClick={() => addAction("pin")}
          className="flex-1 min-h-11 min-w-11 py-2 border border-dashed border-border-color bg-card-bg rounded-lg text-xs font-medium text-text-primary hover:text-accent-foreground hover:bg-accent hover:border-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 transition-colors flex items-center justify-center gap-1"
        >
          <Plus data-icon="inline-start" strokeWidth={1.5} aria-hidden="true" /> پایه
        </Button>
        <Button
          variant="ghost"
          type="button"
          onClick={() => addAction("notify")}
          className="flex min-h-11 min-w-11 flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-border-color bg-card-bg py-2 text-xs font-medium text-text-primary transition-colors hover:border-accent3 hover:bg-accent hover:text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
        >
          <Plus data-icon="inline-start" strokeWidth={1.5} aria-hidden="true" /> اعلان
        </Button>
        <Button
          variant="ghost"
          type="button"
          onClick={() => addAction("macro")}
          className="flex-1 min-h-11 min-w-11 py-2 border border-dashed border-border-color bg-card-bg rounded-lg text-xs font-medium text-text-primary hover:text-accent-foreground hover:bg-accent hover:border-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 transition-colors flex items-center justify-center gap-1"
        >
          <Plus data-icon="inline-start" strokeWidth={1.5} aria-hidden="true" /> ماکرو
        </Button>
      </div>
    </fieldset>
  );
}
