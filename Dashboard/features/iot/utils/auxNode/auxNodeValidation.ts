/**
 * @file features/iot/utils/auxNode/auxNodeValidation.ts
 * @description UTF-8 safe truncation helpers and IEEE 802 MAC address parsing,
 * validation and live input formatting.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const HEX_BYTE_UPPER: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i < 16 ? `0${i.toString(16).toUpperCase()}` : i.toString(16).toUpperCase(),
);

function hexNibbleFromCode(code: number): number {
  if (code >= 48 && code <= 57) return code - 48; // '0'..'9'

  if (code >= 65 && code <= 70) return code - 55; // 'A'..'F'

  if (code >= 97 && code <= 102) return code - 87; // 'a'..'f'

  return -1;
}

/**
 * Safely truncates a UTF-8 string so its encoded byte length never exceeds `maxBytes`
 * without splitting multi-byte Persian/Unicode code points.
 */
export function truncateUtf8Bytes(input: string, maxBytes: number): Uint8Array {
  const trimmed = input.trim();
  const len = trimmed.length;

  if (len === 0 || maxBytes <= 0) {
    return new Uint8Array(0);
  }

  // Fast ASCII path: avoid TextEncoder entirely when every character fits in 1 UTF-8 byte.
  const limit = len < maxBytes ? len : maxBytes;
  let asciiEnd = 0;

  while (asciiEnd < limit && trimmed.charCodeAt(asciiEnd) < 0x80) {
    asciiEnd++;
  }

  if (asciiEnd === limit) {
    const out = new Uint8Array(limit);

    for (let i = 0; i < limit; i++) {
      out[i] = trimmed.charCodeAt(i);
    }

    return out;
  }

  // Non-ASCII path: walk UTF-16 code units once to determine exact byte length and cut point.
  let byteLen = asciiEnd;
  let cutIndex = asciiEnd;

  while (cutIndex < len) {
    const code = trimmed.charCodeAt(cutIndex);
    let charBytes: number;
    let step = 1;

    if (code < 0x80) {
      charBytes = 1;
    } else if (code < 0x800) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && cutIndex + 1 < len) {
      const next = trimmed.charCodeAt(cutIndex + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        charBytes = 4;
        step = 2;
      } else {
        charBytes = 3;
      }
    } else {
      charBytes = 3;
    }

    if (byteLen + charBytes > maxBytes) break;

    byteLen += charBytes;
    cutIndex += step;
  }

  const out = new Uint8Array(byteLen);
  let pos = 0;

  for (let i = 0; i < cutIndex; i++) {
    const code = trimmed.charCodeAt(i);

    if (code < 0x80) {
      out[pos++] = code;
    } else if (code < 0x800) {
      out[pos++] = 0xc0 | (code >> 6);
      out[pos++] = 0x80 | (code & 0x3f);
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < cutIndex) {
      const next = trimmed.charCodeAt(i + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
        out[pos++] = 0xf0 | (cp >> 18);
        out[pos++] = 0x80 | ((cp >> 12) & 0x3f);
        out[pos++] = 0x80 | ((cp >> 6) & 0x3f);
        out[pos++] = 0x80 | (cp & 0x3f);
        i++;
        continue;
      }

      out[pos++] = 0xe0 | (code >> 12);
      out[pos++] = 0x80 | ((code >> 6) & 0x3f);
      out[pos++] = 0x80 | (code & 0x3f);
    } else {
      out[pos++] = 0xe0 | (code >> 12);
      out[pos++] = 0x80 | ((code >> 6) & 0x3f);
      out[pos++] = 0x80 | (code & 0x3f);
    }
  }

  return out;
}

