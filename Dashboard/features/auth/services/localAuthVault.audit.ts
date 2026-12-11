import type { AuditLogEntry, AuthActionResult } from "../types";
import { appendAuditEntry, authenticateCaller, readVault, writeVault } from "./localAuthVault.core";
import type { VaultRuntimeContext } from "./localAuthVault.types";

export async function getAuditLogs(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
): Promise<AuthActionResult<AuditLogEntry[]>> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) {
    return { ok: false, error: "نشست کاربری معتبر نیست." };
  }

  if (caller.user.role !== "owner") {
    return { ok: false, error: "فقط رئیس سامانه می‌تواند گزارش فعالیت‌ها را مشاهده کند." };
  }

  return { ok: true, data: [...doc.auditLogs] };
}

export async function appendActivityEvent(
  ctx: VaultRuntimeContext,
  token: string | null | undefined,
  action: "device.pin_updated" | "device.macro_executed" | "access.denied",
  target: string,
  allowed: boolean,
  detail: string,
): Promise<void> {
  const doc = readVault(ctx);
  const caller = await authenticateCaller(ctx, token, doc);

  if (!caller) return;

  appendAuditEntry(doc, caller.user, action, target, allowed, detail);
  writeVault(ctx, doc);
}
