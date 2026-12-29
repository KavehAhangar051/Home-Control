import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { parseStoredCachedTrack, STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { debugLog } from "@/lib/debug";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { readKvSync } from "@/lib/localDb/indexedKv";
import { createTimeoutSignal } from "@/lib/resilience";
import { audioContextManager } from "./context";
import { getFallbackAudioUrl, getInstrumentalPlaylist, resolvePlaylistTrack } from "./playlist";
import type { PlaylistTrackItem, Track } from "./types";

const AUDIO_CACHE_NAME = "home-control-audio-v1";
const AUDIO_DOWNLOAD_TIMEOUT_MS = 15_000;

const PLAYLIST_SOURCE = "online-playlist";

export interface AmbientAudioLike {
  preload: string;
  loop: boolean;
  volume: number;
  src: string;
  currentTime: number;
  play: () => Promise<void>;
  pause: () => void;
  addEventListener?: (eventName: string, listener: () => void) => void;
}

export interface AmbientMusicErrorDetail {
  message: string;
  cause: unknown;
}

export interface AmbientManagerDeps {
  isBrowserEnvironment?: () => boolean;
  randomFn?: () => number;
  readCachedTrack?: (expectedSource: string) => Track | null;
  writeCachedTrack?: (source: string, track: Track) => void;
  getPlaylistFn?: () => readonly PlaylistTrackItem[];
  createAudioFn?: () => AmbientAudioLike;
  dispatchEventFn?: (
    eventName: "ambientMusicStarted" | "ambientMusicError",
    detail?: AmbientMusicErrorDetail,
  ) => void;
  getAudioContextFn?: () => AudioContext | null | undefined;
  fetchFn?: typeof fetch;
  resolvePlayableUrlFn?: (url: string) => Promise<string>;
}

function tryRestoreCachedTrack(expectedSource: string): Track | null {
  try {
    const selection = parseStoredCachedTrack(readKvSync(STORAGE_KEYS.MUSIC_CACHED_TRACK));

    if (selection && selection.source === expectedSource && !selection.track.isLocal) {
      return selection.track;
    }
  } catch (error) {
    debugLog.warn("Audio", "Could not restore the saved music selection.", error);
  }

  return null;
}

function persistSelectedTrack(source: string, track: Track): void {
  scheduleIdleStorageWrite(
    STORAGE_KEYS.MUSIC_CACHED_TRACK,
    () => JSON.stringify({ source, track }),
    {
      onError: (error) => {
        debugLog.warn("Audio", "Could not persist the current music selection.", error);
      },
    },
  );
}

function findMatchingPlaylistIndex(
  playlist: readonly PlaylistTrackItem[],
  cachedUrl: string,
): number {
  for (let i = 0; i < playlist.length; i++) {
    const item = playlist[i];
    if (!item) continue;

    if (cachedUrl === item.path || cachedUrl.endsWith(`/${item.id}.mp3`)) {
      return i;
    }
  }

  return -1;
}

async function fetchAudioResponse(fetchFn: typeof fetch, url: string): Promise<Response> {
  const timeout = createTimeoutSignal(AUDIO_DOWNLOAD_TIMEOUT_MS);

  try {
    const response = await fetchFn(url, { signal: timeout.signal });

    if (!response.ok) {
      throw new Error(`Audio request failed: ${response.status} ${response.statusText}`);
    }

    return response;
  } finally {
    timeout.cleanup();
  }
}

export class AmbientManager {
  public ambientAudio: AmbientAudioLike | null = null;
  public isAmbientPlaying = false;
  public currentTrack: Track | null = null;
  private onTrackUpdateCallback: ((track: Track) => void) | null = null;
  public playlist: readonly PlaylistTrackItem[] = [];
  public currentTrackIndex = -1;
  private activeObjectUrl: string | null = null;
  private readonly handleAudioEnded = () => {
    if (!this.isAmbientPlaying) return;
    void this.loadAmbientTrack("next");
  };
  private readonly deps: Required<Omit<AmbientManagerDeps, "resolvePlayableUrlFn">> & {
    resolvePlayableUrlFn?: ((url: string) => Promise<string>) | undefined;
  };

  constructor(deps: AmbientManagerDeps = {}) {
    this.deps = {
      isBrowserEnvironment: deps.isBrowserEnvironment ?? (() => typeof window !== "undefined"),
      randomFn: deps.randomFn ?? (() => Math.random()),
      readCachedTrack: deps.readCachedTrack ?? tryRestoreCachedTrack,
      writeCachedTrack: deps.writeCachedTrack ?? persistSelectedTrack,
      getPlaylistFn: deps.getPlaylistFn ?? getInstrumentalPlaylist,
      createAudioFn: deps.createAudioFn ?? (() => new Audio()),
      dispatchEventFn:
        deps.dispatchEventFn ??
        ((eventName, detail) => {
          if (typeof window === "undefined") return;

          if (detail === undefined) {
            window.dispatchEvent(new Event(eventName));
          } else {
            window.dispatchEvent(new CustomEvent(eventName, { detail }));
          }
        }),
      getAudioContextFn: deps.getAudioContextFn ?? (() => audioContextManager.getContext()),
      fetchFn: deps.fetchFn ?? fetch,
      resolvePlayableUrlFn: deps.resolvePlayableUrlFn,
    };
  }

  public setOnTrackUpdate(cb: (track: Track) => void) {
    this.onTrackUpdateCallback = cb;

    if (this.currentTrack) cb(this.currentTrack);
  }

  private loadPlaylistIfNeeded(): boolean {
    if (this.playlist.length > 0) return true;

    const tracks = this.deps.getPlaylistFn();

    if (tracks.length === 0) {
      debugLog.warn("Audio", "Online playlist returned no tracks.");

      return false;
    }

    this.playlist = tracks;

    return true;
  }

  private advancePlaylistIndex(direction?: "next" | "prev"): void {
    if (this.playlist.length === 0) return;

    if (this.currentTrackIndex < 0 || this.currentTrackIndex >= this.playlist.length) {
      this.currentTrackIndex = Math.floor(this.deps.randomFn() * this.playlist.length);
    }

    if (direction === "next") {
      this.currentTrackIndex = (this.currentTrackIndex + 1) % this.playlist.length;
    } else if (direction === "prev") {
      this.currentTrackIndex =
        (this.currentTrackIndex - 1 + this.playlist.length) % this.playlist.length;
    }
  }

  public async loadAmbientTrack(direction?: "next" | "prev") {
    if (!this.deps.isBrowserEnvironment()) return;

    const hasPlaylist = this.loadPlaylistIfNeeded();

    if (!hasPlaylist) {
      this.currentTrack = null;
      this.isAmbientPlaying = false;
      this.deps.dispatchEventFn("ambientMusicError", {
        message: "پلی‌لیست موسیقی در دسترس نیست.",
        cause: "playlist_unavailable",
      });

      return;
    }

    if (!direction) {
      const restored = this.deps.readCachedTrack(PLAYLIST_SOURCE);

      if (restored) {
        const matchedIndex = findMatchingPlaylistIndex(this.playlist, restored.url);

        if (matchedIndex >= 0) {
          const matchedItem = this.playlist[matchedIndex];
          if (matchedItem) {
            this.currentTrackIndex = matchedIndex;
            this.currentTrack = resolvePlaylistTrack(matchedItem);

            if (this.isAmbientPlaying) await this.playCurrentTrack();
            this.onTrackUpdateCallback?.(this.currentTrack);

            return;
          }
        }
      }
    }

    this.advancePlaylistIndex(direction);

    const selectedItem = this.playlist[this.currentTrackIndex];
    if (!selectedItem) return;
    this.currentTrack = resolvePlaylistTrack(selectedItem);
    this.deps.writeCachedTrack(PLAYLIST_SOURCE, this.currentTrack);

    if (this.isAmbientPlaying) await this.playCurrentTrack();

    this.onTrackUpdateCallback?.(this.currentTrack);
  }

  private async downloadTrackWithFallback(requestUrl: string): Promise<Response> {
    try {
      return await fetchAudioResponse(this.deps.fetchFn, requestUrl);
    } catch (primaryError) {
      const fallbackUrl = getFallbackAudioUrl(requestUrl);

      if (!fallbackUrl) throw primaryError;

      debugLog.warn("Audio", "Primary audio host failed; trying fallback host.", {
        primaryUrl: requestUrl,
        fallbackUrl,
      });

      return fetchAudioResponse(this.deps.fetchFn, fallbackUrl);
    }
  }

  private async getPlayableUrl(url: string): Promise<string> {
    if (this.deps.resolvePlayableUrlFn) {
      return this.deps.resolvePlayableUrlFn(url);
    }

    if (typeof window === "undefined") return url;

    const requestUrl = new URL(url, window.location.href).toString();

    if (!FEATURE_FLAGS.audioLocalCache || !("caches" in window)) return requestUrl;

    try {
      const cache = await window.caches.open(AUDIO_CACHE_NAME);
      let response = await cache.match(requestUrl);

      if (response) {
        debugLog.info("Audio", "Using locally cached audio.", { url: requestUrl });
      } else {
        debugLog.info("Audio", "Downloading audio after explicit user playback request.", {
          url: requestUrl,
        });
        response = await this.downloadTrackWithFallback(requestUrl);

        try {
          await cache.put(requestUrl, response.clone());
          debugLog.info("Audio", "Audio cached locally for subsequent playback.", {
            url: requestUrl,
          });
        } catch (error) {
          debugLog.warn("Audio", "Audio playback can continue, but local caching failed.", error);
        }
      }

      if (!response.ok) {
        throw new Error(`Audio request failed: ${response.status} ${response.statusText}`);
      }

      const blob = await response.blob();

      if (this.activeObjectUrl) URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = URL.createObjectURL(blob);

      return this.activeObjectUrl;
    } catch (error) {
      debugLog.error(
        "Audio",
        "Local audio cache failed; falling back to direct playback URL.",
        error,
      );

      return requestUrl;
    }
  }

  private async playCurrentTrack() {
    if (!this.currentTrack || !this.deps.isBrowserEnvironment()) return;

    if (!this.ambientAudio) {
      this.ambientAudio = this.deps.createAudioFn();
      this.ambientAudio.preload = "none";
      this.ambientAudio.volume = 0.3;
      this.ambientAudio.addEventListener?.("ended", this.handleAudioEnded);
    }

    this.ambientAudio.loop = this.playlist.length <= 1;

    try {
      const playableUrl = await this.getPlayableUrl(this.currentTrack.url);
      this.ambientAudio.src = playableUrl;
      await this.ambientAudio.play();
      this.isAmbientPlaying = true;
      this.deps.dispatchEventFn("ambientMusicStarted");
    } catch (error) {
      this.isAmbientPlaying = false;
      debugLog.error("Audio", "Audio playback failed.", {
        track: this.currentTrack.title,
        source: this.currentTrack.url,
        error,
      });
      this.deps.dispatchEventFn("ambientMusicError", {
        message: "پخش آهنگ ناموفق بود. اتصال اینترنت و منبع فایل را بررسی کن.",
        cause: error,
      });
    }

    this.deps.getAudioContextFn();
  }

  public async start(enabled: boolean) {
    if (!enabled || !this.deps.isBrowserEnvironment()) return;

    if (this.isAmbientPlaying) return;

    try {
      if (!this.currentTrack) await this.loadAmbientTrack();
      await this.playCurrentTrack();
    } catch (error) {
      this.isAmbientPlaying = false;
      debugLog.error("Audio", "Could not start ambient playback.", error);
    }
  }

  public stop() {
    if (!this.ambientAudio || !this.isAmbientPlaying) return;
    this.ambientAudio.pause();
    this.ambientAudio.currentTime = 0;
    this.isAmbientPlaying = false;
  }
}
