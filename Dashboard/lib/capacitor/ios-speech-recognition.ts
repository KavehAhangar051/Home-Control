// Phase 8B: iOS speech recognition was removed. This module only re-exports the non-voice
// runtime check because features/auth/hooks/useBackgroundNotifications.ts imports it by this path.
export { isIosNativeRuntime } from "./ios-runtime";
