import { readKvSync, writeKvSync } from "@/lib/localDb/indexedKv";
import type { AuthVaultStorage } from "./localAuthVault.types";

export const defaultBrowserStorage: AuthVaultStorage = {
  getItem: (key) => {
    if (typeof window === "undefined") return null;

    return readKvSync(key);
  },
  setItem: (key, value) => {
    if (typeof window === "undefined") return;

    return writeKvSync(key, value);
  },
};
