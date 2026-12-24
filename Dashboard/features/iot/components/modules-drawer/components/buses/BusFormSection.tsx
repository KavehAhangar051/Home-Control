"use client";

import { Plus } from "@/components/ui/dashboard-direct-icons";
import type React from "react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  type BusConfigItem,
  type BusKind,
  toBusKind,
  toUartFrameMode,
  type UartFrameMode,
} from "@/features/iot/services/mqtt/busPublishers";
import { toAsciiDigits } from "@/lib/persianText";

const BUS_KIND_LABELS: Record<BusKind, string> = {
  0: "UART / سریال (SIM800, DFPlayer و...)",
  1: "I2C (سنسورها، OLED، اکپندر)",
  2: "SPI (نمایشگر، کارت‌خوان، مبدل‌ها)",
  3: "IR مادون‌قرمز (گیرنده و فرستنده RMT)",
};

const UART_MODE_LABELS: Record<UartFrameMode, string> = {
  0: "جداکننده خط (\\n / \\r\\n)",
  1: "شروع/پایان (مثل 0x7E..0xEF)",
  2: "طول ثابت",
  3: "وقفه زمانی (Idle Timeout)",
};

function defaultParamForKind(kind: BusKind): string {
  if (kind === 0) return "9600";

  if (kind === 1) return "100000";

  if (kind === 3) return "38000";

  return "1000000";
}

function pinLabelsForKind(kind: BusKind): string[] {
  if (kind === 0) return ["پین RX", "پین TX"];

  if (kind === 1) return ["پین SDA", "پین SCL"];

  if (kind === 3) return ["پین گیرنده IR (RX، یا -1)", "پین فرستنده IR (TX، یا -1)"];

  return ["پین SCLK", "پین MISO", "پین MOSI", "پین CS"];
}

interface BusFormSectionProps {
  buses: BusConfigItem[];
  onSave: (bus: BusConfigItem) => void;
  onDelete: (busId: number) => void;
  nextBusId: () => number;
}

