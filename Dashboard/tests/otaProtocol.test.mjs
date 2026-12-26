import assert from "node:assert/strict";
import test from "node:test";
import {
  GENERATED_MQTT_OPCODES,
  GENERATED_PROTOCOL_BOUNDS,
  GENERATED_PROTOCOL_SIZES,
} from "../features/iot/services/mqtt/protocol.generated.ts";
import {
  buildOtaAbortFrame,
  buildOtaBeginFrame,
  buildOtaChunkFrame,
  buildOtaFinishFrame,
  OTA_BEGIN_FRAME_SIZE,
  OTA_CHUNK_HEADER_SIZE,
  OTA_MAX_CHUNK_BYTES,
  OTA_OPCODES,
  parseSha256Hex,
} from "../features/settings/services/ota/otaFrames.ts";

test("OTA frame constants stay synchronized with generated binary protocol", () => {
  assert.equal(OTA_OPCODES.BEGIN, GENERATED_MQTT_OPCODES.OTA_BEGIN);
  assert.equal(OTA_OPCODES.CHUNK, GENERATED_MQTT_OPCODES.OTA_CHUNK);
  assert.equal(OTA_OPCODES.FINISH, GENERATED_MQTT_OPCODES.OTA_FINISH);
  assert.equal(OTA_OPCODES.ABORT, GENERATED_MQTT_OPCODES.OTA_ABORT);
  assert.equal(OTA_BEGIN_FRAME_SIZE, GENERATED_PROTOCOL_SIZES.OTA_BEGIN_FRAME_SIZE);
  assert.equal(OTA_CHUNK_HEADER_SIZE, GENERATED_PROTOCOL_SIZES.OTA_CHUNK_HEADER_SIZE);
  assert.equal(OTA_MAX_CHUNK_BYTES, GENERATED_PROTOCOL_BOUNDS.MAX_OTA_CHUNK_BYTES);
});

test("parseSha256Hex validates exact 64-char hex digest", () => {
  const validHex = "ab".repeat(32);
  const parsed = parseSha256Hex(validHex);
  assert.ok(parsed);
  assert.equal(parsed.length, 32);
  assert.equal(parsed[0], 0xab);
  assert.equal(parsed[31], 0xab);

  assert.equal(parseSha256Hex("abcd"), null);
  assert.equal(parseSha256Hex("zz".repeat(32)), null);
});

test("OTA binary frames match LocalWsOtaManager.cpp layout byte-for-byte", () => {
  const sha = parseSha256Hex("01".repeat(32));
  assert.ok(sha);

  const begin = buildOtaBeginFrame(1665584, sha);
  assert.ok(begin);
  assert.equal(begin.length, 37);
  assert.equal(begin[0], 0x1e);
  assert.equal(new DataView(begin.buffer).getUint32(1, true), 1665584);
  assert.equal(begin[5], 0x01);
  assert.equal(begin[36], 0x01);

  const data = new Uint8Array([0xaa, 0xbb, 0xcc]);
  const chunk = buildOtaChunkFrame(2048, data);
  assert.ok(chunk);
  assert.equal(chunk.length, 10);
  assert.equal(chunk[0], 0x1f);
  assert.equal(new DataView(chunk.buffer).getUint32(1, true), 2048);
  assert.equal(new DataView(chunk.buffer).getUint16(5, true), 3);
  assert.deepEqual([...chunk.slice(7)], [0xaa, 0xbb, 0xcc]);

  assert.equal(buildOtaChunkFrame(0, new Uint8Array(4097)), null);
  assert.deepEqual([...buildOtaFinishFrame()], [0x20]);
  assert.deepEqual([...buildOtaAbortFrame()], [0x21]);
});
