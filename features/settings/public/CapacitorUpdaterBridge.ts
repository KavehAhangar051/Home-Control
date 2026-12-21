export function getCapacitorUpdater() {
  return null;
}
export async function checkForOtaUpdate(): Promise<{ available: boolean; version?: string }> {
  return { available: false };
}
export async function installOtaUpdate(): Promise<boolean> {
  return false;
}
export default { getCapacitorUpdater, checkForOtaUpdate, installOtaUpdate };
