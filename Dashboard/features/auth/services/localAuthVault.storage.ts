import type { AuthVaultStorage } from "./localAuthVault.types";

export const defaultBrowserStorage: AuthVaultStorage = {
  getItem: (key) => {
    if (typeof window === "undefined") return null;

    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    if (typeof window === "undefined") return;

    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors in restricted environments.
    }
  },
};
