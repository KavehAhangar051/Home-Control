"use client";

import { Layers3, Palette } from "lucide-react";
import { Activity, useState } from "react";
import { Button } from "@/components/ui/button";
import GroupPersonalizationSection from "./GroupPersonalizationSection";
import SegmentPersonalizationSection from "./SegmentPersonalizationSection";

type PersonalizationMode = "segment" | "group";

export default function SegmentPersonalizationWorkspace() {
  const [mode, setMode] = useState<PersonalizationMode>("segment");

  return (
    <div className="space-y-5">
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">نوع شخصی‌سازی</legend>
        <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={mode === "segment" ? "default" : "outline"}
          onClick={() => setMode("segment")}
          aria-pressed={mode === "segment"}
          className="min-h-10 gap-2 text-xs"
        >
          <Palette className="size-3.5" aria-hidden="true" />
          شخصی‌سازی قطعه
        </Button>
        <Button
          type="button"
          variant={mode === "group" ? "default" : "outline"}
          onClick={() => setMode("group")}
          aria-pressed={mode === "group"}
          className="min-h-10 gap-2 text-xs"
        >
          <Layers3 className="size-3.5" aria-hidden="true" />
          شخصی‌سازی گروه
        </Button>
        </div>
      </fieldset>

      <Activity mode={mode === "segment" ? "visible" : "hidden"}>
        <SegmentPersonalizationSection />
      </Activity>
      <Activity mode={mode === "group" ? "visible" : "hidden"}>
        <GroupPersonalizationSection />
      </Activity>
    </div>
  );
}
