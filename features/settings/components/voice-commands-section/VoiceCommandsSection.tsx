import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import { useBridgeAuthUser, useIoTStore, validateVoiceCommandPhrase } from "@/features/iot";
import { canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { EASE_OUT } from "@/lib/ease";
import { SpeechModelManager } from "./SpeechModelManager";
import { VoiceCommandEditCard, VoiceCommandViewCard } from "./VoiceCommandCard";
import { VoiceTranscriptOverlay } from "./VoiceTranscriptOverlay";
import { createActionRow, type VoiceActionRow } from "./voiceActions";

export default function VoiceCommandsSection() {
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);
  const voiceCommands = useIoTStore((s) => s.voiceCommands);
  const setVoiceCommands = useIoTStore((s) => s.setVoiceCommands);
  const segments = useIoTStore((s) => s.segments);
  const macros = useIoTStore((s) => s.macros);
  const isListening = useIoTStore((s) => s.isListening);
  const voiceTranscript = useIoTStore((s) => s.voiceTranscript);
  const showToast = useIoTStore((s) => s.showToast);
  const [editingCommandId, setEditingCommandId] = useState<string | null>(null);
  const [newCommandPhrase, setNewCommandPhrase] = useState("");
  const [matchingMode, setMatchingMode] = useState<"semantic" | "exact">("semantic");

  const [tempActions, setTempActions] = useState<VoiceActionRow[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);

  const commands = draftId
    ? [
        { id: draftId, phrase: "", actions: [], matchingMode: "semantic" as const },
        ...voiceCommands,
      ]
    : voiceCommands;

  const handleAddCommand = () => {
    const id = `voice_${Date.now()}`;
    setDraftId(id);
    setEditingCommandId(id);
    setNewCommandPhrase("");
    setMatchingMode("semantic");
    setTempActions([]);
  };

  const handleDeleteCommand = (id: string) => {
    setVoiceCommands((current) => current.filter((cmd) => cmd.id !== id));

    if (editingCommandId === id) setEditingCommandId(null);
  };

  const handleSaveCommand = (id: string) => {
    const trimmedPhrase = newCommandPhrase.trim();

    const phraseError = validateVoiceCommandPhrase(
      trimmedPhrase,
      voiceCommands,
      draftId === id ? null : id,
    );

    if (phraseError === "duplicate") {
      showToast("این عبارت قبلاً برای فرمان دیگری ثبت شده است. عبارت دیگری بنویس.", "error");

      return;
    }

    if (phraseError === "empty") {
      showToast("عبارت فرمان صوتی را وارد کن.", "error");

      return;
    }

    if (!tempActions.length) {
      showToast("دست‌کم یک عملیات برای فرمان اضافه کن.", "error");

      return;
    }

    const saved = {
      id,
      phrase: trimmedPhrase,
      matchingMode,
      actions: tempActions.map(({ action }) => ({ ...action })),
    };

    setVoiceCommands((current) =>
      draftId === id
        ? [...current, saved]
        : current.map((cmd) => (cmd.id === id ? { ...cmd, ...saved } : cmd)),
    );
    setDraftId(null);
    setEditingCommandId(null);
  };

  return (
    <section
      className="min-w-0 space-y-fluid-md text-start"
      dir="rtl"
      aria-labelledby="voice-commands-heading"
    >
      <h2 id="voice-commands-heading" className="heading-panel">
        دستورات صوتی
      </h2>
      {isAndroidNative && canUseVoice && <SpeechModelManager />}
      <div className="min-w-0 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="heading-item">فرمان‌های من</h3>
            <span className="rounded-md border border-border-color bg-bg-primary px-2 py-1 text-xs font-medium tabular-nums text-text-secondary">
              {(voiceCommands || []).length} ثبت‌شده
            </span>
          </div>
          <button
            type="button"
            disabled={Boolean(editingCommandId)}
            onClick={handleAddCommand}
            className="inline-flex min-h-11 disabled:opacity-50 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent3 px-4 py-2 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:w-auto"
          >
            <Plus className="size-3.5" strokeWidth={2} aria-hidden="true" />
            <span>فرمان جدید</span>
          </button>
        </div>

        <p className="text-xs leading-6 text-text-secondary">
          برنامه فرمان‌هایی مثل «لامپ آشپزخانه را روشن کن» را از روی نام قطعه می‌فهمد و نیازی به ثبت
          آن‌ها نیست. اینجا برای عبارت‌های کوتاه یا سفارشی مثل «حالت شب» یک یا چند عملیات تعریف کن.
        </p>
      </div>

      <VoiceTranscriptOverlay isListening={isListening} voiceTranscript={voiceTranscript} />

      <div className="space-y-fluid-sm">
        <AnimatePresence initial={false}>
          {commands.length === 0 && (
            <Effect
              key="voice-empty-state"
              fade
              slide={{ direction: "up", offset: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="text-center py-fluid-lg px-fluid-md bg-card-bg-solid border border-dashed border-border-color rounded-2xl space-y-fluid-unit"
            >
              <p className="text-xs font-medium text-text-secondary">هنوز فرمان سفارشی ندارید</p>
            </Effect>
          )}

          {commands.map((cmd) =>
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
                onCancel={() => {
                  setDraftId(null);
                  setEditingCommandId(null);
                }}
                segments={segments}
                macros={macros}
              />
            ) : (
              <VoiceCommandViewCard
                key={cmd.id}
                cmd={cmd}
                segments={segments}
                macros={macros}
                onEditStart={() => {
                  setDraftId(null);
                  setEditingCommandId(cmd.id);
                  setNewCommandPhrase(cmd.phrase);
                  setMatchingMode(cmd.matchingMode ?? "semantic");
                  setTempActions(cmd.actions.map(createActionRow));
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
