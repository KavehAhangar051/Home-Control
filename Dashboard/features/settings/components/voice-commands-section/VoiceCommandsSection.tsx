import { ChevronLeft, Smartphone } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { VoiceCommandEditCard, VoiceCommandViewCard } from "./VoiceCommandCard";
import { VoiceTranscriptOverlay } from "./VoiceTranscriptOverlay";

export default function VoiceCommandsSection() {
  const isAndroidNative = useIsAndroidNative();
  const voiceCommands = useIoTStore((s) => s.voiceCommands);
  const setVoiceCommands = useIoTStore((s) => s.setVoiceCommands);
  const setActiveSettingsTab = useIoTStore((s) => s.setActiveSettingsTab);
  const segments = useIoTStore((s) => s.segments);
  const macros = useIoTStore((s) => s.macros);
  const isListening = useIoTStore((s) => s.isListening);
  const voiceTranscript = useIoTStore((s) => s.voiceTranscript);
  const showToast = useIoTStore((s) => s.showToast);
  const [editingCommandId, setEditingCommandId] = useState<string | null>(null);
  const [newCommandPhrase, setNewCommandPhrase] = useState("");
  const [matchingMode, setMatchingMode] = useState<"semantic" | "exact">("semantic");

  const [tempActions, setTempActions] = useState<
    Array<{ targetPin?: string; targetMacro?: string; actionOn?: boolean }>
  >([]);

  const handleAddCommand = () => {
    const newCommand = {
      id: `voice_${Date.now()}`,
      phrase: "فرمان جدید",
      actions: [],
      matchingMode: "semantic" as const,
    };

    setVoiceCommands([...(voiceCommands || []), newCommand]);
    setEditingCommandId(newCommand.id);
    setNewCommandPhrase(newCommand.phrase);
    setMatchingMode("semantic");
    setTempActions([]);
  };

  const handleDeleteCommand = (id: string) => {
    setVoiceCommands((voiceCommands || []).filter((cmd) => cmd.id !== id));

    if (editingCommandId === id) setEditingCommandId(null);
  };

  const handleSaveCommand = (id: string) => {
    const trimmedPhrase = newCommandPhrase.trim();

    if (!trimmedPhrase) {
      showToast("عبارت فرمان صوتی را وارد کنید.", "error");

      return;
    }

    setVoiceCommands(
      (voiceCommands || []).map((cmd) =>
        cmd.id === id
          ? {
              ...cmd,
              phrase: trimmedPhrase,
              matchingMode,
              actions: tempActions.map((a) => ({ ...a })),
            }
          : cmd,
      ),
    );
    setEditingCommandId(null);
  };

  return (
    <section
      className="min-w-0 space-y-fluid-md text-start"
      dir="rtl"
      aria-labelledby="voice-commands-heading"
    >
      <div className="flex flex-col gap-fluid-xs rounded-xl border border-border-color/80 bg-bg-primary/50 p-fluid-sm @xl/settings-card:flex-row @xl/settings-card:items-center @xl/settings-card:justify-between">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
          <h2 id="voice-commands-heading" className="heading-panel">
            دستورات صوتی
          </h2>
          <span className="rounded-md border border-border-color bg-bg-primary px-2 py-1 text-xs font-medium tabular-nums text-text-secondary">
            {(voiceCommands || []).length} ثبت‌شده
          </span>
        </div>
        <button
          type="button"
          onClick={handleAddCommand}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent3 px-4 py-2 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:w-auto"
        >
          <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
          <span>دستور جدید</span>
        </button>
      </div>

      {isAndroidNative && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main/60 p-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-text-secondary">
            <Smartphone className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <span>مدل‌های صوتی آفلاین Vosk و سرویس گوش‌دادن همیشگی در بخش اندروید قرار دارند.</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveSettingsTab("android")}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border-color bg-card-bg-solid px-3 text-xs font-semibold text-text-primary transition-colors hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
          >
            <span>رفتن به تنظیمات اپ اندروید</span>
            <ChevronLeft className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}

      <VoiceTranscriptOverlay isListening={isListening} voiceTranscript={voiceTranscript} />

      <div className="space-y-fluid-sm">
        <AnimatePresence initial={false}>
          {(!voiceCommands || voiceCommands.length === 0) && (
            <Effect
              key="voice-empty-state"
              fade
              blur={{ initialBlur: 5, blur: 0 }}
              slide={{ direction: "up", offset: 6 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="text-center py-fluid-lg px-fluid-md bg-card-bg-solid border border-dashed border-border-color rounded-2xl space-y-fluid-unit"
            >
              <p className="text-xs font-medium text-text-secondary">فرمانی ثبت نشده است</p>
              <p className="text-xs leading-5 text-text-muted">
                عبارتی را که می‌خواهید بگویید وارد کنید و عملکرد آن را مشخص کنید.
              </p>
            </Effect>
          )}

          {(voiceCommands || []).map((cmd) =>
            editingCommandId === cmd.id ? (
              <VoiceCommandEditCard
                key={cmd.id}
                newCommandPhrase={newCommandPhrase}
                setNewCommandPhrase={setNewCommandPhrase}
                matchingMode={matchingMode}
                setMatchingMode={setMatchingMode}
                tempActions={tempActions}
                setTempActions={setTempActions}
                onSave={() => handleSaveCommand(cmd.id)}
                onCancel={() => setEditingCommandId(null)}
                segments={segments}
                macros={macros}
              />
            ) : (
              <VoiceCommandViewCard
                key={cmd.id}
                cmd={cmd}
                onEditStart={() => {
                  setEditingCommandId(cmd.id);
                  setNewCommandPhrase(cmd.phrase);
                  setMatchingMode(cmd.matchingMode ?? "semantic");
                  setTempActions(cmd.actions.map((a) => ({ ...a })));
                }}
                onDelete={() => handleDeleteCommand(cmd.id)}
              />
            ),
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
