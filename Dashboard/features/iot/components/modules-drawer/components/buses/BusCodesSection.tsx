"use client";

import { Plus } from "@/components/ui/dashboard-direct-icons";
import { Radio, Send } from "@/components/ui/hugeicons-groups/controls";
import type React from "react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { onIrLearned } from "@/features/iot/services/localWs/client";
import {
  type BusCodeDirection,
  type BusCodeEncoding,
  type BusCodeItem,
  type BusConfigItem,
  type BusMatchMode,
  parseBusPayload,
  toBusCodeDirection,
  toBusCodeEncoding,
  toBusMatchMode,
} from "@/features/iot/services/mqtt/busPublishers";
import { toAsciiDigits } from "@/lib/persianText";

interface BusCodesSectionProps {
  buses: BusConfigItem[];
  codes: BusCodeItem[];
  nextCodeId: () => number;
  onSaveCode: (code: BusCodeItem, bytes: Uint8Array) => void;
  onDeleteCode: (codeId: number) => void;
  onSendCode: (busId: number, codeId: number) => void;
  onSendRaw: (
    busId: number,
    targetAddr: number,
    encoding: BusCodeEncoding,
    bytes: Uint8Array,
  ) => void;
  onError: (msg: string) => void;
}

export default function BusCodesSection({
  buses,
  codes,
  nextCodeId,
  onSaveCode,
  onDeleteCode,
  onSendCode,
  onSendRaw,
  onError,
}: BusCodesSectionProps) {
  const formId = useId();
  const [busId, setBusId] = useState<string>(buses[0] ? String(buses[0].busId) : "0");
  const [label, setLabel] = useState("");
  const [direction, setDirection] = useState<BusCodeDirection>(1);
  const [encoding, setEncoding] = useState<BusCodeEncoding>(1);
  const [matchMode, setMatchMode] = useState<BusMatchMode>(0);
  const [targetAddr, setTargetAddr] = useState("0");
  const [regAddr, setRegAddr] = useState("0");
  const [readLen, setReadLen] = useState("0");
  const [pollIntervalMs, setPollIntervalMs] = useState("0");
  const [payloadText, setPayloadText] = useState("");
  const [learningIr, setLearningIr] = useState(false);

  useEffect(() => {
    if (!learningIr) return;

    return onIrLearned((evt) => {
      const formattedHex = evt.hex.match(/.{1,2}/g)?.join(" ") ?? evt.hex;
      setBusId(String(evt.busId));
      setEncoding(evt.encoding);
      setPayloadText(formattedHex);
      setLearningIr(false);
    });
  }, [learningIr]);

  const effectiveBusId = buses.some((b) => String(b.busId) === busId)
    ? Number(busId)
    : (buses[0]?.busId ?? 0);

  const selectedBus = buses.find((b) => b.busId === effectiveBusId);

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    const id = nextCodeId();

    if (id < 0 || buses.length === 0) return;

    const parsed = parseBusPayload(payloadText, encoding);

    if (!parsed.ok) {
      onError(parsed.error);

      return;
    }

    onSaveCode(
      {
        codeId: id,
        busId: effectiveBusId,
        label: label.trim() || `کد #${id}`,
        direction,
        encoding,
        enabled: true,
        matchMode,
        targetAddr: Number.parseInt(toAsciiDigits(targetAddr), 10) || 0,
        regAddr: Number.parseInt(toAsciiDigits(regAddr), 10) || 0,
        readLen: Number.parseInt(toAsciiDigits(readLen), 10) || 0,
        pollIntervalMs: Number.parseInt(toAsciiDigits(pollIntervalMs), 10) || 0,
        payloadText,
      },
      parsed.bytes,
    );
    setLabel("");
    setPayloadText("");
  };

  const handleRawSend = () => {
    const parsed = parseBusPayload(payloadText, encoding);

    if (!parsed.ok) {
      onError(parsed.error);

      return;
    }

    onSendRaw(
      effectiveBusId,
      Number.parseInt(toAsciiDigits(targetAddr), 10) || 0,
      encoding,
      parsed.bytes,
    );
  };

  const previewBytes = parseBusPayload(payloadText, encoding);

  return (
    <Card className="p-fluid-md space-y-fluid-md">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-text-primary">2. کدهای ارسال و دریافت (متغیر‌طول)</h3>
        <p className="text-xs leading-5 text-text-secondary">
          فرمان‌های کوتاه تنها چند بایت فضا می‌گیرند؛ فرمان‌های طولانی‌تر (مثل AT/SMS یا فریم‌های HEX) تا
          سقف 256 بایت پشتیبانی می‌شوند.
        </p>
      </div>

      {buses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-text-secondary">
          ابتدا در بخش بالا حداقل یک باس سخت‌افزاری تعریف کنید.
        </p>
      ) : (
        <form onSubmit={handleSave} className="space-y-fluid-sm">
          <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor={`${formId}-bus`} className="text-xs font-semibold">
                باس هدف
              </Label>
              <Select
                id={`${formId}-bus`}
                dir="rtl"
                value={String(effectiveBusId)}
                onChange={(e) => setBusId(e.target.value)}
                className="h-10 w-full rounded-xl"
              >
                {buses.map((b) => (
                  <option key={b.busId} value={String(b.busId)}>
                    #{b.busId} — {b.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor={`${formId}-label`} className="text-xs font-semibold">
                نام کد
              </Label>
              <Input
                id={`${formId}-label`}
                dir="rtl"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="مثال: پخش ترک 1 / زنگ ورودی"
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={`${formId}-dir`} className="text-xs font-semibold">
                جهت
              </Label>
              <Select
                id={`${formId}-dir`}
                dir="rtl"
                value={String(direction)}
                onChange={(e) => setDirection(toBusCodeDirection(e.target.value))}
                className="h-10 w-full rounded-xl"
              >
                <option value="1">ارسال (خروجی / TX)</option>
                <option value="0">دریافت (ورودی / RX)</option>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor={`${formId}-enc`} className="text-xs font-semibold">
                فرمت داده
              </Label>
              <Select
                id={`${formId}-enc`}
                dir="rtl"
                value={String(encoding)}
                onChange={(e) => setEncoding(toBusCodeEncoding(e.target.value))}
                className="h-10 w-full rounded-xl"
              >
                <option value="1">متن ASCII (با \r\n)</option>
                <option value="0">بایت خام (HEX)</option>
                <option value="2">رجیستر I2C (HEX)</option>
                <option value="3">انتقال SPI (HEX)</option>
                <option value="4">IR NEC (4 بایت HEX)</option>
                <option value="5">IR Raw (پالس uS به HEX)</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-fluid-sm @xl/workspace:grid-cols-4">
            {direction === 0 && (
              <div className="space-y-1">
                <Label htmlFor={`${formId}-match`} className="text-xs font-semibold">
                  روش تطبیق RX
                </Label>
                <Select
                  id={`${formId}-match`}
                  dir="rtl"
                  value={String(matchMode)}
                  onChange={(e) => setMatchMode(toBusMatchMode(e.target.value))}
                  className="h-10 w-full rounded-xl"
                >
                  <option value="0">تطبیق دقیق</option>
                  <option value="2">شروع با (Prefix)</option>
                  <option value="1">شامل (Contains)</option>
                </Select>
              </div>
            )}

            {selectedBus?.kind === 1 && (
              <>
                <div className="space-y-1">
                  <Label htmlFor={`${formId}-addr`} className="text-xs font-semibold">
                    آدرس I2C
                  </Label>
                  <Input
                    id={`${formId}-addr`}
                    dir="ltr"
                    value={targetAddr}
                    onChange={(e) => setTargetAddr(e.target.value)}
                    className="h-10 rounded-xl text-center font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${formId}-reg`} className="text-xs font-semibold">
                    رجیستر
                  </Label>
                  <Input
                    id={`${formId}-reg`}
                    dir="ltr"
                    value={regAddr}
                    onChange={(e) => setRegAddr(e.target.value)}
                    className="h-10 rounded-xl text-center font-mono"
                  />
                </div>
              </>
            )}

            {direction === 0 && (selectedBus?.kind === 1 || selectedBus?.kind === 2) && (
              <>
                <div className="space-y-1">
                  <Label htmlFor={`${formId}-rlen`} className="text-xs font-semibold">
                    طول خواندن (بایت)
                  </Label>
                  <Input
                    id={`${formId}-rlen`}
                    dir="ltr"
                    value={readLen}
                    onChange={(e) => setReadLen(e.target.value)}
                    className="h-10 rounded-xl text-center font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${formId}-poll`} className="text-xs font-semibold">
                    بازه Polling (ms)
                  </Label>
                  <Input
                    id={`${formId}-poll`}
                    dir="ltr"
                    value={pollIntervalMs}
                    onChange={(e) => setPollIntervalMs(e.target.value)}
                    className="h-10 rounded-xl text-center font-mono"
                  />
                </div>
              </>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${formId}-payload`} className="text-xs font-semibold">
                محتوای بسته ({encoding === 1 ? "ASCII" : "HEX"})
              </Label>
              <span className="font-mono text-micro text-text-secondary" dir="ltr">
                {previewBytes.ok ? `${previewBytes.bytes.length} B` : "نامعتبر"}
              </span>
            </div>
            <Input
              id={`${formId}-payload`}
              dir="ltr"
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              placeholder={
                encoding === 1
                  ? "AT\\r\\n"
                  : encoding === 4
                    ? "00 FF 30 CF"
                    : "7E FF 06 03 00 00 01 FE F7 EF"
              }
              className="h-10 rounded-xl font-mono"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            {selectedBus?.kind === 3 && (
              <Button
                type="button"
                variant={learningIr ? "default" : "outline"}
                size="sm"
                onClick={() => setLearningIr((prev) => !prev)}
                className="gap-1.5"
              >
                <Radio className="size-3.5" aria-hidden="true" />
                {learningIr ? "منتظر دکمه ریموت..." : "یادگیری ریموت (IR Learn)"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRawSend}
              className="gap-1.5"
            >
              <Send className="size-3.5" aria-hidden="true" />
              تست ارسال خام
            </Button>
            <Button type="submit" size="sm" disabled={codes.length >= 32} className="gap-1.5">
              <Plus className="size-3.5" aria-hidden="true" />
              ذخیره کد روی برد
            </Button>
          </div>
        </form>
      )}

      {codes.length > 0 && (
        <div className="divide-y divide-border/60 rounded-xl border border-border/60">
          {codes.map((code) => {
            const parsed = parseBusPayload(code.payloadText, code.encoding);
            const byteLen = parsed.ok ? parsed.bytes.length : 0;

            return (
              <div
                key={code.codeId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-text-primary">
                    #{code.codeId} — {code.label}{" "}
                    <span className="font-normal text-text-secondary">
                      ({code.direction === 1 ? "TX" : "RX"} | باس #{code.busId} | {byteLen} B)
                    </span>
                  </div>
                  <div className="truncate font-mono text-micro text-text-secondary" dir="ltr">
                    {code.payloadText || "(خالی)"}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {code.direction === 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onSendCode(code.busId, code.codeId)}
                      className="h-8 gap-1 px-2.5 text-micro"
                    >
                      <Send className="size-3" aria-hidden="true" />
                      ارسال
                    </Button>
                  )}
                  <DeleteButton
                    onClick={() => onDeleteCode(code.codeId)}
                    aria-label={`حذف کد ${code.label}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
