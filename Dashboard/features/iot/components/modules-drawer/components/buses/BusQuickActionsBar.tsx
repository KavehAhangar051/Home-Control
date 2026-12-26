"use client";

import { Send } from "@/components/ui/hugeicons-groups/controls";
import { Button } from "@/components/ui/button";
import { useBusStore } from "@/features/iot/hooks/useBusStore";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { publishSendBusCode } from "@/features/iot/services/mqtt/busPublishers";

/**
 * Compact 1-click Bus TX bar shown on the Home workspace only when the user has defined
 * at least one enabled TX command (zero clutter when unused).
 */
export default function BusQuickActionsBar() {
  const buses = useBusStore((s) => s.buses);
  const codes = useBusStore((s) => s.codes);
  const showToast = useIoTStore((s) => s.showToast);

  const txCodes = codes.filter((c) => c.enabled && c.direction === 1);

  if (txCodes.length === 0) return null;

  return (
    <div
      dir="rtl"
      className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 px-3 py-2"
    >
      <span className="me-1 text-micro font-semibold text-text-secondary">فرمان‌های سریع باس:</span>
      {txCodes.map((code) => {
        const busLabel = buses.find((b) => b.busId === code.busId)?.label ?? `#${code.busId}`;

        return (
          <Button
            key={code.codeId}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const sent = publishSendBusCode(code.busId, code.codeId);
              showToast(
                sent
                  ? `ارسال «${code.label}» روی ${busLabel} انجام شد.`
                  : "ارتباط MQTT برقرار نیست.",
                sent ? "success" : "error",
              );
            }}
            className="h-7 gap-1 rounded-lg px-2.5 text-micro"
          >
            <Send className="size-3" aria-hidden="true" />
            {code.label}
          </Button>
        );
      })}
    </div>
  );
}
