export function formatPackageSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;

  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;

  return `${bytes} بایت`;
}
