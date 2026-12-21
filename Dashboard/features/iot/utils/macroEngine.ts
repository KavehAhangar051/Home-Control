export function validateConditionEntry(entry: unknown): boolean {
  return Boolean(entry && typeof entry === "object");
}
