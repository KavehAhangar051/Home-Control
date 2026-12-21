"use client";
import { useCallback, useRef, useState } from "react";

export interface SliderOptions {
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  defaultValue?: number;
  onChange?: (value: number) => void;
  onCommit?: (value: number) => void;
  disabled?: boolean;
  rtl?: boolean;
}

export function snapSliderValue(value: number, min = 0, max = 100, step = 1): number {
  const clamped = Math.max(min, Math.min(max, value));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
}

export function useSlider(options: SliderOptions = {}) {
  const {
    min = 0,
    max = 100,
    step = 1,
    value: controlled,
    defaultValue = min,
    onChange,
    onCommit,
    disabled = false,
  } = options;
  const [internal, setInternal] = useState(defaultValue);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const value = controlled ?? internal;

  const setValue = useCallback(
    (next: number) => {
      const snapped = snapSliderValue(next, min, max, step);
      if (controlled === undefined) setInternal(snapped);
      onChange?.(snapped);
      return snapped;
    },
    [controlled, min, max, step, onChange],
  );

  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;

  return {
    value,
    percent,
    dragging,
    setDragging,
    setValue,
    commitValue: (v: number) => onCommit?.(v),
    trackRef,
    disabled,
  };
}
