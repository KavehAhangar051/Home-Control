class SoundManager {
  play(_name: string): void {}
  playClick(): void {}
  playToggle(_on?: boolean): void {}
  playSuccess(): void {}
  playError(): void {}
  init(): void {}
  unlock(): void {}
  setMuted(_muted: boolean): void {}
  setVolume(_volume: number): void {}
}

export const soundManager = new SoundManager();