export default function BusFormSection({
  buses,
  onSave,
  onDelete,
  nextBusId,
}: BusFormSectionProps) {
  const formId = useId();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<BusKind>(0);
  const [uartFrameMode, setUartFrameMode] = useState<UartFrameMode>(0);
  const [param, setParam] = useState("9600");
  const [pins, setPins] = useState<[string, string, string, string]>(["16", "17", "-1", "-1"]);

  const handleKindChange = (raw: string) => {
    const next = toBusKind(raw);
    setKind(next);
    setParam(defaultParamForKind(next));
    setPins(
      next === 0
        ? ["16", "17", "-1", "-1"]
        : next === 1
          ? ["8", "9", "-1", "-1"]
          : next === 3
            ? ["15", "18", "-1", "-1"]
            : ["12", "13", "11", "10"],
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const id = nextBusId();

    if (id < 0) return;

    const p0 = Number.parseInt(toAsciiDigits(pins[0]), 10);
    const p1 = Number.parseInt(toAsciiDigits(pins[1]), 10);
    const p2 = kind === 2 ? Number.parseInt(toAsciiDigits(pins[2]), 10) : -1;
    const p3 = kind === 2 ? Number.parseInt(toAsciiDigits(pins[3]), 10) : -1;

    const numericParam =
      Number.parseInt(toAsciiDigits(param), 10) || Number(defaultParamForKind(kind));

    onSave({
      busId: id,
      label:
        label.trim() ||
        `${kind === 0 ? "UART" : kind === 1 ? "I2C" : kind === 3 ? "IR" : "SPI"} #${id}`,
      kind,
      enabled: true,
      uartFrameMode,
      pins: [
        Number.isFinite(p0) ? p0 : -1,
        Number.isFinite(p1) ? p1 : -1,
        Number.isFinite(p2) ? p2 : -1,
        Number.isFinite(p3) ? p3 : -1,
      ],
      param: numericParam,
    });
    setLabel("");
  };

  const activeLabels = pinLabelsForKind(kind);

  return (
    <Card className="p-fluid-md space-y-fluid-md">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-text-primary">1. تعریف باس سخت‌افزاری</h3>
        <p className="text-xs leading-5 text-text-secondary">
          باس را بدون وابستگی به ماژول خاص تعریف کنید؛ سپس می‌توانید هر فرمان یا الگوی دریافتی را به
          آن متصل کنید.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-fluid-sm">
        <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor={`${formId}-label`} className="text-xs font-semibold">
              نام باس
            </Label>
            <Input
              id={`${formId}-label`}
              dir="rtl"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: ماژول پیامک / صوت"
              className="h-10 rounded-xl"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${formId}-kind`} className="text-xs font-semibold">
              پروتکل
            </Label>
            <Select
              id={`${formId}-kind`}
              dir="rtl"
              value={String(kind)}
              onChange={(e) => handleKindChange(e.target.value)}
              className="h-10 w-full rounded-xl"
            >
              <option value="0">{BUS_KIND_LABELS[0]}</option>
              <option value="1">{BUS_KIND_LABELS[1]}</option>
              <option value="2">{BUS_KIND_LABELS[2]}</option>
              <option value="3">{BUS_KIND_LABELS[3]}</option>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${formId}-param`} className="text-xs font-semibold">
              {kind === 0 ? "Baud Rate" : kind === 3 ? "فرکانس حامل IR (Hz)" : "فرکانس کلاک (Hz)"}
            </Label>
            <Input
              id={`${formId}-param`}
              dir="ltr"
              value={param}
              onChange={(e) => setParam(e.target.value)}
              className="h-10 rounded-xl text-center font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-fluid-sm @xl/workspace:grid-cols-4">
          {activeLabels.map((pinLabel, idx) => (
            <div key={pinLabel} className="space-y-1">
              <Label htmlFor={`${formId}-pin-${idx}`} className="text-xs font-semibold">
                {pinLabel}
              </Label>
              <Input
                id={`${formId}-pin-${idx}`}
                dir="ltr"
                value={pins[idx]}
                onChange={(e) => {
                  const val = e.target.value;
                  setPins([
                    idx === 0 ? val : pins[0],
                    idx === 1 ? val : pins[1],
                    idx === 2 ? val : pins[2],
                    idx === 3 ? val : pins[3],
                  ]);
                }}
                className="h-10 rounded-xl text-center font-mono"
              />
            </div>
          ))}

          {kind === 0 && (
            <div className="col-span-2 space-y-1">
              <Label htmlFor={`${formId}-mode`} className="text-xs font-semibold">
                حالت تشخیص فریم ورودی UART
              </Label>
              <Select
                id={`${formId}-mode`}
                dir="rtl"
                value={String(uartFrameMode)}
                onChange={(e) => setUartFrameMode(toUartFrameMode(e.target.value))}
                className="h-10 w-full rounded-xl"
              >
                <option value="0">{UART_MODE_LABELS[0]}</option>
                <option value="1">{UART_MODE_LABELS[1]}</option>
                <option value="2">{UART_MODE_LABELS[2]}</option>
                <option value="3">{UART_MODE_LABELS[3]}</option>
              </Select>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={buses.length >= 6} className="gap-1.5">
            <Plus className="size-3.5" aria-hidden="true" />
            ثبت و ارسال به برد
          </Button>
        </div>
      </form>

      {buses.length > 0 && (
        <div className="divide-y divide-border/60 rounded-xl border border-border/60">
          {buses.map((bus) => (
            <div
              key={bus.busId}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-text-primary">
                  #{bus.busId} — {bus.label}
                </div>
                <div className="font-mono text-micro text-text-secondary" dir="ltr">
                  {bus.kind === 0 ? "UART" : bus.kind === 1 ? "I2C" : bus.kind === 3 ? "IR" : "SPI"}{" "}
                  | {bus.param} | pins: {bus.pins.filter((p) => p >= 0).join(", ")}
                </div>
              </div>
              <DeleteButton
                onClick={() => onDelete(bus.busId)}
                aria-label={`حذف باس ${bus.label}`}
              />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
