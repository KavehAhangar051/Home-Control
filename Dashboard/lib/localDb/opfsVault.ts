/**
 * Origin Private File System (OPFS) binary/JSON persistence layer for heavy dashboard
 * workspaces, offline auth vault, workflows, and hardware config snapshots.
 * Coalesces sequential writes per key so rapid slider/drag gestures never contend on file locks.
 */
import { isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";

interface OpfsWritableFileStreamLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface OpfsFileLike {
  text: () => Promise<string>;
}

interface OpfsFileHandleLike {
  getFile: () => Promise<OpfsFileLike>;
  createWritable: () => Promise<OpfsWritableFileStreamLike>;
}

interface OpfsDirectoryEntryHandleLike {
  kind: "file" | "directory";
  name: string;
}

export interface OpfsDirectoryHandleLike {
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<OpfsDirectoryHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<OpfsFileHandleLike>;
  removeEntry: (name: string) => Promise<void>;
  values?: () => AsyncIterable<OpfsDirectoryEntryHandleLike>;
}

const OPFS_VAULT_FOLDER = "home-control-vault";
const MAX_ENCODED_FILENAME_LEN = 160;

let vaultDirPromise: Promise<OpfsDirectoryHandleLike | null> | null = null;
const perKeyWriteQueue = new Map<string, Promise<void>>();

export function isOpfsSupported(): boolean {
  if (typeof navigator === "undefined") return false;

  const storage = navigator.storage;

  return Boolean(storage && storage.getDirectory instanceof Function);
}

function hashStringHex(input: string): string {
  let h1 = 0x811c9dc5;

  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
  }

  return h1.toString(16).padStart(8, "0");
}

export function encodeOpfsEntryFileName(key: string): string {
  const encoded = encodeURIComponent(key);

  if (encoded.length <= MAX_ENCODED_FILENAME_LEN) {
    return `${encoded}.json`;
  }

  const prefix = encoded.slice(0, 96);

  return `${prefix}__${hashStringHex(key)}.json`;
}

async function resolveDefaultVaultDirectory(): Promise<OpfsDirectoryHandleLike | null> {
  if (!isOpfsSupported()) return null;

  if (vaultDirPromise) return vaultDirPromise;

  vaultDirPromise = (async () => {
    try {
      // SAFETY: FileSystemDirectoryHandle matches the structural subset OpfsDirectoryHandleLike.
      const root = (await navigator.storage.getDirectory()) as OpfsDirectoryHandleLike;

      return await root.getDirectoryHandle(OPFS_VAULT_FOLDER, { create: true });
    } catch {
      vaultDirPromise = null;

      return null;
    }
  })();

  return vaultDirPromise;
}

function enqueueKeyOperation(fileName: string, task: () => Promise<void>): Promise<void> {
  const previous = perKeyWriteQueue.get(fileName) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);

  perKeyWriteQueue.set(fileName, next);

  void next.finally(() => {
    if (perKeyWriteQueue.get(fileName) === next) {
      perKeyWriteQueue.delete(fileName);
    }
  });

  return next;
}

interface OpfsEnvelope {
  k: string;
  v: string;
  t: number;
}

function parseOpfsEnvelope(raw: string): OpfsEnvelope | null {
  try {
    const parsed: unknown = JSON.parse(raw);

    if (isJsonObject(parsed) && isJsonString(parsed["k"]) && isJsonString(parsed["v"])) {
      return {
        k: parsed["k"],
        v: parsed["v"],
        t: isJsonNumber(parsed["t"]) ? parsed["t"] : Date.now(),
      };
    }

    return null;
  } catch {
    return null;
  }
}

export async function readOpfsEntry(
  key: string,
  dirOverride?: OpfsDirectoryHandleLike | null,
): Promise<string | null> {
  const dir = dirOverride !== undefined ? dirOverride : await resolveDefaultVaultDirectory();

  if (!dir) return null;

  const fileName = encodeOpfsEntryFileName(key);

  try {
    const fileHandle = await dir.getFileHandle(fileName, { create: false });
    const file = await fileHandle.getFile();
    const raw = await file.text();
    const envelope = parseOpfsEnvelope(raw);

    if (envelope && envelope.k === key) {
      return envelope.v;
    }

    return null;
  } catch {
    return null;
  }
}

export async function writeOpfsEntry(
  key: string,
  value: string,
  dirOverride?: OpfsDirectoryHandleLike | null,
): Promise<boolean> {
  const dir = dirOverride !== undefined ? dirOverride : await resolveDefaultVaultDirectory();

  if (!dir) return false;

  const fileName = encodeOpfsEntryFileName(key);
  let wrote = false;

  await enqueueKeyOperation(fileName, async () => {
    try {
      const fileHandle = await dir.getFileHandle(fileName, { create: true });

      if (!(fileHandle.createWritable instanceof Function)) {
        return;
      }

      const writable = await fileHandle.createWritable();

      const payload = JSON.stringify({
        k: key,
        v: value,
        t: Date.now(),
      });

      await writable.write(payload);
      await writable.close();
      wrote = true;
    } catch {
      wrote = false;
    }
  });

  return wrote;
}

export async function deleteOpfsEntry(
  key: string,
  dirOverride?: OpfsDirectoryHandleLike | null,
): Promise<void> {
  const dir = dirOverride !== undefined ? dirOverride : await resolveDefaultVaultDirectory();

  if (!dir) return;

  const fileName = encodeOpfsEntryFileName(key);

  await enqueueKeyOperation(fileName, async () => {
    try {
      await dir.removeEntry(fileName);
    } catch {
      // Ignore NotFoundError when file was never materialized in OPFS.
    }
  });
}

export async function readAllOpfsEntries(
  dirOverride?: OpfsDirectoryHandleLike | null,
): Promise<Array<[string, string]>> {
  const dir = dirOverride !== undefined ? dirOverride : await resolveDefaultVaultDirectory();

  if (!dir || !(dir.values instanceof Function)) return [];

  const entries: Array<[string, string]> = [];

  try {
    for await (const entry of dir.values()) {
      if (entry.kind !== "file" || !entry.name.endsWith(".json")) continue;

      try {
        const fileHandle = await dir.getFileHandle(entry.name, { create: false });
        const file = await fileHandle.getFile();
        const envelope = parseOpfsEnvelope(await file.text());

        if (envelope) {
          entries.push([envelope.k, envelope.v]);
        }
      } catch {
        // Skip corrupt/locked individual file and keep scanning.
      }
    }
  } catch {
    return entries;
  }

  return entries;
}
