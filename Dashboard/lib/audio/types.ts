export interface Track {
  title: string;
  creator: string;
  url: string;
  isLocal: boolean;
}

export interface PlaylistTrackItem {
  id: string;
  title: string;
  creator: string;
  path: string;
}
