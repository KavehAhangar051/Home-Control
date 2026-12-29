/**
 * @file features/iot/services/cloudflare/mappers/cloudflareMapperTypes.ts
 * @description Cloudflare serialized config and raw payload types.
 */

import type {
  EspConfig,
} from "@/features/iot/services/config/types";


export type LegacyAutomationRecord = NonNullable<EspConfig["automations"]>[number] & {
  targetPin?: string;
  actionOn?: boolean;
};

export interface CloudflareSerializedConfig extends Omit<EspConfig, "segments"> {
  segments_definition: EspConfig["segments"];
}

export type CloudflareRawPayload = Partial<Omit<EspConfig, "automations">> & {
  segments_definition?: EspConfig["segments"];
  automations?: LegacyAutomationRecord[];
};

/**
 * Returns the canonical group name for a segment group string,
 * defining away empty/missing group special cases.
 */
