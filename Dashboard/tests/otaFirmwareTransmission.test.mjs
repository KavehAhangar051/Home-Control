import assert from "node:assert/strict";
import test from "node:test";
import { streamFirmwareOverLocalWs } from "../features/settings/services/ota/firmwareOtaService.ts";
import { OTA_OPCODES, toOwnedArrayBuffer } from "../features/settings/services/ota/otaFrames.ts";

test("toOwnedArrayBuffer copies bytes into an independent ArrayBuffer", () => {
  const source = new Uint8Array([1, 2, 3, 4, 5]);
  const owned = toOwnedArrayBuffer(source);

  assert.ok(owned instanceof ArrayBuffer);
  assert.equal(owned.byteLength, 5);
  assert.deepEqual([...new Uint8Array(owned)], [1, 2, 3, 4, 5]);

  source[0] = 0xff;
  assert.equal(new Uint8Array(owned)[0], 1, "mutating the source must not affect the owned copy");
  assert.notEqual(owned, source.buffer);
});

test("toOwnedArrayBuffer copies only the view window of a subarray", () => {
  const backing = new Uint8Array([9, 8, 7, 6, 5, 4]);
  const view = backing.subarray(2, 5);
  const owned = toOwnedArrayBuffer(view);

  assert.equal(owned.byteLength, 3);
  assert.deepEqual([...new Uint8Array(owned)], [7, 6, 5]);
});

test("toOwnedArrayBuffer handles empty input", () => {
  const owned = toOwnedArrayBuffer(new Uint8Array(0));

  assert.ok(owned instanceof ArrayBuffer);
  assert.equal(owned.byteLength, 0);
});

const SHA_HEX = "ab".repeat(32);

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.binaryType = "blob";
    this.sent = [];
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.();
    });
  }

  send(data) {
    if (!(data instanceof ArrayBuffer)) {
      throw new TypeError("send() payload must be an ArrayBuffer");
    }
    // Copy so later mutations cannot change what was "transmitted".
    this.sent.push(new Uint8Array(data.slice(0)));
    const frame = new Uint8Array(data);
    const opcode = frame[0];
    const stage =
      opcode === OTA_OPCODES.BEGIN
        ? "begin"
        : opcode === OTA_OPCODES.CHUNK
          ? "chunk"
          : opcode === OTA_OPCODES.FINISH
            ? "finish"
            : null;

    if (stage) {
      const offset =
        opcode === OTA_OPCODES.CHUNK ? new DataView(data).getUint32(1, true) : undefined;
      queueMicrotask(() => {
        this.onmessage?.({
          data: JSON.stringify({ type: "ota_ack", stage, ok: true, offset, chunkMax: 2048 }),
        });
      });
    }
  }

  close() {
    this.readyState = 3;
  }
}

function installFakeEnv() {
  FakeWebSocket.instances = [];
  const previousWindow = globalThis.window;
  const previousWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FakeWebSocket;
  globalThis.window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  return () => {
    globalThis.window = previousWindow;
    globalThis.WebSocket = previousWebSocket;
  };
}

test("streamFirmwareOverLocalWs transmits begin, chunk, and finish frames as owned buffers", async () => {
  const restore = installFakeEnv();
  try {
    const firmware = new Uint8Array(5000);
    for (let i = 0; i < firmware.length; i++) firmware[i] = i & 0xff;

    await streamFirmwareOverLocalWs({
      wsUrl: "ws://192.0.2.10:81",
      firmwareBytes: firmware,
      expectedSha256Hex: SHA_HEX,
      onProgress: () => {},
    });

    const ws = FakeWebSocket.instances[0];
    const frames = ws.sent;

    // begin + 3 chunks (2048, 2048, 904) + finish
    assert.equal(frames.length, 5);
    assert.equal(frames[0][0], OTA_OPCODES.BEGIN);
    assert.equal(new DataView(frames[0].buffer).getUint32(1, true), 5000);
    assert.deepEqual([...frames[0].slice(5)], new Array(32).fill(0xab));

    const chunks = frames.slice(1, 4);
    assert.deepEqual(
      chunks.map((f) => new DataView(f.buffer).getUint32(1, true)),
      [0, 2048, 4096],
    );
    assert.deepEqual(
      chunks.map((f) => new DataView(f.buffer).getUint16(5, true)),
      [2048, 2048, 904],
    );

    const reassembled = new Uint8Array(5000);
    for (const f of chunks) {
      const off = new DataView(f.buffer).getUint32(1, true);
      reassembled.set(f.slice(7), off);
    }
    assert.deepEqual(reassembled, firmware);

    assert.deepEqual([...frames[4]], [OTA_OPCODES.FINISH]);
  } finally {
    restore();
  }
});

test("streamFirmwareOverLocalWs sends an abort frame when cancelled mid-stream", async () => {
  const restore = installFakeEnv();
  try {
    const controller = new AbortController();
    const firmware = new Uint8Array(5000);
    let progressCalls = 0;

    await assert.rejects(
      streamFirmwareOverLocalWs({
        wsUrl: "ws://192.0.2.10:81",
        firmwareBytes: firmware,
        expectedSha256Hex: SHA_HEX,
        signal: controller.signal,
        onProgress: (_percent, sentBytes) => {
          // Cancel only after the first chunk has been acknowledged (sentBytes > 0).
          progressCalls += 1;
          if (sentBytes > 0) controller.abort();
        },
      }),
      /لغو شد/,
    );

    const frames = FakeWebSocket.instances[0].sent;
    const last = frames[frames.length - 1];
    assert.equal(last.length, 1);
    assert.equal(last[0], OTA_OPCODES.ABORT);
    assert.ok(
      !frames.some((f) => f[0] === OTA_OPCODES.FINISH),
      "finish must not be sent after cancel",
    );
    assert.ok(progressCalls >= 2, "cancel should occur after at least one acknowledged chunk");
    assert.ok(frames.filter((f) => f[0] === OTA_OPCODES.CHUNK).length >= 1);
  } finally {
    restore();
  }
});
