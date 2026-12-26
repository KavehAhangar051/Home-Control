export interface StableActionEntry<T> {
  action: T;
  index: number;
  key: string;
}

/** Builds deterministic, unique React keys from action content, including duplicate actions. */
export function withStableActionEntries<T>(actions: readonly T[]): StableActionEntry<T>[] {
  const occurrenceBySignature = new Map<string, number>();

  return actions.map((action, index) => {
    const signature = JSON.stringify(action) ?? String(action);
    const occurrence = occurrenceBySignature.get(signature) ?? 0;
    occurrenceBySignature.set(signature, occurrence + 1);

    return {
      action,
      index,
      key: `${signature}:${occurrence}`,
    };
  });
}
