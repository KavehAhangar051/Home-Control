export {
  hashPassword,
  verifyPassword,
  generateSecureToken,
  sha256Hex,
  constantTimeEqualBytes,
} from "./core/crypto";

export {
  ALL_WORKSPACE_ACCESS_VIEWS,
  canAccessWorkspaceView,
  canControlPinForUser,
  canExecuteMacroForUser,
  createDefaultPermissionsForRole,
  createOwnerPermissions,
  filterVisibleGroupsForUser,
  getRoleDisplayLabel,
  getUserDisplayName,
  isOwnerUser,
  normalizeUserPermissions,
  normalizeUsername,
  validatePasswordStrength,
  validateUsername,
} from "./core/permissions";

export { LocalAuthVault } from "./services/localAuthVault";

export {
  clearPendingLocalMigrationConfig,
  type LocalMigrationSummary,
  type PendingLocalMigrationConfig,
  readPendingLocalMigrationConfig,
  serializePendingMigrationBackup,
  summarizeLocalMigrationConfig,
} from "./services/localMigrationConfig";

export { useAuthStore } from "./hooks/useAuthStore";

export {
  createSharedPersonalization,
  deleteSharedPersonalization,
  fetchSharedPersonalization,
  listSharedPersonalizations,
} from "./services/authClient";

export { useUserPreferencesSync } from "./hooks/useUserPreferencesSync";

export { AuthGate } from "./components/AuthGate";

export { UsersManagementWorkspace } from "./components/UsersManagementWorkspace";

export type {
  AuditEventAction,
  AuditLogEntry,
  AuthActionResult,
  AuthBackendKind,
  AuthOfflineReason,
  AuthSession,
  AuthStatusSnapshot,
  AuthUser,
  BootstrapOwnerInput,
  CreateUserInput,
  DeviceAccessMode,
  DeviceAccessPolicy,
  LoginInput,
  UpdateOwnProfileInput,
  UpdateUserInput,
  UserAccountProfile,
  UserAccountStatus,
  UserPermissions,
  UserPreferencesSnapshot,
  SharedPersonalizationRecord,
  SharedPersonalizationSnapshot,
  SharedPersonalizationSummary,
  UserRole,
  WorkspaceAccessView,
} from "./types";
