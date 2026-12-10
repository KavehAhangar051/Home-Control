import type { PlaylistTrackItem, Track } from "./types";

const CDN_PLAYLIST_BASE_URL =
  "https://cdn.jsdelivr.net/gh/KavehAhangar051/Home-Control-Dashboard@main/assets/audio/playlist";

const RAW_PLAYLIST_BASE_URL =
  "https://raw.githubusercontent.com/KavehAhangar051/Home-Control-Dashboard/main/assets/audio/playlist";

const PLAYLIST_FILES = [
  "1",
  "7",
  "9",
  "10",
  "12",
  "237",
  "238",
  "249",
  "255",
  "610",
  "823",
  "825",
  "941",
  "1039",
  "1117",
  "1297",
  "1390",
  "2279",
  "2291",
] as const;

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

function toPersianDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

const TOTAL_TRACKS_FA = toPersianDigits(PLAYLIST_FILES.length);

export const INSTRUMENTAL_PLAYLIST: readonly PlaylistTrackItem[] = PLAYLIST_FILES.map(
  (id, index) => ({
    id,
    title: `قطعه بیکلام ${toPersianDigits(id)}`,
    creator: `پلی‌لیست بیکلام · ${toPersianDigits(index + 1)} از ${TOTAL_TRACKS_FA}`,
    path: `${CDN_PLAYLIST_BASE_URL}/${id}.mp3`,
  }),
);

export function getInstrumentalPlaylist(): readonly PlaylistTrackItem[] {
  return INSTRUMENTAL_PLAYLIST;
}

export function getFallbackAudioUrl(primaryUrl: string): string | null {
  const prefix = `${CDN_PLAYLIST_BASE_URL}/`;

  if (!primaryUrl.startsWith(prefix)) return null;

  return `${RAW_PLAYLIST_BASE_URL}/${primaryUrl.slice(prefix.length)}`;
}

export function resolvePlaylistTrack(item: PlaylistTrackItem): Track {
  return {
    title: item.title,
    creator: item.creator,
    url: item.path,
    isLocal: false,
  };
}
