export async function fetchLatestOtaRelease(_signal?: AbortSignal): Promise<{ version: string } | null> {
  return null;
}
export function normalizeLegacyDashboardVersion(version?: string): string {
  return (version || "1.54.0").replace(/^dashboard-v|^v/, "");
}
export default { fetchLatestOtaRelease, normalizeLegacyDashboardVersion };
