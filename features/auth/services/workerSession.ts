import * as v from "valibot";
import { ALL_WORKSPACE_ACCESS_VIEWS } from "../core/permissions";
import type { AuthSession, AuthUser } from "../types";

const identity = v.pipe(v.string(), v.trim(), v.nonEmpty());

const userSchema = v.object({
  id: identity,
  username: identity,
  role: v.picklist(["owner", "manager", "member"]),
  status: v.picklist(["active", "suspended"]),
  profile: v.object({
    firstName: v.string(),
    lastName: v.string(),
    displayName: v.string(),
    age: v.nullable(v.number()),
    gender: v.picklist(["", "female", "male", "non-binary", "prefer-not-to-say"]),
    avatarDataUrl: v.nullable(v.string()),
  }),
  permissions: v.object({
    allowedViews: v.array(v.picklist(ALL_WORKSPACE_ACCESS_VIEWS)),
    deviceAccess: v.object({
      mode: v.picklist(["all", "allowlist", "denylist"]),
      groups: v.array(v.string()),
      segmentIds: v.array(v.string()),
      compositeDeviceIds: v.array(v.string()),
    }),
    canControlOutputs: v.boolean(),
    canExecuteMacros: v.boolean(),
    canUseVoiceCommands: v.boolean(),
    canEditHardwareConfig: v.boolean(),
  }),
  createdAt: v.number(),
  updatedAt: v.number(),
  lastLoginAt: v.nullable(v.number()),
});

const loginSchema = v.object({
  accessToken: v.pipe(identity, v.maxLength(4096), v.regex(/^\S+$/)),
  expiresAt: v.pipe(v.number(), v.safeInteger()),
  user: userSchema,
});

export async function readWorkerSession(response: Response): Promise<AuthSession | null> {
  const result = v.safeParse(loginSchema, await response.json());

  if (
    !result.success ||
    result.output.user.status !== "active" ||
    result.output.expiresAt <= Date.now()
  ) {
    return null;
  }

  return { ...result.output, backend: "cloudflare" };
}

const principalSchema = v.object({
  user: userSchema,
  expiresAt: v.optional(v.pipe(v.number(), v.safeInteger())),
});

export interface WorkerPrincipalSnapshot {
  user: AuthUser;
  expiresAt?: number | undefined;
}

export async function readWorkerPrincipal(
  response: Response,
): Promise<WorkerPrincipalSnapshot | null> {
  const result = v.safeParse(principalSchema, await response.json());

  return result.success ? result.output : null;
}
