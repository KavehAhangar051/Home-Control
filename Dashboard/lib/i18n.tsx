"use client";

import { useCallback, useRef } from "react";

/**
 * A component's messages. Plain strings with `{name}` placeholders.
 * There are no plural forms: write messages that read correctly for any count.
 */
export type Messages = Record<string, string>;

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

  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];

    if (a[key] !== b[key]) return false;
  }

  return true;
}

/**
 * Resolves a component's strings: `labels` prop first, then English `defaults`.
 * The namespace parameter is retained for existing component call sites.
 */
export function useMessages<T extends Messages>(
  _namespace: string,
  defaults: T,
  labels?: Partial<T>,
) {
  const stableLabelsRef = useRef<Partial<T> | undefined>(labels);

  if (!shallowEqualRecord(stableLabelsRef.current, labels)) {
    stableLabelsRef.current = labels;
  }

  const stableLabels = stableLabelsRef.current;

  return useCallback(
    (key: keyof T & string, values?: Record<string, string | number>) => {
      const template = stableLabels?.[key] ?? defaults[key];

      if (!values || !template.includes("{")) return template;

      return template.replace(PLACEHOLDER_REGEX, (match, name: string) => {
        const value = values[name];

        return value === undefined ? match : String(value);
      });
    },
    [defaults, stableLabels],
  );
}