export function truncateUtf8String(input: string, maxBytes: number): string {
  const trimmed = input.trim();
  const len = trimmed.length;

  if (len === 0 || maxBytes <= 0) return "";

  let byteLen = 0;
  let i = 0;

  while (i < len) {
    const code = trimmed.charCodeAt(i);
    let charBytes: number;
    let step = 1;

    if (code < 0x80) {
      charBytes = 1;
    } else if (code < 0x800) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = trimmed.charCodeAt(i + 1);

      if (next >= 0xdc00 && next <= 0xdfff) {
        charBytes = 4;
        step = 2;
      } else {
        // Lone high surrogate: preserve TextEncoder/TextDecoder replacement semantics
        return textDecoder.decode(textEncoder.encode(trimmed).slice(0, maxBytes));
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return textDecoder.decode(textEncoder.encode(trimmed).slice(0, maxBytes));
    } else {
      charBytes = 3;
    }

    if (byteLen + charBytes > maxBytes) {
      return trimmed.slice(0, i);
    }

    byteLen += charBytes;
    i += step;
  }

  return trimmed;
}

export type MacValidationResult =
  { ok: true; formatted: string; bytes: Uint8Array } | { ok: false; error: string };

const MAC_INVALID_ERROR =
  "آدرس MAC نامعتبر است (باید دقیقاً 12 کاراکتر هگزادسیمال باشد، مثل AA:BB:CC:DD:EE:FF).";

/**
 * Validates and normalizes an IEEE 802 MAC address.
 * Accepts `AA:BB:CC:DD:EE:FF`, `AA-BB-CC-DD-EE-FF`, or `AABBCCDDEEFF`.
 * Rejects wrong length, non-hex characters, all-zeros (`00:..:00`), and broadcast (`FF:..:FF`).
 */
export function parseAndValidateMac(input: string): MacValidationResult {
  const bytes = new Uint8Array(6);
  let nibbleCount = 0;
  let highNibble = 0;

  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);

    if (
      code === 58 || // ':'
      code === 45 || // '-'
      code === 32 || // ' '
      (code >= 9 && code <= 13) ||
      code === 0xa0
    ) {
      continue;
    }

    const nibble = hexNibbleFromCode(code);

    if (nibble < 0) {
      if (code > 127 && /\s/.test(input.charAt(i))) continue;

      return { ok: false, error: MAC_INVALID_ERROR };
    }

    if (nibbleCount >= 12) {
      return { ok: false, error: MAC_INVALID_ERROR };
    }

    if ((nibbleCount & 1) === 0) {
      highNibble = nibble << 4;
    } else {
      bytes[nibbleCount >> 1] = highNibble | nibble;
    }

    nibbleCount++;
  }

  if (nibbleCount !== 12) {
    return { ok: false, error: MAC_INVALID_ERROR };
  }

  const b0 = bytes[0]!;
  const b1 = bytes[1]!;
  const b2 = bytes[2]!;
  const b3 = bytes[3]!;
  const b4 = bytes[4]!;
  const b5 = bytes[5]!;

  if ((b0 | b1 | b2 | b3 | b4 | b5) === 0) {
    return { ok: false, error: "آدرس MAC نمی‌تواند تمام صفر (00:00:00:00:00:00) باشد." };
  }

  if ((b0 & b1 & b2 & b3 & b4 & b5) === 0xff) {
    return { ok: false, error: "آدرس Broadcast (FF:FF:FF:FF:FF:FF) مجاز نیست." };
  }

  if ((b0 & 0x01) !== 0) {
    return {
      ok: false,
      error: "آدرس MAC باید Unicast باشد (بیت کم‌ارزش بایت اول باید زوج باشد).",
    };
  }

  return {
    ok: true,
    formatted: `${HEX_BYTE_UPPER[b0]}:${HEX_BYTE_UPPER[b1]}:${HEX_BYTE_UPPER[b2]}:${HEX_BYTE_UPPER[b3]}:${HEX_BYTE_UPPER[b4]}:${HEX_BYTE_UPPER[b5]}`,
    bytes,
  };
}

/**
 * Live input formatter for MAC text fields: strips invalid characters and inserts `:` pairs.
 */
export function formatMacLiveInput(input: string): string {
  const hex = input
    .replaceAll(/[^0-9a-fA-F]/g, "")
    .toUpperCase()
    .slice(0, 12);

  const parts: string[] = [];

  for (let i = 0; i < hex.length; i += 2) {
    parts.push(hex.slice(i, i + 2));
  }

  return parts.join(":");
}
