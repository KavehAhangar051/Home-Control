export type CommandOrigin =
  | "user"
  | "voice"
  | "automation"
  | "macro"
  | "schedule"
  | "system"
  | "ai"
  | "external";

export interface PendingHardwareConfirmation {
  id: string;
  title: string;
  description: string;
  origin: CommandOrigin;
  pin?: number;
  targetState?: string | number | boolean;
  createdAt: number;
  expiresAt?: number;
}

export interface ConfirmationQueueSnapshot {
  pending: PendingHardwareConfirmation[];
  notice: string | null;
}
