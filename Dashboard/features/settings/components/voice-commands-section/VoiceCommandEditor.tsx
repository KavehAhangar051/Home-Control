import { Button } from "@/components/ui/button";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { X } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Macro, Segment } from "@/features/iot";
import { VoiceCommandActionsEditor } from "./VoiceCommandActionsEditor";
import type { SetVoiceActionRows, VoiceActionRow } from "./voiceActions";

interface Props {
  newCommandPhrase: string;
  setNewCommandPhrase: (val: string) => void;
  matchingMode: "semantic" | "exact";
  setMatchingMode: (val: "semantic" | "exact") => void;
  tempActions: VoiceActionRow[];
  setTempActions: SetVoiceActionRows;
  onSave: () => void;
  onCancel: () => void;
  segments: Segment[];
  macros: Macro[];
}

export function VoiceCommandEditor({
  newCommandPhrase,
  setNewCommandPhrase,
  matchingMode,
  setMatchingMode,
  tempActions,
  setTempActions,
  onSave,
  onCancel,
  segments,
  macros,
}: Props) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <Input
          type="text"
          aria-label="عبارت فرمان صوتی"
          value={newCommandPhrase}
          onChange={(e) => setNewCommandPhrase(e.target.value)}
          placeholder="عبارتی که می‌گویید؛ مثلاً: رقص نور"
          className="col-span-1 h-11 min-w-0 w-full rounded-xl border-border-color bg-card-bg-solid px-4 text-base text-text-primary focus:border-accent3 min-[360px]:col-span-2 sm:col-span-1 sm:text-sm"
        />
        <Button
          type="button"
          onClick={onSave}
          disabled={!tempActions.length}
          className="min-h-11 min-w-0 w-full gap-2 px-3 text-xs"
        >
          <Check className="size-4 shrink-0" aria-hidden="true" />
          ذخیره فرمان
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          className="min-h-11 min-w-0 w-full gap-2 px-3 text-xs"
        >
          <X className="size-4 shrink-0" aria-hidden="true" />
          لغو
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <label
          className="text-xs font-medium text-text-secondary"
          htmlFor="voice-command-matching-mode"
        >
          روش تشخیص فرمان
        </label>
        <Select
          id="voice-command-matching-mode"
          dir="rtl"
          value={matchingMode}
          onChange={(event) =>
            setMatchingMode(event.target.value === "exact" ? "exact" : "semantic")
          }
          className="min-h-11 w-full min-w-0"
        >
          <option value="semantic">هوشمند؛ تشخیص عبارت‌های هم‌معنی و مشابه</option>
          <option value="exact">دقیق؛ فقط همان عبارت ثبت‌شده</option>
        </Select>
      </div>

      <VoiceCommandActionsEditor
        tempActions={tempActions}
        setTempActions={setTempActions}
        segments={segments}
        macros={macros}
      />
    </div>
  );
}
