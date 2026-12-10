import { DeleteButton } from "@/components/ui/delete-button";
import { Select } from "@/components/ui/select";
import type { AutomationAction, Macro, Segment } from "@/features/iot";
import { isReadOnlyInputSegment } from "@/features/iot";

interface Props {
  tempActions: AutomationAction[];
  setTempActions: (actions: AutomationAction[]) => void;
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

  const handleAddAction = () => {
    if (controllableSegments.length === 0 && macros.length === 0) return;

    if (controllableSegments.length > 0) {
      setTempActions([...tempActions, { targetPin: controllableSegments[0].pin, actionOn: true }]);
    } else {
      setTempActions([...tempActions, { targetMacro: macros[0].id }]);
    }
  };

  const handleRemoveAction = (index: number) => {
    const newActions = [...tempActions];
    newActions.splice(index, 1);
    setTempActions(newActions);
  };

  const handleUpdateAction = (
    index: number,
    updates: Partial<{ targetPin?: string; targetMacro?: string; actionOn?: boolean }>,
  ) => {
    const newActions = [...tempActions];

    if (updates.targetPin !== undefined) {
      newActions[index] = {
        targetPin: updates.targetPin,
        actionOn: newActions[index].actionOn ?? true,
      };
    } else if (updates.targetMacro !== undefined) {
      newActions[index] = { targetMacro: updates.targetMacro };
    } else {
      newActions[index] = { ...newActions[index], ...updates };
    }

    setTempActions(newActions);
  };

  return (
    <div className="space-y-3 border-t border-border-color pt-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-text-primary">عملیات‌ها</h4>
        <button
          type="button"
          onClick={handleAddAction}
          className="text-accent3 text-xs font-bold px-2 py-1 bg-accent3-transparent rounded-lg hover:bg-accent3 hover:text-accent3-foreground transition-colors"
        >
          + افزودن
        </button>
      </div>

      {tempActions.length === 0 && (
        <p className="text-xs text-text-tertiary opacity-80 text-center py-2">
          عملیاتی اضافه نشده است
        </p>
      )}

      {tempActions.map((action, index) => {
        const isMacroAction = action.targetMacro !== undefined;

        const actionKey = isMacroAction
          ? `macro-${action.targetMacro ?? "empty"}`
          : `pin-${action.targetPin ?? "empty"}-${action.actionOn ? "on" : "off"}`;

        return (
          <div
            key={actionKey}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border-color bg-card-bg-solid p-2 sm:flex sm:flex-wrap"
          >
            <Select
              size="sm"
              aria-label="نوع هدف عملیات"
              value={isMacroAction ? "macro" : "pin"}
              onChange={(e) => {
                if (e.target.value === "macro" && macros.length > 0) {
                  handleUpdateAction(index, { targetMacro: macros[0].id });
                } else if (e.target.value === "pin" && controllableSegments.length > 0) {
                  handleUpdateAction(index, { targetPin: controllableSegments[0].pin });
                }
              }}
              wrapperClassName="w-auto min-w-[130px]"
              className="bg-bg-primary"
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
                onChange={(e) => handleUpdateAction(index, { targetMacro: e.target.value })}
                wrapperClassName="min-w-[140px] flex-1"
                className="bg-bg-primary"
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
                  onChange={(e) => handleUpdateAction(index, { targetPin: e.target.value })}
                  wrapperClassName="min-w-[150px] flex-1"
                  className="bg-bg-primary"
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
                  onChange={(e) => handleUpdateAction(index, { actionOn: e.target.value === "on" })}
                  wrapperClassName="w-auto min-w-[110px]"
                  className="bg-bg-primary"
                >
                  <option value="on">روشن شود</option>
                  <option value="off">خاموش شود</option>
                </Select>
              </>
            )}

            <DeleteButton
              size="sm"
              resetAfter={0}
              onConfirm={() => handleRemoveAction(index)}
              label="حذف عملیات"
            />
          </div>
        );
      })}
    </div>
  );
}
