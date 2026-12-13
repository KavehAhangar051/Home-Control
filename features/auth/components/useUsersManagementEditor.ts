import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { useIoTStore } from "@/features/iot";
import { getUserDisplayName, validatePasswordStrength } from "../core/permissions";
import { useAuthStore } from "../hooks/useAuthStore";
import type { AuthUser } from "../types";
import type { UserDraftState } from "./UsersManagementPermissionsForm";

export interface UsersManagementEditorState {
  draft: UserDraftState | null;
  setDraft: Dispatch<SetStateAction<UserDraftState | null>>;
  isSavingUser: boolean;
  showResetPassword: boolean;
  setShowResetPassword: Dispatch<SetStateAction<boolean>>;
  resetPasswordValue: string;
  setResetPasswordValue: Dispatch<SetStateAction<string>>;
  resetPasswordError: string;
  setResetPasswordError: Dispatch<SetStateAction<string>>;
  isResettingPassword: boolean;
  handleSaveDraft: () => Promise<void>;
  handleResetPassword: () => Promise<void>;
  handleDeleteUser: () => Promise<void>;
}

interface UseUsersManagementEditorOptions {
  user: AuthUser | null;
  onDeleted: (displayName: string) => void;
}

function toDraftState(user: AuthUser): UserDraftState {
  return {
    displayName: user.profile.displayName || getUserDisplayName(user),
    role: user.role === "manager" ? "manager" : "member",
    status: user.status,
    permissions: {
      allowedViews: [...user.permissions.allowedViews],
      deviceAccess: {
        mode: user.permissions.deviceAccess.mode,
        groups: [...user.permissions.deviceAccess.groups],
        segmentIds: [...user.permissions.deviceAccess.segmentIds],
        compositeDeviceIds: [...user.permissions.deviceAccess.compositeDeviceIds],
      },
      canControlOutputs: user.permissions.canControlOutputs,
      canExecuteMacros: user.permissions.canExecuteMacros,
      canUseVoiceCommands: user.permissions.canUseVoiceCommands,
      canEditHardwareConfig: user.permissions.canEditHardwareConfig,
    },
  };
}

export function useUsersManagementEditor({
  user,
  onDeleted,
}: UseUsersManagementEditorOptions): UsersManagementEditorState {
  const updateUser = useAuthStore((state) => state.updateUser);
  const deleteUser = useAuthStore((state) => state.deleteUser);
  const resetUserPassword = useAuthStore((state) => state.resetUserPassword);
  const loadAuditLogs = useAuthStore((state) => state.loadAuditLogs);
  const showToast = useIoTStore((state) => state.showToast);

  const [draft, setDraft] = useState<UserDraftState | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  useEffect(() => {
    if (!user || user.role === "owner") {
      setDraft(null);
      setShowResetPassword(false);
      setResetPasswordValue("");
      setResetPasswordError("");

      return;
    }

    setDraft(toDraftState(user));
    setShowResetPassword(false);
    setResetPasswordValue("");
    setResetPasswordError("");
  }, [user]);

  const handleSaveDraft = async () => {
    if (!user || user.role === "owner" || !draft) return;
    const cleanDisplayName = draft.displayName.trim();

    if (!cleanDisplayName) {
      showToast("نام نمایشی نمی‌تواند خالی باشد.", "error");

      return;
    }

    setIsSavingUser(true);

    const result = await updateUser({
      target: "user",
      userId: user.id,
      input: {
        displayName: cleanDisplayName,
        role: draft.role,
        status: draft.status,
        permissions: draft.permissions,
      },
    });

    setIsSavingUser(false);

    if (!result.ok) {
      showToast(
        result.error || "ذخیره دسترسی‌ها انجام نشد. اتصال به سرور را بررسی کنید و دوباره تلاش کنید.",
        "error",
      );

      return;
    }

    showToast(`دسترسی‌های «${cleanDisplayName}» ذخیره شد.`, "success");
    void loadAuditLogs();
  };

  const handleResetPassword = async () => {
    if (!user || user.role === "owner") return;
    setResetPasswordError("");
    const passwordError = validatePasswordStrength(resetPasswordValue);

    if (passwordError) {
      setResetPasswordError(passwordError);

      return;
    }

    setIsResettingPassword(true);
    const result = await resetUserPassword(user.id, resetPasswordValue);
    setIsResettingPassword(false);

    if (!result.ok) {
      setResetPasswordError(result.error || "بازنشانی رمز عبور ناموفق بود.");

      return;
    }

    setResetPasswordValue("");
    setShowResetPassword(false);
    showToast("رمز عبور جدید برای کاربر ثبت شد.", "success");
    void loadAuditLogs();
  };

  const handleDeleteUser = async () => {
    if (!user || user.role === "owner") return;
    const displayName = getUserDisplayName(user);
    const result = await deleteUser(user.id);

    if (!result.ok) {
      showToast(result.error || "حذف کاربر ناموفق بود.", "error");

      return;
    }

    onDeleted(displayName);
  };

  return {
    draft,
    setDraft,
    isSavingUser,
    showResetPassword,
    setShowResetPassword,
    resetPasswordValue,
    setResetPasswordValue,
    resetPasswordError,
    setResetPasswordError,
    isResettingPassword,
    handleSaveDraft,
    handleResetPassword,
    handleDeleteUser,
  };
}
