import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync, removeKv, writeKvSync } from "@/lib/localDb/indexedKv";

export const CLOUDFLARE_WORKER_URL_STORAGE_KEY = STORAGE_KEYS.CLOUDFLARE_WORKER_URL;

type WorkerUrlListener = () => void;

const listeners = new Set<WorkerUrlListener>();

let inMemoryWorkerUrl = "";
let isWorkerEnabled = false;

/**
 * Normalizes and validates a user-provided Cloudflare Worker base URL.
 * Accepts only `http:` / `https:` URLs without embedded credentials or placeholders,
 * and strips query/hash, trailing slashes, and any trailing `/config` suffix so
 * endpoint requests always resolve cleanly to `<baseUrl>/config`.
 */
export function normalizeCloudflareWorkerUrl(url: string): string {
  const trimmed = url.trim();

  if (!trimmed || trimmed.includes("YOUR_SUBDOMAIN")) {
    return "";
  }

  try {
    const parsed = new URL(trimmed);

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }

    if (!parsed.hostname || parsed.username || parsed.password) {
      return "";
    }

    const cleanedPath = parsed.pathname.replace(/\/+$/, "").replace(/\/config$/i, "");

    return `${parsed.origin}${cleanedPath}`;
  } catch {
    return "";
  }
}

export function isValidCloudflareWorkerUrl(url: string): boolean {
  return normalizeCloudflareWorkerUrl(url) !== "";
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Returns true when running on an `https:` page and the target Worker URL uses plain `http:`
 * on a non-loopback host, which browsers block as Mixed Content.
 */
export function isMixedContentWorkerUrl(
  url: string,
  pageProtocol: string | undefined = typeof window !== "undefined"
    ? window.location?.protocol
    : undefined,
): boolean {
  if (pageProtocol !== "https:") return false;

  const normalized = normalizeCloudflareWorkerUrl(url);

  if (!normalized) return false;

  try {
    const parsed = new URL(normalized);

    return parsed.protocol === "http:" && !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function updateWorkerState(url: string): boolean {
  const nextUrl = normalizeCloudflareWorkerUrl(url);
  const changed = nextUrl !== inMemoryWorkerUrl;

  inMemoryWorkerUrl = nextUrl;
  isWorkerEnabled = nextUrl !== "";

  if (changed) {
    notifyListeners();
  }

  return changed;
}

/**
 * Reads the persisted Worker URL from the local IndexedDB/OPFS cache and synchronizes in-memory state.
 * First-time sessions start empty (`""`) until the user explicitly configures a Worker URL.
 */
export function syncCloudflareWorkerUrlFromStorage(): string {
  if (typeof window === "undefined") {
    return inMemoryWorkerUrl;
  }

  try {
    const saved = readKvSync(CLOUDFLARE_WORKER_URL_STORAGE_KEY);

    if (!saved) {
      updateWorkerState("");

      return inMemoryWorkerUrl;
    }

    updateWorkerState(saved);

    if (inMemoryWorkerUrl === "") {
      void removeKv(CLOUDFLARE_WORKER_URL_STORAGE_KEY);
    } else if (inMemoryWorkerUrl !== saved) {
      void writeKvSync(CLOUDFLARE_WORKER_URL_STORAGE_KEY, inMemoryWorkerUrl);
    }
  } catch {
    // Ignore storage access failures in restricted iframe/privacy contexts
  }

  return inMemoryWorkerUrl;
}

if (typeof window !== "undefined") {
  syncCloudflareWorkerUrlFromStorage();
}

export function subscribeCloudflareWorkerUrl(listener: WorkerUrlListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getCloudflareWorkerUrl(): string {
  return inMemoryWorkerUrl;
}

export function setCloudflareWorkerUrl(url: string): string {
  updateWorkerState(url);

  if (typeof window !== "undefined") {
    try {
      if (inMemoryWorkerUrl === "") {
        void removeKv(CLOUDFLARE_WORKER_URL_STORAGE_KEY);
      } else {
        void writeKvSync(CLOUDFLARE_WORKER_URL_STORAGE_KEY, inMemoryWorkerUrl);
      }
    } catch {
      // Ignore storage access failures in restricted iframe/privacy contexts
    }
  }

  return inMemoryWorkerUrl;
}

/**
 * Checks if a valid Cloudflare Worker URL has been configured by the user.
 */
export function isCloudflareEnabled(): boolean {
  return isWorkerEnabled;
}
