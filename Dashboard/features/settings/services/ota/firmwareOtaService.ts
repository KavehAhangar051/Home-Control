import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import {
  buildOtaAbortFrame,
  buildOtaBeginFrame,
  buildOtaChunkFrame,
  buildOtaFinishFrame,
  OTA_DEFAULT_CHUNK_BYTES,
  parseSha256Hex,
  toOwnedArrayBuffer,
} from "./otaFrames";

export type FirmwareTargetEnv = "esp32s3_core3" | "esp32s3" | "esp32dev_core3" | "esp32dev";

export interface GitHubFirmwareReleaseInfo {
  tagName: string;
  env: FirmwareTargetEnv;
  downloadUrl: string;
  size: number;
  sha256: string;
  publishedAt: string;
}

interface OtaAckMessage {
  type?: string;
  stage?: string;
  ok?: boolean;
  offset?: number;
  chunkMax?: number;
  err?: string;
  fw?: string;
}

const HARDWARE_RELEASE_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Hardwar-Codes/releases/latest";

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest("SHA-256", copy);

  return toHex(digest);
}

/**
 * Fetches latest GitHub Release metadata for the selected ESP32 target environment.
 * Expects `<env>-firmware.bin` and optional `<env>-manifest.json` (with sha256) assets.
 */
export async function fetchLatestFirmwareRelease(
  env: FirmwareTargetEnv,
  signal?: AbortSignal,
): Promise<GitHubFirmwareReleaseInfo> {
  const response = await fetch(HARDWARE_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
    signal: signal ?? null,
  });

  if (!response.ok) {
    throw new Error("ارتباط با سرور به‌روزرسانی برقرار نشد. اینترنت را بررسی کن و دوباره تلاش کن.");
  }

  const raw: unknown = await response.json();

  if (!isJsonObject(raw) || !Array.isArray(raw["assets"])) {
    throw new Error("پاسخ سرور به‌روزرسانی معتبر نبود. دوباره تلاش کن.");
  }

  const tagName = isJsonString(raw["tag_name"]) ? raw["tag_name"] : "unknown";
  const publishedAt = isJsonString(raw["published_at"]) ? raw["published_at"] : "";

  let binUrl = "";
  let binSize = 0;
  let manifestUrl = "";

  for (const asset of raw["assets"]) {
    if (!isJsonObject(asset)) continue;

    const name = isJsonString(asset["name"]) ? asset["name"] : "";
    const url = isJsonString(asset["browser_download_url"]) ? asset["browser_download_url"] : "";
    const size = isJsonNumber(asset["size"]) ? asset["size"] : 0;

    if (name === `${env}-firmware.bin` || (name === "firmware.bin" && !binUrl)) {
      binUrl = url;
      binSize = size;
    } else if (name === `${env}-manifest.json` || (name === "manifest.json" && !manifestUrl)) {
      manifestUrl = url;
    }
  }

  if (!binUrl) {
    throw new Error("فایل به‌روزرسانی برای این مدل برد پیدا نشد.");
  }

  let sha256 = "";

  if (manifestUrl) {
    const manifestRes = await fetch(manifestUrl, { signal: signal ?? null });

    if (manifestRes.ok) {
      const manifestRaw: unknown = await manifestRes.json();

      if (isJsonObject(manifestRaw) && Array.isArray(manifestRaw["images"])) {
        for (const img of manifestRaw["images"]) {
          if (isJsonObject(img) && img["file"] === "firmware.bin" && isJsonString(img["sha256"])) {
            sha256 = img["sha256"];
          }
        }
      } else if (isJsonObject(manifestRaw) && isJsonString(manifestRaw["sha256"])) {
        sha256 = manifestRaw["sha256"];
      }
    }
  }

  return { tagName, env, downloadUrl: binUrl, size: binSize, sha256, publishedAt };
}

export interface StreamOtaOptions {
  wsUrl: string;
  firmwareBytes: Uint8Array;
  expectedSha256Hex: string;
  onProgress: (percent: number, sentBytes: number, totalBytes: number, stage: string) => void;
  signal?: AbortSignal;
}

/**
 * Streams firmware strictly over Local WebSocket (`ws://<esp32-ip>:81`) using stop-and-wait
 * ACK flow control so ESP32 peak SRAM stays bounded to a single 2 KiB chunk.
 */
