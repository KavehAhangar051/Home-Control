"use client";

import type React from "react";
import { Frame } from "@/components/ui/dashboard-direct-icons";
import type { EasySetupFrame } from "../model/easySetupTypes";
import { getFrameColorMeta, getFrameLineStyleClass } from "../model/easySetupWorkspaceMeta";

interface SystemGraphFramesLayerProps {
  frames: readonly EasySetupFrame[];
  selectedFrameId: string | null;
  isLocked: boolean;
  onStartFrameDrag: (frame: EasySetupFrame, e: React.PointerEvent<HTMLButtonElement>) => void;
  onStartFrameResize: (frame: EasySetupFrame, e: React.PointerEvent<HTMLButtonElement>) => void;
}

export function SystemGraphFramesLayer({
  frames,
  selectedFrameId,
  isLocked,
  onStartFrameDrag,
  onStartFrameResize,
}: SystemGraphFramesLayerProps) {
  return (
    <>
      {frames.map((frame) => {
        const colorMeta = getFrameColorMeta(frame.color);
        const lineClass = getFrameLineStyleClass(frame.lineStyle);
        const isSelected = selectedFrameId === frame.id;

        return (
          <div
            key={frame.id}
            dir="rtl"
            data-testid={`easy-setup-frame-${frame.id}`}
            style={{
              left: frame.x,
              top: frame.y,
              width: frame.width,
              height: frame.height,
            }}
            className={`pointer-events-none absolute rounded-2xl border-2 ${lineClass} ${colorMeta.border} ${colorMeta.background} ${
              isSelected ? "ring-2 ring-accent3/40" : ""
            }`}
          >
            <button
              type="button"
              data-block-interactive="true"
              aria-label={`جابه‌جایی ${frame.title}`}
              title={`جابه‌جایی کادر ${frame.title}`}
              onPointerDown={(e) => onStartFrameDrag(frame, e)}
              className={`pointer-events-auto absolute -top-7 right-2 flex max-w-[90%] cursor-move items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold shadow-xs ${colorMeta.badge}`}
            >
              <Frame className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{frame.title}</span>
            </button>

            {frame.note && (
              <div
                title={frame.note}
                className="absolute right-3 bottom-2 left-8 truncate text-xs font-medium text-text-muted"
              >
                {frame.note}
              </div>
            )}

            {!isLocked && (
              <button
                type="button"
                data-block-interactive="true"
                aria-label={`تغییر اندازه کادر ${frame.title}`}
                onPointerDown={(e) => onStartFrameResize(frame, e)}
                className="pointer-events-auto absolute right-1.5 bottom-1.5 size-4 cursor-nwse-resize rounded-sm border border-border-color bg-card-bg-solid/90 shadow-xs hover:border-accent3"
              />
            )}
          </div>
        );
      })}
    </>
  );
}

