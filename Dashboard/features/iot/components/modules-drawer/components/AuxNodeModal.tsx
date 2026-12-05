"use client";

import { AnimatePresence, m } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Check, Cpu, Info } from "@/components/ui/hugeicons-groups/controls";
import { X } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { AuxChipType } from "@/features/iot/services/config/types";
import {
  AUX_CHIP_META,
  AUX_CHIP_OPTIONS,
  AUX_NODE_NAME_MAX_BYTES,
  formatMacLiveInput,
  getAuxNodeActiveSegmentCount,
  MAX_AUX_NODES,
  MAX_AUX_PIN_CAPACITY,
  parseAndValidateMac,
} from "@/features/iot/utils/auxNodeUtils";
import {
  EASE_IN_OUT,
  ERROR_SHAKE_KEYFRAMES,
  TRANSITION_BACKDROP_ENTER,
  TRANSITION_BACKDROP_EXIT,
  TRANSITION_ENTER_MODAL,
  TRANSITION_ENTER_QUICK,
  TRANSITION_EXIT_MODAL,
  TRANSITION_EXIT_QUICK,
} from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";

const utf8Encoder = new TextEncoder();

type AuxNodeErrorField = "name" | "mac" | "capacity" | "form";

export default function AuxNodeModal() {
  const isOpen = useIoTStore((s) => s.isAuxNodeModalOpen);
  const editingNodeId = useIoTStore((s) => s.editingAuxNodeId);
  const closeAuxNodeModal = useIoTStore((s) => s.closeAuxNodeModal);
  const auxNodes = useIoTStore((s) => s.auxNodes);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const segments = useIoTStore((s) => s.segments);
  const reduceMotion = useDashboardReducedMotion();
  const { handleCreateAuxNode, handleUpdateAuxNode } = useDashboardActions();

  const editingNode = useMemo(
    () =>
      editingNodeId !== null ? (auxNodes.find((n) => n.nodeId === editingNodeId) ?? null) : null,
    [auxNodes, editingNodeId],
  );

  const isEditMode = editingNode !== null;

  const activeSegmentCount = useMemo(
    () => (editingNode ? getAuxNodeActiveSegmentCount(segments, editingNode.nodeId) : 0),
    [editingNode, segments],
  );

  const [name, setName] = useState("");
  const [mac, setMac] = useState("");
  const [chipType, setChipType] = useState<AuxChipType>("esp8266_01");
  const [pinCapacity, setPinCapacity] = useState<number>(AUX_CHIP_META.esp8266_01.defaultCapacity);
  const [formError, setFormError] = useState("");
  const [formErrorField, setFormErrorField] = useState<AuxNodeErrorField>("form");
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const nameId = `${baseId}-name`;
  const nameCounterId = `${baseId}-name-counter`;
  const nameErrorId = `${baseId}-name-error`;
  const macId = `${baseId}-mac`;
  const macHintId = `${baseId}-mac-hint`;
  const macErrorId = `${baseId}-mac-error`;
  const macDuplicateId = `${baseId}-mac-duplicate`;
  const chipId = `${baseId}-chip`;
  const capacityId = `${baseId}-capacity`;
  const formErrorId = `${baseId}-form-error`;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [portalRoot, setPortalRoot] = useState<HTMLDivElement | null>(null);
  const [isModalActive, setIsModalActive] = useState(false);

  useEffect(() => {
    const root = document.createElement("div");
    root.dataset.auxNodeModalPortal = "true";
    document.body.appendChild(root);
    setPortalRoot(root);

    return () => root.remove();
  }, []);

  useEffect(() => {
    if (isOpen) setIsModalActive(true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    setFormError("");
    setFormErrorField("form");

    if (editingNode) {
      setName(editingNode.name);
      setMac(editingNode.mac);
      setChipType(editingNode.chipType);
      setPinCapacity(editingNode.pinCapacity);
    } else {
      setName("");
      setMac("");
      setChipType("esp8266_01");
      setPinCapacity(AUX_CHIP_META.esp8266_01.defaultCapacity);
    }
  }, [isOpen, editingNode]);

  useEffect(() => {
    if (!isModalActive) {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;

      return;
    }

    if (!portalRoot) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const previousInert = new Map<HTMLElement, boolean>();

    for (const child of Array.from(document.body.children)) {
      if (!(child instanceof HTMLElement) || child === portalRoot) continue;
      previousInert.set(child, child.inert);
      child.inert = true;
    }

    document.body.style.overflow = "hidden";

    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>("[data-dialog-initial-focus]")?.focus();
    });

    const focusableElements = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter(
        (element) =>
          element.getClientRects().length > 0 &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]'),
      );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAuxNodeModal();

        return;
      }

      if (event.key !== "Tab") return;
      const focusable = focusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        dialogRef.current?.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      previousInert.forEach((wasInert, element) => {
        element.inert = wasInert;
      });
      document.body.style.overflow = previousOverflow;

      if (!dialogRef.current) {
        previousFocusRef.current?.focus();
        previousFocusRef.current = null;
      }
    };
  }, [isModalActive, portalRoot, closeAuxNodeModal]);

  useEffect(() => {
    if (!isOpen || !formError || formErrorField === "form") return;

    const fieldId =
      formErrorField === "name" ? nameId : formErrorField === "mac" ? macId : capacityId;

    document.getElementById(fieldId)?.focus();
  }, [capacityId, formError, formErrorField, isOpen, macId, nameId]);

  const nameByteLength = utf8Encoder.encode(name.trim()).length;
  const macCheck = mac.trim().length > 0 ? parseAndValidateMac(mac) : null;

  const duplicateMac =
    macCheck?.ok === true &&
    auxNodes.some(
      (n) => n.nodeId !== editingNode?.nodeId && n.mac.toUpperCase() === macCheck.formatted,
    );

  const duplicateGroup =
    name.trim().length > 0 &&
    name.trim() !== editingNode?.groupName &&
    (groupsOrder.includes(name.trim()) ||
      auxNodes.some((n) => n.nodeId !== editingNode?.nodeId && n.groupName === name.trim()));

  const minCapacity = Math.max(1, activeSegmentCount);

  const nameDescribedBy = [
    nameCounterId,
    duplicateGroup ? nameErrorId : null,
    formErrorField === "name" && formError && !duplicateGroup ? formErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const macDescribedBy = [
    macHintId,
    macCheck && !macCheck.ok ? macErrorId : null,
    duplicateMac ? macDuplicateId : null,
    formErrorField === "mac" && formError && !macCheck && !duplicateMac ? formErrorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const chipMeta = AUX_CHIP_META[chipType];
  const isCapacityFull = !isEditMode && auxNodes.length >= MAX_AUX_NODES;

  const setFieldError = (message: string, field: AuxNodeErrorField) => {
    setFormError(message);
    setFormErrorField(field);
  };

  const clearFieldError = (field: AuxNodeErrorField) => {
    if (formErrorField !== field) return;
    setFormError("");
    setFormErrorField("form");
  };

  const handleChipChange = (nextChip: AuxChipType) => {
    setChipType(nextChip);

    if (!isEditMode) {
      setPinCapacity(AUX_CHIP_META[nextChip].defaultCapacity);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    setFormErrorField("form");

    const trimmedName = name.trim();

    if (!trimmedName) {
      setFieldError("نام برد کمکی را وارد کنید.", "name");

      return;
    }

    if (duplicateGroup) {
      setFieldError(`گروه «${trimmedName}» قبلاً وجود دارد؛ نام دیگری انتخاب کنید.`, "name");

      return;
    }

    const validation = parseAndValidateMac(mac);

    if (!validation.ok) {
      setFieldError(validation.error, "mac");

      return;
    }

    if (duplicateMac) {
      setFieldError(
        `آدرس MAC ${validation.formatted} قبلاً برای برد کمکی دیگری ثبت شده است.`,
        "mac",
      );

      return;
    }

    const parsedCap = Math.trunc(Number(pinCapacity));

    if (
      !Number.isInteger(parsedCap) ||
      parsedCap < minCapacity ||
      parsedCap > MAX_AUX_PIN_CAPACITY
    ) {
      setFieldError(
        `ظرفیت پایه باید عددی بین ${minCapacity} تا ${MAX_AUX_PIN_CAPACITY} باشد.`,
        "capacity",
      );

      return;
    }

    const payload = {
      name: trimmedName,
      mac: validation.formatted,
      chipType,
      pinCapacity: parsedCap,
      groupName: trimmedName,
    };

    const ok = isEditMode
      ? handleUpdateAuxNode(editingNode.nodeId, payload)
      : handleCreateAuxNode(payload);

    if (ok) {
      closeAuxNodeModal();
    }
  };

  const modalContent = (
    <AnimatePresence onExitComplete={() => setIsModalActive(false)}>
      {isOpen && (
        <m.div
          key="aux-node-modal-backdrop"
          dir="rtl"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: TRANSITION_BACKDROP_EXIT }
          }
          transition={reduceMotion ? { duration: 0 } : TRANSITION_BACKDROP_ENTER}
          className="fixed inset-0 z-[120] overflow-y-auto overscroll-contain bg-black/60 backdrop-blur-xs"
        >
          <PresenceGate>
            {({ gate }) => (
              <div
                inert={gate.inert}
                style={gate.style}
                className="relative flex min-h-full items-center justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="بستن پنجره"
                  onClick={closeAuxNodeModal}
                  className="fixed inset-0 cursor-default border-0 bg-transparent p-0"
                />
                <m.div
                  key="aux-node-modal-panel"
                  initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0, transition: { duration: 0 } }
                      : { opacity: 0, scale: 0.97, y: 8, transition: TRANSITION_EXIT_MODAL }
                  }
                  transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_MODAL}
                  ref={dialogRef}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  tabIndex={-1}
                  className="bezel-shell relative z-10 flex max-h-[min(88dvh,720px)] w-full max-w-md flex-col overflow-hidden shadow-2xl"
                >
                  <div className="bezel-core flex min-h-0 flex-1 flex-col overflow-hidden rounded-[calc(var(--radius-2xl)-4px)] bg-card-bg-solid text-right">
                    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-color bg-card-hover-bg px-4 py-3.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent3/30 bg-accent3/12 text-accent3">
                          <Cpu className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <h2
                            id={titleId}
                            className="truncate font-sans text-sm font-semibold text-text-primary"
                          >
                            {isEditMode
                              ? `ویرایش برد کمکی #${editingNode.nodeId}`
                              : "افزودن برد کمکی"}
                          </h2>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={closeAuxNodeModal}
                        aria-label="بستن پنجره برد کمکی"
                        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 motion-reduce:transition-none"
                      >
                        <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>

                    <form
                      onSubmit={handleSubmit}
                      autoComplete="off"
                      className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
                    >
                      {isCapacityFull && (
                        <div
                          role="status"
                          className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                        >
                          <Info className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            حداکثر ظرفیت ثبت برد کمکی ({MAX_AUX_NODES} عدد) تکمیل شده است.
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor={nameId}
                            className="text-sm font-semibold text-text-primary"
                          >
                            نام برد کمکی و گروه آن
                          </Label>
                          <span
                            id={nameCounterId}
                            className={`font-mono text-xs tabular-nums ${
                              nameByteLength > AUX_NODE_NAME_MAX_BYTES
                                ? "text-warning-foreground"
                                : "text-text-muted"
                            }`}
                            dir="ltr"
                          >
                            {nameByteLength}/{AUX_NODE_NAME_MAX_BYTES} B
                          </span>
                        </div>
                        <Input
                          id={nameId}
                          name="aux-node-name"
                          type="text"
                          required
                          autoComplete="off"
                          data-dialog-initial-focus
                          aria-invalid={
                            Boolean(duplicateGroup || (formErrorField === "name" && formError)) ||
                            undefined
                          }
                          aria-describedby={nameDescribedBy || nameCounterId}
                          placeholder="مثال: روشنایی باغچه…"
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            clearFieldError("name");
                          }}
                          className="h-11 rounded-lg text-right font-sans text-base sm:text-sm"
                        />
                        {duplicateGroup && (
                          <p id={nameErrorId} className="text-sm leading-5 text-destructive">
                            این نام گروه قبلاً استفاده شده است.
                          </p>
                        )}
                        {formError && formErrorField === "name" && !duplicateGroup && (
                          <p id={formErrorId} className="text-sm leading-5 text-destructive">
                            {formError}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor={macId}
                            className="text-sm font-semibold text-text-primary"
                          >
                            آدرس MAC برد
                          </Label>
                          <AnimatePresence mode="wait">
                            {macCheck?.ok && !duplicateMac && (
                              <m.span
                                key="aux-mac-valid"
                                initial={reduceMotion ? false : { opacity: 0, scale: 0.9, x: -4 }}
                                animate={{ opacity: 1, scale: 1, x: 0 }}
                                exit={
                                  reduceMotion
                                    ? { opacity: 0, transition: { duration: 0 } }
                                    : { opacity: 0, scale: 0.94, transition: TRANSITION_EXIT_QUICK }
                                }
                                transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK}
                                className="inline-flex items-center gap-1 text-xs font-medium text-success"
                              >
                                <Check className="size-3" />
                                معتبر
                              </m.span>
                            )}
                          </AnimatePresence>
                        </div>
                        <p id={macHintId} className="text-xs leading-5 text-text-secondary">
                          آدرس MAC شناسه یکتای برد در شبکه است؛ آن را از تنظیمات یا برچسب همان برد
                          وارد کنید.
                        </p>
                        <Input
                          id={macId}
                          name="aux-node-mac"
                          type="text"
                          required
                          autoComplete="off"
                          dir="ltr"
                          aria-invalid={
                            Boolean(
                              (mac.trim().length > 0 && (!macCheck?.ok || duplicateMac)) ||
                                (formErrorField === "mac" && formError),
                            ) || undefined
                          }
                          aria-describedby={macDescribedBy}
                          placeholder="AA:BB:CC:DD:EE:01"
                          value={mac}
                          onChange={(e) => {
                            setMac(formatMacLiveInput(e.target.value));
                            clearFieldError("mac");
                          }}
                          maxLength={17}
                          className="h-11 rounded-lg text-left font-mono text-base tracking-wider uppercase sm:text-sm"
                        />
                        {mac.trim().length > 0 && macCheck && !macCheck.ok && (
                          <p id={macErrorId} className="text-sm leading-5 text-destructive">
                            {macCheck.error}
                          </p>
                        )}
                        {duplicateMac && (
                          <p id={macDuplicateId} className="text-sm leading-5 text-destructive">
                            این آدرس MAC قبلاً برای برد دیگری ثبت شده است.
                          </p>
                        )}
                        {formError && formErrorField === "mac" && !macCheck && !duplicateMac && (
                          <p id={formErrorId} className="text-sm leading-5 text-destructive">
                            {formError}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor={chipId}
                            className="text-sm font-semibold text-text-primary"
                          >
                            نوع میکروکنترلر
                          </Label>
                          <Select
                            id={chipId}
                            name="aux-node-chip-type"
                            className="h-11 rounded-lg font-sans text-base sm:text-sm"
                            value={chipType}
                            onChange={(e) => {
                              const option = AUX_CHIP_OPTIONS.find(
                                (candidate) => candidate.chipType === e.target.value,
                              );

                              if (option) handleChipChange(option.chipType);
                            }}
                          >
                            {AUX_CHIP_OPTIONS.map((opt) => (
                              <option
                                key={opt.chipType}
                                value={opt.chipType}
                                className="bg-card-bg-solid"
                              >
                                {opt.label}
                              </option>
                            ))}
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <Label
                              htmlFor={capacityId}
                              className="text-sm font-semibold text-text-primary"
                            >
                              تعداد پایه‌های قابل استفاده (۱ تا {MAX_AUX_PIN_CAPACITY})
                            </Label>
                          </div>
                          <Input
                            id={capacityId}
                            name="aux-node-capacity"
                            type="number"
                            autoComplete="off"
                            aria-invalid={
                              Boolean(formErrorField === "capacity" && formError) || undefined
                            }
                            aria-describedby={
                              formErrorField === "capacity" && formError ? formErrorId : undefined
                            }
                            min={minCapacity}
                            max={MAX_AUX_PIN_CAPACITY}
                            required
                            dir="ltr"
                            value={pinCapacity}
                            onChange={(e) => {
                              const next = Number.parseInt(e.target.value, 10);
                              setPinCapacity(Number.isNaN(next) ? minCapacity : next);
                              clearFieldError("capacity");
                            }}
                            className="h-11 rounded-lg text-left font-mono text-base tabular-nums sm:text-sm"
                          />
                          {formError && formErrorField === "capacity" && (
                            <p id={formErrorId} className="text-sm leading-5 text-destructive">
                              {formError}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-color bg-secondary/45 px-3 py-2.5 text-xs text-text-secondary">
                        <span>GPIOهای پیشنهادی {chipMeta.shortLabel}</span>
                        <span
                          className="font-mono text-xs tabular-nums text-text-secondary"
                          dir="ltr"
                        >
                          {chipMeta.suggestedPins.slice(0, 8).join(", ")}
                          {chipMeta.suggestedPins.length > 8 ? "…" : ""}
                        </span>
                      </div>

                      <AutoHeight deps={[formError, formErrorField]}>
                        <AnimatePresence mode="wait">
                          {formError && formErrorField === "form" && (
                            <m.div
                              key={`aux-form-error-${formError}`}
                              id={formErrorId}
                              role="alert"
                              initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                              animate={
                                reduceMotion
                                  ? { opacity: 1, y: 0 }
                                  : {
                                      opacity: 1,
                                      y: 0,
                                      x: [...ERROR_SHAKE_KEYFRAMES],
                                      transition: {
                                        opacity: TRANSITION_ENTER_QUICK,
                                        y: TRANSITION_ENTER_QUICK,
                                        x: { duration: 0.34, ease: EASE_IN_OUT },
                                      },
                                    }
                              }
                              exit={
                                reduceMotion
                                  ? { opacity: 0, transition: { duration: 0 } }
                                  : { opacity: 0, y: -4, transition: TRANSITION_EXIT_QUICK }
                              }
                              className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                            >
                              <Info
                                className="size-4 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>{formError}</span>
                            </m.div>
                          )}
                        </AnimatePresence>
                      </AutoHeight>

                      <div className="flex items-center justify-end gap-2 border-t border-border-color pt-3">
                        <button
                          type="button"
                          onClick={closeAuxNodeModal}
                          className="min-h-11 cursor-pointer rounded-xl border border-border-color bg-card-bg px-4 text-sm font-medium text-text-secondary transition-colors hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 motion-reduce:transition-none"
                        >
                          انصراف
                        </button>
                        <button
                          type="submit"
                          disabled={isCapacityFull}
                          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Cpu className="size-3.5" strokeWidth={2} aria-hidden="true" />
                          <span>{isEditMode ? "ذخیره و همگام‌سازی" : "ثبت برد و ساخت گروه"}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </m.div>
              </div>
            )}
          </PresenceGate>
        </m.div>
      )}
    </AnimatePresence>
  );

  return portalRoot ? createPortal(modalContent, portalRoot) : null;
}