export async function streamFirmwareOverLocalWs({
  wsUrl,
  firmwareBytes,
  expectedSha256Hex,
  onProgress,
  signal,
}: StreamOtaOptions): Promise<void> {
  const shaBytes = parseSha256Hex(expectedSha256Hex);

  if (!shaBytes) {
    throw new Error("فایل به‌روزرسانی معتبر نیست. دوباره دریافتش کن.");
  }

  const beginFrame = buildOtaBeginFrame(firmwareBytes.length, shaBytes);

  if (!beginFrame) {
    throw new Error("حجم فایل برای فرستادن به برد مناسب نیست.");
  }

  const ws = new WebSocket(wsUrl);
  ws.binaryType = "arraybuffer";

  let pendingResolve: ((ack: OtaAckMessage) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;

  const waitForAck = (expectedStage: string, timeoutMs = 15000): Promise<OtaAckMessage> =>
    new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pendingResolve = null;
        pendingReject = null;
        reject(new Error("برد جواب نداد. اتصال و برق برد را بررسی کن و دوباره تلاش کن."));
      }, timeoutMs);

      pendingResolve = (ack) => {
        if (ack.stage !== expectedStage) return;

        window.clearTimeout(timer);
        pendingResolve = null;
        pendingReject = null;
        resolve(ack);
      };

      pendingReject = (err) => {
        window.clearTimeout(timer);
        pendingResolve = null;
        pendingReject = null;
        reject(err);
      };
    });

  ws.onmessage = (event) => {
    if (!isJsonString(event.data)) return;

    try {
      const parsed: unknown = JSON.parse(event.data);

      if (isJsonObject(parsed) && parsed["type"] === "ota_ack" && pendingResolve) {
        const ack: OtaAckMessage = {};

        if (isJsonString(parsed["stage"])) ack.stage = parsed["stage"];

        if (isJsonBoolean(parsed["ok"])) ack.ok = parsed["ok"];

        if (isJsonNumber(parsed["offset"])) ack.offset = parsed["offset"];

        if (isJsonNumber(parsed["chunkMax"])) ack.chunkMax = parsed["chunkMax"];

        if (isJsonString(parsed["err"])) ack.err = parsed["err"];

        if (isJsonString(parsed["fw"])) ack.fw = parsed["fw"];

        pendingResolve(ack);
      }
    } catch {
      // Ignore unrelated non-JSON frames during OTA
    }
  };

  ws.onerror = () => {
    pendingReject?.(new Error("ارتباط با برد برقرار نشد. نشانی برد و شبکهٔ خانه را بررسی کن."));
  };

  ws.onclose = () => {
    pendingReject?.(new Error("ارتباط با برد قطع شد. دوباره تلاش کن."));
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const openTimer = window.setTimeout(
        () => reject(new Error("ارتباط با برد برقرار نشد. نشانی برد و شبکهٔ خانه را بررسی کن.")),
        8000,
      );

      ws.onopen = () => {
        window.clearTimeout(openTimer);
        resolve();
      };
    });

    onProgress(0, 0, firmwareBytes.length, "در حال آماده‌سازی برد…");
    const beginAckPromise = waitForAck("begin");
    ws.send(toOwnedArrayBuffer(beginFrame));
    const beginAck = await beginAckPromise;

    if (!beginAck.ok) {
      throw new Error("برد آمادهٔ دریافت نسخهٔ جدید نشد. دوباره تلاش کن.");
    }

    const chunkSize = Math.min(
      OTA_DEFAULT_CHUNK_BYTES,
      beginAck.chunkMax !== undefined && beginAck.chunkMax >= 256
        ? beginAck.chunkMax
        : OTA_DEFAULT_CHUNK_BYTES,
    );

    let offset = 0;

    while (offset < firmwareBytes.length) {
      if (signal?.aborted) {
        ws.send(toOwnedArrayBuffer(buildOtaAbortFrame()));
        throw new Error("به‌روزرسانی لغو شد.");
      }

      const end = Math.min(offset + chunkSize, firmwareBytes.length);
      const chunk = firmwareBytes.subarray(offset, end);
      const frame = buildOtaChunkFrame(offset, chunk);

      if (!frame) {
        throw new Error("فرستادن نسخهٔ جدید به برد انجام نشد. دوباره تلاش کن.");
      }

      const ackPromise = waitForAck("chunk");
      ws.send(toOwnedArrayBuffer(frame));
      const ack = await ackPromise;

      if (!ack.ok) {
        throw new Error("فرستادن نسخهٔ جدید به برد انجام نشد. دوباره تلاش کن.");
      }

      offset = end;
      const percent = Math.round((offset / firmwareBytes.length) * 100);
      onProgress(percent, offset, firmwareBytes.length, "در حال فرستادن به برد…");
    }

    onProgress(100, firmwareBytes.length, firmwareBytes.length, "در حال فعال‌سازی نسخهٔ جدید…");
    const finishAckPromise = waitForAck("finish", 25000);
    ws.send(toOwnedArrayBuffer(buildOtaFinishFrame()));
    const finishAck = await finishAckPromise;

    if (!finishAck.ok) {
      throw new Error("فعال‌سازی نسخهٔ جدید روی برد انجام نشد. دوباره تلاش کن.");
    }
  } finally {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  }
}
