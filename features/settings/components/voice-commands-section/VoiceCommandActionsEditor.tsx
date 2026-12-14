import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
import type { AutomationAction, Macro, Segment } from "@/features/iot";
import { isReadOnlyInputSegment } from "@/features/iot";
import type { SetVoiceActionRows, VoiceActionRow } from "./voiceActions";
import { createActionRow } from "./voiceActions";

interface Props {
  tempActions: VoiceActionRow[];
  setTempActions: SetVoiceActionRows;
  segments: Segment[];
  macros: Macro[];
}

export function VoiceCommandActionsEditor({
  tempActions,
  setTempActions,
  segments,
  macros,
}: Props) {
  const controllableSegments = segments.filter(
    (seg) =>
      seg.type !== "placeholder" && !isReadOnlyInputSegment(seg) && seg.pin.trim().length > 0,
  );

  const canAdd = controllableSegments.length > 0 || macros.length > 0;

  const handleAddAction = () => {
    if (!canAdd) return;
    const first = controllableSegments[0];
    const action = first ? { targetPin: first.pin, actionOn: true } : { targetMacro: macros[0].id };
    const row = createActionRow(action);
    setTempActions((current) => [...current, row]);
  };

  const handleUpdateAction = (key: string, action: AutomationAction) => {
    setTempActions((current) => current.map((row) => (row.key === key ? { key, action } : row)));
  };

  return (
    <div className="space-y-3 border-t border-border-color pt-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="heading-group">عملیات‌ها</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canAdd}
          onClick={handleAddAction}
          className="min-h-11 gap-2 px-3 text-xs"
        >
          <Plus className="size-4" aria-hidden="true" />
          افزودن عملیات
        </Button>
      </div>

      {!canAdd ? (
        <p role="status" className="text-xs leading-5 text-text-secondary">
          قطعهٔ قابل کنترل یا ماکرویی وجود ندارد. ابتدا یک خروجی یا ماکرو تعریف کنید.
        </p>
      ) : (
        !tempActions.length && (
          <p role="status" className="text-xs leading-5 text-text-secondary">
            برای ذخیرهٔ فرمان، دست‌کم یک عملیات اضافه کنید.
          </p>
        )
      )}

      {tempActions.map(({ key, action }, index) => {
        const isMacroAction = action.targetMacro !== undefined;

        return (
          <div
            key={key}
            className="grid min-w-0 grid-cols-1 items-start gap-2 rounded-xl border border-border-color bg-card-bg-solid p-2 sm:flex sm:flex-wrap sm:items-center"
          >
            <Select
              size="sm"
              aria-label="نوع هدف عملیات"
              value={isMacroAction ? "macro" : "pin"}
              onChange={(e) => {
                if (e.target.value === "macro" && macros.length > 0) {
                  handleUpdateAction(key, { targetMacro: macros[0].id });
                } else if (e.target.value === "pin" && controllableSegments.length > 0) {
                  handleUpdateAction(key, {
                    targetPin: controllableSegments[0].pin,
                    actionOn: true,
                  });
                }
              }}
              wrapperClassName="w-full min-w-0 sm:w-auto sm:min-w-[130px]"
              className="min-h-11 w-full min-w-0 bg-bg-primary"
            >
              <option value="pin" disabled={controllableSegments.length === 0}>
                قطعه
              </option>
              <option value="macro" disabled={macros.length === 0}>
                دکمه سفارشی (ماکرو)
              </option>
            </Select>

            {isMacroAction ? (
              <Select
                size="sm"
                aria-label="انتخاب ماکرو"
                value={action.targetMacro ?? ""}
                onChange={(e) => handleUpdateAction(key, { targetMacro: e.target.value })}
                wrapperClassName="w-full min-w-0 sm:min-w-[140px] sm:flex-1"
                className="min-h-11 w-full min-w-0 bg-bg-primary"
              >
                {macros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </Select>
            ) : (
              <>
                <Select
                  size="sm"
                  aria-label="انتخاب پایه قطعه"
                  value={action.targetPin ?? ""}
                  onChange={(e) =>
                    handleUpdateAction(key, {
                      targetPin: e.target.value,
                      actionOn: action.actionOn ?? true,
                    })
                  }
                  wrapperClassName="w-full min-w-0 sm:min-w-[150px] sm:flex-1"
                  className="min-h-11 w-full min-w-0 bg-bg-primary"
                >
                  {controllableSegments.map((seg) => (
                    <option key={seg.id} value={seg.pin}>
                      {seg.title} ({seg.pin})
                    </option>
                  ))}
                </Select>
                <Select
                  size="sm"
                  aria-label="وضعیت خروجی عملیات"
                  value={action.actionOn ? "on" : "off"}
                  onChange={(e) =>
                    handleUpdateAction(key, { ...action, actionOn: e.target.value === "on" })
                  }
                  wrapperClassName="w-full min-w-0 sm:w-auto sm:min-w-[110px]"
                  className="min-h-11 w-full min-w-0 bg-bg-primary sm:w-auto"
                >
                  <option value="on">روشن شود</option>
                  <option value="off">خاموش شود</option>
                </Select>
              </>
            )}

            <DeleteButton
              size="default"
              resetAfter={0}
              onConfirm={() =>
                setTempActions((current) => current.filter((row) => row.key !== key))
              }
              label={`حذف عملیات ${index + 1}`}
            />
          </div>
        );
      })}
    </div>
  );
}
