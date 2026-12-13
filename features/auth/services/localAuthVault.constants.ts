import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";

export const LOCAL_AUTH_VAULT_STORAGE_KEY: string = STORAGE_KEYS.AUTH_VAULT;
export const MAX_AUDIT_ENTRIES = 250;
export const MAX_SESSIONS_PER_USER = 16;
export const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;
export const BASE_LOCKOUT_MS = 30_000;
export const MAX_LOCKOUT_MS = 5 * 60 * 1000;
