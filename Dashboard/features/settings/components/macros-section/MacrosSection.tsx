"use client";

import { useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { DashboardIconPicker } from "@/components/reui/dashboard-icon-picker";
import { Edit2, Info } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { MacroGlyph } from "@/features/dashboard";
import {
  type Macro,
  type MacroAction,
  useIoTStore,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
  getMacroActionConditions,
  isControllableMacroOutput,
  normalizeMacroRecord,
  validateMacroDraft,
} from "@/features/iot";
import { MacroActionCard } from "./MacroActionCard";

type DraftMacroAction = MacroAction & { draftId: string };

export default function MacrosSection() {
  const macros = useIoTStore((state) => state.macros);
  const setMacros = useIoTStore((state) => state.setMacros);
  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const showToast = useIoTStore((state) => state.showToast);

  const outputs = segments.filter((segment) => isControllableMacroOutput(segment));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("");
  const [actions, setActions] = useState<DraftMacroAction[]>([]);
  const [actionOrderAnnouncement, setActionOrderAnnouncement] = useState("");

  const resetEditor = () => {
    setEditingId(null);
    setFormError("");
    setTitle("");
    setIcon("");
    setActions([]);
    setActionOrderAnnouncement("");
  };

  const startNewMacro = () => {
    setEditingId("new");
    setFormError("");
    setTitle("");
    setIcon("");
    setActions([]);
    setActionOrderAnnouncement("");
  };

  const editMacro = (macro: Macro) => {
    setEditingId(macro.id);
    setFormError("");
    setTitle(macro.title);
    setIcon(macro.icon ?? "");
    setActions(macro.actions.map((action) => ({ ...action, draftId: crypto.randomUUID() })));
    setActionOrderAnnouncement("");
  };

  const addAction = () => {
    const firstOutput = outputs[0];

    if (!firstOutput) {
      setFormError("");
      setActions((current) => [
        ...current,
        {
          actionKind: "http",
          targetPin: "",
          actionOn: true,
          httpRequest: {
            method: "POST",
            url: "",
            contentType: "application/json",
            timeoutMs: 5000,
          },
          draftId: crypto.randomUUID(),
        },
      ]);

      return;
    }

    const isAnalog = isAnalogOutputSegment(firstOutput);

    const defaultDuty = isAnalog
      ? percentToAnalogDuty(
          50,
          clampPwmResolution(pinsPwmResolution[firstOutput.pin] ?? firstOutput.pwmResolution),
        )
      : undefined;

    setFormError("");

    const newAction: DraftMacroAction = {
      targetPin: firstOutput.pin,
      actionOn: true,
      draftId: crypto.randomUUID(),
    };

    if (defaultDuty !== undefined) newAction.targetValue = defaultDuty;

    setActions((current) => [...current, newAction]);
  };

  const updateAction = (index: number, updates: Partial<MacroAction>) => {
    setActions((current) =>
      current.map((item, i) => (i === index ? { ...item, ...updates } : item)),
    );
  };

  const removeAction = (index: number) => {
    setActions((current) => current.filter((_, i) => i !== index));
  };

  const moveAction = (draftId: string, direction: "up" | "down") => {
    const currentIndex = actions.findIndex((action) => action.draftId === draftId);
    const nextIndex = currentIndex + (direction === "up" ? -1 : 1);

    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= actions.length) return;

    setActions((current) => {
      const from = current.findIndex((action) => action.draftId === draftId);
      const to = from + (direction === "up" ? -1 : 1);

      if (from < 0 || to < 0 || to >= current.length) return current;

      const next = [...current];
      const [moved] = next.splice(from, 1);

      if (!moved) return current;
      next.splice(to, 0, moved);

      return next;
    });

    setActionOrderAnnouncement(`عملیات ${currentIndex + 1} به جایگاه ${nextIndex + 1} منتقل شد.`);
  };

  const saveMacro = () => {
    const cleanActions: MacroAction[] = actions.map(({ draftId: _draftId, ...action }) => action);
    const validationError = validateMacroDraft(title, cleanActions, segments);

    if (validationError) {
      setFormError(validationError);
      showToast(validationError, "error");

      return;
    }

    const macroDraft: Macro = {
      id: editingId === "new" ? `macro_${Date.now()}` : (editingId ?? `macro_${Date.now()}`),
      title: title.trim(),
      actions: cleanActions,
    };

    if (icon.trim()) macroDraft.icon = icon.trim();

    const macro = normalizeMacroRecord(macroDraft);

    setMacros((current) =>
      editingId === "new"
        ? [...current, macro]
        : current.map((item) => (item.id === editingId ? macro : item)),
    );
    showToast(editingId === "new" ? "دکمه سفارشی ساخته شد." : "دکمه سفارشی ویرایش شد.", "success");
    resetEditor();
  };

  const removeMacro = (id: string) => {
    setMacros((current) => current.filter((macro) => macro.id !== id));

    if (editingId === id) resetEditor();
    showToast("دکمه سفارشی حذف شد.", "success");
  };

  return (
    <section className="space-y-5 text-right" dir="rtl">
      <div className="flex flex-col gap-3 rounded-xl border border-border-color/80 bg-bg-primary/50 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-base font-bold leading-6 text-text-primary sm:text-lg">دکمه‌های ثبت‌شده</h3>
          <span className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-md border border-border-color bg-bg-primary px-2 text-xs font-semibold tabular-nums text-text-secondary">
            {macros.length}
          </span>
        </div>
        <Button
          type="button"
          onClick={startNewMacro}
          variant="accent"
          size="lg"
          className="min-h-11 w-full shrink-0 text-sm sm:w-auto sm:min-w-36"
        >
          <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
          <span>ساخت دکمه</span>
        </Button>
      </div>

      {!outputs.length && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-border-color/80 bg-bg-primary/60 px-3 py-2.5 text-xs leading-5 text-text-secondary"
        >
          <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <p>خروجی دیجیتال یا PWM تعریف نشده است؛ عملیات HTTP همچنان در دسترس است.</p>
        </div>
      )}

      <AutoHeight
        deps={[editingId, actions.length, Boolean(formError)]}
        className="-mx-1 px-1 py-0.5"
      >
        {editingId !== null && (
          <Effect
            key={editingId}
            fade
            slide={{ direction: "down", offset: 8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="space-y-4 rounded-2xl border border-accent3/35 bg-card-bg-solid p-3 sm:space-y-5 sm:p-5">
              <div className="flex min-w-0 items-center gap-3 border-b border-border-color/80 pb-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-accent3">
                  {icon ? (
                    <MacroGlyph icon={icon} className="size-5" />
                  ) : editingId === "new" ? (
                    <Plus className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Edit2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="truncate text-sm font-semibold text-text-primary">
                    {title.trim() || (editingId === "new" ? "دکمه جدید" : "ویرایش دکمه")}
                  </h3>
                  <p className="text-xs text-text-secondary">
                    {editingId === "new"
                      ? "نام، آیکون و عملیات دکمه را مشخص کنید."
                      : "مشخصات و عملیات این دکمه را ویرایش کنید."}
                  </p>
                </div>
              </div>

              <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <div className="space-y-2 text-sm text-text-secondary">
                  <label
                    htmlFor="custom-macro-title"
                    className="block font-semibold text-text-primary"
                  >
                    نام دکمه
                  </label>
                  <Input
                    id="custom-macro-title"
                    value={title}
                    maxLength={40}
                    onChange={(event) => {
                      setTitle(event.target.value);

                      if (formError) setFormError("");
                    }}
                    placeholder="مثال: حالت سینما"
                  />
                </div>
                <DashboardIconPicker
                  label="آیکون یا ایموجی"
                  isOptional
                  selectedIcon={icon}
                  onSelectIcon={setIcon}
                  allowCustomText
                  inputId="custom-macro-icon"
                />
              </div>

              <div className="space-y-4 border-t border-border-color/80 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-text-primary">عملیات</h4>
                      <span className="rounded-md border border-border-color bg-bg-primary px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary">
                        {actions.length}
                      </span>
                    </div>
                    <p className="text-xs leading-5 text-text-secondary">
                      ترتیب فهرست هنگام ارزیابی عملیات رعایت می‌شود.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={addAction}
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                  >
                    <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
                    <span>افزودن عملیات</span>
                  </Button>
                </div>

                {actions.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-lg border border-dashed border-border-color px-3 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-bg-primary text-text-secondary">
                      <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <p className="text-xs leading-5 text-text-secondary">
                      هنوز عملیاتی تعریف نشده است. برای این دکمه یک خروجی یا درخواست HTTP اضافه
                      کنید.
                    </p>
                  </div>
                ) : (
                  <ol aria-label="ترتیب عملیات دکمه" className="space-y-0">
                    {actions.map((action, index) => (
                      <li key={action.draftId} className="min-w-0">
                        <MacroActionCard
                          index={index}
                          action={action}
                          outputs={outputs}
                          allSegments={segments}
                          canMoveUp={index > 0}
                          canMoveDown={index < actions.length - 1}
                          onMoveUp={() => moveAction(action.draftId, "up")}
                          onMoveDown={() => moveAction(action.draftId, "down")}
                          onChange={(updates) => updateAction(index, updates)}
                          onRemove={() => removeAction(index)}
                        />
                      </li>
                    ))}
                  </ol>
                )}
                <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                  {actionOrderAnnouncement}
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="leading-5">{formError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-border-color/80 pt-3 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  onClick={saveMacro}
                  variant="accent"
                  size="lg"
                  className="min-h-11 sm:min-w-32"
                >
                  ذخیره دکمه
                </Button>
                <Button
                  type="button"
                  onClick={resetEditor}
                  variant="outline"
                  size="lg"
                  className="min-h-11"
                >
                  انصراف
                </Button>
              </div>
            </div>
          </Effect>
        )}
      </AutoHeight>

      <div className="space-y-2">
        {macros.map((macro) => {
          const analogCount = macro.actions.filter(
            (a) =>
              a.actionKind !== "http" &&
              (a.analogMode === "step" ||
                a.analogMode === "power" ||
                hasExplicitAnalogTargetValue(a.targetValue)),
          ).length;

          const httpCount = macro.actions.filter((a) => a.actionKind === "http").length;

          const conditionedCount = macro.actions.filter((a) =>
            getMacroActionConditions(a).some((c) => c.enabled !== false),
          ).length;

          return (
            <article
              key={macro.id}
              className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-color bg-card-bg-solid p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-card-hover-bg text-accent3">
                  <MacroGlyph icon={macro.icon} className="size-5" />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <h4 className="break-words text-sm font-semibold leading-6 text-text-primary">
                    {macro.title}
                  </h4>
                  <ul
                    aria-label="خلاصه عملیات دکمه"
                    className="flex flex-wrap items-center gap-1.5 text-xs text-text-secondary"
                  >
                    <li className="rounded-md border border-border-color bg-bg-primary px-2 py-1 tabular-nums">
                      {macro.actions.length} عملیات
                    </li>
                    {analogCount > 0 && (
                      <li className="rounded-md border border-border-color bg-bg-primary px-2 py-1">
                        {analogCount} آنالوگ
                      </li>
                    )}
                    {httpCount > 0 && (
                      <li className="rounded-md border border-border-color bg-bg-primary px-2 py-1">
                        {httpCount} HTTP
                      </li>
                    )}
                    {conditionedCount > 0 && (
                      <li className="rounded-md border border-accent3/35 bg-accent3/10 px-2 py-1 text-text-primary">
                        {conditionedCount} شرط‌دار
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border-color/70 pt-3 sm:flex sm:items-center sm:border-t-0 sm:pt-0">
                <Button
                  type="button"
                  onClick={() => editMacro(macro)}
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                >
                  <Edit2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  ویرایش
                </Button>
                <DeleteButton
                  size="sm"
                  classNames={{ tile: "min-h-11 min-w-11 sm:min-h-8 sm:min-w-8" }}
                  onConfirm={() => removeMacro(macro.id)}
                  label={`حذف دکمه ${macro.title}`}
                  confirmLabel="تأیید"
                  cancelLabel="انصراف"
                />
              </div>
            </article>
          );
        })}

        {macros.length === 0 && editingId === null && (
          <Effect
            fade
            blur={{ initialBlur: 4, blur: 0 }}
            slide={{ direction: "up", offset: 6 }}
            className="sm:col-span-2"
          >
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-border-color px-4 py-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-bg-primary text-accent3">
                <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <p className="text-sm text-text-secondary">هنوز دکمه‌ای نساخته‌اید.</p>
            </div>
          </Effect>
        )}
      </div>
    </section>
  );
}
