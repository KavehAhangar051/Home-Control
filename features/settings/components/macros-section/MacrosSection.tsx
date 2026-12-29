"use client";

import { useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { DashboardIconPicker } from "@/components/reui/dashboard-icon-picker";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2, Info } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { MacroGlyph } from "@/features/dashboard";
import {
  clampPwmResolution,
  ExecutionBoundaryNotice,
  getMacroActionConditions,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  isControllableMacroOutput,
  type Macro,
  type MacroAction,
  normalizeMacroRecord,
  percentToAnalogDuty,
  useIoTStore,
  validateMacroDraft,
} from "@/features/iot";
import { EASE_OUT } from "@/lib/ease";
import { MacroActionCard } from "./MacroActionCard";

type DraftMacroAction = MacroAction & { draftId: string };

export default function MacrosSection() {
  const macros = useIoTStore((state) => state.macros);
  const setMacros = useIoTStore((state) => state.setMacros);
  const segments = useIoTStore((state) => state.segments);
  const groupsOrder = useIoTStore((state) => state.groupsOrder);
  const setGroupsOrder = useIoTStore((state) => state.setGroupsOrder);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const showToast = useIoTStore((state) => state.showToast);

  const outputs = segments.filter((segment) => isControllableMacroOutput(segment));

  const groupOptions = Array.from(
    new Set([
      ...groupsOrder,
      ...segments.flatMap((segment) => [segment.group, ...(segment.extraGroups ?? [])]),
      ...macros.map((macro) => macro.group).filter((value): value is string => Boolean(value)),
    ]),
  )
    .map((value) => value.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "fa"));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("");
  const [group, setGroup] = useState("");
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [actions, setActions] = useState<DraftMacroAction[]>([]);
  const [actionOrderAnnouncement, setActionOrderAnnouncement] = useState("");

  const resetEditor = () => {
    setEditingId(null);
    setFormError("");
    setTitle("");
    setIcon("");
    setGroup("");
    setIsCreatingGroup(false);
    setNewGroupName("");
    setActions([]);
    setActionOrderAnnouncement("");
  };

  const startNewMacro = () => {
    setEditingId("new");
    setFormError("");
    setTitle("");
    setIcon("");
    setGroup(groupOptions[0] ?? "");
    setIsCreatingGroup(false);
    setNewGroupName("");
    setActions([]);
    setActionOrderAnnouncement("");
  };

  const editMacro = (macro: Macro) => {
    setEditingId(macro.id);
    setFormError("");
    setTitle(macro.title);
    setIcon(macro.icon ?? "");
    setGroup(macro.group ?? "");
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

  const updateAction = (
    index: number,
    updates: { [K in keyof MacroAction]?: MacroAction[K] | undefined },
  ) => {
    setActions((current) =>
      current.map((item, i) => (i === index ? ({ ...item, ...updates } as DraftMacroAction) : item)),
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

  const createMacroGroup = () => {
    const name = newGroupName.trim();

    if (!name) {
      setFormError("نام گروه را وارد کن.");

      return;
    }

    const existingGroup = groupOptions.find(
      (option) => option.localeCompare(name, "fa", { sensitivity: "base" }) === 0,
    );

    if (existingGroup) {
      setGroupsOrder((current) =>
        current.includes(existingGroup) ? current : [...current, existingGroup],
      );
      setGroup(existingGroup);
    } else {
      setGroupsOrder((current) => [...current, name]);
      setGroup(name);
    }

    setNewGroupName("");
    setIsCreatingGroup(false);
    setFormError("");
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

    if (group.trim()) macroDraft.group = group.trim();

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
    <section className="text-start" dir="rtl">
      <div className="flex flex-col gap-fluid-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="heading-panel min-w-0">دکمه‌های ثبت‌شده</h2>
          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-border-color bg-bg-primary px-1.5 font-mono text-xs font-medium tabular-nums text-text-secondary">
            {macros.length}
          </span>
        </div>
        <Button
          type="button"
          onClick={startNewMacro}
          variant="accent"
          size="sm"
          className="min-h-10 w-full shrink-0 text-xs font-semibold sm:min-h-9 sm:w-auto sm:min-w-32 sm:text-sm"
        >
          <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
          <span>ساخت دکمه</span>
        </Button>
      </div>

      <ExecutionBoundaryNotice kind="dashboard-manual" className="mt-fluid-sm" />

      {!outputs.length && (
        <div
          role="status"
          className="mt-fluid-md flex items-start gap-2 rounded-xl border border-border-color/80 bg-bg-primary/60 px-3 py-2.5 text-xs leading-5 text-text-secondary"
        >
          <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <p>خروجی دیجیتال یا PWM تعریف نشده است؛ عملیات HTTP همچنان در دسترس است.</p>
        </div>
      )}

      <AutoHeight deps={[editingId, actions.length, Boolean(formError)]}>
        {editingId !== null && (
          <Effect
            key={editingId}
            className="pt-fluid-md"
            fade
            slide={{ direction: "down", offset: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
          >
            <div className="space-y-fluid-sm rounded-2xl border border-accent3/35 bg-card-bg-solid p-fluid-sm">
              <div className="flex min-w-0 items-center gap-fluid-xs border-b border-border-color/80 pb-fluid-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border-color bg-bg-main text-accent3 sm:size-11">
                  {icon ? (
                    <MacroGlyph icon={icon} className="size-4 sm:size-5" />
                  ) : editingId === "new" ? (
                    <Plus className="size-4 sm:size-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Edit2 className="size-4 sm:size-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <h3
                    className="heading-item truncate"
                    title={title.trim() || (editingId === "new" ? "دکمه جدید" : "ویرایش دکمه")}
                  >
                    {title.trim() || (editingId === "new" ? "دکمه جدید" : "ویرایش دکمه")}
                  </h3>
                  <p className="text-xs leading-5 text-text-secondary">
                    {editingId === "new"
                      ? "نام، آیکون و عملیات دکمه را مشخص کن."
                      : "مشخصات و عملیات این دکمه را ویرایش کن."}
                  </p>
                </div>
              </div>

              <div className="grid items-start gap-fluid-sm @xl/settings-card:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-macro-title"
                    className="block text-xs font-semibold leading-snug text-text-primary"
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
                    className="min-h-10 text-base sm:text-sm"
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
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-macro-group"
                    className="block text-xs font-semibold leading-snug text-text-primary"
                  >
                    نمایش در گروه
                  </label>
                  <Select
                    id="custom-macro-group"
                    dir="rtl"
                    value={group}
                    onChange={(event) => setGroup(event.target.value)}
                    className="min-h-10 w-full min-w-0 rounded-xl"
                  >
                    <option value="">فقط از فوتر / منوی سفارشی</option>
                    {groupOptions.map((groupName) => (
                      <option key={groupName} value={groupName}>
                        {groupName}
                      </option>
                    ))}
                  </Select>
                  {isCreatingGroup ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <label htmlFor="custom-macro-new-group" className="sr-only">
                          نام گروه جدید
                        </label>
                        <Input
                          id="custom-macro-new-group"
                          value={newGroupName}
                          maxLength={40}
                          autoFocus
                          onChange={(event) => {
                            setNewGroupName(event.target.value);

                            if (formError) setFormError("");
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              createMacroGroup();
                            }
                          }}
                          placeholder="مثال: سناریوها"
                          className="min-h-10 w-full min-w-0 text-base sm:text-sm"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="accent"
                          onClick={createMacroGroup}
                          className="min-h-10 flex-1 sm:flex-none"
                        >
                          افزودن گروه
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setIsCreatingGroup(false);
                            setNewGroupName("");
                            setFormError("");
                          }}
                          className="min-h-10"
                        >
                          انصراف
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFormError("");
                        setIsCreatingGroup(true);
                      }}
                      className="min-h-9 w-full justify-center text-xs"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      ساخت گروه جدید
                    </Button>
                  )}
                  <p className="text-micro leading-5 text-text-muted">
                    با انتخاب یا ساخت گروه، دکمه کنار سگمنت‌های همان گروه نمایش داده می‌شود و از فوتر
                    حذف خواهد شد.
                  </p>
                </div>
              </div>

              <div className="space-y-3 border-t border-border-color/80 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-2">
                    <h4 className="heading-group">عملیات</h4>
                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-border-color bg-bg-primary px-1.5 font-mono text-xs font-medium tabular-nums text-text-secondary">
                      {actions.length}
                    </span>
                  </div>
                  <Button
                    type="button"
                    onClick={addAction}
                    variant="outline"
                    size="sm"
                    className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:w-auto sm:text-sm"
                  >
                    <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
                    <span>افزودن عملیات</span>
                  </Button>
                </div>

                {actions.length === 0 ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-border-color px-3 py-2.5">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-bg-primary text-text-secondary">
                      <Plus className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <p className="min-w-0 text-xs leading-5 text-text-secondary">
                      هنوز عملیاتی تعریف نشده است. برای این دکمه یک خروجی یا درخواست HTTP اضافه کن.
                    </p>
                  </div>
                ) : (
                  <ol aria-label="ترتیب عملیات دکمه" className="space-y-2 sm:space-y-2.5">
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

              <div className="grid grid-cols-2 gap-fluid-xs border-t border-border-color/80 pt-fluid-sm sm:flex sm:justify-end">
                <Button
                  type="button"
                  onClick={saveMacro}
                  variant="accent"
                  size="sm"
                  className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:w-auto sm:min-w-32 sm:text-sm"
                >
                  ذخیره دکمه
                </Button>
                <Button
                  type="button"
                  onClick={resetEditor}
                  variant="outline"
                  size="sm"
                  className="min-h-10 w-full text-xs font-semibold sm:min-h-9 sm:w-auto sm:text-sm"
                >
                  انصراف
                </Button>
              </div>
            </div>
          </Effect>
        )}
      </AutoHeight>

      <div className="mt-fluid-md space-y-fluid-xs empty:mt-0">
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
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-border-color bg-card-bg-solid p-2.5 [content-visibility:auto] [contain-intrinsic-size:auto_92px] [contain:layout_style_paint] sm:flex-row sm:items-center sm:gap-4 sm:p-4"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-card-hover-bg text-accent3 sm:size-11">
                  <MacroGlyph
                    {...(macro.icon !== undefined ? { icon: macro.icon } : {})}
                    className="size-4 sm:size-5"
                  />
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h3 className="heading-item min-w-0 break-words">{macro.title}</h3>
                  <ul
                    aria-label="خلاصه عملیات دکمه"
                    className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-text-secondary"
                  >
                    <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 tabular-nums">
                      {macro.actions.length} عملیات
                    </li>
                    {analogCount > 0 && (
                      <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5">
                        {analogCount} آنالوگ
                      </li>
                    )}
                    {httpCount > 0 && (
                      <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5">
                        {httpCount} HTTP
                      </li>
                    )}
                    {conditionedCount > 0 && (
                      <li className="inline-flex h-5 items-center rounded-md border border-accent3/35 bg-accent3/10 px-1.5 text-text-primary">
                        {conditionedCount} شرط‌دار
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 border-t border-border-color/70 pt-2 sm:border-t-0 sm:pt-0">
                <Button
                  type="button"
                  onClick={() => editMacro(macro)}
                  variant="outline"
                  size="sm"
                  className="min-h-10 min-w-0 flex-1 gap-1 px-2 text-xs font-semibold sm:min-h-9 sm:flex-none"
                >
                  <Edit2 className="size-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  ویرایش
                </Button>
                <DeleteButton
                  size="sm"
                  classNames={{ root: "shrink-0", tile: "min-h-10 min-w-10 sm:min-h-8 sm:min-w-8" }}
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
            slide={{ direction: "up", offset: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="sm:col-span-2"
          >
            <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-border-color px-3 py-3 sm:items-center sm:px-4 sm:py-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-bg-primary text-accent3 sm:size-10">
                <Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <p className="min-w-0 text-xs leading-5 text-text-secondary sm:text-sm">
                هنوز دکمه‌ای نساخته‌اید.
              </p>
            </div>
          </Effect>
        )}
      </div>
    </section>
  );
}
