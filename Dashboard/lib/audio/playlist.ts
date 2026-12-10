import type { PlaylistTrackItem, Track } from "./types";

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

/**
 * Resolves a static `public/` asset path for local, Capacitor, and GitHub Pages builds.
 */
export function getPublicAudioUrl(path: string): string {
  const basePath =
    typeof window !== "undefined" && window.location.pathname.startsWith("/Home-Control-Dashboard")
      ? "/Home-Control-Dashboard"
      : "";

  return basePath + path;
}

const TOTAL_TRACKS_FA = toPersianDigits(PLAYLIST_FILES.length);

export const LOCAL_PLAYLIST: readonly PlaylistTrackItem[] = PLAYLIST_FILES.map((id, index) => ({
  id,
  title: `قطعه بیکلام ${toPersianDigits(id)}`,
  creator: `پلی‌لیست بیکلام · ${toPersianDigits(index + 1)} از ${TOTAL_TRACKS_FA}`,
  path: `/audio/playlist/${id}.mp3`,
}));

export function getLocalPlaylist(): readonly PlaylistTrackItem[] {
  return LOCAL_PLAYLIST;
}

export function resolvePlaylistTrack(item: PlaylistTrackItem): Track {
  return {
    title: item.title,
    creator: item.creator,
    url: getPublicAudioUrl(item.path),
    isLocal: true,
  };
}
