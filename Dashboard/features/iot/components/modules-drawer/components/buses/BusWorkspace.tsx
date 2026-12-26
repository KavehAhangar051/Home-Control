"use client";

import { useCallback } from "react";
import { useBusStore } from "@/features/iot/hooks/useBusStore";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type BusCodeEncoding,
  type BusCodeItem,
  type BusConfigItem,
  type BusRuleItem,
  parseBusPayload,
  publishBusSendRaw,
  publishDeleteBus,
  publishDeleteBusCode,
  publishDeleteBusRule,
  publishSendBusCode,
  publishUpsertBus,
  publishUpsertBusCode,
  publishUpsertBusRule,
} from "@/features/iot/services/mqtt/busPublishers";
import { buildBusPreset, type BusPresetId } from "@/features/iot/services/mqtt/busPresets";
import { publishMqttCommand } from "@/features/iot/services/mqtt/client";
import { SYNC_REQUEST_FRAME } from "@/features/iot/services/mqtt/protocol";
import BusCodesSection from "./BusCodesSection";
import BusFormSection from "./BusFormSection";
import BusPresetsSection from "./BusPresetsSection";
import BusRulesSection from "./BusRulesSection";

export default function BusWorkspace() {
  const buses = useBusStore((s) => s.buses);
  const codes = useBusStore((s) => s.codes);
  const rules = useBusStore((s) => s.rules);
  const upsertBusLocal = useBusStore((s) => s.upsertBusLocal);
  const deleteBusLocal = useBusStore((s) => s.deleteBusLocal);
  const upsertCodeLocal = useBusStore((s) => s.upsertCodeLocal);
  const deleteCodeLocal = useBusStore((s) => s.deleteCodeLocal);
  const upsertRuleLocal = useBusStore((s) => s.upsertRuleLocal);
  const deleteRuleLocal = useBusStore((s) => s.deleteRuleLocal);
  const nextBusId = useBusStore((s) => s.nextBusId);
  const nextCodeId = useBusStore((s) => s.nextCodeId);
  const nextCodeIds = useBusStore((s) => s.nextCodeIds);
  const nextRuleId = useBusStore((s) => s.nextRuleId);

  const segments = useIoTStore((s) => s.segments);
  const showToast = useIoTStore((s) => s.showToast);

  const handleSaveBus = useCallback(
    (bus: BusConfigItem) => {
      upsertBusLocal(bus);
      const sent = publishUpsertBus(bus);
      showToast(
        sent
          ? `باس «${bus.label}» ذخیره شد و دستور ارسال به برد در صف قرار گرفت.`
          : `باس «${bus.label}» محلی ذخیره شد (ارتباط MQTT برقرار نیست).`,
        sent ? "success" : "info",
      );
    },
    [showToast, upsertBusLocal],
  );

  const handleDeleteBus = useCallback(
    (busId: number) => {
      deleteBusLocal(busId, true);
      const sent = publishDeleteBus(busId, true);
      showToast(
        sent ? `دستور حذف باس #${busId} ارسال شد.` : `باس #${busId} محلی حذف شد (آفلاین).`,
        "info",
      );
    },
    [deleteBusLocal, showToast],
  );

  const handleSaveCode = useCallback(
    (code: BusCodeItem, bytes: Uint8Array) => {
      upsertCodeLocal(code);
      const sent = publishUpsertBusCode(code, bytes);
      showToast(
        sent
          ? `کد «${code.label}» (${bytes.length} بایت) ذخیره و به برد ارسال شد.`
          : `کد «${code.label}» محلی ذخیره شد (ارتباط MQTT برقرار نیست).`,
        sent ? "success" : "info",
      );
    },
    [showToast, upsertCodeLocal],
  );

  const handleDeleteCode = useCallback(
    (codeId: number) => {
      deleteCodeLocal(codeId);
      publishDeleteBusCode(codeId);
      showToast(`کد #${codeId} حذف شد.`, "info");
    },
    [deleteCodeLocal, showToast],
  );

  const handleSendCode = useCallback(
    (busId: number, codeId: number) => {
      const sent = publishSendBusCode(busId, codeId);
      showToast(
        sent ? `فرمان ارسال کد #${codeId} (بسته 3 بایتی) ارسال شد.` : "ارتباط MQTT برقرار نیست.",
        sent ? "success" : "error",
      );
    },
    [showToast],
  );

  const handleSendRaw = useCallback(
    (busId: number, targetAddr: number, encoding: BusCodeEncoding, bytes: Uint8Array) => {
      const sent = publishBusSendRaw(busId, targetAddr, encoding, bytes);
      showToast(
        sent
          ? `بسته خام (${bytes.length} بایت) برای باس #${busId} ارسال شد.`
          : "ارتباط MQTT برقرار نیست.",
        sent ? "success" : "error",
      );
    },
    [showToast],
  );

  const handleSaveRule = useCallback(
    (rule: BusRuleItem) => {
      upsertRuleLocal(rule);
      const sent = publishUpsertBusRule(rule);
      showToast(
        sent
          ? `قانون «${rule.label}» ذخیره و به برد ارسال شد.`
          : `قانون «${rule.label}» محلی ذخیره شد (ارتباط MQTT برقرار نیست).`,
        sent ? "success" : "info",
      );
    },
    [showToast, upsertRuleLocal],
  );

  const handleDeleteRule = useCallback(
    (ruleId: number) => {
      deleteRuleLocal(ruleId);
      publishDeleteBusRule(ruleId);
      showToast(`قانون #${ruleId} حذف شد.`, "info");
    },
    [deleteRuleLocal, showToast],
  );

  const handleApplyPreset = useCallback(
    (presetId: BusPresetId) => {
      const preset = buildBusPreset(presetId, { nextBusId, nextCodeIds, nextRuleId });

      if (!preset) {
        showToast("ظرفیت باس یا کدها تکمیل است.", "error");

        return;
      }

      upsertBusLocal(preset.bus);
      let anySent = publishUpsertBus(preset.bus);

      for (const code of preset.codes) {
        upsertCodeLocal(code);
        const parsed = parseBusPayload(code.payloadText, code.encoding);

        if (parsed.ok) {
          anySent = publishUpsertBusCode(code, parsed.bytes) || anySent;
        }
      }

      for (const rule of preset.rules) {
        upsertRuleLocal(rule);
        anySent = publishUpsertBusRule(rule) || anySent;
      }

      showToast(
        anySent
          ? `قالب «${preset.bus.label}» اضافه و به برد ارسال شد (${preset.codes.length} کد).`
          : `قالب «${preset.bus.label}» محلی اضافه شد (MQTT متصل نیست).`,
        anySent ? "success" : "info",
      );
    },
    [
      nextBusId,
      nextCodeIds,
      nextRuleId,
      showToast,
      upsertBusLocal,
      upsertCodeLocal,
      upsertRuleLocal,
    ],
  );

  const handleRequestSync = useCallback(() => {
    const sent = publishMqttCommand(SYNC_REQUEST_FRAME, "SYNC_REQUEST (bus_sync)");
    showToast(
      sent ? "درخواست همگام‌سازی برای برد ارسال شد." : "ارتباط MQTT برقرار نیست.",
      sent ? "info" : "error",
    );
  }, [showToast]);

  return (
    <div dir="rtl" className="space-y-fluid-md">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
        <span>مدیریت عمومی باس‌های UART / I2C / SPI (بدون وابستگی به ماژول خاص)</span>
        <span className="font-mono" dir="ltr">
          Buses: {buses.length}/6 | Codes: {codes.length}/32 | Rules: {rules.length}/32
        </span>
      </div>

      <BusPresetsSection
        disabled={buses.length >= 6}
        onApplyPreset={handleApplyPreset}
        onRequestSync={handleRequestSync}
      />

      <BusFormSection
        buses={buses}
        onSave={handleSaveBus}
        onDelete={handleDeleteBus}
        nextBusId={nextBusId}
      />

      <BusCodesSection
        buses={buses}
        codes={codes}
        nextCodeId={nextCodeId}
        onSaveCode={handleSaveCode}
        onDeleteCode={handleDeleteCode}
        onSendCode={handleSendCode}
        onSendRaw={handleSendRaw}
        onError={(msg) => showToast(msg, "error")}
      />

      <BusRulesSection
        buses={buses}
        codes={codes}
        rules={rules}
        segments={segments}
        nextRuleId={nextRuleId}
        onSaveRule={handleSaveRule}
        onDeleteRule={handleDeleteRule}
      />
    </div>
  );
}
