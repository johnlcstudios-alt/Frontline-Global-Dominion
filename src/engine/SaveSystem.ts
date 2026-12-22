import { GameSettings, PlayerProfile, ReplayData, SaveSlot } from '../types/game';

const KEYS = {
  settings: 'iron_horizon_settings_v2',
  profile: 'iron_horizon_profile_v2',
  saves: 'iron_horizon_saves_v2',
  replays: 'iron_horizon_replays_v2',
};

export const DEFAULT_SETTINGS: GameSettings = {
  firstLaunchDone: false,
  language: 'en',
  brightness: 1.0,
  graphicsQuality: 'high',
  shadows: true,
  particles: true,
  masterVolume: 0.72,
  musicVolume: 0.35,
  sfxVolume: 0.75,
  voiceVolume: 0.75,
  edgeScroll: true,
  cameraSpeed: 28,
  reduceMotion: false,
  skipSplash: false,
  uiScale: 1.0,
  fullscreen: false,
};

export const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Commander',
  rank: 1,
  xp: 0,
  wins: 0,
  losses: 0,
  gauntletCleared: [],
  campaignCleared: [],
  favoriteFaction: 'helios',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    return { ...structuredClone(fallback), ...JSON.parse(raw) };
  } catch {
    return structuredClone(fallback);
  }
}

function safeReadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export class SaveSystem {
  static loadSettings(): GameSettings {
    return safeRead(KEYS.settings, DEFAULT_SETTINGS);
  }

  static saveSettings(s: GameSettings): void {
    try {
      localStorage.setItem(KEYS.settings, JSON.stringify(s));
    } catch {
      // ignore quota errors
    }
  }

  static loadProfile(): PlayerProfile {
    return safeRead(KEYS.profile, DEFAULT_PROFILE);
  }

  static saveProfile(p: PlayerProfile): void {
    try {
      localStorage.setItem(KEYS.profile, JSON.stringify(p));
    } catch {
      // ignore quota errors
    }
  }

  static listSaves(): SaveSlot[] {
    return safeReadArray<SaveSlot>(KEYS.saves).sort((a, b) => b.timestamp - a.timestamp);
  }

  static saveGame(slot: SaveSlot): void {
    const all = this.listSaves().filter((s) => s.id !== slot.id);
    all.unshift(slot);
    try {
      localStorage.setItem(KEYS.saves, JSON.stringify(all.slice(0, 12)));
    } catch {
      // ignore quota errors
    }
  }

  static deleteSave(id: string): void {
    const all = this.listSaves().filter((s) => s.id !== id);
    try {
      localStorage.setItem(KEYS.saves, JSON.stringify(all));
    } catch {
      // ignore
    }
  }

  static listReplays(): ReplayData[] {
    return safeReadArray<ReplayData>(KEYS.replays).sort((a, b) => b.timestamp - a.timestamp);
  }

  static saveReplay(replay: ReplayData): void {
    const all = this.listReplays().filter((r) => r.id !== replay.id);
    all.unshift(replay);
    try {
      localStorage.setItem(KEYS.replays, JSON.stringify(all.slice(0, 10)));
    } catch {
      // ignore
    }
  }

  static deleteReplay(id: string): void {
    const all = this.listReplays().filter((r) => r.id !== id);
    try {
      localStorage.setItem(KEYS.replays, JSON.stringify(all));
    } catch {
      // ignore
    }
  }
}
