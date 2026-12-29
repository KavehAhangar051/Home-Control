"use client";

import { useCallback, useRef } from "react";

export type Messages = Record<string, string>;

type MessageResolver<T extends Messages> = (
  key: keyof T & string,
  values?: Record<string, string | number>,
) => string;

const LEGACY_MESSAGES: Record<string, string> = {
  "common.save": "ذخیره",
  "common.cancel": "انصراف",
  "common.delete": "حذف",
  "common.close": "بستن",
  "common.retry": "تلاش مجدد",
  "common.loading": "در حال بارگذاری...",
};

const PLACEHOLDER_REGEX = /\{(\w+)\}/g;

function shallowEqualRecord(
  a: Record<string, string | undefined> | undefined,
  b: Record<string, string | undefined> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

/**
 * Resolves a component's strings: instance labels first, then English defaults.
 * The zero-argument overload preserves the original shared-message API.
 */
export function useMessages(): (key: string, fallback?: string) => string;
export function useMessages<T extends Messages>(
  namespace: string,
  defaults: T,
  labels?: Partial<T>,
): MessageResolver<T>;
export function useMessages<T extends Messages = Messages>(
  _namespace?: string,
  defaults?: T,
  labels?: Partial<T>,
): MessageResolver<T> | ((key: string, fallback?: string) => string) {
  const stableLabelsRef = useRef<Partial<T> | undefined>(labels);
  if (!shallowEqualRecord(stableLabelsRef.current, labels)) {
    stableLabelsRef.current = labels;
  }
  const stableLabels = stableLabelsRef.current;

  const resolve = useCallback(
    (key: string, valuesOrFallback?: string | Record<string, string | number>) => {
      if (!defaults) {
        return LEGACY_MESSAGES[key] ??
          (typeof valuesOrFallback === "string" ? valuesOrFallback : key);
      }

      const typedKey = key as keyof T & string;
      const template = stableLabels?.[typedKey] ?? defaults[typedKey];
      if (
        !valuesOrFallback ||
        typeof valuesOrFallback === "string" ||
        !template ||
        !template.includes("{")
      ) {
        return template ?? key;
      }

      return template.replace(PLACEHOLDER_REGEX, (match, name: string) => {
        const value = valuesOrFallback[name];
        return value === undefined ? match : String(value);
      });
    },
    [defaults, stableLabels],
  );

  return resolve as MessageResolver<T> | ((key: string, fallback?: string) => string);
}
