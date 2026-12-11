/**
 * Local authentication vault: PBKDF2 credential storage, session management,
 * RBAC administration, and offline caching of Cloudflare-authenticated accounts.
 *
 * The implementation is split into focused modules (types, constants, parsing,
 * storage, session/audit core, auth flow, user administration, self-service,
 * remote-account caching); this barrel preserves the original `localAuthVault`
 * public API so existing imports keep working.
 */

export type { AuthVaultStorage } from "./localAuthVault.types";
export {
  defaultLocalAuthVault,
  getRemoteOfflineAuthVault,
  LocalAuthVault,
} from "./localAuthVault.vault";
