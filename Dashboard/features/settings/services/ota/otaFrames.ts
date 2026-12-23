// Values mirror protocol/binary-protocol.schema.json (verified against protocol.generated.ts in tests/otaProtocol.test.mjs).
export const OTA_OPCODES = {
  BEGIN: 0x1e,
  CHUNK: 0x1f,
  FINISH: 0x20,
  ABORT: 0x21,
} as const;

export const OTA_BEGIN_FRAME_SIZE = 37;

export const OTA_CHUNK_HEADER_SIZE = 7;

export const OTA_MAX_CHUNK_BYTES = 4096;

export const OTA_DEFAULT_CHUNK_BYTES = 2048;

export function parseSha256Hex(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();

  if (clean.length !== 64 || !/^[0-9a-f]{64}$/.test(clean)) {
    return null;
  }

  const out = new Uint8Array(32);

  for (let i = 0; i < 32; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }

  return out;
}

export function buildOtaBeginFrame(totalSize: number, sha256Bytes: Uint8Array): Uint8Array | null {
  if (!Number.isInteger(totalSize) || totalSize <= 0 || sha256Bytes.length !== 32) {
    return null;
  }

  const buf = new Uint8Array(OTA_BEGIN_FRAME_SIZE);
  const view = new DataView(buf.buffer);

  buf[0] = OTA_OPCODES.BEGIN;
  view.setUint32(1, totalSize >>> 0, true);
  buf.set(sha256Bytes, 5);

  return buf;
}

export function buildOtaChunkFrame(offset: number, chunk: Uint8Array): Uint8Array | null {
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    chunk.length === 0 ||
    chunk.length > OTA_MAX_CHUNK_BYTES
  ) {
    return null;
  }

  const buf = new Uint8Array(OTA_CHUNK_HEADER_SIZE + chunk.length);
  const view = new DataView(buf.buffer);

  buf[0] = OTA_OPCODES.CHUNK;
  view.setUint32(1, offset >>> 0, true);
  view.setUint16(5, chunk.length & 0xffff, true);
  buf.set(chunk, OTA_CHUNK_HEADER_SIZE);

  return buf;
}

/**
 * Returns an independently owned `ArrayBuffer` containing a copy of `bytes`.
 *
 * `Uint8Array` views (including `subarray` slices and buffers typed as
 * `ArrayBufferLike`) cannot always be passed to `WebSocket.send` under strict
 * DOM typings. Copying into a fresh buffer makes the payload exactly the
 * frame bytes, with no shared or offset backing store leaking into the send.
 */
export function toOwnedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);

  return out;
}

export function buildOtaFinishFrame(): Uint8Array {
  return new Uint8Array([OTA_OPCODES.FINISH]);
}

export function buildOtaAbortFrame(): Uint8Array {
  return new Uint8Array([OTA_OPCODES.ABORT]);
}
