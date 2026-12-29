"use client";

import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { PlatformHeading } from "../PlatformSettingsUI";
import VoiceCommandsEditor from "./VoiceCommandsEditor";
import VoiceControlCard from "./VoiceControlCard";

/**
 * تب یکپارچهٔ «دستیار هوش مصنوعی» در تنظیمات: وضعیت موتور آفلاین و مدیریت دستورهای صوتی.
 */
export default function VoiceAssistantSection() {
  return (
    <div
      dir="rtl"
      className="min-w-0 space-y-fluid-lg wrap-anywhere text-start @max-[20rem]/settings-card:[&_button]:min-w-0 @max-[20rem]/settings-card:[&_button]:whitespace-normal"
    >
      <section aria-labelledby="ai-assistant-engine-heading" className="min-w-0 space-y-fluid-sm">
        <PlatformHeading as="h2" id="ai-assistant-engine-heading" icon={Mic}>
          دستیار هوش مصنوعی
        </PlatformHeading>
        <VoiceControlCard />
      </section>

      <section
        aria-labelledby="ai-assistant-commands-heading"
        className="min-w-0 space-y-fluid-sm border-t border-border-color pt-fluid-md"
      >
        <VoiceCommandsEditor />
      </section>
    </div>
  );
}
