export function toggleStringItem<T extends string>(
  list: readonly T[],
  item: T,
  checked: boolean,
): T[] {
  if (checked) return list.includes(item) ? [...list] : [...list, item];

  return list.filter((entry) => entry !== item);
}
