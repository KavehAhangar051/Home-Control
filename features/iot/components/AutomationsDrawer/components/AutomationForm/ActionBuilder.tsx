import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Square } from "@/components/ui/hugeicons-groups/controls";
import { Layers, Play, Plus } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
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
    <div
      role="group"
      aria-labelledby={headingId}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorMessageId : undefined}
      className="@container/action-builder min-w-0 space-y-3"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
        <span id={headingId} className="font-medium text-text-secondary">
          عملیات‌ها
        </span>
        <span className="text-text-muted">
          <bdi dir="ltr" className="tabular-nums">
            {actions.length}
          </bdi>{" "}
          مورد
        </span>
      </div>

      {actions.length === 0 && (
        <p className="rounded-xl border border-dashed border-border-color bg-card-bg/60 px-3 py-5 text-center text-xs text-text-muted">
          عملیاتی انتخاب نشده است
        </p>
      )}

      {(() => {
        const seenKeys = new Map<string, number>();

        return actions.map((act, index) => {
          const baseKey =
            act.targetPin !== undefined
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

              {act.targetPin !== undefined ? (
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
                  <fieldset
                    aria-label={`حالت عملیات پایه ${act.targetPin}`}
                    className="grid min-w-0 grid-cols-1 gap-1 p-1 bg-card-bg-solid rounded-lg border border-border-color @xs/action-builder:grid-cols-2"
                  >
                    <Button
                      variant="ghost"
                      type="button"
                      aria-pressed={act.actionOn}
                      onClick={() => updateAction(index, { actionOn: true })}
                      className={`flex-1 min-h-11 min-w-11 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 ${act.actionOn ? "bg-accent3 text-accent3-foreground hover:bg-accent3 hover:text-accent3-foreground" : "bg-transparent text-text-secondary md:hover:bg-accent md:hover:text-foreground"}`}
                    >
                      <Play strokeWidth={1.5} className="size-3.5" aria-hidden="true" /> روشن
                    </Button>
                    <Button
                      variant="ghost"
                      type="button"
                      aria-pressed={!act.actionOn}
                      onClick={() => updateAction(index, { actionOn: false })}
                      className={`flex-1 min-h-11 min-w-11 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive ${!act.actionOn ? "bg-destructive text-destructive-foreground hover:bg-destructive hover:text-destructive-foreground" : "bg-transparent text-text-secondary md:hover:bg-destructive/10 md:hover:text-destructive"}`}
                    >
                      <Square strokeWidth={1.5} className="size-3.5" aria-hidden="true" /> خاموش
                    </Button>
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
                    value={act.targetMacro}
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

      <div className="grid min-w-0 grid-cols-1 gap-2 @xs/action-builder:grid-cols-2">
        <Button
          variant="ghost"
          type="button"
          onClick={() => addAction("pin")}
          className="flex-1 min-h-11 min-w-11 py-2 border border-dashed border-border-color bg-card-bg rounded-lg text-xs font-medium text-text-primary hover:text-accent-foreground hover:bg-accent hover:border-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 transition-colors flex items-center justify-center gap-1"
        >
          <Plus strokeWidth={1.5} className="size-3.5" aria-hidden="true" /> پایه
        </Button>
        <Button
          variant="ghost"
          type="button"
          onClick={() => addAction("macro")}
          className="flex-1 min-h-11 min-w-11 py-2 border border-dashed border-border-color bg-card-bg rounded-lg text-xs font-medium text-text-primary hover:text-accent-foreground hover:bg-accent hover:border-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 transition-colors flex items-center justify-center gap-1"
        >
          <Plus strokeWidth={1.5} className="size-3.5" aria-hidden="true" /> ماکرو
        </Button>
      </div>
    </div>
  );
}
