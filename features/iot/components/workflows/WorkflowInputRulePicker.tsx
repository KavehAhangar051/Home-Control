"use client";

import { useId } from "react";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot/hooks/store/types";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";

export default function WorkflowInputRulePicker({
  segments,
  onOpen,
}: {
  segments: readonly Segment[];
  onOpen: (id: string) => void;
}) {
  const id = useId();
  const inputs = segments.filter(isReadOnlyInputSegment);
  if (!inputs.length) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-color bg-card-bg px-3 py-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-text-primary">
        ویرایش مستقیم قاعدهٔ برد
      </label>
      <Select
        id={id}
        size="sm"
        value=""
        onChange={(event) => {
          if (event.target.value) onOpen(event.target.value);
        }}
      >
        <option value="" disabled>
          انتخاب ورودی
        </option>
        {inputs.map((input) => (
          <option key={input.id} value={input.id}>
            {input.title} · {input.pin}
          </option>
        ))}
      </Select>
    </div>
  );
}
