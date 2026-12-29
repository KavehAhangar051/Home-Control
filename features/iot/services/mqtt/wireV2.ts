/**
 * @file features/iot/services/mqtt/wireV2.ts
 * @description Public entry point for the Achaemenid Wire v2 binary codec.
 * Re-exports shared constants, encoders, decoders and types behind one
 * stable import path.
 */

export { decodeV2UplinkFrame, isV2UplinkOpcode } from "./wireV2/wireV2Decode";
export {
  encodeV2AdcCfg,
  encodeV2AdcRead,
  encodeV2BatchSet,
  encodeV2PinSet,
  encodeV2PwmSet,
  encodeV2SegDel,
  encodeV2SegmentType,
  encodeV2SegUpsert,
} from "./wireV2/wireV2Encode";
export {
  V2_PING_FRAME,
  V2_PIN_ID_STRINGS,
  V2_PRESENCE_OFF_FRAME,
  V2_PRESENCE_ON_FRAME,
  V2_SYNC_REQ_FRAME,
} from "./wireV2/wireV2Primitives";
export type { DecodedV2Uplink, V2PinOrigin } from "./wireV2/wireV2Types";
