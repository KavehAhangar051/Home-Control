"use client";
import { Lightbulb, Play, Square } from "lucide-react";
import {
  FLASHER_EFFECT_META,
  startFlasher,
  stopFlasher,
  updateFlasherConfig,
  useLightingEngineSnapshot,
} from "../index";

export default function LightingWorkspace() {
  const snap = useLightingEngineSnapshot();

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-center justify-between rounded-2xl border border-border-color bg-card-bg p-5">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border border-border-color bg-secondary">
            <Lightbulb className="size-5 text-text-primary" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-text-primary">موتور افکت روشنایی</h2>
            <p className="text-xs text-text-muted">شبیه‌سازی محلی الگوهای نورپردازی</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (snap.running ? stopFlasher() : startFlasher())}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
        >
          {snap.running ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
          <span>{snap.running ? "توقف" : "شروع"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.values(FLASHER_EFFECT_META).map((effect) => {
          const active = snap.effect === effect.id;
          return (
            <button
              key={effect.id}
              type="button"
              onClick={() => updateFlasherConfig({ effect: effect.id })}
              className={`rounded-2xl border p-4 text-right transition-colors ${
                active
                  ? "border-accent3/50 bg-accent3/10"
                  : "border-border-color bg-card-bg hover:bg-card-hover-bg"
              }`}
            >
              <div className="text-sm font-semibold text-text-primary">{effect.label}</div>
              <div className="mt-1 text-xs text-text-muted">{effect.description}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
